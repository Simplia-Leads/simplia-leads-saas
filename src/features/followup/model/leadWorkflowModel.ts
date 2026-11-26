import type { MinifiedConversation } from "../../../services/StorageService";
import { type UnknownRecord, isRecord } from "../../../domain/common/types";
import { getContactCustomAttributes, getConversationCustomAttributes } from "../../../domain/lead";

export type LeadWorkflowLead = Partial<MinifiedConversation> & {
    id: number;
    labels?: string[];
    custom_attributes?: UnknownRecord;
    meta?: {
        sender?: {
            id?: number | string;
        };
    };
};

export type LeadWorkflowAttributeState = {
    contactId: number;
    hasContactPatch: boolean;
    hasConversationPatch: boolean;
    nextContactAttrs: UnknownRecord;
    nextConversationAttrs: UnknownRecord;
    nextResolvedAttrs: UnknownRecord;
};

export const resolveLeadWorkflowContactId = (lead: LeadWorkflowLead) => {
    const contactId = Number(lead.meta?.sender?.id);
    return Number.isFinite(contactId) && contactId > 0 ? contactId : null;
};

export const buildLeadWorkflowAttributeState = (
    lead: LeadWorkflowLead,
    contactAttributePatch: UnknownRecord = {},
    conversationAttributePatch: UnknownRecord = {},
): LeadWorkflowAttributeState => {
    const contactId = resolveLeadWorkflowContactId(lead);
    if (!contactId) {
        throw new Error("No se encontró el contacto asociado a este lead.");
    }

    const currentContactAttrs = getContactCustomAttributes(lead);
    const currentConversationAttrs = getConversationCustomAttributes(lead);
    const hasContactPatch = Object.keys(contactAttributePatch).length > 0;
    const hasConversationPatch = Object.keys(conversationAttributePatch).length > 0;

    const nextContactAttrs = {
        ...currentContactAttrs,
        ...contactAttributePatch,
    };
    const nextConversationAttrs = {
        ...currentConversationAttrs,
        ...conversationAttributePatch,
    };
    const nextResolvedAttrs = {
        ...(lead.custom_attributes || {}),
        ...nextContactAttrs,
        ...nextConversationAttrs,
    };

    return {
        contactId,
        hasContactPatch,
        hasConversationPatch,
        nextContactAttrs,
        nextConversationAttrs,
        nextResolvedAttrs,
    };
};

export type PatchedConversationAttributes = {
    custom_attributes: UnknownRecord;
    resolved_custom_attributes?: UnknownRecord;
    contact_custom_attributes?: UnknownRecord;
    conversation_custom_attributes?: UnknownRecord;
    meta?: UnknownRecord;
};

/**
 * resolveLeadAttributes() lee TRES fuentes con precedencia
 * snapshot < contacto < conversación. Escribir de vuelta solo `custom_attributes`
 * —la de MENOR precedencia— dejaba que la copia vieja de
 * `contact_custom_attributes` (o de `meta.sender.custom_attributes`, en los leads
 * que vienen vivos de Chatwoot) ganara en la lectura: el guardado en Chatwoot era
 * correcto, pero el panel seguía pintando el valor de ANTES del click. Era la causa
 * real de que el checkbox de seguimiento manual mostrara lo contrario del toast.
 *
 * Se parchea cada fuente que el lead YA traía, y ninguna que no traía: inventar una
 * columna separada donde no la había cambiaría de rama dentro del propio resolver.
 */
export const buildPatchedConversationAttributes = (
    lead: LeadWorkflowLead,
    state: Pick<LeadWorkflowAttributeState, "nextContactAttrs" | "nextConversationAttrs" | "nextResolvedAttrs">,
): PatchedConversationAttributes => {
    const patch: PatchedConversationAttributes = {
        custom_attributes: state.nextResolvedAttrs,
    };

    if (isRecord(lead?.resolved_custom_attributes)) {
        patch.resolved_custom_attributes = state.nextResolvedAttrs;
    }

    if (isRecord(lead?.contact_custom_attributes)) {
        patch.contact_custom_attributes = state.nextContactAttrs;
    }

    if (isRecord(lead?.conversation_custom_attributes)) {
        patch.conversation_custom_attributes = state.nextConversationAttrs;
    }

    if (isRecord(lead?.meta?.sender)) {
        patch.meta = {
            ...(lead.meta as UnknownRecord),
            sender: {
                ...(lead.meta?.sender as UnknownRecord),
                custom_attributes: state.nextContactAttrs,
            },
        };
    }

    return patch;
};
