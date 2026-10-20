/**
 * Verificador de Standard Webhooks (https://www.standardwebhooks.com/), que es
 * el esquema que usa el **Send Email Hook de Supabase Auth**.
 *
 * Mecánica real, que no es obvia leyendo solo los docs de Supabase:
 * - Llegan tres cabeceras: `webhook-id`, `webhook-timestamp` (epoch en
 *   SEGUNDOS) y `webhook-signature`.
 * - Se firma la cadena `${id}.${timestamp}.${cuerpoCrudo}` con HMAC-SHA256.
 * - El secreto viaja como `v1,whsec_<base64>`; la clave HMAC son **los bytes
 *   decodificados de ese base64**, no la cadena literal. Usar la cadena entera
 *   como clave es el error clásico y hace que TODA firma válida se rechace.
 * - `webhook-signature` puede traer varias firmas separadas por espacio
 *   (rotación de secreto), cada una con el prefijo de versión `v1,`. Basta con
 *   que UNA coincida.
 *
 * Es el mismo algoritmo que usaba el webhook de Resend vía Svix (Svix creó la
 * especificación); aquel verificador se retiró en la migración a SES.
 */

const FIVE_MINUTES_IN_SECONDS = 60 * 5;

export interface StandardWebhookHeaders {
    id: string;
    timestamp: string;
    signature: string;
}

export class StandardWebhookError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "StandardWebhookError";
    }
}

const decodeBase64 = (value: string): Uint8Array => {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
};

const encodeBase64 = (bytes: Uint8Array): string => {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
};

/** Comparación en tiempo constante: no se puede deducir la firma midiendo cuánto tarda en fallar. */
const timingSafeEqual = (left: string, right: string): boolean => {
    if (left.length !== right.length) return false;
    let diff = 0;
    for (let index = 0; index < left.length; index += 1) diff |= left.charCodeAt(index) ^ right.charCodeAt(index);
    return diff === 0;
};

/**
 * Convierte el secreto que entrega Supabase (`v1,whsec_…`, `whsec_…` o el
 * base64 pelado) en los bytes que realmente se usan como clave HMAC.
 */
export const parseWebhookSecret = (rawSecret: string): Uint8Array => {
    let secret = (rawSecret || "").trim();
    if (!secret) throw new StandardWebhookError("Falta el secreto del webhook.");
    const comma = secret.indexOf(",");
    if (comma >= 0 && secret.slice(0, comma).startsWith("v")) secret = secret.slice(comma + 1);
    if (secret.startsWith("whsec_")) secret = secret.slice("whsec_".length);
    try {
        return decodeBase64(secret);
    } catch {
        throw new StandardWebhookError("El secreto del webhook no es base64 válido.");
    }
};

export const readStandardWebhookHeaders = (headers: Headers): StandardWebhookHeaders => ({
    id: headers.get("webhook-id") || "",
    timestamp: headers.get("webhook-timestamp") || "",
    signature: headers.get("webhook-signature") || "",
});

/**
 * Lanza si la firma no es válida, si falta alguna cabecera o si la marca de
 * tiempo está fuera de la ventana de 5 minutos (protección contra reenvío).
 * No devuelve nada: o pasa, o lanza.
 */
export async function verifyStandardWebhook(
    rawBody: string,
    headers: StandardWebhookHeaders,
    rawSecret: string,
    nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<void> {
    if (!headers.id || !headers.timestamp || !headers.signature) {
        throw new StandardWebhookError("Faltan las cabeceras webhook-id/webhook-timestamp/webhook-signature.");
    }

    const timestamp = Number(headers.timestamp);
    if (!Number.isFinite(timestamp)) throw new StandardWebhookError("webhook-timestamp no es numérico.");
    if (Math.abs(nowSeconds - timestamp) > FIVE_MINUTES_IN_SECONDS) {
        throw new StandardWebhookError("webhook-timestamp fuera de la ventana permitida.");
    }

    const key = await crypto.subtle.importKey(
        "raw",
        parseWebhookSecret(rawSecret) as unknown as ArrayBuffer,
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
    );
    const signed = await crypto.subtle.sign(
        "HMAC",
        key,
        new TextEncoder().encode(`${headers.id}.${headers.timestamp}.${rawBody}`) as unknown as ArrayBuffer,
    );
    const expected = encodeBase64(new Uint8Array(signed));

    // Puede traer varias firmas (rotación de secreto): basta con que una valga.
    const provided = headers.signature.split(" ").map((part) => {
        const comma = part.indexOf(",");
        return comma >= 0 ? part.slice(comma + 1) : part;
    }).filter(Boolean);

    if (!provided.some((candidate) => timingSafeEqual(candidate, expected))) {
        throw new StandardWebhookError("Firma del webhook inválida.");
    }
}
