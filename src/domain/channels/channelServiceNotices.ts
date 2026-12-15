/**
 * Los tres interruptores de cada canal (Integraciones → Canales, 2026-12-15).
 *
 * Copia exacta de `supabase/functions/_shared/channel-service-notices.ts` (`channelServiceNoticesParity`).
 *
 * 1. **Asistente de Ventas** (`botEnabled`).
 * 2. **Aviso fuera de horario** (`offHoursNoticeEnabled`): con el asistente encendido y el negocio fuera de su
 *    horario de atención, el cliente recibe UN aviso con la hora de apertura, o nada.
 * 3. **Aviso de «te responderemos pronto»** (`botOffNoticeEnabled`): con el asistente apagado en ese canal, el
 *    cliente recibe «Gracias por tu mensaje. Te responderemos lo antes posible.», o nada.
 *
 * Los dos avisos son solo información. No retienen el mensaje del cliente ni prometen una respuesta automática
 * a la hora de apertura: nadie le va a escribir solo cuando abra el negocio. Salen una vez por conversación cada
 * 12 horas, y nunca si el contacto tiene marcado «agente» (una persona ya lo atiende).
 *
 * Sin fila en `organization_channel_bot_settings` el canal funciona como antes de esta función (`DEFAULT_…`).
 * Un canal NUEVO que conecta el negocio entra con los tres apagados (`NEW_CHANNEL_NOTICE_SETTINGS`).
 */
export type ChannelNoticeSettings = {
    botEnabled: boolean;
    offHoursNoticeEnabled: boolean;
    botOffNoticeEnabled: boolean;
};

/** Lo que pasa en un canal sin fila de ajustes: igual que antes de existir los avisos. */
export const DEFAULT_CHANNEL_NOTICE_SETTINGS: ChannelNoticeSettings = {
    botEnabled: true,
    offHoursNoticeEnabled: true,
    botOffNoticeEnabled: false,
};

/** Un canal recién conectado entra con todo apagado (decisión del dueño, 2026-12-15). */
export const NEW_CHANNEL_NOTICE_SETTINGS: ChannelNoticeSettings = {
    botEnabled: false,
    offHoursNoticeEnabled: false,
    botOffNoticeEnabled: false,
};

/** El texto que recibe el cliente cuando el asistente está apagado y el aviso está encendido. */
export const BOT_OFF_NOTICE_TEXT = "Gracias por tu mensaje. Te responderemos lo antes posible.";

/** Ventana en horas: un aviso por conversación cada tanto, aunque el cliente escriba varias veces. */
export const CHANNEL_NOTICE_WINDOW_HOURS = 12;

/** El principio del aviso de fuera de horario; lo completa n8n con la hora de apertura. */
export const OFF_HOURS_NOTICE_LEAD = "Gracias por escribirnos. En este momento estamos fuera de horario. ";

type SettingsRow = {
    bot_enabled?: unknown;
    off_hours_notice_enabled?: unknown;
    bot_off_notice_enabled?: unknown;
} | null | undefined;

const booleanOr = (value: unknown, fallback: boolean): boolean =>
    typeof value === "boolean" ? value : fallback;

/** Lee una fila de `organization_channel_bot_settings`; lo que falta toma el valor de antes. */
export const resolveChannelNoticeSettings = (row: SettingsRow): ChannelNoticeSettings => ({
    botEnabled: booleanOr(row?.bot_enabled, DEFAULT_CHANNEL_NOTICE_SETTINGS.botEnabled),
    offHoursNoticeEnabled: booleanOr(row?.off_hours_notice_enabled, DEFAULT_CHANNEL_NOTICE_SETTINGS.offHoursNoticeEnabled),
    botOffNoticeEnabled: booleanOr(row?.bot_off_notice_enabled, DEFAULT_CHANNEL_NOTICE_SETTINGS.botOffNoticeEnabled),
});

export type ChannelCustomerReply =
    | "assistant"
    | "off_hours_notice"
    | "silence_off_hours"
    | "bot_off_notice"
    | "silence_bot_off";

/**
 * Qué recibe el cliente cuando escribe, según los tres interruptores y si el negocio está dentro de su horario.
 * Es la tabla de verdad que explican los ejemplos de la pantalla y que cumplen el webhook y n8n.
 */
export const decideChannelReply = (settings: ChannelNoticeSettings, withinServiceHours: boolean): ChannelCustomerReply => {
    if (!settings.botEnabled) return settings.botOffNoticeEnabled ? "bot_off_notice" : "silence_bot_off";
    if (withinServiceHours) return "assistant";
    return settings.offHoursNoticeEnabled ? "off_hours_notice" : "silence_off_hours";
};
