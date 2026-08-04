import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";

export interface OrganizationIntegrationsStatus {
    /** Credencial guardada; no implica que la sincronización inicial haya terminado. */
    chatwootConfigured: boolean;
    chatwootAccountId: number | null;
    chatwootBaseUrl: string | null;
    /** Fuente de verdad del servidor: prueba iniciada o suscripción operativa. */
    dashboardActive: boolean;
    webhookConfigured: boolean;
    webhookUrl: string | null;
    /** Clave de OpenAI del BOT: la crea y paga el negocio, la ingresa en su configuración inicial (alimenta n8n). */
    openaiBotConfigured: boolean;
    /** Clave de OpenAI de la APP: la crea Simplia en su Project por cliente y la carga en /admin al activar. */
    openaiAppConfigured: boolean;
    /** Meta del cliente en staging por organización (se copia a cw.* al activar Chatwoot). */
    metaAdsConfigured: boolean;
    metaCapiConfigured: boolean;
    /** Objetivo operativo del proyecto BRE más reciente; Calendar + Gmail aplican a ambos objetivos. */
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

// El negocio trae su propio cliente OAuth2 de Google Cloud para Calendar +
// Gmail; la credencial se auto-provisiona en n8n del lado del servidor.
export const saveGoogleCalendarCredential = async (clientId: string, clientSecret: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<StatusResponse>(FUNCTION_NAME, {
        action: "save_google_calendar_credential",
        clientId,
        clientSecret,
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron guardar las credenciales de Google Calendar y Gmail.");
};

/**
 * Guarda la API key de OpenAI del propio negocio. Alimenta EXCLUSIVAMENTE el
 * bot conversacional de n8n (citas y reuniones): el consumo se factura a la
 * cuenta de OpenAI del negocio, no a la de Simplia. Todo lo de la app corre con
 * una clave aparte que carga Simplia en /admin.
 */
export const saveBotOpenAiKey = async (apiKey: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<StatusResponse>(FUNCTION_NAME, {
        action: "save_bot_openai_key",
        apiKey,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo guardar la API key de OpenAI.");
};

/** Avisa a Simplia que el negocio completó sus integraciones obligatorias (idempotente). */
export const requestActivation = async (): Promise<void> => {
    const result = await invokeAuthenticatedFunction<StatusResponse>(FUNCTION_NAME, {
        action: "request_activation",
    });
    if (!result.ok) throw new Error(result.error || "No se pudo solicitar la activación.");
};

// ---------------------------------------------------------------------------
// /integraciones — canales self-service de Chatwoot (Telegram, Sitio web).
// Free trial vs pagado: docs/business/SL-PMO-011. El gate real vive en el
// backend (403 en create_website_channel/cupo de Telegram); estos tipos solo
// reflejan lo que la Edge Function ya decidió.
// ---------------------------------------------------------------------------

export type ChatwootChannelType = "telegram" | "web_widget";

export interface ChatwootChannel {
    id: number;
    name: string;
    channelType: ChatwootChannelType;
    websiteUrl: string | null;
    createdBySimpliaLeads: boolean;
}

interface ListChannelsResponse {
    ok: boolean;
    error?: string;
    channels: ChatwootChannel[];
    chatwootConfigured: boolean;
}

export const listChannels = async (): Promise<{ channels: ChatwootChannel[]; chatwootConfigured: boolean }> => {
    const result = await invokeAuthenticatedFunction<ListChannelsResponse>(FUNCTION_NAME, {
        action: "list_channels",
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron listar los canales.");
    return { channels: result.channels, chatwootConfigured: result.chatwootConfigured };
};

interface CreateChannelResponse {
    ok: boolean;
    error?: string;
    channel: { id: number; name: string; channelType: ChatwootChannelType; websiteToken?: string; baseUrl?: string };
}

export const createTelegramChannel = async (name: string, botToken: string) => {
    const result = await invokeAuthenticatedFunction<CreateChannelResponse>(FUNCTION_NAME, {
        action: "create_telegram_channel",
        name,
        botToken,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo conectar el canal de Telegram.");
    return result.channel;
};

export interface CreateWebsiteChannelParams {
    name: string;
    websiteUrl: string;
    welcomeTitle?: string;
    welcomeTagline?: string;
    widgetColor?: string;
}

export const createWebsiteChannel = async (params: CreateWebsiteChannelParams) => {
    const result = await invokeAuthenticatedFunction<CreateChannelResponse>(FUNCTION_NAME, {
        action: "create_website_channel",
        ...params,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo conectar el canal de Sitio web.");
    return result.channel;
};

export const deleteChannel = async (inboxId: number): Promise<void> => {
    const result = await invokeAuthenticatedFunction<StatusResponse>(FUNCTION_NAME, {
        action: "delete_channel",
        inboxId,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo eliminar el canal.");
};
