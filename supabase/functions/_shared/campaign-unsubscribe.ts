// Enlace de baja de las Campañas por correo. Doc: docs/campaigns/CAMPANAS_POR_CORREO.md §7.
//
// Token = `{recipientId}.{HMAC-SHA256(secret, "campaign-unsubscribe:" + recipientId) en hex}`.
// Firmado, no guardado en una tabla: el enlace no lleva el correo de la persona
// y no se puede fabricar para otro destinatario. El secreto es global
// (`CAMPAIGN_UNSUBSCRIBE_SECRET`, lo pone el dueño con `supabase secrets set`).
// Cambiarlo invalida los enlaces de correos ya enviados: no se rota sin motivo.
//
// Puro salvo `crypto.subtle` (existe en Deno y en Node 20): lo prueba
// tests/features/emailCampaignDelivery.test.mjs.
import { encodeUtf8 } from "./encoding.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const sign = async (recipientId: string, secret: string): Promise<string> => {
    const key = await crypto.subtle.importKey("raw", encodeUtf8(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const signature = await crypto.subtle.sign("HMAC", key, encodeUtf8(`campaign-unsubscribe:${recipientId}`));
    return Array.from(new Uint8Array(signature)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

export const signCampaignUnsubscribeToken = async (recipientId: string, secret: string): Promise<string> => {
    if (!secret.trim()) throw new Error("Falta CAMPAIGN_UNSUBSCRIBE_SECRET: sin baja no se envían campañas por correo.");
    if (!UUID.test(recipientId)) throw new Error("Destinatario inválido para el enlace de baja.");
    return `${recipientId.toLowerCase()}.${await sign(recipientId.toLowerCase(), secret)}`;
};

/** Devuelve el id del destinatario si la firma es válida; null si no. Comparación en tiempo constante. */
export const verifyCampaignUnsubscribeToken = async (token: string, secret: string): Promise<string | null> => {
    const [recipientId, signature] = String(token ?? "").trim().split(".");
    if (!secret.trim() || !recipientId || !signature || !UUID.test(recipientId)) return null;
    const expected = await sign(recipientId.toLowerCase(), secret);
    if (expected.length !== signature.length) return null;
    let difference = 0;
    for (let index = 0; index < expected.length; index += 1) {
        difference |= expected.charCodeAt(index) ^ signature.toLowerCase().charCodeAt(index);
    }
    return difference === 0 ? recipientId.toLowerCase() : null;
};

/**
 * - `pageUrl`: el enlace visible del pie. Abre /baja en la app, que pide
 *   confirmar con un botón (los escáneres de enlaces corporativos abren los GET).
 * - `oneClickUrl`: el de `List-Unsubscribe`. El cliente de correo le hace POST
 *   directo a la Edge Function (RFC 8058), sin pasar por la app.
 */
export const buildCampaignUnsubscribeLinks = (token: string, appBaseUrl: string, supabaseUrl: string) => ({
    pageUrl: `${appBaseUrl.replace(/\/+$/, "")}/baja?t=${encodeURIComponent(token)}`,
    oneClickUrl: `${supabaseUrl.replace(/\/+$/, "")}/functions/v1/campaign-email-unsubscribe?t=${encodeURIComponent(token)}`,
});
