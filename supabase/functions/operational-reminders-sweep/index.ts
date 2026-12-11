// Cron horario que cierra el gap documentado en
// docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md §7: dos flujos disparan UN
// solo correo interno cuando el NEGOCIO hace su parte, pero nada vuelve a
// avisar si SIMPLIA nunca actúa —
//   1) request_activation (organization-integrations-api) marca
//      organization_trials.status = 'activation_pending' y envía
//      ACT-INTERNAL-READY una vez. Se resuelve cuando admin_save_chatwoot_
//      credentials crea la fila en organization_chatwoot_accounts y el
//      status pasa a 'trial_active'.
//   2) submit_payment_for_review (payments-onboarding-api) marca
//      payment_intents.status = 'pending_review' y envía
//      PAY-INITIAL-INTERNAL-REVIEW/PAY-RECURRING-INTERNAL-REVIEW una vez.
//      Se resuelve cuando admin_approve_payment/admin_reject_payment
//      (vía el motor maker/checker) cambia el status a 'approved'/'rejected'.
//
// No hay tabla de "casos" para ninguno de los dos (a diferencia de
// billing_collection_cases): el estado de "ya se recordó" vive en el mismo
// metadata jsonb de cada fila (organization_trials.metadata /
// payment_intents.metadata), mismo principio que sendLifecycleReminders()
// en cleanup-expired-trials/index.ts. payment_intents no tiene una columna
// "entró a pending_review en...", así que updated_at es el ancla — el
// trigger de la tabla lo fija exactamente en esa transición y no vuelve a
// tocarlo hasta approved/rejected.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database, Json } from "../_shared/database.types.ts";
import { hasEmailCredentials, renderSimpliaEmail, sendSimpliaEmail } from "../_shared/ses-email.ts";
import { recordCronHeartbeat } from "../_shared/cron-heartbeat.ts";
import { resolveAdminNotificationEmails } from "../_shared/admin-notification-email.ts";
import { resolveAppBaseUrl } from "../_shared/environment.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";
import { verifyServiceCaller } from "../_shared/service-caller.ts";

type UnknownRecord = Record<string, unknown>;
type SupabaseClient = ReturnType<typeof createClient<Database>>;

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const cleanText = (value: unknown): string => String(value ?? "").trim();
const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));
const toJson = (value: unknown) => value as Json;

interface ReminderConfig {
    activation_pending_initial_hours: number;
    activation_pending_repeat_hours: number;
    payment_review_initial_hours: number;
    payment_review_repeat_hours: number;
}

const DEFAULT_CONFIG: ReminderConfig = {
    activation_pending_initial_hours: 24,
    activation_pending_repeat_hours: 24,
    payment_review_initial_hours: 48,
    payment_review_repeat_hours: 24,
};

const hoursSince = (isoDate: string, now: Date) => (now.getTime() - new Date(isoDate).getTime()) / 3_600_000;

// undefined lastSentAt -> compara contra el ancla original (cuándo entró al
// estado atascado); con un recordatorio previo, compara contra ESE en vez
// de repetir el reloj desde el inicio.
const isReminderDue = (anchorAt: string | null, lastSentAt: string | null, initialHours: number, repeatHours: number, now: Date): boolean => {
    if (!anchorAt) return false;
    if (!lastSentAt) return hoursSince(anchorAt, now) >= initialHours;
    return hoursSince(lastSentAt, now) >= repeatHours;
};

interface SweepResultEntry {
    id: string;
    status: "reminded" | "error";
    elapsedHours?: number;
    reminderCount?: number;
    error?: string;
}

async function sweepStuckActivations(
    supabase: SupabaseClient,
    recipients: string[],
    canSendEmail: boolean,
    appBaseUrl: string,
    config: ReminderConfig,
    now: Date,
): Promise<SweepResultEntry[]> {
    const { data: rows, error } = await supabase
        .from("organization_trials")
        .select("organization_id, activation_requested_at, metadata, organizations(name)")
        .eq("status", "activation_pending")
        .not("activation_requested_at", "is", null);
    if (error) throw new Error(error.message);

    const results: SweepResultEntry[] = [];
    for (const row of (rows ?? []) as UnknownRecord[]) {
        const organizationId = cleanText(row.organization_id);
        const activationRequestedAt = cleanText(row.activation_requested_at);
        const metadata = (row.metadata as UnknownRecord) ?? {};
        const reminder = (metadata.operational_reminder as UnknownRecord) ?? {};
        const lastSentAt = cleanText(reminder.lastSentAt) || null;

        if (!isReminderDue(activationRequestedAt, lastSentAt, config.activation_pending_initial_hours, config.activation_pending_repeat_hours, now)) {
            continue;
        }

        const orgName = cleanText((row.organizations as UnknownRecord | null)?.name) || "Negocio sin nombre";
        const elapsedHours = Math.round(hoursSince(activationRequestedAt, now));
        const reminderCount = Number(reminder.count ?? 0) + 1;

        try {
            if (canSendEmail && recipients.length) {
                await sendSimpliaEmail({
                    role: "operations",
                    to: recipients,
                    subject: `[SimpliaLeads][Activación][Recordatorio ${reminderCount}] ${orgName} lleva ${elapsedHours}h esperando`,
                    html: renderSimpliaEmail({
                        templateId: "ACT-INTERNAL-REMINDER",
                        audience: "internal",
                        preheader: `${orgName} sigue esperando la conexión de Chatwoot.`,
                        eyebrow: "ACTIVACIÓN · RECORDATORIO",
                        senderRole: "operations",
                        brandMode: "internal",
                        title: "Activación pendiente sin resolver",
                        paragraphsHtml: [
                            `<strong>${orgName}</strong> pidió su activación hace <strong>${elapsedHours} horas</strong> y todavía no tiene Chatwoot conectado.`,
                            reminderCount > 1
                                ? `Este es el recordatorio número ${reminderCount} para este negocio.`
                                : "Este es el primer recordatorio para este negocio.",
                            "El negocio ya completó todo lo que le correspondía — solo falta el paso manual de Simplia (crear la cuenta de Chatwoot y guardar sus credenciales en el portal interno).",
                        ],
                        ...(appBaseUrl ? { cta: { label: "Abrir portal de activaciones", url: `${appBaseUrl}/admin` } } : {}),
                    }),
                });
            }
            await supabase
                .from("organization_trials")
                .update({ metadata: toJson({ ...metadata, operational_reminder: { lastSentAt: now.toISOString(), count: reminderCount } }) })
                .eq("organization_id", organizationId);
            results.push({ id: organizationId, status: "reminded", elapsedHours, reminderCount });
        } catch (sendError) {
            results.push({ id: organizationId, status: "error", error: errorMessage(sendError) });
        }
    }
    return results;
}

async function sweepStuckPaymentReviews(
    supabase: SupabaseClient,
    recipients: string[],
    canSendEmail: boolean,
    appBaseUrl: string,
    config: ReminderConfig,
    now: Date,
): Promise<SweepResultEntry[]> {
    const { data: rows, error } = await supabase
        .from("payment_intents")
        .select("id, updated_at, total_amount_usd, provider, metadata, organizations(name)")
        .eq("status", "pending_review");
    if (error) throw new Error(error.message);

    const results: SweepResultEntry[] = [];
    for (const row of (rows ?? []) as UnknownRecord[]) {
        const paymentIntentId = cleanText(row.id);
        const updatedAt = cleanText(row.updated_at);
        const metadata = (row.metadata as UnknownRecord) ?? {};
        const reminder = (metadata.operational_reminder as UnknownRecord) ?? {};
        const lastSentAt = cleanText(reminder.lastSentAt) || null;

        if (!isReminderDue(updatedAt, lastSentAt, config.payment_review_initial_hours, config.payment_review_repeat_hours, now)) {
            continue;
        }

        const orgName = cleanText((row.organizations as UnknownRecord | null)?.name) || "Negocio sin nombre";
        const elapsedHours = Math.round(hoursSince(updatedAt, now));
        const reminderCount = Number(reminder.count ?? 0) + 1;
        const amount = `$${Number(row.total_amount_usd ?? 0).toFixed(2)}`;
        const providerLabel = cleanText(row.provider) === "payphone" ? "PayPhone" : "transferencia bancaria";

        try {
            if (canSendEmail && recipients.length) {
                await sendSimpliaEmail({
                    role: "billing",
                    to: recipients,
                    subject: `[SimpliaLeads][Pago][Recordatorio ${reminderCount}] ${orgName} · ${amount} lleva ${elapsedHours}h en revisión`,
                    html: renderSimpliaEmail({
                        templateId: "PAY-INTERNAL-REVIEW-REMINDER",
                        audience: "internal",
                        preheader: `El comprobante de ${orgName} sigue sin revisión.`,
                        eyebrow: "PAGOS · RECORDATORIO",
                        senderRole: "billing",
                        brandMode: "internal",
                        title: "Comprobante de pago sin revisar",
                        paragraphsHtml: [
                            `<strong>${orgName}</strong> envió un comprobante por <strong>${amount}</strong> (${providerLabel}) hace <strong>${elapsedHours} horas</strong> y sigue sin aprobarse ni rechazarse.`,
                            reminderCount > 1
                                ? `Este es el recordatorio número ${reminderCount} para este comprobante.`
                                : "Este es el primer recordatorio para este comprobante.",
                            `Payment intent: <strong>${paymentIntentId}</strong>.`,
                        ],
                        ...(appBaseUrl ? { cta: { label: "Revisar en /admin", url: `${appBaseUrl}/admin` } } : {}),
                    }),
                });
            }
            await supabase
                .from("payment_intents")
                .update({ metadata: toJson({ ...metadata, operational_reminder: { lastSentAt: now.toISOString(), count: reminderCount } }) })
                .eq("id", paymentIntentId);
            results.push({ id: paymentIntentId, status: "reminded", elapsedHours, reminderCount });
        } catch (sendError) {
            results.push({ id: paymentIntentId, status: "error", error: errorMessage(sendError) });
        }
    }
    return results;
}

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    // Solo el cron, con la llave de servicio. Hasta 2026-12-11 no se comprobaba nada aquí: el portón
    // verify_jwt dejaba pasar cualquier JWT, también la llave pública del navegador.
    if (!(await verifyServiceCaller(req)).trusted) {
        return new Response(JSON.stringify({ ok: false, error: "No autorizado." }), {
            status: 401,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
    }

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = supabaseServiceKey();
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");

        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const now = new Date();

        const { data: settingRow } = await supabase
            .from("billing_settings")
            .select("value")
            .eq("key", "operational_reminders")
            .maybeSingle();
        const configured = ((settingRow as UnknownRecord | null)?.value as UnknownRecord | undefined) ?? {};
        const config: ReminderConfig = {
            activation_pending_initial_hours: Number(configured.activation_pending_initial_hours) || DEFAULT_CONFIG.activation_pending_initial_hours,
            activation_pending_repeat_hours: Number(configured.activation_pending_repeat_hours) || DEFAULT_CONFIG.activation_pending_repeat_hours,
            payment_review_initial_hours: Number(configured.payment_review_initial_hours) || DEFAULT_CONFIG.payment_review_initial_hours,
            payment_review_repeat_hours: Number(configured.payment_review_repeat_hours) || DEFAULT_CONFIG.payment_review_repeat_hours,
        };

        const recipients = await resolveAdminNotificationEmails(supabase);
        const canSendEmail = hasEmailCredentials();
        const appBaseUrl = resolveAppBaseUrl();

        const [activationResults, paymentResults] = await Promise.all([
            sweepStuckActivations(supabase, recipients, canSendEmail, appBaseUrl, config, now),
            sweepStuckPaymentReviews(supabase, recipients, canSendEmail, appBaseUrl, config, now),
        ]);

        const allResults = [...activationResults, ...paymentResults];
        const heartbeatSuccess = allResults.every((entry) => entry.status !== "error");
        await recordCronHeartbeat(
            supabase,
            "operational-reminders-sweep",
            60,
            heartbeatSuccess,
            heartbeatSuccess ? null : "algún recordatorio falló al enviarse",
            {
                activationsReminded: activationResults.filter((entry) => entry.status === "reminded").length,
                paymentsReminded: paymentResults.filter((entry) => entry.status === "reminded").length,
                errors: allResults.filter((entry) => entry.status === "error").length,
            },
        );

        return new Response(JSON.stringify({ ok: true, activations: activationResults, payments: paymentResults }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
    } catch (error) {
        try {
            const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
            const serviceRoleKey = supabaseServiceKey();
            if (supabaseUrl && serviceRoleKey) {
                await recordCronHeartbeat(
                    createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } }),
                    "operational-reminders-sweep",
                    60,
                    false,
                    errorMessage(error),
                );
            }
        } catch { /* el heartbeat de fallo nunca debe tapar el error real */ }
        return new Response(JSON.stringify({ ok: false, error: errorMessage(error) }), {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
    }
});
