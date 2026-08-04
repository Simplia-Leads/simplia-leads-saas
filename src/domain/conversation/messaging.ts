import type { PlanTier } from "../billing/planTier";

// Reglas puras del panel de atención (pestaña Conversaciones): quién puede
// escribirle a un lead y hasta cuándo. Sin React, sin Supabase y sin tocar
// src/lib — este módulo recibe primitivos ya normalizados por la capa de
// feature (ver src/features/conversations/model/composerModel.ts), que es la
// única que conoce las mil formas en que Chatwoot y el archivo histórico
// representan un mensaje.

// Ventana de atención al cliente de WhatsApp (regla de Meta): fuera de las 24h
// posteriores al ÚLTIMO mensaje entrante del cliente, solo se pueden enviar
// plantillas HSM aprobadas, no texto libre. Telegram y el widget web no tienen
// ninguna restricción equivalente.
export const WHATSAPP_SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface NormalizedMessageTiming {
    /** null = actividad del sistema o mensaje no renderizable; se ignora. */
    role: "incoming" | "outgoing" | null;
    /** Epoch en milisegundos. 0 = sin fecha utilizable. */
    createdAtMs: number;
}

export interface CustomerServiceWindow {
    /** false para canales sin ventana (Telegram, sitio web): nunca bloquea. */
    applies: boolean;
    lastIncomingAtMs: number | null;
    expiresAtMs: number | null;
    remainingMs: number;
    isOpen: boolean;
}

// El último mensaje ENTRANTE es el que reabre la ventana. Se ignoran los
// salientes (los del bot o los nuestros no la extienden) y los que no traen
// fecha utilizable.
export const pickLastIncomingAtMs = (messages: NormalizedMessageTiming[]): number | null => {
    let latest: number | null = null;

    for (const message of messages || []) {
        if (message?.role !== "incoming") continue;
        const createdAtMs = Number(message.createdAtMs);
        if (!Number.isFinite(createdAtMs) || createdAtMs <= 0) continue;
        if (latest === null || createdAtMs > latest) latest = createdAtMs;
    }

    return latest;
};

export const resolveCustomerServiceWindow = (params: {
    applies: boolean;
    lastIncomingAtMs: number | null;
    now?: number;
}): CustomerServiceWindow => {
    const now = Number.isFinite(params.now) ? Number(params.now) : Date.now();

    // Canal sin ventana: se reporta como abierta y sin vencimiento para que la
    // UI no muestre contador ni bloquee nunca.
    if (!params.applies) {
        return {
            applies: false,
            lastIncomingAtMs: params.lastIncomingAtMs ?? null,
            expiresAtMs: null,
            remainingMs: Number.POSITIVE_INFINITY,
            isOpen: true,
        };
    }

    const lastIncomingAtMs = Number(params.lastIncomingAtMs);
    // WhatsApp sin ningún mensaje entrante todavía: la ventana nunca se abrió,
    // así que no se puede iniciar la conversación con texto libre.
    if (!Number.isFinite(lastIncomingAtMs) || lastIncomingAtMs <= 0) {
        return {
            applies: true,
            lastIncomingAtMs: null,
            expiresAtMs: null,
            remainingMs: 0,
            isOpen: false,
        };
    }

    const expiresAtMs = lastIncomingAtMs + WHATSAPP_SERVICE_WINDOW_MS;
    const remainingMs = Math.max(0, expiresAtMs - now);

    return {
        applies: true,
        lastIncomingAtMs,
        expiresAtMs,
        remainingMs,
        isOpen: remainingMs > 0,
    };
};

export type ComposerBlockReason =
    | "trial"
    | "role"
    | "no_conversation"
    | "window_closed"
    | null;

export interface ComposerState {
    canSendMessage: boolean;
    /** Etiquetar y togglear `agente` no dependen de la ventana de 24h. */
    canManageLead: boolean;
    reason: ComposerBlockReason;
}

// Orden de precedencia deliberado: primero lo que el usuario no puede cambiar
// (plan y rol), después lo circunstancial (conversación inexistente, ventana
// vencida). Así el mensaje que ve el usuario siempre es el accionable.
export const resolveComposerState = (params: {
    planTier: PlanTier;
    canUseConversationPanel: boolean;
    hasChatwootConversation: boolean;
    window: CustomerServiceWindow;
}): ComposerState => {
    if (params.planTier === "trial") {
        return { canSendMessage: false, canManageLead: false, reason: "trial" };
    }
    if (!params.canUseConversationPanel) {
        return { canSendMessage: false, canManageLead: false, reason: "role" };
    }
    // El lead solo existe en el archivo histórico (cw.*): no hay conversación
    // viva en Chatwoot contra la cual escribir ni etiquetar.
    if (!params.hasChatwootConversation) {
        return { canSendMessage: false, canManageLead: false, reason: "no_conversation" };
    }
    if (!params.window.isOpen) {
        return { canSendMessage: false, canManageLead: true, reason: "window_closed" };
    }

    return { canSendMessage: true, canManageLead: true, reason: null };
};

// "3 h 20 m" / "45 m" / "" cuando no aplica o ya venció.
export const formatServiceWindowRemaining = (remainingMs: number): string => {
    if (!Number.isFinite(remainingMs) || remainingMs <= 0) return "";

    const totalMinutes = Math.floor(remainingMs / 60000);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;

    if (hours > 0) return `${hours} h ${minutes} m`;
    return `${Math.max(1, minutes)} m`;
};
