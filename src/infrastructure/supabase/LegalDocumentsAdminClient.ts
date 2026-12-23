import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";
import type { EditableTermsDocument } from "@/domain/legal/termsEditor";

// /admin → Legal (2026-12-23). Las acciones viven en organization-integrations-api y exigen la capacidad interna
// `manage_legal_documents`; publicar exige además el step-up atado al texto exacto.
const FUNCTION_NAME = "organization-integrations-api";

export const LEGAL_DOCUMENTS_QUERY_KEY = ["admin", "legal-documents"] as const;

interface BaseResponse {
    ok: boolean;
    error?: string;
}

export interface TermsVersionSummary {
    id: string;
    version: string;
    title: string;
    status: "active" | "archived" | string;
    effectiveAt: string | null;
    /** Publicada desde /admin → Legal (si no, vino de una migración del repositorio). */
    publishedFromAdmin: boolean;
    publishedBy: string | null;
    reason: string | null;
}

export interface LegalDocumentEntry extends EditableTermsDocument {
    active: (TermsVersionSummary & { contentMd: string }) | null;
    history: TermsVersionSummary[];
}

export interface LegalDocumentsList {
    documents: LegalDocumentEntry[];
    /** La frase de la casilla del checkout: los contratos deben conservarla al pie de la letra. */
    checkoutPhrase: string;
}

export interface TermsVersionContent {
    id: string;
    code: string;
    version: string;
    title: string;
    contentMd: string;
    status: string;
    effectiveAt: string | null;
}

export interface PublishTermsInput {
    code: string;
    baseDocumentId: string;
    version: string;
    title: string;
    contentMd: string;
    reason: string;
}

/** El payload exacto al que se ata el step-up: el servidor lo recalcula con los mismos valores. */
export const publishTermsStepUpPayload = (input: PublishTermsInput) => ({
    code: input.code,
    baseDocumentId: input.baseDocumentId,
    version: input.version,
    title: input.title,
    contentMd: input.contentMd,
});

export const listLegalDocuments = async (): Promise<LegalDocumentsList> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & Partial<LegalDocumentsList>>(FUNCTION_NAME, {
        action: "admin_list_terms_documents",
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron cargar los documentos legales.");
    return { documents: result.documents ?? [], checkoutPhrase: result.checkoutPhrase ?? "" };
};

export const getTermsVersion = async (documentId: string): Promise<TermsVersionContent> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { document?: TermsVersionContent }>(FUNCTION_NAME, {
        action: "admin_get_terms_document",
        documentId,
    });
    if (!result.ok || !result.document) throw new Error(result.error || "No se pudo abrir esa versión.");
    return result.document;
};

export const publishTermsDocument = async (
    input: PublishTermsInput,
    stepUpChallengeId: string,
): Promise<{ version: string; effectiveAt: string | null }> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { published?: { version?: string; effectiveAt?: string } }>(
        FUNCTION_NAME,
        { action: "admin_publish_terms_document", ...publishTermsStepUpPayload(input), reason: input.reason, stepUpChallengeId },
    );
    if (!result.ok) throw new Error(result.error || "No se pudo publicar la versión.");
    return { version: result.published?.version ?? input.version, effectiveAt: result.published?.effectiveAt ?? null };
};
