import { useState } from "react";
import { toast } from "sonner";
import { getChatwootUrl, getLastMessage } from "@/lib/leadDisplay";
import type { ResolvedConversation } from "@/context/dashboardDataTypes";
import type { ConversationMessage } from "@/domain/lead";
import { useAuth } from "@/context/useAuth";
import { loadConversationHistory } from "@/shared/conversation/loadConversationHistory";

export const useScoringHistory = () => {
    const { organizationId } = useAuth();
    const [viewingLead, setViewingLead] = useState<ResolvedConversation | null>(null);
    const [historyMessages, setHistoryMessages] = useState<ConversationMessage[]>([]);
    const [loadingHistory, setLoadingHistory] = useState(false);

    // Separado de openHistory para poder refrescar el hilo tras enviar un
    // mensaje sin reabrir el diálogo ni volver a mostrar el spinner.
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

    const openInChatwoot = () => {
        if (!viewingLead) return;
        const chatwootUrl = getChatwootUrl(viewingLead);
        if (!chatwootUrl) {
            toast.info("Este lead no tiene una conversación válida en el Chatwoot actual");
            return;
        }
        window.open(chatwootUrl, "_blank");
    };

    return {
        viewingLead,
        historyMessages,
        setHistoryMessages,
        loadingHistory,
        openHistory,
        loadMessages,
        closeHistory,
        openInChatwoot,
        canOpenInChatwoot: Boolean(viewingLead && getChatwootUrl(viewingLead)),
    };
};
