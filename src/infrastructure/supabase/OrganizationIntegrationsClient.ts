import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";

export interface OrganizationIntegrationsStatus {
    chatwootConfigured: boolean;
    chatwootAccountId: number | null;
    webhookConfigured: boolean;
    webhookUrl: string | null;
    openaiConfigured: boolean;
    /** Meta del cliente en staging por organización (se copia a cw.* al activar Chatwoot). */
    metaAdsConfigured: boolean;
    metaCapiConfigured: boolean;
}

interface StatusResponse {
    ok: boolean;
    error?: string;
    status: OrganizationIntegrationsStatus;
    warning?: string;
}

export interface SaveChatwootCredentialsResult {
    status: OrganizationIntegrationsStatus;
    warning: string | null;
}

const FUNCTION_NAME = "organization-integrations-api";

export const getIntegrationsStatus = async (): Promise<OrganizationIntegrationsStatus> => {
    const result = await invokeAuthenticatedFunction<StatusResponse>(FUNCTION_NAME, { action: "get_status" });
    if (!result.ok) throw new Error(result.error || "No se pudo obtener el estado de las integraciones.");
    return result.status;
};

export const saveChatwootCredentials = async (apiToken: string, accountId: number): Promise<SaveChatwootCredentialsResult> => {
    const result = await invokeAuthenticatedFunction<StatusResponse>(FUNCTION_NAME, {
        action: "save_chatwoot_credentials",
        apiToken,
        accountId,
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron guardar las credenciales de Chatwoot.");
    return { status: result.status, warning: result.warning ?? null };
};

// Opción B: cada cliente conecta y paga su propia cuenta de OpenAI.
export const saveReportsOpenAiKey = async (apiKey: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<StatusResponse>(FUNCTION_NAME, {
        action: "save_reports_openai_key",
        apiKey,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo guardar la API key de OpenAI.");
};

// Meta del cliente durante el onboarding (staging por organización — la
// cuenta de Chatwoot aún no existe; Simplia la crea después desde /admin).
export const savePendingMetaAds = async (adAccountId: string, token: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<StatusResponse>(FUNCTION_NAME, {
        action: "save_pending_meta_ads",
        adAccountId,
        token,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo guardar Meta Ads Insights.");
};

export const savePendingMetaCapi = async (datasetId: string, eventSourceUrl: string, systemName: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<StatusResponse>(FUNCTION_NAME, {
        action: "save_pending_meta_capi",
        datasetId,
        eventSourceUrl,
        systemName,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo guardar Meta CAPI.");
};

/** Avisa a Simplia que el negocio completó sus 3 integraciones (idempotente). */
export const requestActivation = async (): Promise<void> => {
    const result = await invokeAuthenticatedFunction<StatusResponse>(FUNCTION_NAME, {
        action: "request_activation",
    });
    if (!result.ok) throw new Error(result.error || "No se pudo solicitar la activación.");
};
