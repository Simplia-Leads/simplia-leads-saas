// Adaptador de proveedor de email para el módulo de Marketing (Fase E,
// PLAN_CONSTRUCCION_ADMIN_SIMPLIALEADS.md §13.12: "no acoplar todo el módulo
// a un solo proveedor"). marketing-api solo conoce esta interfaz — cambiar
// de proveedor (o tener varios) es implementar MarketingEmailProvider de
// nuevo, sin tocar la lógica de campañas/audiencias/supresión.
import { hasEmailCredentials, sendSimpliaEmail } from "../ses-email.ts";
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
 *
 * SMTP no tiene equivalente a la `Idempotency-Key` de Resend — la garantía
 * de "un contacto no recibe dos veces la misma campaña" pasa a depender por
 * completo de `mkt_campaign_messages` (upsert con `onConflict:
 * campaign_id,contact_id` antes de enviar, en marketing-api). Ver
 * docs/email/MIGRACION_RESEND_A_SES.md.
 */
export class SesMarketingAdapter implements MarketingEmailProvider {
    async send(input: MarketingSendInput): Promise<MarketingSendResult> {
        if (!hasEmailCredentials()) throw new Error("Faltan credenciales SMTP (SMTP_USERNAME/SMTP_PASSWORD).");
        const htmlWithUnsubscribe = `${input.html}<hr style="border:none;border-top:1px solid #DFDDED;margin:24px 0" />` +
            `<p style="font-size:12px;color:#5F6F8C;font-family:Arial,Helvetica,sans-serif">` +
            `¿Ya no quieres recibir estos correos? <a href="${input.unsubscribeUrl}">Darte de baja</a>.</p>`;
        const result = await sendSimpliaEmail({
            role: "marketing",
            from: `${input.fromDisplayName} <${input.fromAddress}>`,
            to: [input.to],
            subject: input.subject,
            html: htmlWithUnsubscribe,
            text: input.text,
            headers: { "List-Unsubscribe": `<${input.unsubscribeUrl}>` },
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

