import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";
import type { EditableTermsDocument } from "@/domain/legal/termsEditor";

// /admin → Legal (2026-12-23). Las acciones viven en organization-integrations-api y exigen la capacidad interna
// `manage_legal_documents`; publicar exige además el step-up atado al texto exacto. Pruebas y producción tienen
// siempre el mismo texto: publicar aquí lo copia al otro entorno (legal-terms-sync; docs/legal/README.md).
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
    /** Copiada desde el otro entorno: «production» o «staging». */
    syncedFrom: string | null;
}

/** Cómo está el mismo documento en el otro entorno. */
export interface PeerDocumentStatus {
    state: "same" | "different" | "missing";
    version: string | null;
    title: string | null;
    contentHash: string | null;
    effectiveAt: string | null;
}

export interface LegalSyncStatus {
    environment: "production" | "staging";
    peerEnvironment: "production" | "staging";
    /** «producción» o «pruebas». */
    peerLabel: string;
    /** Si se pudo comparar con el otro entorno. */
    available: boolean;
    reason: "not_configured" | "not_deployed" | "unreachable" | "rejected" | null;
    message: string | null;
}

export interface LegalDocumentEntry extends EditableTermsDocument {
    active: (TermsVersionSummary & { contentMd: string; contentHash: string }) | null;
    history: TermsVersionSummary[];
    /** Null si no se pudo comparar con el otro entorno. */
    peer: PeerDocumentStatus | null;
}

export interface LegalDocumentsList {
    documents: LegalDocumentEntry[];
    /** La frase de la casilla del checkout: los contratos deben conservarla al pie de la letra. */
    checkoutPhrase: string;
    sync: LegalSyncStatus | null;
}

/** Qué pasó con la copia al otro entorno después de publicar. */
export interface TermsCopyResult {
    ok: boolean;
    peerLabel: string;
    status: string;
    message: string | null;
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
    return { documents: result.documents ?? [], checkoutPhrase: result.checkoutPhrase ?? "", sync: result.sync ?? null };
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
): Promise<{ version: string; effectiveAt: string | null; copy: TermsCopyResult | null }> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { published?: { version?: string; effectiveAt?: string }; sync?: TermsCopyResult }>(
        FUNCTION_NAME,
        { action: "admin_publish_terms_document", ...publishTermsStepUpPayload(input), reason: input.reason, stepUpChallengeId },
    );
    if (!result.ok) throw new Error(result.error || "No se pudo publicar la versión.");
    return { version: result.published?.version ?? input.version, effectiveAt: result.published?.effectiveAt ?? null, copy: result.sync ?? null };
};

/** «Copiar a …» (push: lo de aquí al otro entorno) o «Traer de …» (pull: lo del otro entorno aquí). */
export interface SyncTermsInput {
    code: string;
    direction: "push" | "pull";
    /** La versión y la huella que se ven en pantalla: si cambiaron, el servidor pide recargar. */
    version: string;
    contentHash: string;
}

/** El payload exacto al que se ata el step-up de la copia. */
export const syncTermsStepUpPayload = (input: SyncTermsInput) => ({
    code: input.code,
    direction: input.direction,
    version: input.version,
    contentHash: input.contentHash,
});

export const syncTermsDocument = async (input: SyncTermsInput, stepUpChallengeId: string): Promise<{ status: string; version: string }> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { status?: string; version?: string }>(FUNCTION_NAME, {
        action: "admin_sync_terms_document",
        ...syncTermsStepUpPayload(input),
        stepUpChallengeId,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo igualar el documento.");
    return { status: result.status ?? "published", version: result.version ?? input.version };
};
