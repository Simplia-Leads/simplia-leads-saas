// Mensaje MIME de una campaña por correo y clasificación de los errores de
// Gmail y Microsoft Graph. Puro (sin Deno.*, sin red): lo prueba
// tests/features/emailCampaignDelivery.test.mjs. Doc: docs/campaigns/CAMPANAS_POR_CORREO.md §6.
//
// Se envía MIME a los DOS proveedores: Gmail lo pide (`raw`) y Graph lo acepta
// en `POST /me/sendMail` con `Content-Type: text/plain` y el MIME en base64. El
// JSON de Graph solo admite encabezados `x-`, así que sin MIME no habría
// `List-Unsubscribe` (el botón «Anular suscripción» de Gmail).

export interface MimeMessageInput {
    /** Nombre visible («Clínica Buena Vida»). */
    fromName: string;
    /** Cuenta conectada. Sin ella se omite From y el proveedor pone la cuenta y su nombre por defecto. */
    fromAddress: string | null;
    to: string;
    replyTo?: string | null;
    subject: string;
    html: string;
    text: string;
    /** URL https para la baja en un clic (RFC 8058). */
    listUnsubscribeUrl?: string | null;
    /** Solo para pruebas: un límite fijo. */
    boundary?: string;
}

const CRLF = "\r\n";

/** Quita lo que podría abrir otra línea de encabezado. */
const headerSafe = (value: string) => String(value ?? "").replace(/[\r\n]+/g, " ").trim();

const ADDRESS = /^[^\s@<>"(),;:\\]{1,64}@[^\s@<>"(),;:\\]+\.[^\s@<>"(),;:\\]{2,}$/;
export const isHeaderSafeAddress = (value: string) => ADDRESS.test(String(value ?? "").trim());

const utf8Bytes = (value: string) => new TextEncoder().encode(value);

const bytesToBase64 = (bytes: Uint8Array) => {
    let binary = "";
    for (let index = 0; index < bytes.length; index += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
    }
    return btoa(binary);
};

export const base64Utf8 = (value: string) => bytesToBase64(utf8Bytes(value));

/** base64url sin relleno, el formato de `raw` en la API de Gmail. */
export const base64UrlUtf8 = (value: string) => base64Utf8(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const wrap76 = (value: string) => value.replace(/(.{76})/g, `$1${CRLF}`).replace(/\r\n$/, "");

/**
 * Encabezado con texto no ASCII en «encoded-words» (RFC 2047, B). Cada palabra
 * lleva como máximo 45 bytes (60 caracteres en base64) y nunca parte un
 * carácter de varios bytes. Texto ASCII imprimible se deja como está.
 */
export const encodeHeaderWords = (value: string): string => {
    const clean = headerSafe(value);
    if (/^[\x20-\x7E]*$/.test(clean) && !/[=?]/.test(clean)) return clean;
    const words: string[] = [];
    let chunk = "";
    let chunkBytes = 0;
    for (const char of clean) {
        const size = utf8Bytes(char).length;
        if (chunkBytes + size > 45 && chunk) {
            words.push(`=?UTF-8?B?${base64Utf8(chunk)}?=`);
            chunk = "";
            chunkBytes = 0;
        }
        chunk += char;
        chunkBytes += size;
    }
    if (chunk) words.push(`=?UTF-8?B?${base64Utf8(chunk)}?=`);
    return words.join(`${CRLF} `);
};

const randomBoundary = () => {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return `sl_${Array.from(bytes).map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
};

export const buildMimeMessage = (input: MimeMessageInput): string => {
    const to = headerSafe(input.to);
    if (!isHeaderSafeAddress(to)) throw new Error("Destinatario inválido para el encabezado To.");
    const boundary = input.boundary ?? randomBoundary();
    const headers: string[] = ["MIME-Version: 1.0"];

    const fromAddress = headerSafe(input.fromAddress ?? "");
    if (fromAddress && isHeaderSafeAddress(fromAddress)) {
        const name = headerSafe(input.fromName);
        headers.push(name ? `From: ${encodeHeaderWords(name)} <${fromAddress}>` : `From: <${fromAddress}>`);
    }
    headers.push(`To: <${to}>`);
    const replyTo = headerSafe(input.replyTo ?? "");
    if (replyTo && isHeaderSafeAddress(replyTo)) headers.push(`Reply-To: <${replyTo}>`);
    headers.push(`Subject: ${encodeHeaderWords(input.subject)}`);
    const unsubscribe = headerSafe(input.listUnsubscribeUrl ?? "");
    if (/^https:\/\/[^\s<>]+$/.test(unsubscribe)) {
        headers.push(`List-Unsubscribe: <${unsubscribe}>`);
        headers.push("List-Unsubscribe-Post: List-Unsubscribe=One-Click");
    }
    headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);

    return [
        ...headers,
        "",
        `--${boundary}`,
        'Content-Type: text/plain; charset="UTF-8"',
        "Content-Transfer-Encoding: base64",
        "",
        wrap76(base64Utf8(input.text)),
        `--${boundary}`,
        'Content-Type: text/html; charset="UTF-8"',
        "Content-Transfer-Encoding: base64",
        "",
        wrap76(base64Utf8(input.html)),
        `--${boundary}--`,
        "",
    ].join(CRLF);
};

// ---------------------------------------------------------------------------
// Errores del proveedor
// ---------------------------------------------------------------------------

/**
 * - `auth`: el token ya no sirve (revocado, vencido, app en «Testing» de Google
 *   tras 7 días, secreto de Azure caducado). Pausa y pide reconectar.
 * - `blocked`: el proveedor no deja enviar desde esa cuenta (API apagada, envío
 *   bloqueado, `550 5.7.708`). Pausa y avisa.
 * - `daily`: límite diario del proveedor. Espera 24 h, sin pausar.
 * - `rate`: demasiado rápido (429). Espera un rato, sin pausar.
 * - `invalid_recipient`: el destinatario no sirve. Ese envío falla y el correo
 *   pasa a «No contactar».
 * - `transient`: 5xx o red. Reintento normal.
 */
export type MailboxErrorKind = "auth" | "blocked" | "daily" | "rate" | "invalid_recipient" | "transient" | "other";

export const classifyMailboxError = (provider: "google" | "microsoft", status: number, body: string): MailboxErrorKind => {
    const text = String(body ?? "").toLowerCase();
    if (/invalid_grant|invalid_client|unauthorized_client|aadsts700082|aadsts7000222|aadsts50173|aadsts65001|token has been expired or revoked/.test(text)) {
        return "auth";
    }
    if (status === 401) return "auth";
    if (/dailylimitexceeded|daily limit exceeded|daily user sending limit|errorquotaexceeded|errorexceededmessagelimit|exceeded the maximum number of messages/.test(text)) {
        return "daily";
    }
    if (status === 429 || /ratelimitexceeded|userratelimitexceeded|applicationthrottled|mailboxconcurrency|too many requests/.test(text)) {
        return "rate";
    }
    if (/550 5\.7\.708|errormessagesubmissionblocked|errorsendasdenied|sendasdenied|accessnotconfigured|has not been used in project|is disabled|mail service not enabled|account.*(disabled|suspended)/.test(text)) {
        return "blocked";
    }
    if (status === 403) {
        return provider === "microsoft" && /erroraccessdenied|access is denied/.test(text) ? "auth" : /insufficient.*(permission|scope)/.test(text) ? "auth" : "blocked";
    }
    if (/invalid to header|invalid recipient|errorinvalidrecipients|invalidrecipients|recipient address rejected|invalid email address/.test(text)) {
        return "invalid_recipient";
    }
    if (status >= 500 || status === 0) return "transient";
    return "other";
};
