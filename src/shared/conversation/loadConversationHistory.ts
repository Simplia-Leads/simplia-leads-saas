import { chatwootService } from "@/services/ChatwootService";
import { supabaseHistoricalClient } from "@/infrastructure/supabase/SupabaseHistoricalClient";
import { getDisplayMessages, toUnixSeconds } from "@/lib/leadDisplay";
import type { ConversationMessage } from "@/domain/lead";

// Si el mensaje más viejo que ya tenemos archivado (`cw.messages`, vía
// chatwoot-sync) está más lejos que esto de la fecha de creación real de la
// conversación, asumimos que el archivo tiene un hueco al inicio y sí vale la
// pena reconstruir todo desde Chatwoot en vivo.
const START_GAP_TOLERANCE_SECONDS = 60 * 60;

const messageKey = (message: ConversationMessage): string => {
    const id = message?.id;
    return id === undefined || id === null || id === "" ? "" : String(id);
};

const mergeById = (...groups: ConversationMessage[][]): ConversationMessage[] => {
    const byId = new Map<string, ConversationMessage>();
    for (const group of groups) {
        for (const message of group) {
            const key = messageKey(message);
            if (!key) continue;
            byId.set(key, message);
        }
    }
    return Array.from(byId.values());
};

export interface LoadConversationHistoryParams {
    conversationId: number;
    chatwootUrl: string | null | undefined;
    organizationId: string | null | undefined;
    /** `created_at`/`timestamp` del lead — para detectar un hueco al inicio del archivo. */
    conversationCreatedAt?: unknown;
    fallbackMessage?: ConversationMessage | null;
}

// El historial de un lead se arma en dos capas, igual que el resto del
// dashboard (snapshot de BD + delta en vivo): `cw.messages` (sincronizada por
// chatwoot-sync/los webhooks) es la base — un solo query, barata — y Chatwoot
// en vivo solo cubre lo que la BD todavía no puede tener: los mensajes de HOY
// que aún no sincronizaron. Solo se repagina Chatwoot completo (25 páginas,
// ver ChatwootClient.getMessages) cuando la BD no tiene nada o tiene un hueco
// real al inicio de la conversación — nunca en el caso normal.
export const loadConversationHistory = async ({
    conversationId,
    chatwootUrl,
    organizationId,
    conversationCreatedAt,
    fallbackMessage,
}: LoadConversationHistoryParams): Promise<ConversationMessage[]> => {
    let dbMessages: ConversationMessage[] = [];
    if (organizationId) {
        try {
            dbMessages = await supabaseHistoricalClient.getHistoricalMessages(organizationId, conversationId);
        } catch (error) {
            console.warn("[loadConversationHistory] Supabase history failed:", error);
        }
    }

    if (!chatwootUrl) {
        const base = dbMessages.length > 0 ? dbMessages : (fallbackMessage ? [fallbackMessage] : []);
        return getDisplayMessages(base);
    }

    const oldestDbTs = dbMessages.reduce((min, message) => {
        const ts = toUnixSeconds(message?.created_at);
        return ts > 0 && (min === 0 || ts < min) ? ts : min;
    }, 0);
    const conversationStartTs = toUnixSeconds(conversationCreatedAt);
    const hasStartGap = dbMessages.length === 0
        || (conversationStartTs > 0 && oldestDbTs > 0 && (oldestDbTs - conversationStartTs) > START_GAP_TOLERANCE_SECONDS);

    let liveMessages: ConversationMessage[] = [];
    try {
        liveMessages = hasStartGap
            ? await chatwootService.getMessages(conversationId)
            : await chatwootService.getLatestMessages(conversationId);
    } catch (error) {
        console.warn("[loadConversationHistory] Chatwoot live fetch failed:", error);
    }

    const merged = mergeById(dbMessages, liveMessages);
    const finalMessages = merged.length > 0 ? merged : (fallbackMessage ? [fallbackMessage] : []);
    return getDisplayMessages(finalMessages);
};
