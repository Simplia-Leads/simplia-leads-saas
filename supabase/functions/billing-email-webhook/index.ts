// SES delivery-event webhook for billing (SL-PMO-007), via Amazon SNS.
//
// Deploy with --no-verify-jwt: authentication is the SNS message signature
// over the raw body (see _shared/aws-sns.ts), never a Supabase session.
//
// Inbound payment-proof-by-email-reply handling (Resend's `email.received`
// webhook + its receiving API, which used to live in this file as
// `handleInbound`) was removed in the Resend→SES migration (2026-10):
// `notificaciones.simpliaconsulting.com` never had an MX record, so that
// path never actually received anything in production — verified against
// live DNS before removing it. The business still uploads proofs through
// the authenticated portal, which this change doesn't touch. Building real
// SES inbound receiving (a different AWS region, S3 + SNS) is deferred —
// see docs/email/MIGRACION_RESEND_A_SES.md.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { parseSesEventMessage, verifySnsEnvelope, type SesEventMessage } from "../_shared/aws-sns.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";

type UnknownRecord = Record<string, unknown>;
type SupabaseClient = ReturnType<typeof createClient<Database>>;
type BillingDeliveryUpdate = Database["public"]["Tables"]["billing_notification_deliveries"]["Update"];

const json = (payload: UnknownRecord, status = 200) =>
    new Response(JSON.stringify(payload), {
        status,
        headers: { "Content-Type": "application/json" },
    });
const cleanText = (value: unknown) => String(value ?? "").trim();
const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);

/**
 * Updates `billing_notification_deliveries` from one SES event notification.
 * Looks the row up by `resend_email_id` — legacy column name, kept on
 * purpose (renaming a column is a migration for no functional gain); it now
 * stores the SES Message ID returned by `sendSimpliaEmail`
 * (_shared/ses-email.ts), which is exactly the id SES/SNS events key on.
 */
const handleDeliveryEvent = async (
    supabase: SupabaseClient,
    providerEventId: string,
    event: SesEventMessage,
) => {
    const emailId = cleanText(event.mail?.messageId);
    if (!emailId) return { ignored: "missing_message_id" };
    const { data: delivery } = await supabase
        .from("billing_notification_deliveries")
        .select("*")
        .eq("resend_email_id", emailId)
        .maybeSingle();
    if (!delivery) return { ignored: "not_billing_email" };
    const typed = delivery;
    const now = new Date().toISOString();
    const patch: BillingDeliveryUpdate = { provider_event_id: providerEventId };

    if (event.eventType === "Send") Object.assign(patch, { status: "sent", sent_at: typed.sent_at || now });
    if (event.eventType === "Delivery") Object.assign(patch, { status: "delivered", delivered_at: now });
    if (event.eventType === "Bounce") {
        Object.assign(patch, {
            status: "bounced",
            bounced_at: now,
            last_error: `Rebote reportado por SES (${cleanText(event.bounce?.bounceType)}/${cleanText(event.bounce?.bounceSubType)}).`,
        });
    }
    if (event.eventType === "Complaint") Object.assign(patch, { status: "complained", complained_at: now, last_error: "Queja de spam reportada por SES." });
    if (event.eventType === "Reject") Object.assign(patch, { status: "failed", next_attempt_at: null, last_error: "SES rechazó el envío antes de entregarlo." });
    if (event.eventType === "DeliveryDelay") Object.assign(patch, { last_error: "Entrega demorada reportada por SES." });

    await supabase.from("billing_notification_deliveries").update(patch).eq("id", cleanText(typed.id));

    if (event.eventType === "Bounce") {
        const fallback = cleanText(typed.fallback_email).toLowerCase();
        const original = cleanText(typed.recipient_email).toLowerCase();
        if (fallback && fallback !== original) {
            await supabase.from("billing_notification_deliveries").insert({
                organization_id: typed.organization_id,
                billing_period_id: typed.billing_period_id || null,
                // La segunda cuota también rebota. Sin su cobro, send-billing-reminders trataba el respaldo como aviso
                // de renovación y lo suprimía (`renewal_changed`): el correo de respaldo nunca salía (Codex, PR #167).
                one_time_charge_id: cleanText((typed as UnknownRecord).one_time_charge_id) || null,
                cycle_due_at: typed.cycle_due_at,
                event_code: `${cleanText(typed.event_code)}_fallback`,
                template_code: typed.template_code,
                template_version: typed.template_version,
                recipient_email: fallback,
                fallback_email: null,
                recipient_source: "fallback",
                payment_rail: typed.payment_rail,
                scheduled_for: now,
                idempotency_key: `${cleanText(typed.idempotency_key)}/fallback`,
                payload: { ...((typed.payload as UnknownRecord | undefined) ?? {}), fallback_for_delivery_id: typed.id },
            } as never).select("id").maybeSingle();
        } else if (cleanText(typed.billing_period_id)) {
            await supabase.from("billing_collection_cases").upsert({
                organization_id: typed.organization_id,
                billing_period_id: cleanText(typed.billing_period_id),
                stage: "delivery_failed",
                priority: "urgent",
                metadata: { delivery_id: typed.id, resend_email_id: emailId, event_type: event.eventType },
            }, { onConflict: "billing_period_id,stage", ignoreDuplicates: true });
        }
    }
    return { updated: typed.id };
};

serve(async (req) => {
    if (req.method !== "POST") return json({ ok: false, error: "Método no permitido." }, 405);
    const rawBody = await req.text();
    try {
        const envelope = await verifySnsEnvelope(rawBody);

        // SNS requires visiting SubscribeURL once when a subscription is
        // created — without this, SNS never starts delivering real
        // notifications to this endpoint.
        if (envelope.Type === "SubscriptionConfirmation") {
            if (envelope.SubscribeURL) await fetch(envelope.SubscribeURL, { signal: AbortSignal.timeout(10_000) });
            return json({ ok: true, subscriptionConfirmed: true });
        }
        if (envelope.Type !== "Notification") return json({ ok: true, ignored: true });

        const supabaseUrl = cleanText(Deno.env.get("SUPABASE_URL"));
        const serviceRoleKey = supabaseServiceKey();
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");
        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

        const sesEvent = parseSesEventMessage(envelope.Message);
        const result = await handleDeliveryEvent(supabase, envelope.MessageId, sesEvent);
        return json({ ok: true, eventType: sesEvent.eventType, result });
    } catch (error) {
        return json({ ok: false, error: errorMessage(error) }, 400);
    }
});
