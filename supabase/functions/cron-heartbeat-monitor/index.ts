// Dead man's switch — revisa public.cron_job_heartbeats (ver el comentario de
// cabecera de supabase/migrations/20260829130000_cron_heartbeat_monitor.sql)
// y avisa a los destinatarios técnicos de Simplia cuando un job instrumentado
// dejó de latir. Invocada solo por el cron 'cron-heartbeat-monitor' (cada 15
// min) con el mismo JWT de service_role que ya reusan el resto de los crons.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { isServiceRoleRequest } from "../_shared/service-role-auth.ts";
import { getResendEnv, renderSimpliaEmail, sendResendEmail } from "../_shared/resend.ts";

type UnknownRecord = Record<string, unknown>;

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error ?? "");
const cleanText = (value: unknown) => String(value ?? "").trim();

// "Quién vigila al vigilante": este es el único job de la plataforma que no
// puede detectar su propia muerte con cron_job_heartbeats (si ÉL deja de
// correr, nada dentro del sistema lo notaría). healthchecks.io es un
// servicio externo gratuito dedicado exactamente a esto — se pinga aquí en
// éxito y en fallo, y si nadie pinga dentro de su período+gracia, avisa por
// su cuenta, sin depender de nuestra propia infraestructura de alertas.
// Fire-and-forget: nunca debe tapar el resultado real de esta función.
const pingHealthchecks = async (suffix: "" | "/fail") => {
    const pingUrl = Deno.env.get("HEALTHCHECKS_PING_URL");
    if (!pingUrl) return;
    try {
        await fetch(`${pingUrl}${suffix}`, { method: "POST" });
    } catch (pingError) {
        console.error("cron-heartbeat-monitor: no se pudo pingear healthchecks.io", errorMessage(pingError));
    }
};

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");
        if (!isServiceRoleRequest(req.headers.get("Authorization"), serviceRoleKey)) {
            return new Response(JSON.stringify({ ok: false, error: "No autorizado." }), {
                status: 401,
                headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
        }

        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

        const { data: rows, error: checkError } = await supabase.rpc("check_cron_heartbeats", {});
        if (checkError) throw new Error(checkError.message);

        const toAlert = ((rows ?? []) as UnknownRecord[]).filter((row) => row.should_alert === true);

        if (toAlert.length > 0) {
            const { data: targets } = await supabase.rpc("n8n_alert_targets");
            const targetRow = (Array.isArray(targets) ? targets[0] : targets) as UnknownRecord | null;
            const emailsCsv = cleanText(targetRow?.emails);
            const recipients = emailsCsv ? emailsCsv.split(",").map((e) => e.trim()).filter(Boolean) : [];

            const resendEnv = getResendEnv();
            if (resendEnv && recipients.length > 0) {
                const rowsHtml = toAlert.map((row) => {
                    const minutes = Number(row.minutes_since_success ?? 0);
                    const hours = (minutes / 60).toFixed(1);
                    return `<li><strong>${cleanText(row.job_name)}</strong> — sin heartbeat exitoso hace ${hours}h`
                        + (Number(row.consecutive_failures ?? 0) > 0 ? `, ${row.consecutive_failures} fallos consecutivos` : "")
                        + (cleanText(row.last_error) ? `. Último error: <code>${cleanText(row.last_error)}</code>` : "")
                        + "</li>";
                }).join("");

                try {
                    await sendResendEmail({
                        apiKey: resendEnv.apiKey,
                        from: resendEnv.from,
                        to: recipients,
                        subject: `[SimpliaLeads][Infra] ${toAlert.length} job(s) sin latido: ${toAlert.map((r) => cleanText(r.job_name)).join(", ")}`,
                        html: renderSimpliaEmail({
                            templateId: "INFRA-CRON-HEARTBEAT",
                            audience: "internal",
                            senderRole: "operations",
                            brandMode: "internal",
                            preheader: "Uno o más jobs de plataforma dejaron de reportar éxito.",
                            eyebrow: "INFRAESTRUCTURA · DEAD MAN'S SWITCH",
                            title: "Un job de plataforma dejó de latir",
                            paragraphsHtml: [
                                "Los siguientes jobs (cron o Edge Function invocada por cron) no han registrado un heartbeat exitoso dentro de su ventana esperada, o acumulan varios fallos seguidos:",
                                `<ul>${rowsHtml}</ul>`,
                                "Esto NO significa necesariamente que la app esté caída para los clientes — significa que una tarea de fondo dejó de correr con éxito y puede estar degradando datos en silencio (el mismo patrón que ya rompió la sincronización de Chatwoot en el pasado).",
                            ],
                        }),
                    });
                } catch (emailError) {
                    console.error("cron-heartbeat-monitor: no se pudo enviar el aviso", errorMessage(emailError));
                }
            } else {
                console.error("cron-heartbeat-monitor: jobs sin latido pero sin RESEND_API_KEY o sin destinatarios configurados", toAlert.map((r) => r.job_name));
            }

            for (const row of toAlert) {
                await supabase.rpc("mark_cron_heartbeat_alerted", { p_job_name: cleanText(row.job_name) });
            }
        }

        await pingHealthchecks("");
        return new Response(JSON.stringify({ ok: true, checked: (rows ?? []).length, alerted: toAlert.length }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
    } catch (error) {
        console.error("cron-heartbeat-monitor:", errorMessage(error));
        await pingHealthchecks("/fail");
        return new Response(JSON.stringify({ ok: false, error: errorMessage(error) }), {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
    }
});
