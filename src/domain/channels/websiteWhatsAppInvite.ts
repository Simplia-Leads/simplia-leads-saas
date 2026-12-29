/**
 * Invitación a WhatsApp del canal «Sitio web» (Integraciones → Canales, 2026-12-15).
 *
 * Copia exacta de `supabase/functions/_shared/website-whatsapp-invite.ts` (`websiteWhatsAppInviteParity`).
 *
 * Pedido del dueño: cuando un visitante escribe por el chat del sitio web, el PRIMER mensaje de la conversación
 * recibe una invitación a continuar por WhatsApp, con el enlace del negocio. El negocio edita el mensaje y el
 * enlace; el sistema lo manda una sola vez por conversación y nunca más.
 *
 * Lo que se acepta:
 *   - el enlace es `https://wa.me/<dígitos>` o `https://api.whatsapp.com/send?phone=<dígitos>`: ninguna otra
 *     dirección, para que un descuido (o una cuenta comprometida) no mande a los clientes a otro sitio;
 *   - el mensaje es texto plano de hasta 300 caracteres, sin HTML; el enlace NO va dentro del mensaje, se
 *     concatena al enviarlo (en otra línea), así el negocio nunca lo ve partido ni duplicado.
 */
export type WebsiteWhatsAppInvite = {
    enabled: boolean;
    message: string;
    whatsappUrl: string;
};

export const WEBSITE_INVITE_MESSAGE_MAX_LENGTH = 300;

/** Texto sugerido cuando el negocio enciende la invitación sin escribir uno propio. */
export const DEFAULT_WEBSITE_INVITE_MESSAGE =
    "¡Hola! Para atenderte más rápido y que podamos seguir la conversación, escríbenos también por WhatsApp:";

/** Una invitación apagada y vacía: lo que tiene un canal sin configurar. */
export const EMPTY_WEBSITE_WHATSAPP_INVITE: WebsiteWhatsAppInvite = {
    enabled: false,
    message: "",
    whatsappUrl: "",
};

const WA_ME_PATTERN = /^https:\/\/wa\.me\/[0-9]{7,15}$/;
const API_WHATSAPP_PATTERN = /^https:\/\/api\.whatsapp\.com\/send\?phone=[0-9]{7,15}$/;

/** ¿Es una dirección de WhatsApp que se puede mandar a un cliente? */
export const isValidWhatsAppUrl = (value: unknown): value is string => {
    if (typeof value !== "string") return false;
    const text = value.trim();
    return WA_ME_PATTERN.test(text) || API_WHATSAPP_PATTERN.test(text);
};

/** El mensaje es texto plano: sin etiquetas ni caracteres de control (salvo salto de línea y tabulación). */
const looksLikeHtml = (text: string): boolean => text.includes("<") || text.includes(">");
const hasControlCharacters = (text: string): boolean => {
    for (const char of text) {
        const code = char.charCodeAt(0);
        if ((code < 32 && code !== 9 && code !== 10) || code === 127) return true;
    }
    return false;
};

export type WebsiteInviteValidation =
    | { ok: true; value: WebsiteWhatsAppInvite }
    | { ok: false; error: string };

/**
 * Valida lo que escribió el negocio. Encendida exige mensaje y enlace; apagada acepta dejarlos vacíos, pero lo que
 * venga escrito también se valida (no se guarda basura aunque esté apagada).
 */
export const validateWebsiteWhatsAppInvite = (input: {
    enabled?: unknown;
    message?: unknown;
    whatsappUrl?: unknown;
}): WebsiteInviteValidation => {
    if (typeof input.enabled !== "boolean") {
        return { ok: false, error: "enabled debe ser verdadero o falso." };
    }
    const message = typeof input.message === "string" ? input.message.replace(/\r\n/g, "\n").trim() : "";
    const whatsappUrl = typeof input.whatsappUrl === "string" ? input.whatsappUrl.trim() : "";
    if (input.message !== undefined && input.message !== null && typeof input.message !== "string") {
        return { ok: false, error: "El mensaje debe ser texto." };
    }
    if (input.whatsappUrl !== undefined && input.whatsappUrl !== null && typeof input.whatsappUrl !== "string") {
        return { ok: false, error: "El enlace de WhatsApp debe ser texto." };
    }
    if (message.length > WEBSITE_INVITE_MESSAGE_MAX_LENGTH) {
        return { ok: false, error: `El mensaje no puede pasar de ${WEBSITE_INVITE_MESSAGE_MAX_LENGTH} caracteres.` };
    }
    if (looksLikeHtml(message) || hasControlCharacters(message)) {
        return { ok: false, error: "El mensaje es texto plano: no uses etiquetas ni los signos < o >." };
    }
    if (whatsappUrl && !isValidWhatsAppUrl(whatsappUrl)) {
        return {
            ok: false,
            error: "El enlace debe ser de WhatsApp: https://wa.me/ seguido del número con código de país, solo dígitos.",
        };
    }
    if (input.enabled) {
        if (!message) return { ok: false, error: "Escribe el mensaje de invitación." };
        if (!whatsappUrl) return { ok: false, error: "Pega el enlace de WhatsApp del negocio." };
    }
    return { ok: true, value: { enabled: input.enabled, message, whatsappUrl } };
};

type InviteRow = {
    website_whatsapp_invite_enabled?: unknown;
    website_whatsapp_invite_message?: unknown;
    website_whatsapp_invite_url?: unknown;
} | null | undefined;

/** Lee las columnas de `organization_channel_bot_settings`. Sin fila o con datos raros: apagada y vacía. */
export const resolveWebsiteWhatsAppInvite = (row: InviteRow): WebsiteWhatsAppInvite => {
    const message = typeof row?.website_whatsapp_invite_message === "string" ? row.website_whatsapp_invite_message : "";
    const whatsappUrl = typeof row?.website_whatsapp_invite_url === "string" ? row.website_whatsapp_invite_url : "";
    return {
        enabled: row?.website_whatsapp_invite_enabled === true,
        message,
        whatsappUrl,
    };
};

/**
 * El texto que recibe el visitante: el mensaje del negocio y, en otra línea, el enlace. `null` si la invitación
 * está apagada o incompleta (nunca se manda un mensaje sin enlace ni un enlace inválido).
 */
export const buildWebsiteInviteMessage = (invite: WebsiteWhatsAppInvite | null | undefined): string | null => {
    if (!invite || !invite.enabled) return null;
    const message = invite.message.trim();
    const url = invite.whatsappUrl.trim();
    if (!message || !isValidWhatsAppUrl(url)) return null;
    return `${message}\n${url}`;
};
