import { useCallback, useState } from "react";
import { toast } from "sonner";
import { chatwootService } from "@/services/ChatwootService";
import { supabaseHistoricalClient } from "@/infrastructure/supabase/SupabaseHistoricalClient";
import { useAuth } from "@/context/useAuth";
import type { ConversationMessage, LeadLike } from "@/domain/lead";
import {
    getDisplayMessages,
    getLastMessage,
} from "@/lib/leadDisplay";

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
        let messages: ConversationMessage[] = await chatwootService.getMessages(lead.id);
        if ((!messages || messages.length === 0) && organizationId) {
            messages = await supabaseHistoricalClient.getHistoricalMessages(organizationId, lead.id);
        }

        const lastMessage = getLastMessage(lead);
        if ((!messages || messages.length === 0) && lastMessage) {
            messages = [lastMessage];
        }

        return getDisplayMessages(messages || []);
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
