import { useCallback } from "react";
import { toast } from "sonner";
import { chatwootService } from "@/services/ChatwootService";
import type { MinifiedConversation } from "@/services/StorageService";
import { hybridConversationRepository } from "@/infrastructure/conversation/HybridConversationRepository";
import { supabase } from "@/lib/supabase";
import { ensureActingForMember } from "@/hooks/useActingForMember";
import type { UnknownRecord } from "@/domain/common/types";
import { useAuth } from "@/context/useAuth";
import {
    buildLeadWorkflowAttributeState,
    buildPatchedConversationAttributes,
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
    const { isAdminViewingAs } = useAuth();
    const applyLeadWorkflowUpdate = useCallback(async <TLead extends LeadWorkflowLead>({
        lead,
        nextLabels,
        contactAttributePatch,
        conversationAttributePatch,
        successMessage,
        skipGlobalRefetch = false,
    }: LeadWorkflowUpdateParams<TLead>) => {
        // Simplia mirando el negocio: a nombre de qué miembro (fase 2, 2026-12-01). Antes de tocar nada.
        ensureActingForMember(isAdminViewingAs);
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
            }, { leadConversationId: lead.id });
        }

        // El toggle de `agente` (seguimiento manual) manda nextLabels = lead.labels: nada
        // cambia. Antes esto igual llamaba al endpoint de etiquetas de Chatwoot en cada
        // click — una llamada entera (ida y vuelta por chatwoot-proxy) que no hacía nada,
        // y que sumada al refetch de abajo explicaba buena parte de la demora del toggle.
        const previousLabels = lead.labels || [];
        const labelsChanged = previousLabels.length !== nextLabels.length
            || [...previousLabels].sort().some((label, index) => label !== [...nextLabels].sort()[index]);

        if (labelsChanged) {
            await chatwootService.updateConversationLabels(lead.id, nextLabels);
        }

        // Aquí había una escritura desde el navegador a `cw.conversation_label_events_v2` que fallaba SIEMPRE
        // («permission denied»: `authenticated` solo tiene SELECT; comprobado, 0 de 665 filas con
        // event_source = 'dashboard'). Se quitó el 2026-12-01. El evento lo escribe el webhook de Chatwoot, y quién
        // lo hizo queda en `organization_action_log` desde chatwoot-proxy (schedule_human_appointment,
        // register_sale, change_lead_stage), con nombre y sin poder falsificarse.

        // Releer la conversación completa desde Chatwoot es OTRA ida y vuelta por
        // chatwoot-proxy, necesaria cuando cambió una etiqueta o un atributo de la
        // CONVERSACIÓN (afecta el embudo/KPIs en todas partes). El toggle de `agente` solo
        // toca un atributo del CONTACTO: no hay nada nuevo que traer de Chatwoot que `lead`
        // no tenga ya, así que reusarlo ahorra la llamada más lenta de las tres.
        // reconcileConversationSnapshot(lead.id), abajo, corrige en segundo plano cualquier
        // otro cambio concurrente que se hubiera perdido.
        const needsFreshRefresh = labelsChanged || hasConversationPatch;
        const freshConversation = needsFreshRefresh
            ? (await hybridConversationRepository.refreshConversationDetailsById([lead.id]))[0]
            // `lead` es Partial<MinifiedConversation>: le faltan campos por tipo, pero
            // replaceConversation() los MERGEA sobre el registro completo que ya existe en
            // el estado local (nunca lo reemplaza entero), así que en runtime es seguro.
            : (lead as unknown as MinifiedConversation);
        if (!freshConversation) {
            throw new Error("No se pudo obtener el estado final del lead.");
        }

        // replaceConversation() MERGEA este objeto sobre el registro que ya está en el
        // estado, así que qué fuentes de atributos hay que parchear se decide sobre la
        // unión de los dos: el refetch vivo de Chatwoot no trae las columnas separadas
        // del snapshot, y el snapshot no trae meta.sender. Si se mira solo uno, la copia
        // vieja de la otra fuente sobrevive al merge y vuelve a ganar en la lectura.
        const attributePatch = buildPatchedConversationAttributes(
            { ...(lead as unknown as UnknownRecord), ...(freshConversation as unknown as UnknownRecord) } as unknown as LeadWorkflowLead,
            { nextContactAttrs, nextConversationAttrs, nextResolvedAttrs },
        );

        await replaceConversation({
            ...freshConversation,
            ...attributePatch,
        } as MinifiedConversation);

        toast.success(successMessage);

        void reconcileConversationSnapshot(lead.id);
        if (!skipGlobalRefetch) {
            void Promise.allSettled([refetchContext(), refetchDashboard?.()]);
        }
    }, [isAdminViewingAs, replaceConversation, refetchContext, refetchDashboard]);

    return { applyLeadWorkflowUpdate };
};
