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
    /** Objetivo operativo del proyecto bre más reciente del negocio; Google Calendar solo aplica cuando es "meetings". */
    operationalObjective: "appointments" | "meetings" | null;
    /** Client ID/Secret guardados en n8n — no implica que ya se completó el consentimiento de Google. */
    googleCalendarCredentialSaved: boolean;
    /** Conectado de verdad con Google (gatea el acordeón/request_activation). */
    googleCalendarConfigured: boolean;
    /** No es secreto — viaja en la URL de autorización de Google de todas formas. Solo presente si credentialSaved && !configured. */
    googleCalendarClientId: string | null;
    /** Token de estado firmado, expira en 10 min. Solo presente si credentialSaved && !configured. */
    googleCalendarOAuthStateToken: string | null;
    /** URL de callback a mostrar en "Authorized redirect URIs" de Google Cloud Console — calculada por el backend. */
    googleCalendarOAuthRedirectUrl: string;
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
    // appOrigin se firma en el state de OAuth de Google Calendar para que el
    // callback devuelva al usuario a ESTE dominio exacto (donde corre el
    // wizard), sin depender de una URL hardcodeada por entorno.
    const appOrigin = typeof window !== "undefined" ? window.location.origin : "";
    const result = await invokeAuthenticatedFunction<StatusResponse>(FUNCTION_NAME, { action: "get_status", appOrigin });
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

// Opción B también para reuniones: el negocio trae su propio cliente OAuth2
// de Google Cloud; la credencial se auto-provisiona en n8n del lado del servidor.
export const saveGoogleCalendarCredential = async (clientId: string, clientSecret: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<StatusResponse>(FUNCTION_NAME, {
        action: "save_google_calendar_credential",
        clientId,
        clientSecret,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo guardar la credencial de Google Calendar.");
};

/** Avisa a Simplia que el negocio completó sus integraciones obligatorias (idempotente). */
export const requestActivation = async (): Promise<void> => {
    const result = await invokeAuthenticatedFunction<StatusResponse>(FUNCTION_NAME, {
        action: "request_activation",
    });
    if (!result.ok) throw new Error(result.error || "No se pudo solicitar la activación.");
};
