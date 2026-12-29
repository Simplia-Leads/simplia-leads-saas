import { useState } from "react";
import { toast } from "sonner";
import { chatwootService } from "@/services/ChatwootService";
import { useAuth } from "@/context/useAuth";
import { ensureActingForMember } from "@/hooks/useActingForMember";
import type { ConversationMessage } from "@/domain/lead";
import type { UnknownRecord } from "@/domain/common/types";
import {
    AGENT_HANDOFF_ATTRIBUTE_KEY,
    buildOptimisticOutgoingMessage,
} from "@/shared/conversation/composerModel";

type LeadLike = { id: number; labels?: string[] };

type ApplyLeadWorkflowUpdate = (params: {
    lead: never;
    nextLabels: string[];
    contactAttributePatch?: UnknownRecord;
    rawPayload: UnknownRecord;
    successMessage: string;
    skipGlobalRefetch?: boolean;
}) => Promise<void>;

export type UseLeadConversationActionsParams = {
    /** Vuelve a traer el historial tras un envío exitoso. */
    reloadMessages: (lead: LeadLike) => Promise<ConversationMessage[]>;
    setMessages: (updater: (previous: ConversationMessage[]) => ConversationMessage[]) => void;
    replaceMessages: (messages: ConversationMessage[]) => void;
    applyLeadWorkflowUpdate: ApplyLeadWorkflowUpdate;
};

// Acciones del panel de conversación compartidas por las 3 pantallas que
// muestran el historial de un lead (Conversaciones, Seguimiento y Calidad).
// Vive en src/hooks porque es cross-feature: duplicarlo fue justo lo que dejó
// la carga de mensajes escrita 3 veces con 3 comportamientos ligeramente
// distintos antes de esto.
export const useLeadConversationActions = ({
    reloadMessages,
    setMessages,
    replaceMessages,
    applyLeadWorkflowUpdate,
}: UseLeadConversationActionsParams) => {
    const { isAdminViewingAs } = useAuth();
    const [sendingMessage, setSendingMessage] = useState(false);
    const [savingAgentHandoff, setSavingAgentHandoff] = useState(false);

    const sendMessage = async (lead: LeadLike | null, content: string) => {
        if (!lead) return;
        // Simplia mirando el negocio responde a nombre de un miembro (fase 2, 2026-12-01).
        ensureActingForMember(isAdminViewingAs);

        setSendingMessage(true);
        // Burbuja optimista: el vendedor ve su mensaje al instante en vez de
        // esperar el round-trip a Chatwoot.
        const optimistic = buildOptimisticOutgoingMessage(content) as unknown as ConversationMessage;
        setMessages((previous) => [...previous, optimistic]);

        try {
            await chatwootService.sendMessage(lead.id, content);
            replaceMessages(await reloadMessages(lead));
        } catch (sendError) {
            console.error("[LeadConversation] Send message failed:", sendError);
            setMessages((previous) => previous.filter((message) => message !== optimistic));
            toast.error(sendError instanceof Error ? sendError.message : "No se pudo enviar el mensaje.");
            throw sendError;
        } finally {
            setSendingMessage(false);
        }
    };

    // Escribe el contact attribute `agente`, el mismo que el nodo IF "Agent?"
    // de los dos workflows de n8n evalúa para decidir si el bot responde.
    const toggleAgentHandoff = async (lead: LeadLike | null, enabled: boolean) => {
        if (!lead) return;

        setSavingAgentHandoff(true);
        try {
            await applyLeadWorkflowUpdate({
                lead: lead as never,
                nextLabels: lead.labels || [],
                contactAttributePatch: { [AGENT_HANDOFF_ATTRIBUTE_KEY]: enabled },
                rawPayload: { action: "toggle_agent_handoff", agente: enabled },
                successMessage: enabled
                    ? "Seguimiento manual activado: el asistente ya no responde a este lead."
                    : "Seguimiento manual desactivado: el asistente vuelve a responder.",
                // No cambia etiquetas ni afecta embudo/KPIs: replaceConversation() ya deja
                // esta conversación al día. Sin esto, Calidad dispara un refetch global en
                // cada click que desmonta el diálogo de historial a medio toggle (ver el
                // comentario de skipGlobalRefetch en useLeadWorkflowUpdate.ts).
                skipGlobalRefetch: true,
            });
        } catch (handoffError) {
            console.error("[LeadConversation] Agent handoff toggle failed:", handoffError);
            toast.error("No se pudo actualizar el seguimiento manual.");
        } finally {
            setSavingAgentHandoff(false);
        }
    };

    // Tras «Enviar plantilla» (2026-12-26) el mensaje lo manda Graph, no este hook: solo hay que releer el historial.
    const refreshMessages = async (lead: LeadLike | null) => {
        if (!lead) return;
        try {
            replaceMessages(await reloadMessages(lead));
        } catch (reloadError) {
            console.error("[LeadConversation] Reload after template failed:", reloadError);
        }
    };

    return { sendingMessage, savingAgentHandoff, sendMessage, toggleAgentHandoff, refreshMessages };
};
