// Dispatcher durable de cobranzas recurrentes (SL-PMO-007).
//
// El cron diario conserva el slug histórico `send-billing-reminders`, pero la función ahora:
//   1) solicita a Postgres encolar la etapa correspondiente de la política v2;
//   2) reclama el outbox de forma atómica (FOR UPDATE SKIP LOCKED);
//   3) envía por Amazon SES con Reply-To firmado;
//   4) registra resultado/reintento sin usar reminders_sent.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database, Json } from "../_shared/database.types.ts";
import { renderBillingDunningEmail, renderOneTimeChargeEmail, renderUsageAlertEmail } from "../_shared/billing-emails.ts";
import { monthlyPaymentPolicyFrom } from "../_shared/monthly-payment-schedule.ts";
import { hasEmailCredentials, renderSimpliaEmail, sendSimpliaEmail } from "../_shared/ses-email.ts";
import { recordCronHeartbeat } from "../_shared/cron-heartbeat.ts";
import { resolveAppBaseUrl, resolveBillingReplyDomain } from "../_shared/environment.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";
import { verifyServiceCaller } from "../_shared/service-caller.ts";

type UnknownRecord = Record<string, unknown>;
type SupabaseClient = ReturnType<typeof createClient<Database>>;

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const encoder = new TextEncoder();
// Columnas jsonb: el contenido es JSON válido por construcción, pero viene
// de UnknownRecord y el compilador no puede demostrarlo. Un único punto de
// conversión explícito es preferible a sembrar casts en cada insert.
const toJson = (value: unknown) => value as Json;

const cleanText = (value: unknown) => String(value ?? "").trim();
const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);
const asNumber = (value: unknown) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
};
const money = (value: unknown) =>
    new Intl.NumberFormat("es-EC", {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: 2,
    }).format(asNumber(value));

const bytesToBase64Url = (bytes: Uint8Array) => {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
};

const hmacSignature = async (value: string, secret: string) => {
    const key = await crypto.subtle.importKey(
        "raw",
        encoder.encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
    );
    return bytesToBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value))));
};

const sha256Hex = async (value: string) =>
    Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");

const createReplyToken = async (deliveryId: string, secret: string) =>
    `${deliveryId}.${await hmacSignature(deliveryId, secret)}`;

const shouldSuppress = async (supabase: SupabaseClient, delivery: UnknownRecord) => {
    const periodId = cleanText(delivery.billing_period_id);
    const chargeId = cleanText(delivery.one_time_charge_id);
    if (!periodId && chargeId) {
        // Cobro único (segunda cuota del onboarding): los avisos transaccionales (recibido, aprobado, rechazado)
        // se mandan siempre; el recordatorio de mora solo mientras el cobro siga pendiente y sin pausa.
        const payload = (delivery.payload as UnknownRecord | undefined) ?? {};
        if (payload.delivery_kind === "transactional") return "";
        const { data: charge } = await supabase
            .from("organization_one_time_charges" as never)
            .select("status, dunning_paused_until")
            .eq("id", chargeId)
            .maybeSingle();
        const row = charge as UnknownRecord | null;
        if (cleanText(row?.status) !== "pending") return "charge_settled";
        const pausedUntil = cleanText(row?.dunning_paused_until);
        if (pausedUntil && new Date(pausedUntil).getTime() > Date.now()) return "charge_paused";
        return "";
    }
    if (periodId) {
        const [{ data: period }, { data: hasHold }] = await Promise.all([
            supabase
                .from("organization_billing_periods")
                .select("payment_status")
                .eq("id", periodId)
                .maybeSingle(),
            supabase.rpc("billing_has_active_hold", { p_billing_period_id: periodId }),
        ]);
        if (cleanText((period as UnknownRecord | null)?.payment_status) !== "pending") return "period_settled";
        if (hasHold === true) return "dunning_hold";
    } else {
        const { data: subscription } = await supabase
            .from("organization_subscriptions")
            .select("status, next_renewal_at")
            .eq("organization_id", cleanText(delivery.organization_id))
            .maybeSingle();
        if (cleanText((subscription as UnknownRecord | null)?.status) !== "active") return "subscription_not_active";
        const expectedCycle = new Date(cleanText(delivery.cycle_due_at)).getTime();
        const actualCycle = new Date(cleanText((subscription as UnknownRecord | null)?.next_renewal_at)).getTime();
        if (!Number.isFinite(actualCycle) || actualCycle !== expectedCycle) return "renewal_changed";
    }
    return "";
};

const markSuppressed = async (supabase: SupabaseClient, deliveryId: string, reason: string) => {
    await supabase
        .from("billing_notification_deliveries")
        .update({
            status: "suppressed",
            locked_at: null,
            last_error: `Suprimido: ${reason}`,
        })
        .eq("id", deliveryId);
};

const markFailed = async (supabase: SupabaseClient, delivery: UnknownRecord, message: string) => {
    const attemptCount = Number(delivery.attempt_count ?? 1);
    const exhausted = attemptCount >= 5;
    const retryMinutes = Math.min(360, 5 * (2 ** Math.max(0, attemptCount - 1)));
    const nextAttempt = new Date(Date.now() + retryMinutes * 60_000).toISOString();
    await supabase
        .from("billing_notification_deliveries")
        .update({
            status: "failed",
            locked_at: null,
            next_attempt_at: exhausted ? null : nextAttempt,
            last_error: message.slice(0, 2000),
        })
        .eq("id", cleanText(delivery.id));

    if (exhausted && cleanText(delivery.billing_period_id)) {
        await supabase.from("billing_collection_cases").upsert({
            organization_id: cleanText(delivery.organization_id),
            billing_period_id: cleanText(delivery.billing_period_id),
            stage: "delivery_failed",
            priority: "urgent",
            metadata: toJson({
                notification_delivery_id: delivery.id,
                event_code: delivery.event_code,
                last_error: message.slice(0, 1000),
            }),
        }, { onConflict: "billing_period_id,stage", ignoreDuplicates: true });
    }
};

const resolveAdminNotificationEmails = async (supabase: SupabaseClient) => {
    const { data, error } = await supabase
        .from("billing_settings")
        .select("value")
        .eq("key", "admin_notification_email")
        .maybeSingle();
    if (error) throw new Error(error.message);
    const setting = ((data as UnknownRecord | null)?.value as UnknownRecord | undefined) ?? {};
    const configured = [
        cleanText(setting.email),
        ...(Array.isArray(setting.emails) ? setting.emails.map(cleanText) : []),
    ]
        .map((email) => email.toLowerCase())
        .filter(Boolean);
    return Array.from(new Set(configured));
};

const sendInternalCollectionCaseAlerts = async (
    supabase: SupabaseClient,
    appBaseUrl: string,
) => {
    const recipients = await resolveAdminNotificationEmails(supabase);
    if (!recipients.length) return [];

    const { data, error } = await supabase
        .from("billing_collection_cases")
        .select("id, organization_id, billing_period_id, stage, priority, metadata, created_at, organizations(name), organization_billing_periods(period_start,period_end,total_amount_usd,payment_status)")
        .in("stage", ["escalation_d15", "cancellation_review_d30"])
        .in("status", ["open", "in_progress"])
        .order("created_at", { ascending: false })
        .limit(50);
    if (error) throw new Error(error.message);

    const results: UnknownRecord[] = [];
    for (const item of (data ?? []) as UnknownRecord[]) {
        const metadata = ((item.metadata as UnknownRecord | undefined) ?? {});
        if (cleanText(metadata.internal_alert_sent_at)) continue;

        const organization = Array.isArray(item.organizations) ? item.organizations[0] : item.organizations;
        const period = Array.isArray(item.organization_billing_periods)
            ? item.organization_billing_periods[0]
            : item.organization_billing_periods;
        const stage = cleanText(item.stage);
        const urgent = stage === "cancellation_review_d30";
        const stageLabel = urgent ? "Revisión D+30 de posible cancelación" : "Seguimiento D+15 de cobranza";
        const businessName = cleanText((organization as UnknownRecord | undefined)?.name) || "Negocio sin nombre";
        const amount = money((period as UnknownRecord | undefined)?.total_amount_usd);
        const periodEnd = cleanText((period as UnknownRecord | undefined)?.period_end);
        const subject = urgent
            ? `[SimpliaLeads][Cobranza urgente][D+30] ${businessName} · ${amount}`
            : `[SimpliaLeads][Cobranza][D+15] ${businessName} · ${amount}`;

        try {
            await sendSimpliaEmail({
                role: "billing",
                to: recipients,
                subject,
                html: renderSimpliaEmail({
                    templateId: urgent ? "BILLING-INTERNAL-CANCELLATION-REVIEW" : "BILLING-INTERNAL-ESCALATION",
                    audience: "internal",
                    preheader: `${stageLabel}: ${businessName} tiene un período pendiente por ${amount}.`,
                    eyebrow: urgent ? "COBRANZA · REVISIÓN URGENTE" : "COBRANZA · SEGUIMIENTO INTERNO",
                    senderRole: "billing",
                    brandMode: "internal",
                    title: stageLabel,
                    paragraphsHtml: [
                        `<strong>${businessName}</strong> requiere gestión interna de cobranza.`,
                        `Monto pendiente: <strong>${amount}</strong>.`,
                        periodEnd ? `Período vencido: <strong>${new Date(periodEnd).toLocaleDateString("es-EC", { dateStyle: "long", timeZone: "America/Guayaquil" })}</strong>.` : "",
                        urgent
                            ? "Objetivo: decidir manualmente si se contacta, se pausa, se condona, se cancela o se purga el negocio. No hay eliminación automática."
                            : "Objetivo: seguimiento humano antes de que el caso llegue a revisión de cancelación.",
                    ].filter(Boolean),
                    ...(appBaseUrl ? { cta: { label: "Abrir Facturas en /admin", url: `${appBaseUrl.replace(/\/$/, "")}/admin` } } : {}),
                }),
            });

            await supabase
                .from("billing_collection_cases")
                .update({
                    metadata: toJson({
                        ...metadata,
                        internal_alert_sent_at: new Date().toISOString(),
                        internal_alert_template: urgent ? "BILLING-INTERNAL-CANCELLATION-REVIEW" : "BILLING-INTERNAL-ESCALATION",
                    }),
                })
                .eq("id", cleanText(item.id));
            results.push({ id: cleanText(item.id), stage, status: "sent" });
        } catch (alertError) {
            results.push({ id: cleanText(item.id), stage, status: "failed", error: errorMessage(alertError) });
        }
    }
    return results;
};

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    // Solo los dos cron, con la llave de servicio. Hasta 2026-12-11 no se comprobaba nada aquí: el
    // portón verify_jwt dejaba pasar cualquier JWT, también la llave pública del navegador.
    if (!(await verifyServiceCaller(req)).trusted) {
        return new Response(JSON.stringify({ ok: false, error: "No autorizado." }), {
            status: 401,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
    }
    // Dos crons distintos disparan esta misma función (billing-send-reminders,
    // diario, y usage-alerts-sweep, cada 15 min — CLAUDE.md "pg_cron jobs"),
    // distinguidos por body.onlyUsageAlerts. undefined = todavía no se resolvió
    // (el body ni se llegó a parsear); se usa como valor por defecto en el catch.
    let cronHeartbeatTarget: { jobName: string; intervalMinutes: number } | undefined;
    try {
        const supabaseUrl = cleanText(Deno.env.get("SUPABASE_URL"));
        const serviceRoleKey = supabaseServiceKey();
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");

        const body = await req.json().catch(() => ({})) as UnknownRecord;
        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const now = new Date();

        const { data: featuresRow } = await supabase
            .from("billing_settings")
            .select("value")
            .eq("key", "billing_collection_features")
            .maybeSingle();
        const features = ((featuresRow as UnknownRecord | null)?.value as UnknownRecord | undefined) ?? {};
        const dryRun = body.dryRun === true || features.dry_run === true || features.notifications_enabled !== true;

        // El barrido de alertas de consumo corre cada 15 min (usage-alerts-sweep,
        // onlyUsageAlerts=true) para no dejar pasar todo un día entre que el
        // negocio cruza 90/100% y se le avisa. El encolado de dunning es
        // idempotente y no necesita esa cadencia — se deja en su corrida diaria
        // (billing-send-reminders) para no cambiar el horario de esos correos.
        const onlyUsageAlerts = body.onlyUsageAlerts === true;
        cronHeartbeatTarget = onlyUsageAlerts
            ? { jobName: "usage-alerts-sweep", intervalMinutes: 15 }
            : { jobName: "billing-send-reminders", intervalMinutes: 1440 };
        const [{ data: enqueueResult, error: enqueueError }, { data: usageEnqueueResult, error: usageEnqueueError }] = await Promise.all([
            onlyUsageAlerts
                ? Promise.resolve({ data: { skipped: true }, error: null })
                : supabase.rpc("enqueue_billing_dunning_events", { p_now: now.toISOString(), p_dry_run: dryRun }),
            supabase.rpc("enqueue_usage_alerts", { p_now: now.toISOString(), p_dry_run: dryRun }),
        ]);
        // Recordatorios de la segunda cuota del onboarding: un fallo aquí nunca debe frenar el cobro de lo demás.
        if (!onlyUsageAlerts) {
            const { error: chargeEnqueueError } = await supabase.rpc(
                "enqueue_one_time_charge_reminders" as never,
                { p_now: now.toISOString(), p_dry_run: dryRun } as never,
            );
            if (chargeEnqueueError) console.error("send-billing-reminders one-time charge enqueue warning:", chargeEnqueueError.message);
        }
        if (enqueueError) throw new Error(enqueueError.message);
        if (usageEnqueueError) throw new Error(usageEnqueueError.message);

        if (dryRun) {
            await recordCronHeartbeat(supabase, cronHeartbeatTarget.jobName, cronHeartbeatTarget.intervalMinutes, true, null, { dryRun: true });
            return new Response(JSON.stringify({ ok: true, dryRun: true, enqueue: enqueueResult, usageEnqueue: usageEnqueueResult, sent: [] }), {
                headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
        }

        if (!hasEmailCredentials()) throw new Error("Faltan credenciales SMTP (SMTP_USERNAME/SMTP_PASSWORD).");
        const replySecret = cleanText(Deno.env.get("BILLING_REPLY_TOKEN_SECRET"));
        const replyDomain = resolveBillingReplyDomain();
        if (!replySecret) throw new Error("Missing BILLING_REPLY_TOKEN_SECRET.");
        const appBaseUrl = resolveAppBaseUrl();

        const [{ data: bankRow }, { data: deliveries, error: claimError }, { data: cobroRows }] = await Promise.all([
            supabase.from("billing_settings").select("value").eq("key", "payment_bank_account_public").maybeSingle(),
            supabase.rpc("claim_billing_notification_deliveries", {
                p_limit: Math.max(1, Math.min(Number(body.limit ?? 25), 100)),
                p_now: now.toISOString(),
            }),
            // Las fechas de los correos (avisos previos, plazo y suspensión) y si se puede pagar con tarjeta.
            supabase.from("billing_settings").select("key,value").in("key", ["recurring_dunning", "billing_collection_features"]),
        ]);
        if (claimError) throw new Error(claimError.message);
        const bank = ((bankRow as UnknownRecord | null)?.value as UnknownRecord | undefined) ?? null;
        const cobroSetting = (key: string) =>
            ((cobroRows ?? []) as UnknownRecord[]).find((row) => cleanText(row.key) === key)?.value as UnknownRecord | undefined;
        const paymentPolicy = monthlyPaymentPolicyFrom(cobroSetting("recurring_dunning"));
        const cardEnabled = cobroSetting("billing_collection_features")?.payphone_box_member_enabled === true;
        const internalCaseAlerts = onlyUsageAlerts
            ? []
            : await sendInternalCollectionCaseAlerts(supabase, appBaseUrl)
                .catch((alertError) => [{ status: "failed", error: errorMessage(alertError) }]);

        const results: UnknownRecord[] = [];
        for (const raw of (deliveries ?? []) as UnknownRecord[]) {
            const deliveryId = cleanText(raw.id);
            try {
                const suppressReason = await shouldSuppress(supabase, raw);
                if (suppressReason) {
                    await markSuppressed(supabase, deliveryId, suppressReason);
                    results.push({ id: deliveryId, status: "suppressed", reason: suppressReason });
                    continue;
                }

                const [{ data: organization }] = await Promise.all([
                    supabase
                        .from("organizations")
                        .select("name")
                        .eq("id", cleanText(raw.organization_id))
                        .maybeSingle(),
                ]);
                const payload = (raw.payload as UnknownRecord | undefined) ?? {};
                const templateCode = cleanText(raw.template_code);
                const rendered = payload.delivery_kind === "transactional"
                    ? {
                        subject: cleanText(payload.rendered_subject || raw.subject),
                        html: cleanText(payload.rendered_html),
                    }
                    : templateCode === "COB-15"
                        ? renderOneTimeChargeEmail({
                            organizationName: cleanText((organization as UnknownRecord | null)?.name),
                            totalUsd: payload.total_usd,
                            dueAt: cleanText(payload.due_at || raw.cycle_due_at),
                            overdueDays: Number(payload.overdue_days ?? 0),
                            appBaseUrl,
                        })
                    : templateCode.startsWith("CON-")
                        ? renderUsageAlertEmail({
                            templateCode,
                            organizationName: cleanText((organization as UnknownRecord | null)?.name),
                            payload,
                            appBaseUrl,
                        })
                        : renderBillingDunningEmail({
                            templateCode,
                            organizationName: cleanText((organization as UnknownRecord | null)?.name),
                            cycleDueAt: cleanText(raw.cycle_due_at),
                            payload,
                            bankAccount: bank,
                            appBaseUrl,
                            policy: paymentPolicy,
                            cardEnabled,
                        });
                if (!rendered.subject || !rendered.html) throw new Error("La entrega no contiene una plantilla renderizada válida.");

                const replyToken = await createReplyToken(deliveryId, replySecret);
                const replyTokenHash = await sha256Hex(replyToken);
                const cycleMillis = new Date(cleanText(raw.cycle_due_at)).getTime();
                const expiryBase = Math.max(Date.now(), Number.isFinite(cycleMillis) ? cycleMillis : Date.now());
                const replyTokenExpiresAt = new Date(expiryBase + 60 * 86_400_000).toISOString();
                const replyTo = `pago+${replyToken}@${replyDomain}`;

                await supabase
                    .from("billing_notification_deliveries")
                    .update({
                        reply_token_hash: replyTokenHash,
                        reply_token_expires_at: replyTokenExpiresAt,
                        subject: rendered.subject,
                    })
                    .eq("id", deliveryId);

                const response = await sendSimpliaEmail({
                    role: "billing",
                    to: [cleanText(raw.recipient_email)],
                    subject: rendered.subject,
                    html: rendered.html,
                    replyTo,
                    headers: { "X-Entity-Ref-ID": deliveryId },
                });

                await supabase
                    .from("billing_notification_deliveries")
                    .update({
                        status: "sent",
                        resend_email_id: response.id,
                        sent_at: new Date().toISOString(),
                        locked_at: null,
                        next_attempt_at: null,
                        last_error: null,
                    })
                    .eq("id", deliveryId);
                results.push({ id: deliveryId, status: "sent", emailId: response.id });
            } catch (error) {
                const message = errorMessage(error);
                await markFailed(supabase, raw, message);
                results.push({ id: deliveryId, status: "failed", error: message });
            }
        }

        const failedCount = results.filter((result) => result.status === "failed").length;
        await recordCronHeartbeat(supabase, cronHeartbeatTarget.jobName, cronHeartbeatTarget.intervalMinutes, true, null, {
            processed: results.length,
            failed: failedCount,
        });
        return new Response(JSON.stringify({ ok: true, dryRun: false, enqueue: enqueueResult, internalCaseAlerts, processed: results.length, results }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
    } catch (error) {
        try {
            const supabaseUrl = cleanText(Deno.env.get("SUPABASE_URL"));
            const serviceRoleKey = supabaseServiceKey();
            const target = cronHeartbeatTarget ?? { jobName: "billing-send-reminders", intervalMinutes: 1440 };
            if (supabaseUrl && serviceRoleKey) {
                await recordCronHeartbeat(
                    createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } }),
                    target.jobName,
                    target.intervalMinutes,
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
