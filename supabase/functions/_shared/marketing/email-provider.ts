// Adaptador de proveedor de email para el módulo de Marketing (Fase E,
// PLAN_CONSTRUCCION_ADMIN_SIMPLIALEADS.md §13.12: "no acoplar todo el módulo
// a un solo proveedor"). marketing-api solo conoce esta interfaz — cambiar
// de proveedor (o tener varios) es implementar MarketingEmailProvider de
// nuevo, sin tocar la lógica de campañas/audiencias/supresión.
import { getResendEnv, sendResendEmail } from "../resend.ts";
import { encodeUtf8 } from "../encoding.ts";

export interface MarketingSendInput {
    to: string;
    fromAddress: string;
    fromDisplayName: string;
    subject: string;
    html: string;
    text?: string;
    campaignId: string;
    contactId: string;
    unsubscribeUrl: string;
}

export interface MarketingSendResult {
    providerMessageId: string;
}

export interface MarketingEmailProvider {
    send(input: MarketingSendInput): Promise<MarketingSendResult>;
}

/**
 * Todo email de marketing lleva SIEMPRE un enlace de baja real (List-Unsubscribe
 * + uno visible en el cuerpo) — no es opcional, es el mínimo legal (CAN-SPAM/
 * GDPR) y la única forma de que `mkt_suppression_entries` se llene también
 * desde bajas explícitas del propio destinatario, no solo desde rebotes.
 */
export class ResendMarketingAdapter implements MarketingEmailProvider {
    async send(input: MarketingSendInput): Promise<MarketingSendResult> {
        const resend = getResendEnv();
        if (!resend) throw new Error("RESEND_API_KEY no está configurada.");
        const htmlWithUnsubscribe = `${input.html}<hr style="border:none;border-top:1px solid #DFDDED;margin:24px 0" />` +
            `<p style="font-size:12px;color:#5F6F8C;font-family:Arial,Helvetica,sans-serif">` +
            `¿Ya no quieres recibir estos correos? <a href="${input.unsubscribeUrl}">Darte de baja</a>.</p>`;
        const result = await sendResendEmail({
            ...resend,
            from: `${input.fromDisplayName} <${input.fromAddress}>`,
            to: [input.to],
            subject: input.subject,
            html: htmlWithUnsubscribe,
            text: input.text,
            audience: "lead",
            senderRole: "marketing",
            brandMode: "customer",
            headers: { "List-Unsubscribe": `<${input.unsubscribeUrl}>` },
            tags: [
                { name: "category", value: "marketing" },
                { name: "campaign_id", value: input.campaignId },
            ],
            idempotencyKey: `marketing/${input.campaignId}/${input.contactId}`,
        });
        return { providerMessageId: result.id };
    }
}

/** HMAC-SHA256(MARKETING_UNSUBSCRIBE_SECRET, "contactId:campaignId"), hex — firma el enlace de baja para que no dependa de una tabla de tokens. */
async function signUnsubscribe(contactId: string, campaignId: string): Promise<string> {
    const secret = (Deno.env.get("MARKETING_UNSUBSCRIBE_SECRET") ?? "").trim();
    if (!secret) throw Object.assign(new Error("La baja de marketing no está configurada (falta MARKETING_UNSUBSCRIBE_SECRET)."), { status: 503 });
    const key = await crypto.subtle.importKey("raw", encodeUtf8(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const signature = await crypto.subtle.sign("HMAC", key, encodeUtf8(`${contactId}:${campaignId}`));
    return Array.from(new Uint8Array(signature)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function buildUnsubscribeUrl(appBaseFunctionsUrl: string, contactId: string, campaignId: string): Promise<string> {
    const token = await signUnsubscribe(contactId, campaignId);
    const url = new URL(`${appBaseFunctionsUrl.replace(/\/+$/, "")}/marketing-api`);
    url.searchParams.set("action", "public_unsubscribe");
    url.searchParams.set("contactId", contactId);
    url.searchParams.set("campaignId", campaignId);
    url.searchParams.set("token", token);
    return url.toString();
}

export async function verifyUnsubscribeToken(contactId: string, campaignId: string, token: string): Promise<boolean> {
    const expected = await signUnsubscribe(contactId, campaignId);
    if (expected.length !== token.length) return false;
    // Comparación en tiempo constante — un enlace de baja es una superficie
    // pública sin ninguna otra autenticación, no vale la pena arriesgar un
    // timing attack por un `===` directo.
    let diff = 0;
    for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
    return diff === 0;
}

// Mismo ajuste que encoding.ts::encodeUtf8 — `new Uint8Array(n)` es
// `Uint8Array<ArrayBufferLike>` en TS 5.7, pero `crypto.subtle.importKey`
// pide `ArrayBufferView<ArrayBuffer>`. En runtime es el mismo dato.
function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length) as Uint8Array<ArrayBuffer>;
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
}

/**
 * Verifica la firma Svix que Resend pone en sus webhooks (`svix-id`/
 * `svix-timestamp`/`svix-signature`) — Resend delega el firmado de webhooks
 * en Svix, así que esto NO es un esquema propio, es el algoritmo documentado
 * de Svix: HMAC-SHA256 sobre `"{id}.{timestamp}.{rawBody}"` con la porción
 * base64 del secreto `whsec_...`, comparado en tiempo constante contra cada
 * firma `v1,<base64>` de la lista separada por espacios (Resend puede
 * incluir más de una durante una rotación de secreto). Se exige el
 * BODY CRUDO (antes de cualquier `JSON.parse`) — cualquier reserialización
 * cambiaría la firma.
 */
export async function verifyResendWebhookSignature(params: {
    secret: string; svixId: string; svixTimestamp: string; svixSignature: string; rawBody: string;
}): Promise<boolean> {
    const { secret, svixId, svixTimestamp, svixSignature, rawBody } = params;
    if (!secret || !svixId || !svixTimestamp || !svixSignature) return false;
    // Tolerancia de 5 minutos contra ataques de repetición.
    const timestampSeconds = Number(svixTimestamp);
    if (!Number.isFinite(timestampSeconds) || Math.abs(Date.now() / 1000 - timestampSeconds) > 300) return false;

    const secretBytes = base64ToBytes(secret.replace(/^whsec_/, ""));
    const key = await crypto.subtle.importKey("raw", secretBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const signedContent = `${svixId}.${svixTimestamp}.${rawBody}`;
    const expectedSignature = await crypto.subtle.sign("HMAC", key, encodeUtf8(signedContent));
    const expectedBase64 = bytesToBase64(new Uint8Array(expectedSignature));

    return svixSignature.split(" ").some((entry) => {
        const [, providedBase64] = entry.split(",");
        if (!providedBase64 || providedBase64.length !== expectedBase64.length) return false;
        let diff = 0;
        for (let i = 0; i < expectedBase64.length; i++) diff |= expectedBase64.charCodeAt(i) ^ providedBase64.charCodeAt(i);
        return diff === 0;
    });
}
