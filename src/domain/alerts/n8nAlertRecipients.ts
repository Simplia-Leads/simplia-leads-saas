/**
 * Reglas puras de los destinatarios de avisos técnicos de n8n.
 *
 * Cuando un workflow falla, el manejador de errores (`Technical Support Simplia
 * Leads`) avisa por correo y por WhatsApp. Antes esos destinos estaban escritos
 * dentro de los nodos, así que sumar a alguien del equipo obligaba a entrar al
 * workflow; ahora salen de `public.n8n_alert_recipients` y se administran desde
 * /admin → Operación.
 *
 * Es una lista de **Simplia**, no del negocio: los fallos de los workflows son
 * internos y su mensaje puede llevar trazas y datos de la plataforma.
 *
 * Espejo de los CHECK de la migración 20260806030000. Si divergen, manda la base.
 */

export type AlertChannel = "email" | "whatsapp";

export interface N8nAlertRecipient {
    id: string;
    channel: AlertChannel;
    /** Correo, o teléfono en formato internacional (+593…). */
    destination: string;
    label: string | null;
    enabled: boolean;
}

export const ALERT_CHANNEL_LABELS: Record<AlertChannel, string> = {
    email: "Correo",
    whatsapp: "WhatsApp",
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * E.164: un `+`, un primer dígito distinto de cero y entre 8 y 15 dígitos en
 * total. Es lo que exige la API de WhatsApp y lo que replica el CHECK.
 */
const PHONE_PATTERN = /^\+[1-9][0-9]{7,14}$/;

export const isValidAlertDestination = (channel: AlertChannel, destination: string): boolean => {
    const value = destination.trim();
    return channel === "email" ? EMAIL_PATTERN.test(value) : PHONE_PATTERN.test(value);
};

/** El problema concreto, en el idioma de quien lo va a leer. Null = válido. */
export const validateAlertDestination = (channel: AlertChannel, destination: string): string | null => {
    const value = destination.trim();
    if (!value) {
        return channel === "email" ? "Escribe un correo." : "Escribe un número de WhatsApp.";
    }
    if (isValidAlertDestination(channel, value)) return null;
    return channel === "email"
        ? "Ese correo no tiene un formato válido."
        : "El número va en formato internacional, con el signo + y el código de país. Por ejemplo +593980267544.";
};

/**
 * Quita espacios y guiones de un teléfono escrito a mano, y antepone el `+` si
 * falta. No inventa código de país: si no lo lleva, la validación lo rechaza.
 */
export const normalizeAlertDestination = (channel: AlertChannel, destination: string): string => {
    const value = destination.trim();
    if (channel === "email") return value.toLowerCase();
    const digits = value.replace(/[\s()-]/g, "");
    return digits.startsWith("+") ? digits : `+${digits}`;
};

/**
 * Aviso para la interfaz cuando un canal se queda sin nadie activo.
 *
 * No es un error: el workflow cae a sus destinatarios por defecto, justamente
 * para que un descuido no deje los avisos mudos. Pero conviene decirlo, porque
 * quien vació la lista probablemente creía estar apagando los avisos.
 */
export const channelsWithoutRecipients = (recipients: N8nAlertRecipient[]): AlertChannel[] =>
    (["email", "whatsapp"] as AlertChannel[])
        .filter((channel) => !recipients.some((item) => item.channel === channel && item.enabled));
