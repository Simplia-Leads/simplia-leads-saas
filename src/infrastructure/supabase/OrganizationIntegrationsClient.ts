import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";

export interface OrganizationIntegrationsStatus {
    chatwootConfigured: boolean;
    chatwootAccountId: number | null;
    webhookConfigured: boolean;
    webhookUrl: string | null;
    openaiConfigured: boolean;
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

export const saveReportsOpenAiKey = async (apiKey: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<StatusResponse>(FUNCTION_NAME, {
        action: "save_reports_openai_key",
        apiKey,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo guardar la API key de OpenAI.");
};
