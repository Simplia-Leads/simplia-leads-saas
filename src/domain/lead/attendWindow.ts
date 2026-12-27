/**
 * La ventana de 24 h en «Leads por atender» (decisión del dueño, 2026-12-26: «Mostrar, priorizar y plantilla»).
 *
 * La regla de cada canal es la misma de Campañas (`CAMPAIGN_CHANNEL_RULES`, src/domain/campaigns/channelWindows.ts):
 * WhatsApp, Instagram y Facebook 24 h, TikTok 48 h, Telegram no cierra y el widget del sitio web no tiene ventana. El
 * reloj corre desde el último mensaje ENTRANTE del cliente (`leads_to_attend.last_incoming_at`): lo que escribe el
 * asistente o un asesor no la reabre.
 *
 * Colores de la columna «Ventana»: verde con más de 6 h, ámbar con 6 h o menos, gris «Cerrada», «—» si no aplica.
 * Dentro de la misma prioridad, la que está por cerrar va primero (`sortLeadsToAttendByWindow`).
 */
import {
    CAMPAIGN_CHANNEL_RULES,
    classifyInboxChannelType,
    formatWindowRemaining,
    resolveChannelWindow,
} from "../campaigns/channelWindows";

/** `open`: más de 6 h; `closing`: 6 h o menos; `closed`: ya cerró; `none`: el canal no tiene ventana o no escribió. */
export type AttendWindowTone = "open" | "closing" | "closed" | "none";

/** Desde cuántas horas restantes la ventana se pinta en ámbar. */
export const ATTEND_WINDOW_WARNING_HOURS = 6;

export interface AttendWindow {
    tone: AttendWindowTone;
    /** Lo que dice la celda: «Quedan 5 h 12 min», «Cerrada» o «—». */
    label: string;
    /** El detalle para el tooltip: qué se puede hacer. */
    detail: string;
    /** Lo que falta para que cierre; null si no tiene ventana; 0 si ya cerró. */
    remainingMs: number | null;
}

export type AttendWindowSubject = {
    /** `cw.conversations_current_v2.channel_type` (`Channel::Whatsapp`…). */
    channelType?: string | null;
    /** Último mensaje del cliente (ISO). */
    lastIncomingAt?: string | null;
};

const NO_WINDOW = (detail: string): AttendWindow => ({ tone: "none", label: "—", detail, remainingMs: null });

export const describeAttendWindow = (lead: AttendWindowSubject, nowMs: number): AttendWindow => {
    const kind = classifyInboxChannelType(lead.channelType);
    const rule = CAMPAIGN_CHANNEL_RULES[kind];
    if (rule.windowHours === null) {
        return NO_WINDOW(kind === "telegram" ? "Telegram no cierra la conversación." : "Este canal no tiene ventana de respuesta.");
    }
    const lastIncomingMs = lead.lastIncomingAt ? Date.parse(lead.lastIncomingAt) : Number.NaN;
    if (!Number.isFinite(lastIncomingMs)) return NO_WINDOW("El cliente todavía no ha escrito.");

    const state = resolveChannelWindow(kind, lastIncomingMs, nowMs);
    if (!state.open) {
        return {
            tone: "closed",
            label: "Cerrada",
            detail: rule.outsideWindow === "template"
                ? `Pasaron más de ${rule.windowHours} h desde su último mensaje: solo se le puede escribir con una plantilla aprobada.`
                : `Pasaron más de ${rule.windowHours} h desde su último mensaje: Meta no permite escribirle hasta que vuelva a escribir.`,
            remainingMs: 0,
        };
    }
    const remainingMs = state.remainingMs ?? 0;
    return {
        tone: remainingMs <= ATTEND_WINDOW_WARNING_HOURS * 3_600_000 ? "closing" : "open",
        label: `Quedan ${formatWindowRemaining(remainingMs)}`,
        detail: `${rule.label}: ${rule.windowHours} h para responderle desde su último mensaje.`,
        remainingMs,
    };
};

/** Abiertas primero (la que cierra antes, arriba), después las que no tienen ventana y al final las cerradas. */
const windowRank = (window: AttendWindow): number =>
    window.tone === "open" || window.tone === "closing" ? 0 : window.tone === "none" ? 1 : 2;

/**
 * El orden de la bandeja: primero la prioridad (la que ya trae `leads_to_attend`) y, dentro de la misma prioridad, la
 * ventana que está por cerrar. Estable: con todo igual se respeta el orden del servidor (la espera).
 */
export const sortLeadsToAttendByWindow = <T extends AttendWindowSubject & { priority: number }>(
    leads: readonly T[],
    nowMs: number,
): T[] =>
    leads
        .map((lead, index) => ({ lead, index, window: describeAttendWindow(lead, nowMs) }))
        .sort((a, b) =>
            a.lead.priority - b.lead.priority
            || windowRank(a.window) - windowRank(b.window)
            || (windowRank(a.window) === 0 ? (a.window.remainingMs ?? 0) - (b.window.remainingMs ?? 0) : 0)
            || a.index - b.index)
        .map((entry) => entry.lead);
