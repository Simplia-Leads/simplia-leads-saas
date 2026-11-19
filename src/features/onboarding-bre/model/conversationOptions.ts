import type { ContactOfferMoment } from "@/domain/bre/contactOffer";
import type { QualifyingTree } from "@/domain/bre/qualifyingTree";

/** «Cómo conversa el asistente» (Plan 7, 2026-11-19): las dos opciones de conversación del onboarding. */
export interface ConversationOptionsDraft {
    splitLeadRequest: boolean;
    contactOffer: { enabled: boolean; text: string; moment: ContactOfferMoment };
}

/** Lo guardado en `bre.qualifying_config` (viaja en el árbol del proyecto); sin fila, todo apagado. */
export const conversationOptionsFromTree = (tree: QualifyingTree | null | undefined): ConversationOptionsDraft => ({
    splitLeadRequest: tree?.config.splitLeadRequest === true,
    contactOffer: {
        enabled: tree?.config.offerContactEnabled === true,
        text: tree?.config.offerContactText ?? "",
        moment: tree?.config.offerContactMoment === "data" ? "data" : "booking",
    },
});
