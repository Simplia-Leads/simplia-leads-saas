// Webhook Resend para cobranzas (SL-PMO-007).
//
// Debe desplegarse con --no-verify-jwt: la autenticación es la firma Svix/Resend sobre
// el body crudo. Atiende entregabilidad saliente y `email.received` con comprobantes.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database, Json } from "../_shared/database.types.ts";
import { sendAuditedBillingEmail } from "../_shared/audited-billing-email.ts";
import { renderBillingTransactionalEmail } from "../_shared/billing-emails.ts";
import { splitIvaFromTotal } from "../_shared/billing-math.ts";

type UnknownRecord = Record<string, unknown>;
type SupabaseClient = ReturnType<typeof createClient<Database>>;
type BillingDeliveryUpdate = Database["public"]["Tables"]["billing_notification_deliveries"]["Update"];
type BillingInboundRow = Database["public"]["Tables"]["billing_inbound_messages"]["Row"];

const encoder = new TextEncoder();
const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "application/pdf"]);
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
const MAX_ATTACHMENTS = 5;
const RESEND_API = "https://api.resend.com";

const json = (payload: UnknownRecord, status = 200) =>
    new Response(JSON.stringify(payload), {
        status,
        headers: { "Content-Type": "application/json" },
    });
const cleanText = (value: unknown) => String(value ?? "").trim();
const lowerText = (value: unknown) => cleanText(value).toLowerCase();
const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);
const toJson = (value: unknown): Json => JSON.parse(JSON.stringify(value ?? null)) as Json;
const extractEmail = (value: unknown) => {
    const text = lowerText(value);
    const angle = text.match(/<([^<>@\s]+@[^<>@\s]+)>/);
    if (angle?.[1]) return angle[1];
    return text.match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}/i)?.[0] ?? "";
};

const bytesToBase64 = (bytes: Uint8Array) => {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
};
const bytesToBase64Url = (bytes: Uint8Array) =>
    bytesToBase64(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const decodeBase64 = (value: string) => {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
};
const sha256HexBytes = async (value: Uint8Array) => {
    const bytes = Uint8Array.from(value);
    return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes.buffer)))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
};
const sha256Hex = async (value: string) => sha256HexBytes(encoder.encode(value));
const hmacBase64Url = async (value: string, secret: string) => {
    const key = await crypto.subtle.importKey(
        "raw",
        encoder.encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
    );
    return bytesToBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value))));
};
const timingSafeEqual = (left: string, right: string) => {
    if (left.length !== right.length) return false;
    let result = 0;
    for (let index = 0; index < left.length; index += 1) {
        result |= left.charCodeAt(index) ^ right.charCodeAt(index);
    }
    return result === 0;
};

const verifySvix = async (rawBody: string, headers: Headers, secret: string) => {
    const id = cleanText(headers.get("svix-id"));
    const timestamp = cleanText(headers.get("svix-timestamp"));
    const signatures = cleanText(headers.get("svix-signature"));
    if (!id || !timestamp || !signatures) throw new Error("Faltan encabezados de firma.");
    const timestampSeconds = Number(timestamp);
    if (!Number.isFinite(timestampSeconds) || Math.abs(Date.now() / 1000 - timestampSeconds) > 300) {
        throw new Error("Webhook fuera de la ventana anti-replay.");
    }

    const encodedSecret = secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret;
    const secretBytes = decodeBase64(encodedSecret);
    const key = await crypto.subtle.importKey(
        "raw",
        secretBytes,
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
    );
    const signatureBytes = new Uint8Array(await crypto.subtle.sign(
        "HMAC",
        key,
        encoder.encode(`${id}.${timestamp}.${rawBody}`),
    ));
    const expected = bytesToBase64(signatureBytes);
    const valid = signatures
        .split(/\s+/)
        .map((entry) => entry.split(",", 2))
        .some(([version, signature]) => version === "v1" && Boolean(signature) && timingSafeEqual(signature, expected));
    if (!valid) throw new Error("Firma inválida.");
    return id;
};

const isValidMagic = (bytes: Uint8Array, contentType: string) => {
    if (contentType === "image/png") {
        return bytes.length >= 8
            && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
            && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
    }
    if (contentType === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (contentType === "application/pdf") return bytes.length >= 5
        && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
    return false;
};

const paymentReference = () => {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    return `SL${Array.from(bytes).map((byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
};

const getFeatureEnabled = async (supabase: SupabaseClient, key: string) => {
    const { data } = await supabase
        .from("billing_settings")
        .select("value")
        .eq("key", "billing_collection_features")
        .maybeSingle();
    const features = ((data as UnknownRecord | null)?.value as UnknownRecord | undefined) ?? {};
    return features[key] === true;
};

const sendTransactional = async (params: {
    supabase: SupabaseClient;
    organizationId: string;
    billingPeriodId: string;
    cycleDueAt: string;
    to: string;
    fallbackEmail?: string;
    templateCode: "COB-09" | "COB-10" | "COB-11" | "COB-12" | "COB-13";
    eventCode?: string;
    organizationName?: string;
    amountUsd?: unknown;
    visibleComment?: string;
    idempotencyKey: string;
}) => {
    if (!params.to) return;
    const rendered = renderBillingTransactionalEmail({
        templateCode: params.templateCode,
        organizationName: params.organizationName,
        amountUsd: params.amountUsd,
        visibleComment: params.visibleComment,
        appBaseUrl: cleanText(Deno.env.get("APP_BASE_URL")),
    });
    await sendAuditedBillingEmail({
        supabase: params.supabase,
        organizationId: params.organizationId,
        billingPeriodId: params.billingPeriodId,
        cycleDueAt: params.cycleDueAt,
        eventCode: params.eventCode ?? params.templateCode.toLowerCase(),
        templateCode: params.templateCode,
        recipientEmail: params.to,
        fallbackEmail: params.fallbackEmail,
        recipientSource: "fallback",
        subject: rendered.subject,
        html: rendered.html,
        idempotencyKey: params.idempotencyKey,
    });
};

const handleDeliveryEvent = async (
    supabase: SupabaseClient,
    eventType: string,
    eventId: string,
    data: UnknownRecord,
) => {
    const emailId = cleanText(data.email_id);
    if (!emailId) return { ignored: "missing_email_id" };
    const { data: delivery } = await supabase
        .from("billing_notification_deliveries")
        .select("*")
        .eq("resend_email_id", emailId)
        .maybeSingle();
    if (!delivery) return { ignored: "not_billing_email" };
    const typed = delivery;
    const now = new Date().toISOString();
    const patch: BillingDeliveryUpdate = { provider_event_id: eventId };
    const bounce = data.bounce && typeof data.bounce === "object" ? data.bounce as UnknownRecord : {};

    if (eventType === "email.sent") Object.assign(patch, { status: "sent", sent_at: typed.sent_at || now });
    if (eventType === "email.delivered") Object.assign(patch, { status: "delivered", delivered_at: now });
    if (eventType === "email.bounced") Object.assign(patch, { status: "bounced", bounced_at: now, last_error: cleanText(bounce.message || data.reason) || "Rebote reportado por Resend." });
    if (eventType === "email.complained") Object.assign(patch, { status: "complained", complained_at: now, last_error: "Queja de spam reportada por Resend." });
    if (eventType === "email.failed") Object.assign(patch, { status: "failed", next_attempt_at: null, last_error: cleanText(data.reason) || "Entrega fallida reportada por Resend." });
    if (eventType === "email.delivery_delayed") Object.assign(patch, { last_error: "Entrega demorada reportada por Resend." });

    await supabase.from("billing_notification_deliveries").update(patch).eq("id", cleanText(typed.id));

    if (eventType === "email.bounced") {
        const fallback = lowerText(typed.fallback_email);
        const original = lowerText(typed.recipient_email);
        if (fallback && fallback !== original) {
            await supabase.from("billing_notification_deliveries").insert({
                organization_id: typed.organization_id,
                billing_period_id: typed.billing_period_id || null,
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
                payload: toJson({ ...((typed.payload as UnknownRecord | undefined) ?? {}), fallback_for_delivery_id: typed.id }),
            }).select("id").maybeSingle();
        } else if (cleanText(typed.billing_period_id)) {
            await supabase.from("billing_collection_cases").upsert({
                organization_id: typed.organization_id,
                billing_period_id: cleanText(typed.billing_period_id),
                stage: "delivery_failed",
                priority: "urgent",
                metadata: { delivery_id: typed.id, resend_email_id: emailId, event_type: eventType },
            }, { onConflict: "billing_period_id,stage", ignoreDuplicates: true });
        }
    }
    return { updated: typed.id };
};

const extractReplyToken = (recipients: unknown, replyDomain: string) => {
    const list = Array.isArray(recipients) ? recipients.map(extractEmail) : [];
    const escapedDomain = replyDomain.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`^pago\\+([^@]+)@${escapedDomain}$`, "i");
    for (const recipient of list) {
        const matched = recipient.match(pattern);
        if (matched?.[1]) return { token: matched[1], recipient };
    }
    return null;
};

const findOrCreateRecurringIntent = async (
    supabase: SupabaseClient,
    period: UnknownRecord,
    organizationId: string,
) => {
    const { data: existing } = await supabase
        .from("payment_intents")
        .select("*")
        .eq("billing_period_id", cleanText(period.id))
        .in("status", ["created", "awaiting_payment", "proof_uploaded", "pending_review", "requires_information", "rejected"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
    if (existing) return existing;

    const { data: ivaRow } = await supabase
        .from("billing_settings")
        .select("value")
        .eq("key", "iva_rate")
        .maybeSingle();
    const iva = Number((((ivaRow as UnknownRecord | null)?.value as UnknownRecord | undefined) ?? {}).rate ?? 0.15);
    const total = Number(period.total_amount_usd ?? 0);
    const { subtotalUsd: subtotal, taxUsd: tax } = splitIvaFromTotal(total, iva);
    const { data: created, error } = await supabase.from("payment_intents").insert({
        billing_period_id: cleanText(period.id),
        organization_id: organizationId,
        provider: "manual_bank",
        status: "awaiting_payment",
        provider_reference: paymentReference(),
        currency: "USD",
        amount_subtotal_usd: subtotal,
        tax_usd: tax,
        total_amount_usd: total,
        due_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        metadata: { source: "resend_inbound" },
    }).select("*").single();
    if (error) throw new Error(error.message);
    return created;
};

const handleInbound = async (
    supabase: SupabaseClient,
    eventId: string,
    data: UnknownRecord,
) => {
    const emailId = cleanText(data.email_id);
    const messageId = cleanText(data.message_id) || null;
    const sender = extractEmail(data.from);
    const replyDomain = cleanText(Deno.env.get("BILLING_REPLY_DOMAIN")) || "recepcion.simpliaconsulting.com";
    const reply = extractReplyToken(data.to, replyDomain);
    const inboundEnabled = await getFeatureEnabled(supabase, "inbound_proof_enabled");

    const { data: inserted, error: insertError } = await supabase
        .from("billing_inbound_messages")
        .insert({
            provider_event_id: eventId,
            provider_email_id: emailId,
            message_id: messageId,
            sender_email: sender || null,
            recipient_email: reply?.recipient ?? null,
            subject: cleanText(data.subject) || null,
            status: inboundEnabled ? "received" : "quarantined",
            metadata: toJson({ attachment_metadata: data.attachments ?? [] }),
        })
        .select("*")
        .maybeSingle();

    let inbound: BillingInboundRow | null = inserted;
    if (insertError) {
        if (insertError.code !== "23505") throw new Error(insertError.message);
        const { data: existingFromEvent, error: existingError } = await supabase
            .from("billing_inbound_messages")
            .select("*")
            .eq("provider_event_id", eventId)
            .maybeSingle();
        let existing = existingFromEvent;
        if (existingError) throw new Error(existingError.message);
        if (!existing && messageId) {
            const byMessage = await supabase
                .from("billing_inbound_messages")
                .select("*")
                .eq("message_id", messageId)
                .maybeSingle();
            if (byMessage.error) throw new Error(byMessage.error.message);
            existing = byMessage.data;
            if (existing) return { duplicate: true, status: cleanText(existing.status), reason: "message_id" };
        }
        if (!existing) throw new Error("No se pudo recuperar el evento inbound duplicado.");
        const existingStatus = cleanText(existing.status);
        if (["processed", "duplicate", "quarantined", "no_attachment", "rejected", "processing"].includes(existingStatus)) {
            return { duplicate: true, status: existingStatus };
        }
        // Resend retries the same signed event after a non-2xx response. Rows
        // left in `received`/`error` are resumable instead of being mistaken
        // for successfully processed duplicates.
        const { data: resumed, error: resumeError } = await supabase
            .from("billing_inbound_messages")
            .update({
                status: "received",
                error_message: null,
                processed_at: null,
                metadata: toJson({ attachment_metadata: data.attachments ?? [], resumed_at: new Date().toISOString() }),
            })
            .eq("id", cleanText(existing.id))
            .select("*")
            .single();
        if (resumeError) throw new Error(resumeError.message);
        inbound = resumed;
    }
    if (!inbound) throw new Error("No se pudo registrar el correo recibido.");
    if (!inboundEnabled) return { quarantined: "feature_disabled" };

    const { data: claimed, error: claimError } = await supabase
        .from("billing_inbound_messages")
        .update({ status: "processing" })
        .eq("id", inbound.id)
        .eq("status", "received")
        .select("*")
        .maybeSingle();
    if (claimError) throw new Error(claimError.message);
    if (!claimed) return { duplicate: true, status: "processing" };
    inbound = claimed;
    const activeInbound = claimed;

    if (!reply || !emailId) {
        await supabase.from("billing_inbound_messages").update({
            status: "quarantined",
            error_message: "Dirección de respuesta no reconocida.",
            processed_at: new Date().toISOString(),
        }).eq("id", activeInbound.id);
        return { quarantined: "invalid_recipient" };
    }

    const [deliveryId, suppliedSignature, extra] = reply.token.split(".");
    const replySecret = cleanText(Deno.env.get("BILLING_REPLY_TOKEN_SECRET"));
    if (!replySecret || !deliveryId || !suppliedSignature || extra) {
        await supabase.from("billing_inbound_messages").update({ status: "quarantined", error_message: "Token de respuesta inválido." }).eq("id", activeInbound.id);
        return { quarantined: "invalid_token" };
    }
    const expectedSignature = await hmacBase64Url(deliveryId, replySecret);
    if (!timingSafeEqual(suppliedSignature, expectedSignature)) {
        await supabase.from("billing_inbound_messages").update({ status: "quarantined", error_message: "Firma de respuesta inválida." }).eq("id", activeInbound.id);
        return { quarantined: "invalid_signature" };
    }

    const tokenHash = await sha256Hex(reply.token);
    const { data: delivery } = await supabase
        .from("billing_notification_deliveries")
        .select("*")
        .eq("id", deliveryId)
        .eq("reply_token_hash", tokenHash)
        .gt("reply_token_expires_at", new Date().toISOString())
        .maybeSingle();
    if (!delivery || !cleanText((delivery as UnknownRecord).billing_period_id)) {
        await supabase.from("billing_inbound_messages").update({ status: "quarantined", error_message: "Respuesta vencida o sin período asociado." }).eq("id", activeInbound.id);
        return { quarantined: "expired_or_unmatched" };
    }
    const typedDelivery = delivery as UnknownRecord;
    const periodId = cleanText(typedDelivery.billing_period_id);
    const organizationId = cleanText(typedDelivery.organization_id);
    const { data: period } = await supabase
        .from("organization_billing_periods")
        .select("*")
        .eq("id", periodId)
        .eq("organization_id", organizationId)
        .maybeSingle();
    if (!period || cleanText((period as UnknownRecord).payment_status) !== "pending") {
        await supabase.from("billing_inbound_messages").update({ status: "rejected", error_message: "El período ya no está pendiente." }).eq("id", activeInbound.id);
        return { rejected: "period_settled" };
    }

    const [{ data: billingProfile }, { data: ownerMember }] = await Promise.all([
        supabase.from("organization_billing_profiles")
            .select("billing_email")
            .eq("organization_id", organizationId)
            .maybeSingle(),
        supabase.from("organization_members")
            .select("user_id")
            .eq("organization_id", organizationId)
            .eq("role", "company_owner")
            .eq("status", "active")
            .limit(1)
            .maybeSingle(),
    ]);
    let ownerEmail = "";
    const ownerUserId = cleanText((ownerMember as UnknownRecord | null)?.user_id);
    if (ownerUserId) {
        const { data: ownerProfile } = await supabase.from("user_profiles")
            .select("email")
            .eq("id", ownerUserId)
            .maybeSingle();
        ownerEmail = extractEmail((ownerProfile as UnknownRecord | null)?.email);
    }
    const allowedSenders = new Set([
        extractEmail(typedDelivery.recipient_email),
        extractEmail(typedDelivery.fallback_email),
        extractEmail((billingProfile as UnknownRecord | null)?.billing_email),
        ownerEmail,
    ].filter(Boolean));
    if (!sender || !allowedSenders.has(sender)) {
        await Promise.all([
            supabase.from("billing_inbound_messages").update({
                organization_id: organizationId,
                billing_period_id: periodId,
                notification_delivery_id: deliveryId,
                status: "quarantined",
                error_message: "El remitente no coincide con el correo de facturación ni el company_owner.",
                processed_at: new Date().toISOString(),
            }).eq("id", activeInbound.id),
            supabase.from("billing_collection_cases").upsert({
                organization_id: organizationId,
                billing_period_id: periodId,
                stage: "delivery_failed",
                priority: "urgent",
                metadata: { inbound_message_id: activeInbound.id, reason: "unauthorized_sender", sender },
            }, { onConflict: "billing_period_id,stage", ignoreDuplicates: true }),
        ]);
        return { quarantined: "unauthorized_sender" };
    }

    const attachments = Array.isArray(data.attachments)
        ? data.attachments.filter((item): item is UnknownRecord => Boolean(item) && typeof item === "object")
        : [];
    if (!attachments.length) {
        await supabase.from("billing_inbound_messages").update({
            organization_id: organizationId,
            billing_period_id: periodId,
            notification_delivery_id: deliveryId,
            status: "no_attachment",
            processed_at: new Date().toISOString(),
        }).eq("id", activeInbound.id);
        if (sender) {
            await sendTransactional({
                supabase,
                organizationId,
                billingPeriodId: periodId,
                cycleDueAt: cleanText((period as UnknownRecord).period_end),
                to: sender,
                templateCode: "COB-10",
                eventCode: "proof_no_attachment",
                visibleComment: "Responde nuevamente adjuntando un comprobante PNG, JPG o PDF.",
                idempotencyKey: `billing/inbound/${eventId}/no-attachment`,
            });
        }
        return { noAttachment: true };
    }
    if (attachments.length > MAX_ATTACHMENTS) throw new Error(`Se permiten máximo ${MAX_ATTACHMENTS} adjuntos.`);

    const payment = await findOrCreateRecurringIntent(supabase, period as UnknownRecord, organizationId);

    // Compensate a previous interrupted attempt of this same provider event
    // before recounting/uploading. This is scoped to the event id and never
    // touches proof rows from another web upload or inbound message.
    const { data: interruptedProofs, error: interruptedProofsError } = await supabase
        .from("payment_proofs")
        .select("id,storage_path")
        .eq("payment_intent_id", cleanText(payment.id))
        .contains("metadata", { provider_event_id: eventId });
    if (interruptedProofsError) throw new Error(interruptedProofsError.message);
    if (interruptedProofs?.length) {
        const paths = interruptedProofs.map((proof) => cleanText((proof as UnknownRecord).storage_path)).filter(Boolean);
        if (paths.length) await supabase.storage.from("payment-proofs").remove(paths);
        const proofIds = interruptedProofs.map((proof) => cleanText((proof as UnknownRecord).id)).filter(Boolean);
        if (proofIds.length) await supabase.from("payment_proofs").delete().in("id", proofIds);
    }

    const { data: existingProofs, error: proofsError } = await supabase
        .from("payment_proofs")
        .select("id,file_size_bytes")
        .eq("payment_intent_id", cleanText(payment.id));
    if (proofsError) throw new Error(proofsError.message);
    if ((existingProofs?.length ?? 0) + attachments.length > MAX_ATTACHMENTS) {
        throw new Error(`El pago admite máximo ${MAX_ATTACHMENTS} comprobantes.`);
    }

    const resendApiKey = cleanText(Deno.env.get("RESEND_API_KEY"));
    if (!resendApiKey) throw new Error("Missing RESEND_API_KEY.");
    const downloaded: Array<{ id: string; filename: string; contentType: string; bytes: Uint8Array; hash: string }> = [];
    let totalBytes = (existingProofs ?? []).reduce((sum, proof) => sum + Number((proof as UnknownRecord).file_size_bytes ?? 0), 0);

    for (const attachment of attachments) {
        const attachmentId = cleanText(attachment.id);
        const declaredType = lowerText(attachment.content_type);
        if (!attachmentId || !ALLOWED_TYPES.has(declaredType)) throw new Error("Adjunto no permitido. Usa PNG, JPG/JPEG o PDF.");

        const metadataResponse = await fetch(
            `${RESEND_API}/emails/receiving/${encodeURIComponent(emailId)}/attachments/${encodeURIComponent(attachmentId)}`,
            { headers: { Authorization: `Bearer ${resendApiKey}` } },
        );
        const metadata = await metadataResponse.json().catch(() => ({})) as UnknownRecord;
        if (!metadataResponse.ok) throw new Error(`No se pudo recuperar el adjunto ${attachmentId}.`);
        const downloadUrl = cleanText(metadata.download_url);
        const contentType = lowerText(metadata.content_type) || declaredType;
        const expectedSize = Number(metadata.size ?? 0);
        if (!downloadUrl || !ALLOWED_TYPES.has(contentType)) throw new Error("Metadatos de adjunto inválidos.");
        if (expectedSize <= 0 || expectedSize > MAX_FILE_BYTES) throw new Error("Cada adjunto debe pesar máximo 10 MB.");

        const fileResponse = await fetch(downloadUrl);
        if (!fileResponse.ok) throw new Error("No se pudo descargar un adjunto recibido.");
        const bytes = new Uint8Array(await fileResponse.arrayBuffer());
        if (!bytes.length || bytes.length > MAX_FILE_BYTES || bytes.length !== expectedSize) throw new Error("Tamaño de adjunto inválido.");
        if (!isValidMagic(bytes, contentType)) throw new Error("El contenido real del adjunto no coincide con PNG, JPG o PDF.");
        totalBytes += bytes.length;
        if (totalBytes > MAX_TOTAL_BYTES) throw new Error("Los comprobantes no pueden superar 20 MB en total.");
        downloaded.push({
            id: attachmentId,
            filename: cleanText(metadata.filename || attachment.filename) || "comprobante",
            contentType,
            bytes,
            hash: await sha256HexBytes(bytes),
        });
    }

    const contentHash = await sha256Hex([
        organizationId,
        periodId,
        ...downloaded.map((file) => file.hash).sort(),
    ].join(":"));
    const { data: duplicate } = await supabase
        .from("billing_inbound_messages")
        .select("id")
        .eq("content_hash", contentHash)
        .eq("status", "processed")
        .maybeSingle();
    if (duplicate) {
        await supabase.from("billing_inbound_messages").update({
            organization_id: organizationId,
            billing_period_id: periodId,
            notification_delivery_id: deliveryId,
            payment_intent_id: payment.id,
            content_hash: contentHash,
            status: "duplicate",
            processed_at: new Date().toISOString(),
        }).eq("id", activeInbound.id);
        return { duplicate: true };
    }

    const uploadedPaths: string[] = [];
    try {
        for (const file of downloaded) {
            const safeName = file.filename.replace(/[^\w.-]+/g, "_").slice(0, 120) || "comprobante";
            const storagePath = `recurring/${periodId}/${cleanText(payment.id)}/inbound-${eventId}-${file.id}-${safeName}`;
            const { error: uploadError } = await supabase.storage
                .from("payment-proofs")
                .upload(storagePath, file.bytes, { contentType: file.contentType, upsert: false });
            if (uploadError) throw new Error(uploadError.message);
            uploadedPaths.push(storagePath);

            const { error: proofError } = await supabase.rpc("register_payment_proof", {
                p_payment_intent_id: payment.id,
                p_checkout_intent_id: null,
                p_organization_id: organizationId,
                p_storage_path: storagePath,
                p_original_file_name: file.filename,
                p_content_type: file.contentType,
                p_file_size_bytes: file.bytes.length,
                p_amount_declared_usd: null,
                p_transfer_date: null,
                p_source_bank: null,
                p_transfer_reference: null,
                p_comment: null,
                p_status: "under_review",
                p_metadata: {
                    source: "resend_inbound",
                    provider_event_id: eventId,
                    provider_email_id: emailId,
                    provider_attachment_id: file.id,
                    sha256: file.hash,
                },
            });
            if (proofError) throw new Error(proofError.message);
        }
    } catch (error) {
        if (uploadedPaths.length) await supabase.storage.from("payment-proofs").remove(uploadedPaths);
        await supabase.from("payment_proofs")
            .delete()
            .eq("payment_intent_id", cleanText(payment.id))
            .contains("metadata", { provider_event_id: eventId });
        throw error;
    }

    await Promise.all([
        supabase.from("payment_intents").update({
            status: "pending_review",
            metadata: {
                ...((payment.metadata as UnknownRecord | undefined) ?? {}),
                source: "resend_inbound",
                inbound_event_id: eventId,
            },
        }).eq("id", cleanText(payment.id)),
        supabase.from("billing_inbound_messages").update({
            organization_id: organizationId,
            billing_period_id: periodId,
            notification_delivery_id: deliveryId,
            payment_intent_id: payment.id,
            attachment_count: downloaded.length,
            total_attachment_bytes: downloaded.reduce((sum, file) => sum + file.bytes.length, 0),
            content_hash: contentHash,
            status: "processed",
            processed_at: new Date().toISOString(),
        }).eq("id", activeInbound.id),
    ]);

    const { data: existingHold } = await supabase
        .from("billing_dunning_holds")
        .select("id")
        .eq("billing_period_id", periodId)
        .eq("hold_type", "proof_pending")
        .eq("status", "active")
        .maybeSingle();
    if (!existingHold) {
        await supabase.from("billing_dunning_holds").insert({
            organization_id: organizationId,
            billing_period_id: periodId,
            hold_type: "proof_pending",
            reason: "Comprobante recibido por correo y pendiente de revisión.",
            metadata: { payment_intent_id: payment.id, inbound_message_id: activeInbound.id },
        });
    }

    const [{ data: organization }] = await Promise.all([
        supabase.from("organizations").select("name").eq("id", organizationId).maybeSingle(),
    ]);
    const acknowledgmentTo = sender || lowerText((billingProfile as UnknownRecord | null)?.billing_email);
    if (acknowledgmentTo) {
        await sendTransactional({
            supabase,
            organizationId,
            billingPeriodId: periodId,
            cycleDueAt: cleanText((period as UnknownRecord).period_end),
            to: acknowledgmentTo,
            fallbackEmail: lowerText((billingProfile as UnknownRecord | null)?.billing_email),
            templateCode: "COB-09",
            eventCode: "proof_received",
            organizationName: cleanText((organization as UnknownRecord | null)?.name),
            amountUsd: (period as UnknownRecord).total_amount_usd,
            idempotencyKey: `billing/inbound/${eventId}/ack`,
        });
    }
    return { processed: true, paymentIntentId: payment.id, attachments: downloaded.length };
};

serve(async (req) => {
    if (req.method !== "POST") return json({ ok: false, error: "Método no permitido." }, 405);
    const rawBody = await req.text();
    try {
        const webhookSecret = cleanText(Deno.env.get("RESEND_WEBHOOK_SECRET"));
        if (!webhookSecret) throw new Error("Missing RESEND_WEBHOOK_SECRET.");
        const eventId = await verifySvix(rawBody, req.headers, webhookSecret);
        const payload = JSON.parse(rawBody) as UnknownRecord;
        const eventType = cleanText(payload.type);
        const data = (payload.data as UnknownRecord | undefined) ?? {};

        const supabaseUrl = cleanText(Deno.env.get("SUPABASE_URL"));
        const serviceRoleKey = cleanText(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");
        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

        const result = eventType === "email.received"
            ? await handleInbound(supabase, eventId, data)
            : await handleDeliveryEvent(supabase, eventType, eventId, data);
        return json({ ok: true, eventType, result });
    } catch (error) {
        try {
            const payload = JSON.parse(rawBody) as UnknownRecord;
            if (cleanText(payload.type) === "email.received") {
                const supabaseUrl = cleanText(Deno.env.get("SUPABASE_URL"));
                const serviceRoleKey = cleanText(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
                const eventId = cleanText(req.headers.get("svix-id"));
                if (supabaseUrl && serviceRoleKey && eventId) {
                    const recoveryClient = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
                    await recoveryClient.from("billing_inbound_messages").update({
                        status: "error",
                        error_message: errorMessage(error).slice(0, 2000),
                    }).eq("provider_event_id", eventId).in("status", ["received", "processing", "error"]);
                }
            }
        } catch {
            // Never hide the original validation/processing error.
        }
        return json({ ok: false, error: errorMessage(error) }, 400);
    }
});
