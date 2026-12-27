import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/context/useAuth";
import type { ConversationMessage, LeadLike } from "@/domain/lead";
import { getChatwootUrl, getLastMessage } from "@/lib/leadDisplay";
import { loadConversationHistory } from "@/infrastructure/conversation/loadConversationHistory";

export type LeadMessageHistoryLead = Partial<LeadLike> & {
    id: number;
    additional_attributes?: unknown;
    channel?: unknown;
    channel_name?: unknown;
    channel_type?: unknown;
    last_message?: unknown;
    name?: unknown;
    raw_payload?: unknown;
};

export const useLeadMessageHistory = <TLead extends LeadMessageHistoryLead>() => {
    const { organizationId } = useAuth();
    const [historyLead, setHistoryLead] = useState<TLead | null>(null);
    const [isHistoryOpen, setIsHistoryOpen] = useState(false);
    const [historyMessages, setHistoryMessages] = useState<ConversationMessage[]>([]);
    const [loadingHistory, setLoadingHistory] = useState(false);

    // Expuesto aparte de openHistory para poder refrescar el hilo tras enviar un
    // mensaje sin reabrir el diálogo ni volver a mostrar el spinner.
    const loadMessages = useCallback(async (lead: Pick<TLead, "id"> & Partial<TLead>) => {
        return loadConversationHistory({
            conversationId: lead.id,
            chatwootUrl: getChatwootUrl(lead),
            organizationId,
            conversationCreatedAt: (lead as Partial<LeadLike>).created_at || (lead as Partial<LeadLike>).timestamp,
            fallbackMessage: getLastMessage(lead) || null,
        });
    }, [organizationId]);

    const openHistory = useCallback(async (lead: TLead) => {
        setHistoryLead(lead);
        setIsHistoryOpen(true);
        setLoadingHistory(true);

        try {
            setHistoryMessages(await loadMessages(lead));
        } catch (historyError) {
            console.error("Error fetching history:", historyError);
            toast.error("No se pudo cargar el historial");
        } finally {
            setLoadingHistory(false);
        }
    }, [loadMessages]);

    return {
        historyLead,
        isHistoryOpen,
        setIsHistoryOpen,
        historyMessages,
        setHistoryMessages,
        loadingHistory,
        openHistory,
        loadMessages,
    };
};
