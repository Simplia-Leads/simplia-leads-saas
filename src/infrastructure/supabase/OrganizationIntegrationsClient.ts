import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";
import type { OpenAiKeyCheck } from "@/domain/lead/openAiAccountFailure";

export interface OrganizationIntegrationsStatus {
    /** Credencial guardada; no implica que la sincronización inicial haya terminado. */
    chatwootConfigured: boolean;
    chatwootAccountId: number | null;
    chatwootBaseUrl: string | null;
    /** Últimos 4 caracteres del token guardado, nunca el token completo — solo presente si chatwootConfigured. */
    chatwootApiTokenLastFour: string | null;
    /** Calculado por el backend — una conexión Cloud puede guardar "https://app.chatwoot.com" explícitamente en chatwootBaseUrl, así que NUNCA derives self-hosted-ness de ese campo por tu cuenta; usa siempre este. */
    isSelfHosted: boolean;
    /** Fuente de verdad del servidor: prueba iniciada o suscripción operativa. */
    dashboardActive: boolean;
    webhookConfigured: boolean;
    webhookUrl: string | null;
    /** Clave de OpenAI del BOT; en trial puede ser temporal de Simplia. */
    openaiBotConfigured: boolean;
    openaiBotKeySource: "simplia_trial" | "customer" | null;
    /** Clave de OpenAI de la APP: la crea Simplia en su Project por cliente y la carga en /admin al activar. */
    openaiAppConfigured: boolean;
    /**
     * Clave de OpenAI de QA: opcional, la carga Simplia en /admin. Puesta, el asistente la usa SOLO en las
     * conversaciones marcadas como prueba silenciosa, así una corrida de QA no le cobra al negocio.
     */
    openaiQaConfigured: boolean;
    /** Grupo de WhatsApp interno de Simplia para este negocio. */
    whatsappGroup: {
        id: string;
        label: string;
        destination: string;
        status: "active" | "migrated" | "archived";
    } | null;
    /** Meta del cliente en staging por organización (se copia a cw.* al activar Chatwoot). */
    metaAdsConfigured: boolean;
    metaCapiConfigured: boolean;
    pendingTelegramConfigured: boolean;
    pendingWebsiteConfigured: boolean;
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
    microsoftCredentialSaved: boolean;
    microsoftConfigured: boolean;
    microsoftClientId: string | null;
    microsoftTenantId: string | null;
    microsoftConnectedMailbox: string | null;
    microsoftConnectedDisplayName: string | null;
    microsoftOAuthStateToken: string | null;
    microsoftOAuthRedirectUrl: string;
    emailProvider: "google" | "microsoft";
    calendarProvider: "google" | "microsoft";
    /**
     * Último fallo al crear el evento del calendario (token vencido, suscripción cancelada, cuenta sin buzón).
     * La reserva se guardó igual; el aviso dura hasta reconectar o desconectar el proveedor (2026-10-28).
     */
    calendarFailure?: { provider: "google" | "microsoft"; at: string; message: string } | null;
    /** Solo importa en self-hosted; en Cloud compartido siempre true. Habilita el enlace a Chatwoot para Facebook/Instagram/WhatsApp Embedded Signup. */
    metaOauthAppReady: boolean;
    /** Igual que metaOauthAppReady, pero para la TikTok Developer App. */
    tiktokOauthAppReady: boolean;
    /** Correo de la cuenta administradora que Simplia ya usa en este Chatwoot — nunca una cuenta nueva por conexión. */
    chatwootAdminEmail: string | null;
    /** true si además del correo ya se guardó el password (Cloud) o la clave de Platform API (self-hosted) que ese correo necesita. */
    chatwootAdminLoginConfigured: boolean;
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

export const savePendingMetaCapi = async (
    datasetId: string,
    eventSourceUrl: string,
    systemName: string,
    // Opcional: la cuenta de WhatsApp Business del negocio. Con ella, al activar la
    // organizacion se deja lista la atribucion de los anuncios de clic a WhatsApp.
    whatsappBusinessAccountId = "",
): Promise<void> => {
    const result = await invokeAuthenticatedFunction<StatusResponse>(FUNCTION_NAME, {
        action: "save_pending_meta_capi",
        datasetId,
        eventSourceUrl,
        systemName,
        whatsappBusinessAccountId,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo guardar Meta CAPI.");
};

export const savePendingTelegram = async (name: string, botToken: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<{ ok: boolean; error?: string }>(FUNCTION_NAME, {
        action: "save_pending_telegram",
        name,
        botToken,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo preparar Telegram.");
};

export const savePendingWebsite = async (params: CreateWebsiteChannelParams): Promise<void> => {
    const result = await invokeAuthenticatedFunction<{ ok: boolean; error?: string }>(FUNCTION_NAME, {
        action: "save_pending_website",
        ...params,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo preparar el canal del sitio web.");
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

export const saveMicrosoftCredential = async (tenantId: string, clientId: string, clientSecret: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<StatusResponse>(FUNCTION_NAME, {
        action: "save_microsoft_credential",
        tenantId,
        clientId,
        clientSecret,
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron guardar las credenciales de Microsoft 365.");
};

export const setIntegrationProviders = async (providers: {
    emailProvider: "google" | "microsoft";
    calendarProvider: "google" | "microsoft";
}): Promise<void> => {
    const result = await invokeAuthenticatedFunction<StatusResponse>(FUNCTION_NAME, {
        action: "set_integration_providers",
        ...providers,
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron cambiar los proveedores activos.");
};

/**
 * Desconecta Gmail/Google Calendar o Outlook/Teams (2026-10-28): borra del vault las credenciales de ESE proveedor.
 * El negocio sigue agendando en modo «sin correo». La clave de OpenAI del bot no se puede quitar desde aquí.
 */
export const disconnectEmailCalendarProvider = async (provider: "google" | "microsoft"): Promise<void> => {
    const result = await invokeAuthenticatedFunction<StatusResponse>(FUNCTION_NAME, {
        action: "disconnect_email_calendar_provider",
        provider,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo desconectar el proveedor.");
};

/**
 * Guarda la API key de OpenAI del propio negocio. Alimenta EXCLUSIVAMENTE el
 * bot conversacional de n8n (citas y reuniones): el consumo se factura a la
 * cuenta de OpenAI del negocio, no a la de Simplia. Todo lo de la app corre con
 * una clave aparte que carga Simplia en /admin.
 */
export const saveBotOpenAiKey = async (apiKey: string): Promise<OpenAiKeyCheck> => {
    // Desde el 2026-12-02 el servidor la prueba con OpenAI: una clave rechazada vuelve como error (no se guarda) y
    // una cuenta sin saldo se guarda con `keyCheck: "no_credit"` para avisarle al negocio en el momento.
    const result = await invokeAuthenticatedFunction<StatusResponse & { keyCheck?: OpenAiKeyCheck }>(FUNCTION_NAME, {
        action: "save_bot_openai_key",
        apiKey,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo guardar la API key de OpenAI.");
    return result.keyCheck ?? "unverified";
};

/** Avisa a Simplia que el negocio completó sus integraciones obligatorias (idempotente). */
export const requestActivation = async (): Promise<void> => {
    const result = await invokeAuthenticatedFunction<StatusResponse>(FUNCTION_NAME, {
        action: "request_activation",
    });
    if (!result.ok) throw new Error(result.error || "No se pudo solicitar la activación.");
};

// ---------------------------------------------------------------------------
// /integraciones — canales de Chatwoot (SL-PMO-013).
//
// El backend devuelve TODOS los inboxes de la cuenta (no una lista blanca de
// tipos) más las señales de salud en crudo; quien las clasifica es
// src/domain/channels/channelHealth.ts. El gate de plan real vive en la Edge
// Function; estos tipos solo reflejan lo que ya decidió.
// ---------------------------------------------------------------------------

import type { ChannelSlug } from "@/domain/channels/channelCatalog";
import type { ChannelProviderStatus } from "@/domain/channels/channelHealth";
import type { WebsiteWhatsAppInvite } from "@/domain/channels/websiteWhatsAppInvite";

export type ChatwootChannelType = ChannelSlug;

export interface ChatwootChannel {
    id: number;
    name: string;
    channelType: ChannelSlug;
    /** Valor original de Chatwoot, p. ej. "Channel::Telegram". */
    chatwootChannelType: string;
    /** Nombre legible cuando el tipo no está en el catálogo; null si sí lo está. */
    unknownChannelLabel: string | null;
    websiteUrl: string | null;
    /** Token público del widget web; se incrusta en el sitio y no es una credencial privada. */
    websiteToken: string | null;
    /** Instancia de Chatwoot usada para construir el snippet del widget. */
    baseUrl: string | null;
    phoneNumber: string | null;
    provider: string | null;
    reauthorizationRequired: boolean;
    createdBySimpliaLeads: boolean;
    lastInboundAt: string | null;
    /**
     * Asistente de Ventas encendido en este canal (2026-12-02). Apagado, el asistente no responde
     * ni manda recordatorios aquí; lo atiende el equipo. Sin dato = encendido.
     */
    botEnabled: boolean;
    /**
     * Aviso «estamos fuera de horario» con el asistente encendido (2026-12-15). Informa y nada más: no retiene
     * el mensaje. Sin dato (función sin desplegar) = encendido, que es lo que hacía antes.
     */
    offHoursNoticeEnabled: boolean;
    /** Aviso «te responderemos lo antes posible» con el asistente apagado. Sin dato = apagado. */
    botOffNoticeEnabled: boolean;
    /**
     * Invitación a WhatsApp del canal Sitio web (2026-12-15): el primer mensaje de cada conversación nueva la
     * recibe una sola vez. `null` en los demás canales; sin dato (función sin desplegar) = apagada.
     */
    websiteWhatsAppInvite: WebsiteWhatsAppInvite | null;
}

/** Por qué no se pudieron leer los canales, cuando el fallo es de Chatwoot. */
export type ChannelsFailure = "credentials_rejected" | "unreachable" | "provider_error";

export interface ChannelsSnapshot {
    channels: ChatwootChannel[];
    chatwootConfigured: boolean;
    planTier: "trial" | "paid" | null;
    providerStatusBySlug: Partial<Record<ChannelSlug, ChannelProviderStatus | null>>;
    providerLastSuccessAt: string | null;
    /** Si la Meta App necesaria para Facebook/Instagram/WhatsApp Embedded Signup ya está lista (self-hosted) o no aplica (Cloud compartido). */
    metaOauthAppReady: boolean;
    /** Igual que metaOauthAppReady, pero para la TikTok Developer App. */
    tiktokOauthAppReady: boolean;
    /** Presente solo si Chatwoot rechazó o no respondió la petición. */
    failure: ChannelsFailure | null;
    failureMessage: string | null;
}

interface ListChannelsResponse {
    ok: boolean;
    error?: string;
    failure?: ChannelsFailure;
    channels?: ChatwootChannel[];
    chatwootConfigured?: boolean;
    planTier?: "trial" | "paid";
    providerStatusBySlug?: Partial<Record<ChannelSlug, ChannelProviderStatus | null>>;
    providerLastSuccessAt?: string | null;
    metaOauthAppReady?: boolean;
    tiktokOauthAppReady?: boolean;
}

export const listChannels = async (): Promise<ChannelsSnapshot> => {
    const result = await invokeAuthenticatedFunction<ListChannelsResponse>(FUNCTION_NAME, {
        action: "list_channels",
    });

    // Un fallo de Chatwoot NO es una excepción de la página: llega como estado
    // para que /integraciones pueda explicar qué pasa y qué hacer, en vez de
    // mostrar un texto técnico rojo.
    if (!result.ok && result.failure) {
        return {
            channels: [],
            chatwootConfigured: true,
            planTier: null,
            providerStatusBySlug: {},
            providerLastSuccessAt: null,
            metaOauthAppReady: true,
            tiktokOauthAppReady: true,
            failure: result.failure,
            failureMessage: result.error ?? null,
        };
    }
    if (!result.ok) throw new Error(result.error || "No se pudieron listar los canales.");

    return {
        // Sin el campo (función todavía sin desplegar) el asistente cuenta como encendido, que es
        // lo que de verdad hace el servidor cuando no hay fila.
        channels: (result.channels ?? []).map((channel) => ({
            ...channel,
            botEnabled: channel.botEnabled !== false,
            offHoursNoticeEnabled: channel.offHoursNoticeEnabled !== false,
            botOffNoticeEnabled: channel.botOffNoticeEnabled === true,
            websiteWhatsAppInvite: channel.websiteWhatsAppInvite ?? null,
        })),
        chatwootConfigured: result.chatwootConfigured ?? false,
        planTier: result.planTier ?? null,
        providerStatusBySlug: result.providerStatusBySlug ?? {},
        providerLastSuccessAt: result.providerLastSuccessAt ?? null,
        metaOauthAppReady: result.metaOauthAppReady ?? true,
        tiktokOauthAppReady: result.tiktokOauthAppReady ?? true,
        failure: null,
        failureMessage: null,
    };
};

interface CreateChannelResponse {
    ok: boolean;
    error?: string;
    channel: { id: number; name: string; channelType: ChannelSlug; websiteToken?: string; baseUrl?: string };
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

export interface CreateWhatsappChannelParams {
    name: string;
    /** Formato internacional con "+". */
    phoneNumber: string;
    phoneNumberId: string;
    businessAccountId: string;
    apiKey: string;
}

export const createWhatsappChannel = async (params: CreateWhatsappChannelParams) => {
    const result = await invokeAuthenticatedFunction<CreateChannelResponse>(FUNCTION_NAME, {
        action: "create_whatsapp_channel",
        ...params,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo conectar el canal de WhatsApp.");
    return result.channel;
};

export interface ReconnectChannelParams {
    inboxId: number;
    channelType: ChannelSlug;
    botToken?: string;
    phoneNumberId?: string;
    businessAccountId?: string;
    apiKey?: string;
}

/** Renueva las credenciales sin borrar el inbox: conserva el historial. */
export const reconnectChannel = async (params: ReconnectChannelParams) => {
    const result = await invokeAuthenticatedFunction<CreateChannelResponse>(FUNCTION_NAME, {
        action: "reconnect_channel",
        ...params,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo reconectar el canal.");
    return result.channel;
};

interface SetChannelBotEnabledResponse {
    ok: boolean;
    error?: string;
    inboxId?: number;
    botEnabled?: boolean;
}

/** Enciende o apaga el Asistente de Ventas en un canal. `channelName` solo sirve para la Actividad. */
export const setChannelBotEnabled = async (inboxId: number, enabled: boolean, channelName?: string): Promise<boolean> => {
    const result = await invokeAuthenticatedFunction<SetChannelBotEnabledResponse>(FUNCTION_NAME, {
        action: "set_channel_bot_enabled",
        inboxId,
        enabled,
        channelName: channelName ?? null,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo cambiar el asistente en este canal.");
    return result.botEnabled ?? enabled;
};

export type ChannelNoticeKind = "off_hours" | "bot_off";

interface SetChannelNoticeEnabledResponse {
    ok: boolean;
    error?: string;
    enabled?: boolean;
}

/**
 * Enciende o apaga uno de los dos avisos de un canal: `off_hours` («estamos fuera de horario», con el asistente
 * encendido) o `bot_off` («te responderemos lo antes posible», con el asistente apagado).
 */
export const setChannelNoticeEnabled = async (
    inboxId: number,
    notice: ChannelNoticeKind,
    enabled: boolean,
    channelName?: string,
): Promise<boolean> => {
    const result = await invokeAuthenticatedFunction<SetChannelNoticeEnabledResponse>(FUNCTION_NAME, {
        action: "set_channel_notice_enabled",
        inboxId,
        notice,
        enabled,
        channelName: channelName ?? null,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo cambiar el aviso de este canal.");
    return result.enabled ?? enabled;
};

interface SetWebsiteWhatsAppInviteResponse {
    ok: boolean;
    error?: string;
    invite?: WebsiteWhatsAppInvite;
}

/**
 * Guarda la invitación a WhatsApp del canal Sitio web: mensaje y enlace (el servidor valida de nuevo: solo
 * wa.me o api.whatsapp.com/send, mensaje de hasta 300 caracteres y sin HTML).
 */
export const setWebsiteWhatsAppInvite = async (
    inboxId: number,
    invite: WebsiteWhatsAppInvite,
    channelName?: string,
): Promise<WebsiteWhatsAppInvite> => {
    const result = await invokeAuthenticatedFunction<SetWebsiteWhatsAppInviteResponse>(FUNCTION_NAME, {
        action: "set_website_whatsapp_invite",
        inboxId,
        enabled: invite.enabled,
        message: invite.message,
        whatsappUrl: invite.whatsappUrl,
        channelName: channelName ?? null,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo guardar la invitación a WhatsApp.");
    return result.invite ?? invite;
};

export const deleteChannel = async (inboxId: number): Promise<void> => {
    const result = await invokeAuthenticatedFunction<StatusResponse>(FUNCTION_NAME, {
        action: "delete_channel",
        inboxId,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo eliminar el canal.");
};

interface PrepareChannelOauthHandoffResponse {
    ok: boolean;
    error?: string;
    inboxWizardUrl: string;
    agentEmail: string;
    /** Solo presente en Cloud (self-hosted usa SSO de Platform API, sin password nunca). */
    adminPasswordForDisplay: string | null;
    isNewAgent: boolean;
}

/** Paso 1 del enlace a Chatwoot: eleva al usuario y devuelve a dónde abrir la pestaña. */
export const prepareChannelOauthHandoff = async (channelType: ChannelSlug) => {
    const result = await invokeAuthenticatedFunction<PrepareChannelOauthHandoffResponse>(FUNCTION_NAME, {
        action: "prepare_channel_oauth_handoff",
        channelType,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo preparar la conexión.");
    return {
        inboxWizardUrl: result.inboxWizardUrl,
        agentEmail: result.agentEmail,
        adminPasswordForDisplay: result.adminPasswordForDisplay ?? null,
        isNewAgent: result.isNewAgent,
    };
};

interface ClaimChannelOauthHandoffResponse {
    ok: boolean;
    error?: string;
    claimed: Array<{ id: number; name: string; channelType: ChannelSlug }>;
}

/** Paso 2: relee los inboxes, reclama los nuevos y degrada al usuario de vuelta. */
export const claimChannelOauthHandoff = async (channelType: ChannelSlug) => {
    const result = await invokeAuthenticatedFunction<ClaimChannelOauthHandoffResponse>(FUNCTION_NAME, {
        action: "claim_channel_oauth_handoff",
        channelType,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo verificar la conexión.");
    return result.claimed;
};
