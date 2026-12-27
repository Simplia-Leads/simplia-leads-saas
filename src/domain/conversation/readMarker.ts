import type { ConversationMessage } from "../lead/types";

/**
 * Hasta dónde vio una persona una conversación (punto verde de «Leads por atender», 2026-12-26): la hora del mensaje
 * más reciente que la ventana le mostraba. Se marca leída solo hasta ahí, así lo que llegó con la ventana abierta y no
 * se pintó sigue sin leer (comentario de Codex en el PR #151). Sin mensajes, null: no se marca nada.
 *
 * Los mensajes llegan de la base (`created_at_chatwoot`, ISO con microsegundos) o de Chatwoot en vivo (`created_at`,
 * segundos Unix). Una fecha ISO se devuelve tal cual, para que la base compare con su misma precisión; una en segundos
 * cubre su segundo completo (el mensaje ocurrió en algún momento de ese segundo).
 */
type Moment = { ms: number; iso: string };

const momentOf = (value: unknown): Moment | null => {
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
        const ms = value < 1e12 ? Math.floor(value) * 1000 + 999 : value;
        return { ms, iso: new Date(ms).toISOString() };
    }
    if (typeof value === "string" && value.trim()) {
        const trimmed = value.trim();
        if (/^\d+(\.\d+)?$/.test(trimmed)) return momentOf(Number(trimmed));
        const parsed = Date.parse(trimmed);
        return Number.isFinite(parsed) ? { ms: parsed, iso: trimmed } : null;
    }
    return null;
};

export const latestShownMessageAt = (messages: readonly ConversationMessage[]): string | null => {
    let latest: Moment | null = null;
    for (const message of messages) {
        const at = momentOf(message.created_at_chatwoot) ?? momentOf(message.created_at) ?? momentOf(message.timestamp);
        if (at && (!latest || at.ms > latest.ms)) latest = at;
    }
    return latest ? latest.iso : null;
};
