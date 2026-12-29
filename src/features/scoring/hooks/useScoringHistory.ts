import { useState } from "react";
import { toast } from "sonner";
import { getChatwootUrl, getLastMessage } from "@/lib/leadDisplay";
import type { ResolvedConversation } from "@/context/dashboardDataTypes";
import type { ConversationMessage } from "@/domain/lead";
import { useAuth } from "@/context/useAuth";
import { loadConversationHistory } from "@/infrastructure/conversation/loadConversationHistory";

export const useScoringHistory = () => {
    const { organizationId } = useAuth();
    const [viewingLead, setViewingLead] = useState<ResolvedConversation | null>(null);
    const [historyMessages, setHistoryMessages] = useState<ConversationMessage[]>([]);
    const [loadingHistory, setLoadingHistory] = useState(false);

    // Lee el hilo del lead para la ventana de historial (solo para ver).
    const loadMessages = async (lead: ResolvedConversation) => {
        return loadConversationHistory({
            conversationId: lead.id,
            chatwootUrl: getChatwootUrl(lead),
            organizationId,
            conversationCreatedAt: lead.created_at || lead.timestamp,
            fallbackMessage: getLastMessage(lead) || null,
        });
    };

    const openHistory = async (lead: ResolvedConversation) => {
        setViewingLead(lead);
        setHistoryMessages([]);
        setLoadingHistory(true);

        try {
            setHistoryMessages(await loadMessages(lead));
        } catch (historyError) {
            console.error("[ScoringHistory] History error:", historyError);
            toast.error("No se pudo cargar el historial");
        } finally {
            setLoadingHistory(false);
        }
    };

    const closeHistory = () => setViewingLead(null);

    // Calidad solo muestra el historial (2026-12-29): nadie más escribe en estos mensajes.
    return {
        viewingLead,
        historyMessages,
        loadingHistory,
        openHistory,
        closeHistory,
    };
};
