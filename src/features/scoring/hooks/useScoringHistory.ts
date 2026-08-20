import { useState } from "react";
import { toast } from "sonner";
import { chatwootService } from "@/services/ChatwootService";
import { supabaseHistoricalClient } from "@/infrastructure/supabase/SupabaseHistoricalClient";
import { getChatwootUrl, getDisplayMessages, getLastMessage } from "@/lib/leadDisplay";
import type { ResolvedConversation } from "@/context/dashboardDataTypes";
import type { ConversationMessage } from "@/domain/lead";
import { useAuth } from "@/context/useAuth";

export const useScoringHistory = () => {
    const { organizationId } = useAuth();
    const [viewingLead, setViewingLead] = useState<ResolvedConversation | null>(null);
    const [historyMessages, setHistoryMessages] = useState<ConversationMessage[]>([]);
    const [loadingHistory, setLoadingHistory] = useState(false);

    // Separado de openHistory para poder refrescar el hilo tras enviar un
    // mensaje sin reabrir el diálogo ni volver a mostrar el spinner.
    const loadMessages = async (lead: ResolvedConversation) => {
        let history: ConversationMessage[] = [];
        const chatwootUrl = getChatwootUrl(lead);
        const isLivePreferred = Boolean(chatwootUrl) && lead.source !== "supabase";

        const fetchApiMessages = async (): Promise<ConversationMessage[]> => {
            if (!chatwootUrl) return [];
            try {
                return await chatwootService.getMessages(lead.id);
            } catch (apiError) {
                console.warn("[ScoringHistory] Chatwoot history failed:", apiError);
                return [];
            }
        };

        const fetchSupabaseMessages = async (): Promise<ConversationMessage[]> => {
            try {
                if (!organizationId) return [];
                return await supabaseHistoricalClient.getHistoricalMessages(organizationId, lead.id);
            } catch (dbError) {
                console.warn("[ScoringHistory] Supabase history failed:", dbError);
                return [];
            }
        };

        if (isLivePreferred) {
            history = await fetchApiMessages();
            if (!history || history.length === 0) {
                history = await fetchSupabaseMessages();
            }
        } else {
            history = await fetchSupabaseMessages();
            if (!history || history.length === 0) {
                history = await fetchApiMessages();
            }
        }

        const lastMessage = getLastMessage(lead);
        if ((!history || history.length === 0) && lastMessage) {
            history = [lastMessage];
        }

        return getDisplayMessages(history || []);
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
