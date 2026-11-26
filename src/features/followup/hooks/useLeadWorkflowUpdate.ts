import { useCallback } from "react";
import { toast } from "sonner";
import { chatwootService } from "@/services/ChatwootService";
import type { MinifiedConversation } from "@/services/StorageService";
import { hybridConversationRepository } from "@/infrastructure/conversation/HybridConversationRepository";
import { labelEventClient } from "@/infrastructure/supabase/LabelEventClient";
import { supabase } from "@/lib/supabase";
import type { UnknownRecord } from "@/domain/common/types";
import { useAuth } from "@/context/useAuth";
import {
    buildLeadWorkflowAttributeState,
    type LeadWorkflowLead,
} from "../model/leadWorkflowModel";

export type LeadWorkflowUpdateParams<TLead extends LeadWorkflowLead> = {
    lead: TLead;
    nextLabels: string[];
    contactAttributePatch?: UnknownRecord;
    conversationAttributePatch?: UnknownRecord;
    rawPayload: UnknownRecord;
    successMessage: string;
    /**
     * El refetch global (refetchContext/refetchDashboard) existe para que un cambio de
     * ETIQUETA se refleje en KPIs/embudo en toda la app. El toggle de `agente` (seguimiento
     * manual) no cambia ninguna etiqueta ni afecta el embudo: replaceConversation() ya deja
     * esa conversación al día en el estado local. Sin este flag, Calidad dispara ese refetch
     * global en cada click — pone `loading=true` en todo el dashboard y, como
     * LeadScoringLayer muestra un spinner de pantalla completa mientras `loading` es true,
     * el diálogo de historial (con el checkbox) se desmonta a medio toggle y queda
     * "bugeado". Seguimiento no lo sufre porque su `loading` viene de un hook de datos
     * propio, no del contexto global.
     */
    skipGlobalRefetch?: boolean;
};

export type UseLeadWorkflowUpdateParams = {
    replaceConversation: (conversation: MinifiedConversation) => Promise<void>;
    refetchContext: () => Promise<void>;
    refetchDashboard?: () => Promise<unknown> | void;
};

const reconcileConversationSnapshot = async (conversationId: number, remainingRetries = 1): Promise<void> => {
    try {
        const { error } = await supabase.functions.invoke("chatwoot-repair-conversations", {
            body: {
                ids: [conversationId],
                limit: 1,
                batch_size: 1,
            },
        });

        if (error) throw error;
    } catch (reconcileError) {
        console.error(`Server-side conversation reconcile failed for ${conversationId}:`, reconcileError);
        if (remainingRetries > 0) {
            window.setTimeout(() => {
                void reconcileConversationSnapshot(conversationId, remainingRetries - 1);
            }, 1500);
        }
    }
};

export const useLeadWorkflowUpdate = ({
    replaceConversation,
    refetchContext,
    refetchDashboard,
}: UseLeadWorkflowUpdateParams) => {
    const { organizationId } = useAuth();
    const applyLeadWorkflowUpdate = useCallback(async <TLead extends LeadWorkflowLead>({
        lead,
        nextLabels,
        contactAttributePatch,
        conversationAttributePatch,
        rawPayload,
        successMessage,
        skipGlobalRefetch = false,
    }: LeadWorkflowUpdateParams<TLead>) => {
        const {
            contactId,
            hasContactPatch,
            hasConversationPatch,
            nextContactAttrs,
            nextConversationAttrs,
            nextResolvedAttrs,
        } = buildLeadWorkflowAttributeState(lead, contactAttributePatch, conversationAttributePatch);

        if (hasConversationPatch) {
            await chatwootService.updateConversationCustomAttributes(lead.id, nextConversationAttrs);
        }

        if (hasContactPatch) {
            await chatwootService.updateContact(contactId, {
                custom_attributes: nextContactAttrs,
            });
        }

        await chatwootService.updateConversationLabels(lead.id, nextLabels);

        try {
            if (!organizationId) throw new Error("No se pudo resolver la organización del lead.");
            await labelEventClient.recordConversationLabelChange({
                organizationId,
                conversationId: lead.id,
                previousLabels: lead.labels || [],
                nextLabels,
                eventSource: "dashboard",
                rawPayload,
            });
        } catch (labelEventError) {
            console.error("Local label event sync failed after successful Chatwoot update:", labelEventError);
        }

        const [freshConversation] = await hybridConversationRepository.refreshConversationDetailsById([lead.id]);
        if (!freshConversation) {
            throw new Error("No se pudo obtener el estado final del lead.");
        }

        await replaceConversation({
            ...freshConversation,
            custom_attributes: nextResolvedAttrs,
        });

        toast.success(successMessage);

        void reconcileConversationSnapshot(lead.id);
        if (!skipGlobalRefetch) {
            void Promise.allSettled([refetchContext(), refetchDashboard?.()]);
        }
    }, [organizationId, replaceConversation, refetchContext, refetchDashboard]);

    return { applyLeadWorkflowUpdate };
};
