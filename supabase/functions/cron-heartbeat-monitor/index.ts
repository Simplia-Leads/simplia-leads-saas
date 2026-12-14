// Dead man's switch — revisa public.cron_job_heartbeats (ver el comentario de
// cabecera de supabase/migrations/20260829130000_cron_heartbeat_monitor.sql)
// y avisa a los destinatarios técnicos de Simplia cuando un job instrumentado
// dejó de latir. Invocada solo por el cron 'cron-heartbeat-monitor' (cada 15
// min) con la misma llave de servicio que el resto de los crons (public.cron_service_headers()).
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { verifyServiceCaller } from "../_shared/service-caller.ts";
import { hasEmailCredentials, renderSimpliaEmail, sendSimpliaEmail } from "../_shared/ses-email.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";

type UnknownRecord = Record<string, unknown>;

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error ?? "");
const cleanText = (value: unknown) => String(value ?? "").trim();
const toMegabytes = (bytes: unknown) => (Number(bytes ?? 0) / (1024 * 1024)).toFixed(1);

type MonitorClient = ReturnType<typeof createClient<Database>>;

const resolveAlertRecipients = async (supabase: MonitorClient) => {
    const { data: targets } = await supabase.rpc("n8n_alert_targets");
    const targetRow = (Array.isArray(targets) ? targets[0] : targets) as UnknownRecord | null;
    const emailsCsv = cleanText(targetRow?.emails);
    return emailsCsv ? emailsCsv.split(",").map((e) => e.trim()).filter(Boolean) : [];
};

// Sin estado propio: "warning" avisa una vez al día (primera corrida de las
// 13:00 UTC) y "critical" en la primera corrida de cada hora. El monitor corre
// en el minuto 9 de cada cuarto de hora, así que "minuto < 15" es la primera.
const shouldSendCapacityAlert = (level: string, now: Date, force: boolean) => {
    if (level !== "warning" && level !== "critical") return false;
    if (force) return true;
    if (now.getUTCMinutes() >= 15) return false;
    return level === "critical" || now.getUTCHours() === 13;
};

// Avisa antes de que la base llegue al límite del plan (Supabase Free: 500 MB,
// y pasarlo puede dejarla en solo lectura). Ver
// docs/operacion/RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md. Un fallo aquí nunca debe
// tumbar la revisión de latidos ni el ping a healthchecks.io.
const checkDatabaseCapacity = async (supabase: MonitorClient, force: boolean) => {
    try {
        const { data, error } = await supabase.rpc("database_capacity_status");
        if (error) throw new Error(error.message);
        const status = (data ?? {}) as UnknownRecord;
        const level = cleanText(status.level);
        if (!shouldSendCapacityAlert(level, new Date(), force)) return { level, alerted: false };

        const recipients = await resolveAlertRecipients(supabase);
        if (!hasEmailCredentials() || recipients.length === 0) {
            console.error("cron-heartbeat-monitor: base de datos en nivel", level, "pero sin credenciales SMTP o sin destinatarios");
            return { level, alerted: false };
        }

        const usedPct = Number(status.used_pct ?? 0);
        const topTables = (Array.isArray(status.top_tables) ? status.top_tables : []) as UnknownRecord[];
        const tablesHtml = topTables
            .map((row) => `<li><code>${cleanText(row.table)}</code> — ${toMegabytes(row.bytes)} MB</li>`)
            .join("");

        await sendSimpliaEmail({
            role: "operations",
            to: recipients,
            subject: `[SimpliaLeads][Infra] Base de datos al ${usedPct}% del límite`,
            html: renderSimpliaEmail({
                templateId: "INFRA-DB-CAPACITY",
                audience: "internal",
                senderRole: "operations",
                brandMode: "internal",
                preheader: `La base de datos usa ${toMegabytes(status.size_bytes)} MB de ${toMegabytes(status.limit_bytes)} MB.`,
                eyebrow: "INFRAESTRUCTURA · CAPACIDAD DE BASE DE DATOS",
                title: level === "critical" ? "La base de datos está cerca de su límite" : "La base de datos superó el umbral de aviso",
                paragraphsHtml: [
                    `La base de datos de producción ocupa <strong>${toMegabytes(status.size_bytes)} MB</strong> de un límite de <strong>${toMegabytes(status.limit_bytes)} MB</strong> (${usedPct}%). Umbral de aviso: ${cleanText(status.warning_pct)}%, crítico: ${cleanText(status.critical_pct)}%.`,
                    "Si la base pasa el límite del plan, Supabase puede dejarla en solo lectura: el bot y la app dejarían de guardar datos.",
                    `Tablas más grandes:<ul>${tablesHtml}</ul>`,
                    "Qué revisar: el latido de <code>log-retention-sweep</code> en <code>cron_job_heartbeats</code>, las ventanas de <code>billing_settings.log_retention</code>, y el runbook <code>docs/operacion/RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md</code>.",
                ],
            }),
        });
        return { level, alerted: true };
    } catch (capacityError) {
        console.error("cron-heartbeat-monitor: no se pudo revisar la capacidad de la base", errorMessage(capacityError));
        return { level: "unknown", alerted: false };
    }
};

// Huérfanos y desajustes en los secretos por organización (Vault con nombre de
// otro negocio o sin mapeo) bloquean guardados sin mensaje útil. Ver
// docs/operacion/MIGRACION_N8N_RAILWAY_A_PADRE_2026-10-05.md (§4.bis). Avisa una
// vez al día, como la capacidad; el forzado sirve para probarlo a mano.
const shouldSendIntegrityAlert = (problemCount: number, now: Date, force: boolean) => {
    if (problemCount <= 0) return false;
    if (force) return true;
    return now.getUTCMinutes() < 15 && now.getUTCHours() === 13;
};

const checkOrganizationSecretsIntegrity = async (supabase: MonitorClient, force: boolean) => {
    try {
        const { data, error } = await supabase.rpc("organization_secrets_integrity_problems");
        if (error) throw new Error(error.message);
        const problems = (data ?? []) as UnknownRecord[];
        if (!shouldSendIntegrityAlert(problems.length, new Date(), force)) return { problems: problems.length, alerted: false };

        const recipients = await resolveAlertRecipients(supabase);
        if (!hasEmailCredentials() || recipients.length === 0) {
            console.error("cron-heartbeat-monitor: problemas de integridad en secretos pero sin credenciales SMTP o sin destinatarios", problems.length);
            return { problems: problems.length, alerted: false };
        }

        const rowsHtml = problems.map((row) => {
            const detail = cleanText(row.kind) === "orphan"
                ? `secreto huérfano <code>${cleanText(row.vault_name)}</code>`
                : `organización <code>${cleanText(row.organization_id)}</code> clave <code>${cleanText(row.secret_key)}</code> apunta a un secreto llamado <code>${cleanText(row.vault_name)}</code>`;
            return `<li>${detail}</li>`;
        }).join("");

        await sendSimpliaEmail({
            role: "operations",
            to: recipients,
            subject: `[SimpliaLeads][Infra] ${problems.length} problema(s) de integridad en secretos de organización`,
            html: renderSimpliaEmail({
                templateId: "INFRA-SECRETS-INTEGRITY",
                audience: "internal",
                senderRole: "operations",
                brandMode: "internal",
                preheader: "Hay secretos de Vault que no coinciden con su organización.",
                eyebrow: "INFRAESTRUCTURA · INTEGRIDAD DE SECRETOS",
                title: "Secretos de organización desalineados",
                paragraphsHtml: [
                    "Estos secretos no coinciden con su organización. Un nombre ocupado puede bloquear el próximo guardado de una clave o token de ese negocio.",
                    `<ul>${rowsHtml}</ul>`,
                    "Qué hacer: ver el runbook <code>docs/operacion/MIGRACION_N8N_RAILWAY_A_PADRE_2026-10-05.md</code> (§4.bis). Los huérfanos se pueden borrar después de confirmar que nada los referencia; los desajustes se corrigen renombrando el secreto.",
                ],
            }),
        });
        return { problems: problems.length, alerted: true };
    } catch (integrityError) {
        console.error("cron-heartbeat-monitor: no se pudo revisar la integridad de los secretos", errorMessage(integrityError));
        return { problems: -1, alerted: false };
    }
};

const HEALTH_FINDING_LABEL: Record<string, string> = {
    handoff_no_recipient: "Sin destinatario para el aviso",
    reopened_then_handoff: "Retomada y vuelta a derivar",
    repeated_question: "Pregunta repetida",
    confirmed_without_booking: "Confirmada sin reserva guardada",
    question_dropoff: "Pregunta donde la mayoría no sigue",
};

// Lo que degrada una conversación sin levantar ningún error (docs/qa/CONTRATO_CONVERSACIONAL.md).
// Una vez al día y solo si hay hallazgos. Un fallo aquí nunca tumba la revisión de latidos.
const checkConversationHealth = async (supabase: MonitorClient, force: boolean) => {
    try {
        const { data, error } = await supabase.rpc("conversation_health_findings");
        if (error) throw new Error(error.message);
        const findings = (data ?? []) as UnknownRecord[];
        if (!shouldSendIntegrityAlert(findings.length, new Date(), force)) return { findings: findings.length, alerted: false };

        const recipients = await resolveAlertRecipients(supabase);
        if (!hasEmailCredentials() || recipients.length === 0) {
            console.error("cron-heartbeat-monitor: hallazgos de conversación pero sin credenciales SMTP o sin destinatarios", findings.length);
            return { findings: findings.length, alerted: false };
        }

        const rowsHtml = findings.map((row) => {
            const label = HEALTH_FINDING_LABEL[cleanText(row.kind)] ?? cleanText(row.kind);
            return `<li><strong>${label}</strong> — ${cleanText(row.organization_name)}, conversación <code>${cleanText(row.conversation_id)}</code>: ${cleanText(row.detail)}</li>`;
        }).join("");

        await sendSimpliaEmail({
            role: "operations",
            to: recipients,
            subject: `[SimpliaLeads][Bot] ${findings.length} conversación(es) a revisar`,
            html: renderSimpliaEmail({
                templateId: "BOT-CONVERSATION-HEALTH",
                audience: "internal",
                senderRole: "operations",
                brandMode: "internal",
                preheader: "Conversaciones de las últimas 24 horas que no siguieron el flujo esperado.",
                eyebrow: "ASISTENTE · SALUD DE LAS CONVERSACIONES",
                title: "Conversaciones a revisar",
                paragraphsHtml: [
                    "Ninguna de estas conversaciones dio un error: por eso no aparecen en los avisos técnicos.",
                    `<ul>${rowsHtml}</ul>`,
                    "Qué hacer: leer la conversación y, si es un fallo del asistente, agregarla como prueba fija en <code>tests/conversation/goldens.test.mjs</code> antes de corregirlo (<code>docs/qa/CONTRATO_CONVERSACIONAL.md</code>).",
                ],
            }),
        });
        return { findings: findings.length, alerted: true };
    } catch (healthError) {
        console.error("cron-heartbeat-monitor: no se pudo revisar la salud de las conversaciones", errorMessage(healthError));
        return { findings: -1, alerted: false };
    }
};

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
        const serviceRoleKey = supabaseServiceKey();
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");
        if (!(await verifyServiceCaller(req)).trusted) {
            return new Response(JSON.stringify({ ok: false, error: "No autorizado." }), {
                status: 401,
                headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
        }

        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const body = (await req.json().catch(() => ({}))) as UnknownRecord;
        const forceCapacityCheck = body?.forceCapacityCheck === true;
        const forceIntegrityCheck = body?.forceIntegrityCheck === true;
        const forceConversationHealthCheck = body?.forceConversationHealthCheck === true;

        const { data: rows, error: checkError } = await supabase.rpc("check_cron_heartbeats", {});
        if (checkError) throw new Error(checkError.message);

        const toAlert = ((rows ?? []) as UnknownRecord[]).filter((row) => row.should_alert === true);

        if (toAlert.length > 0) {
            const recipients = await resolveAlertRecipients(supabase);

            if (hasEmailCredentials() && recipients.length > 0) {
                const rowsHtml = toAlert.map((row) => {
                    const minutes = Number(row.minutes_since_success ?? 0);
                    const hours = (minutes / 60).toFixed(1);
                    return `<li><strong>${cleanText(row.job_name)}</strong> — sin heartbeat exitoso hace ${hours}h`
                        + (Number(row.consecutive_failures ?? 0) > 0 ? `, ${row.consecutive_failures} fallos consecutivos` : "")
                        + (cleanText(row.last_error) ? `. Último error: <code>${cleanText(row.last_error)}</code>` : "")
                        + "</li>";
                }).join("");

                try {
                    await sendSimpliaEmail({
                        role: "operations",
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
                console.error("cron-heartbeat-monitor: jobs sin latido pero sin credenciales SMTP o sin destinatarios configurados", toAlert.map((r) => r.job_name));
            }

            for (const row of toAlert) {
                await supabase.rpc("mark_cron_heartbeat_alerted", { p_job_name: cleanText(row.job_name) });
            }
        }

        const capacity = await checkDatabaseCapacity(supabase, forceCapacityCheck);
        const integrity = await checkOrganizationSecretsIntegrity(supabase, forceIntegrityCheck);
        const conversations = await checkConversationHealth(supabase, forceConversationHealthCheck);

        await pingHealthchecks("");
        return new Response(JSON.stringify({ ok: true, checked: (rows ?? []).length, alerted: toAlert.length, capacity, integrity, conversations }), {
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
