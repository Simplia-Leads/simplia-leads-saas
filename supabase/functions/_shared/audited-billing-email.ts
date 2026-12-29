import type { Database } from "./database.types.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { hasEmailCredentials, sendSimpliaEmail } from "./ses-email.ts";
import { resolveBillingReplyDomain } from "./environment.ts";

type UnknownRecord = Record<string, unknown>;
type SupabaseClient = ReturnType<typeof createClient<Database>>;

const encoder = new TextEncoder();
const cleanText = (value: unknown) => String(value ?? "").trim();
const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);
const bytesToBase64Url = (bytes: Uint8Array) => {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
};
const sha256Hex = async (value: string) =>
    Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
const replyToken = async (deliveryId: string) => {
    const secret = cleanText(Deno.env.get("BILLING_REPLY_TOKEN_SECRET"));
    if (!secret) return null;
    const key = await crypto.subtle.importKey(
        "raw",
        encoder.encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
    );
    const signature = bytesToBase64Url(new Uint8Array(
        await crypto.subtle.sign("HMAC", key, encoder.encode(deliveryId)),
    ));
    return `${deliveryId}.${signature}`;
};

/**
 * Envía un correo de estado COB-09…13 y lo registra en el mismo outbox/auditoría
 * que la cadencia. Si Resend falla, la fila queda reintentable por el dispatcher;
 * su HTML renderizado se persiste para que el retry no cambie la plantilla.
 */
export const sendAuditedBillingEmail = async (params: {
    supabase: SupabaseClient;
    organizationId: string;
    /** Mensualidad a la que pertenece el aviso; un cobro único (segunda cuota) usa `oneTimeChargeId`. */
    billingPeriodId?: string;
    oneTimeChargeId?: string;
    cycleDueAt: string;
    eventCode: string;
    templateCode: string;
    recipientEmail: string;
    fallbackEmail?: string;
    recipientSource?: "billing_profile" | "company_owner" | "fallback";
    subject: string;
    html: string;
    idempotencyKey: string;
    payload?: UnknownRecord;
}) => {
    const recipient = cleanText(params.recipientEmail).toLowerCase();
    if (!recipient) return null;
    const now = new Date().toISOString();
    const { data: featureRow } = await params.supabase
        .from("billing_settings")
        .select("value")
        .eq("key", "billing_collection_features")
        .maybeSingle();
    const features = ((featureRow as UnknownRecord | null)?.value as UnknownRecord | undefined) ?? {};
    // Los correos transaccionales (comprobante recibido, pedir información,
    // rechazo y confirmación) no son la cadencia automática de cobranza. El
    // rollout de recordatorios/suspensión puede seguir en dry-run sin silenciar
    // una acción explícita que el cliente o un administrador acaba de ejecutar.
    // El fallback conserva el comportamiento de instalaciones que todavía no
    // tienen el switch separado.
    const notificationsEnabled = features.transactional_notifications_enabled === true
        || (features.notifications_enabled === true && features.dry_run !== true);
    const row = {
        organization_id: params.organizationId,
        billing_period_id: params.billingPeriodId ?? null,
        one_time_charge_id: params.oneTimeChargeId ?? null,
        cycle_due_at: params.cycleDueAt,
        event_code: params.eventCode,
        template_code: params.templateCode,
        template_version: 1,
        recipient_email: recipient,
        fallback_email: cleanText(params.fallbackEmail).toLowerCase() || null,
        recipient_source: params.recipientSource ?? "billing_profile",
        scheduled_for: now,
        status: notificationsEnabled ? "processing" : "suppressed",
        locked_at: notificationsEnabled ? now : null,
        attempt_count: notificationsEnabled ? 1 : 0,
        idempotency_key: params.idempotencyKey,
        subject: params.subject,
        payload: {
            ...(params.payload ?? {}),
            delivery_kind: "transactional",
            rendered_subject: params.subject,
            rendered_html: params.html,
        },
    };
    const { data: insertedDelivery, error: insertError } = await params.supabase
        .from("billing_notification_deliveries")
        .insert(row as never)
        .select("*")
        .maybeSingle();
    let delivery = insertedDelivery;
    if (insertError?.code === "23505") {
        const existing = await params.supabase
            .from("billing_notification_deliveries")
            .select("*")
            .eq("idempotency_key", params.idempotencyKey)
            .maybeSingle();
        if (existing.error) throw new Error(existing.error.message);
        delivery = existing.data;
        if (!delivery) {
            const byEvent = await params.supabase
                .from("billing_notification_deliveries")
                .select("*")
                .eq("organization_id", params.organizationId)
                .eq("cycle_due_at", params.cycleDueAt)
                .eq("event_code", params.eventCode)
                .eq("recipient_email", recipient)
                .maybeSingle();
            if (byEvent.error) throw new Error(byEvent.error.message);
            delivery = byEvent.data;
        }
        // Una fila suprimida por el antiguo switch global se puede reanudar al
        // pedir un reenvío una vez habilitado el canal transaccional. Enviados y
        // entregados siguen siendo terminales e idempotentes.
        if (["processing", "sent", "delivered"].includes(cleanText(delivery?.status))) return delivery;
        if (delivery) {
            const resumed = await params.supabase
                .from("billing_notification_deliveries")
                .update({
                    status: "processing",
                    locked_at: now,
                    next_attempt_at: null,
                    attempt_count: Number(delivery.attempt_count ?? 0) + 1,
                    last_error: null,
                })
                .eq("id", delivery.id)
                .select("*")
                .single();
            if (resumed.error) throw new Error(resumed.error.message);
            delivery = resumed.data;
        }
    } else if (insertError) {
        throw new Error(insertError.message);
    }
    if (!delivery) throw new Error("No se pudo crear la auditoría del correo de cobranza.");
    if (!notificationsEnabled) return delivery;

    if (!hasEmailCredentials()) throw new Error("Missing SMTP_USERNAME/SMTP_PASSWORD.");
    try {
        const token = await replyToken(cleanText(delivery.id));
        const replyDomain = resolveBillingReplyDomain();
        if (token) {
            await params.supabase.from("billing_notification_deliveries").update({
                reply_token_hash: await sha256Hex(token),
                reply_token_expires_at: new Date(Date.now() + 60 * 86_400_000).toISOString(),
            }).eq("id", delivery.id);
        }
        const result = await sendSimpliaEmail({
            role: "billing",
            to: [recipient],
            replyTo: token ? `pago+${token}@${replyDomain}` : "facturacion@simplialeads.com",
            subject: params.subject,
            html: params.html,
        });
        const { data: updated } = await params.supabase
            .from("billing_notification_deliveries")
            .update({
                status: "sent",
                resend_email_id: result.id,
                sent_at: new Date().toISOString(),
                locked_at: null,
                next_attempt_at: null,
                last_error: null,
            })
            .eq("id", delivery.id)
            .select("*")
            .single();
        return updated ?? delivery;
    } catch (error) {
        await params.supabase.from("billing_notification_deliveries").update({
            status: "failed",
            locked_at: null,
            next_attempt_at: new Date(Date.now() + 5 * 60_000).toISOString(),
            last_error: errorMessage(error).slice(0, 2000),
        }).eq("id", delivery.id);
        throw error;
    }
};
