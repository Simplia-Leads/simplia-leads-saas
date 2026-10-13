/* eslint-disable @typescript-eslint/no-explicit-any */
// Gestión de inboxes de Chatwoot para /integraciones.
//
// Verificado contra el código fuente real de Chatwoot (routes.rb +
// Api::V1::Accounts::InboxesController), no solo contra la referencia pública
// de la API. Dos hallazgos que importan:
//
//   1. DELETE /inboxes/{id} EXISTE aunque no esté documentado (encola
//      DeleteObjectJob — el borrado es asíncrono, no instantáneo).
//   2. POST /inboxes solo acepta web_widget, api, email, line, telegram,
//      whatsapp y sms. Facebook, Instagram y TikTok NO son creables por API:
//      pasan por el handshake OAuth de Chatwoot con SU Meta App. Por eso este
//      módulo crea Telegram, Sitio web y WhatsApp, y nada más — el resto son
//      canales de conexión asistida (los conecta Simplia).
//
// Mismo estilo que chatwoot-provisioning.ts: timedFetch con timeout duro,
// header api_access_token, mensajes en español, sin `any` más allá del payload
// de Chatwoot.
type UnknownRecord = Record<string, any>;

const jsonHeaders = (apiToken: string) => ({ api_access_token: apiToken, "Content-Type": "application/json" });

const describeError = (error: unknown): string => (error instanceof Error ? error.message : String(error));

// Same per-request timeout as chatwoot-provisioning.ts: a slow/unreachable
// self-hosted instance must never hang a request indefinitely.
const REQUEST_TIMEOUT_MS = 15000;
const timedFetch = (url: string, init: RequestInit = {}) =>
    fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });

const asRecord = (value: unknown): UnknownRecord => (value && typeof value === "object" ? value as UnknownRecord : {});

const extractArray = (payload: unknown): UnknownRecord[] => {
    if (Array.isArray(payload)) return payload.map(asRecord);
    const record = asRecord(payload);
    if (Array.isArray(record.payload)) return (record.payload as unknown[]).map(asRecord);
    return [];
};

export interface ChatwootInboxSummary {
    id: number;
    name: string;
    channelType: string;
    websiteUrl?: string | null;
    websiteToken?: string | null;
    /** Proveedor del canal (WhatsApp: "whatsapp_cloud" | "default"). */
    provider?: string | null;
    phoneNumber?: string | null;
    /**
     * Chatwoot pide reconectar: token caducado o permisos revocados. Solo lo
     * expone para algunos canales (WhatsApp embedded signup); en el resto
     * llega undefined, que NO significa "está bien" sino "no hay dato".
     */
    reauthorizationRequired: boolean;
}

const toInboxSummary = (raw: UnknownRecord): ChatwootInboxSummary => ({
    id: Number(raw.id),
    name: String(raw.name ?? ""),
    channelType: String(raw.channel_type ?? ""),
    websiteUrl: raw.website_url != null ? String(raw.website_url) : null,
    websiteToken: raw.website_token != null ? String(raw.website_token) : null,
    provider: raw.provider != null ? String(raw.provider) : null,
    phoneNumber: raw.phone_number != null ? String(raw.phone_number) : null,
    reauthorizationRequired: raw.reauthorization_required === true,
});

/**
 * Falla identificable al hablar con la instancia de Chatwoot del negocio.
 *
 * Existe porque durante meses un 401/403 de Chatwoot llegaba al navegador del
 * cliente como el texto crudo "No se pudieron listar los canales de Chatwoot
 * (HTTP 403)" dentro de un HTTP 500, sin ninguna pista de qué hacer y sin
 * dejar rastro en los logs. Distinguir el motivo permite que /integraciones
 * diga algo accionable y que Simplia lo vea en los logs.
 */
export type ChatwootAccessFailure = "credentials_rejected" | "unreachable" | "provider_error";

export class ChatwootChannelsError extends Error {
    readonly failure: ChatwootAccessFailure;
    readonly status: number | null;

    constructor(failure: ChatwootAccessFailure, message: string, status: number | null = null) {
        super(message);
        this.name = "ChatwootChannelsError";
        this.failure = failure;
        this.status = status;
    }
}

const classifyStatus = (status: number): ChatwootAccessFailure =>
    status === 401 || status === 403 ? "credentials_rejected" : "provider_error";

const failureMessage = (failure: ChatwootAccessFailure, status: number | null): string => {
    if (failure === "credentials_rejected") {
        return "Chatwoot rechazó las credenciales de tu cuenta. Simplia debe reconectarla para que vuelvas a ver tus canales.";
    }
    if (failure === "unreachable") {
        return "No se pudo contactar con Chatwoot. Vuelve a intentarlo en unos minutos.";
    }
    return `Chatwoot respondió con un error al listar tus canales${status ? ` (HTTP ${status})` : ""}.`;
};

export const listChatwootInboxes = async (
    baseUrl: string,
    accountId: number,
    apiToken: string,
): Promise<ChatwootInboxSummary[]> => {
    let response: Response;
    try {
        response = await timedFetch(`${baseUrl}/api/v1/accounts/${accountId}/inboxes`, {
            headers: { api_access_token: apiToken },
        });
    } catch (error) {
        throw new ChatwootChannelsError(
            "unreachable",
            `${failureMessage("unreachable", null)} (${describeError(error)})`,
        );
    }
    if (!response.ok) {
        const failure = classifyStatus(response.status);
        throw new ChatwootChannelsError(failure, failureMessage(failure, response.status), response.status);
    }
    return extractArray(await response.json().catch(() => [])).map(toInboxSummary);
};

export const createTelegramInbox = async (
    baseUrl: string,
    accountId: number,
    apiToken: string,
    name: string,
    botToken: string,
): Promise<ChatwootInboxSummary> => {
    let response: Response;
    try {
        response = await timedFetch(`${baseUrl}/api/v1/accounts/${accountId}/inboxes`, {
            method: "POST",
            headers: jsonHeaders(apiToken),
            body: JSON.stringify({ name, channel: { type: "telegram", bot_token: botToken } }),
        });
    } catch (error) {
        throw new Error(`No se pudo contactar a Chatwoot para crear el canal de Telegram (${describeError(error)}).`);
    }
    if (!response.ok) {
        const body = await response.json().catch(() => ({} as UnknownRecord));
        // Chatwoot validates the token by calling Telegram's getMe before
        // creating anything — an invalid/revoked token fails right here,
        // never after the inbox already exists.
        const detail = cleanFirstMessage(body) || `HTTP ${response.status}`;
        throw new Error(`Chatwoot rechazó el token de Telegram: ${detail}. Verifica que el bot exista en BotFather y que el token esté completo.`);
    }
    return toInboxSummary(asRecord(await response.json().catch(() => ({}))));
};

export const createWebWidgetInbox = async (
    baseUrl: string,
    accountId: number,
    apiToken: string,
    params: { name: string; websiteUrl: string; welcomeTitle: string; welcomeTagline: string; widgetColor: string },
): Promise<ChatwootInboxSummary> => {
    let response: Response;
    try {
        response = await timedFetch(`${baseUrl}/api/v1/accounts/${accountId}/inboxes`, {
            method: "POST",
            headers: jsonHeaders(apiToken),
            body: JSON.stringify({
                name: params.name,
                channel: {
                    type: "web_widget",
                    website_url: params.websiteUrl,
                    welcome_title: params.welcomeTitle,
                    welcome_tagline: params.welcomeTagline,
                    widget_color: params.widgetColor,
                },
            }),
        });
    } catch (error) {
        throw new Error(`No se pudo contactar a Chatwoot para crear el canal de Sitio web (${describeError(error)}).`);
    }
    if (!response.ok) {
        const body = await response.json().catch(() => ({} as UnknownRecord));
        throw new Error(`Chatwoot rechazó la creación del canal de Sitio web: ${cleanFirstMessage(body) || `HTTP ${response.status}`}.`);
    }
    return toInboxSummary(asRecord(await response.json().catch(() => ({}))));
};

export interface WhatsappCloudCredentials {
    /** En formato internacional, con "+" (Chatwoot lo exige y valida unicidad). */
    phoneNumber: string;
    phoneNumberId: string;
    businessAccountId: string;
    /** Token permanente del usuario de sistema de Meta. */
    apiKey: string;
}

// WhatsApp SÍ es creable por API — es el único de los canales de Meta que lo
// es. Chatwoot valida provider_config contra la Graph API de Meta ANTES de
// crear el inbox, así que unas credenciales incorrectas fallan aquí y nunca
// dejan un inbox a medias (mismo comportamiento que el getMe de Telegram).
//
// Facebook, Instagram y TikTok NO tienen equivalente: su alta pasa por el
// handshake OAuth de Chatwoot (callbacks#register_facebook_page,
// instagram/authorization, tiktok/authorization) con la Meta App de Chatwoot,
// que no se puede conducir desde aquí. Por eso son de conexión asistida.
export const createWhatsappInbox = async (
    baseUrl: string,
    accountId: number,
    apiToken: string,
    name: string,
    credentials: WhatsappCloudCredentials,
): Promise<ChatwootInboxSummary> => {
    let response: Response;
    try {
        response = await timedFetch(`${baseUrl}/api/v1/accounts/${accountId}/inboxes`, {
            method: "POST",
            headers: jsonHeaders(apiToken),
            body: JSON.stringify({
                name,
                channel: {
                    type: "whatsapp",
                    phone_number: credentials.phoneNumber,
                    provider: "whatsapp_cloud",
                    provider_config: {
                        api_key: credentials.apiKey,
                        phone_number_id: credentials.phoneNumberId,
                        business_account_id: credentials.businessAccountId,
                    },
                },
            }),
        });
    } catch (error) {
        throw new ChatwootChannelsError(
            "unreachable",
            `No se pudo contactar a Chatwoot para crear el canal de WhatsApp (${describeError(error)}).`,
        );
    }
    if (!response.ok) {
        const body = await response.json().catch(() => ({} as UnknownRecord));
        const detail = cleanFirstMessage(body) || `HTTP ${response.status}`;
        throw new ChatwootChannelsError(
            classifyStatus(response.status),
            `Chatwoot rechazó las credenciales de WhatsApp: ${detail}. Revisa el número, el Phone Number ID, el Business Account ID y que el token permanente siga vigente.`,
            response.status,
        );
    }
    return toInboxSummary(asRecord(await response.json().catch(() => ({}))));
};

/**
 * Reconecta un canal reemplazando sus credenciales, sin borrar el inbox: se
 * conservan las conversaciones y el historial. Es un PATCH sobre el mismo
 * endpoint de inboxes, con la sección `channel` que corresponda al tipo.
 */
export const updateChatwootInboxChannel = async (
    baseUrl: string,
    accountId: number,
    apiToken: string,
    inboxId: number,
    channel: UnknownRecord,
): Promise<ChatwootInboxSummary> => {
    let response: Response;
    try {
        response = await timedFetch(`${baseUrl}/api/v1/accounts/${accountId}/inboxes/${inboxId}`, {
            method: "PATCH",
            headers: jsonHeaders(apiToken),
            body: JSON.stringify({ channel }),
        });
    } catch (error) {
        throw new ChatwootChannelsError(
            "unreachable",
            `No se pudo contactar a Chatwoot para reconectar el canal (${describeError(error)}).`,
        );
    }
    if (!response.ok) {
        const body = await response.json().catch(() => ({} as UnknownRecord));
        const detail = cleanFirstMessage(body) || `HTTP ${response.status}`;
        throw new ChatwootChannelsError(
            classifyStatus(response.status),
            `Chatwoot rechazó las credenciales nuevas: ${detail}.`,
            response.status,
        );
    }
    return toInboxSummary(asRecord(await response.json().catch(() => ({}))));
};

// DELETE /inboxes/{id} exists in Chatwoot's routes/controller (verified
// against source) but is undocumented in the public API reference. It queues
// an async DeleteObjectJob — Chatwoot returns success immediately, the inbox
// disappears shortly after.
export const deleteChatwootInbox = async (
    baseUrl: string,
    accountId: number,
    apiToken: string,
    inboxId: number,
): Promise<void> => {
    const response = await timedFetch(`${baseUrl}/api/v1/accounts/${accountId}/inboxes/${inboxId}`, {
        method: "DELETE",
        headers: { api_access_token: apiToken },
    });
    if (!response.ok && response.status !== 404) {
        throw new Error(`No se pudo eliminar el canal en Chatwoot (HTTP ${response.status}).`);
    }
};

export interface ChatwootAgentSummary {
    id: number;
    email: string;
    name: string;
    role: "agent" | "administrator";
    /** false mientras el agente nuevo no acepta la invitación de Chatwoot. */
    confirmed: boolean;
}

const toAgentSummary = (raw: UnknownRecord): ChatwootAgentSummary => ({
    id: Number(raw.id),
    email: String(raw.email ?? ""),
    name: String(raw.name ?? ""),
    role: raw.role === "administrator" ? "administrator" : "agent",
    confirmed: raw.confirmed === true,
});

export const listChatwootAgents = async (
    baseUrl: string,
    accountId: number,
    apiToken: string,
): Promise<ChatwootAgentSummary[]> => {
    const response = await timedFetch(`${baseUrl}/api/v1/accounts/${accountId}/agents`, {
        headers: { api_access_token: apiToken },
    });
    if (!response.ok) return [];
    return extractArray(await response.json().catch(() => [])).map(toAgentSummary);
};

export const listChatwootAgentIds = async (
    baseUrl: string,
    accountId: number,
    apiToken: string,
): Promise<number[]> =>
    (await listChatwootAgents(baseUrl, accountId, apiToken))
        .map((agent) => agent.id)
        .filter((id) => Number.isFinite(id));

export const findChatwootAgentByEmail = async (
    baseUrl: string,
    accountId: number,
    apiToken: string,
    email: string,
): Promise<ChatwootAgentSummary | null> => {
    const target = email.trim().toLowerCase();
    const agents = await listChatwootAgents(baseUrl, accountId, apiToken);
    return agents.find((agent) => agent.email.trim().toLowerCase() === target) ?? null;
};

/**
 * Crea un agente de Chatwoot por API. Chatwoot NO pide contraseña aquí: el
 * agente queda `confirmed: false` y recibe su propio correo de invitación
 * para fijarla — es el mismo flujo de alta que usaría cualquier agente nuevo,
 * no uno nuestro.
 */
export const createChatwootAgent = async (
    baseUrl: string,
    accountId: number,
    apiToken: string,
    params: { name: string; email: string; role: "agent" | "administrator" },
): Promise<ChatwootAgentSummary> => {
    let response: Response;
    try {
        response = await timedFetch(`${baseUrl}/api/v1/accounts/${accountId}/agents`, {
            method: "POST",
            headers: jsonHeaders(apiToken),
            body: JSON.stringify({ name: params.name, email: params.email, role: params.role }),
        });
    } catch (error) {
        throw new ChatwootChannelsError(
            "unreachable",
            `No se pudo contactar a Chatwoot para crear el agente (${describeError(error)}).`,
        );
    }
    if (!response.ok) {
        const body = await response.json().catch(() => ({} as UnknownRecord));
        throw new ChatwootChannelsError(
            classifyStatus(response.status),
            `Chatwoot rechazó la creación del agente: ${cleanFirstMessage(body) || `HTTP ${response.status}`}.`,
            response.status,
        );
    }
    return toAgentSummary(asRecord(await response.json().catch(() => ({}))));
};

/**
 * Cambia el rol de un agente existente. Se usa para elevar a "administrator"
 * justo antes de mandar al negocio a conectar un canal por OAuth (crear una
 * bandeja es una acción de Configuración, que Chatwoot restringe a
 * administradores) y para degradarlo de vuelta a "agent" apenas se reclama el
 * canal nuevo — la ventana de privilegio alto dura solo esos minutos.
 */
export const updateChatwootAgentRole = async (
    baseUrl: string,
    accountId: number,
    apiToken: string,
    agentId: number,
    role: "agent" | "administrator",
): Promise<ChatwootAgentSummary> => {
    let response: Response;
    try {
        response = await timedFetch(`${baseUrl}/api/v1/accounts/${accountId}/agents/${agentId}`, {
            method: "PUT",
            headers: jsonHeaders(apiToken),
            body: JSON.stringify({ role }),
        });
    } catch (error) {
        throw new ChatwootChannelsError(
            "unreachable",
            `No se pudo contactar a Chatwoot para actualizar el rol del agente (${describeError(error)}).`,
        );
    }
    if (!response.ok) {
        const body = await response.json().catch(() => ({} as UnknownRecord));
        throw new ChatwootChannelsError(
            classifyStatus(response.status),
            `Chatwoot rechazó el cambio de rol del agente: ${cleanFirstMessage(body) || `HTTP ${response.status}`}.`,
            response.status,
        );
    }
    return toAgentSummary(asRecord(await response.json().catch(() => ({}))));
};

/**
 * Pantalla real de Chatwoot donde se agrega una bandeja (Settings > Inboxes
 * > Add Inbox). Es la ruta estable del Vue Router de Chatwoot, documentada en
 * sus propias guías de ayuda — no un endpoint de API, así que esto solo
 * construye el enlace; la sesión y el OAuth los hace el navegador del negocio.
 */
export const buildInboxWizardUrl = (baseUrl: string, accountId: number): string =>
    `${baseUrl}/app/accounts/${accountId}/settings/inboxes/new`;

// ---------------------------------------------------------------------------
// Platform API (self-hosted ONLY) — SSO sin password para la cuenta
// administradora que Simplia ya usa en cada Chatwoot del negocio.
//
// Verificado contra el código fuente real de Chatwoot (no contra su
// documentación pública, que no detalla esto):
//   - developers.chatwoot.com/contributing-guide/chatwoot-platform-apis.md
//     dice textualmente "These APIs are available only on self-hosted
//     Chatwoot installations" — Chatwoot Cloud (app.chatwoot.com) nunca
//     expone esto a sus clientes porque ES Chatwoot Inc. quien es Super
//     Admin de esa infraestructura compartida, no nosotros.
//   - platform_controller.rb + access_token_auth_helper.rb: la Platform API
//     se autentica con el MISMO header `api_access_token` que la API de
//     cuenta normal (confirmado leyendo access_token_auth_helper.rb).
//   - platform/api/v1/users_controller.rb: POST .../users busca el correo
//     con `User.from_email` antes de crear nada — si YA existe un usuario
//     con ese correo (el caso siempre, aquí: es el admin que Simplia ya
//     tiene en ese Chatwoot), lo ADOPTA a esta Platform App sin duplicarlo
//     ni mandarle ninguna invitación nueva. GET .../users/{id}/login
//     devuelve `{url: user.generate_sso_link}` — un enlace de un solo uso
//     que autentica el navegador sin pasar nunca por la pantalla de login.
export interface ChatwootPlatformUser {
    id: number;
    email: string;
}

const toPlatformUser = (raw: UnknownRecord): ChatwootPlatformUser => ({
    id: Number(raw.id),
    email: String(raw.email ?? ""),
});

/**
 * Adopta (o crea, si de verdad no existiera) el usuario de Platform API con
 * este correo — nunca manda invitación cuando el correo ya existe, que es
 * siempre el caso real aquí (es el admin que Simplia ya tiene en ese
 * Chatwoot self-hosted).
 */
export const ensurePlatformUser = async (
    baseUrl: string,
    platformApiKey: string,
    email: string,
): Promise<ChatwootPlatformUser> => {
    let response: Response;
    try {
        response = await timedFetch(`${baseUrl}/platform/api/v1/users`, {
            method: "POST",
            headers: jsonHeaders(platformApiKey),
            body: JSON.stringify({ email, name: email }),
        });
    } catch (error) {
        throw new ChatwootChannelsError(
            "unreachable",
            `No se pudo contactar la Platform API de Chatwoot (${describeError(error)}).`,
        );
    }
    if (!response.ok) {
        const body = await response.json().catch(() => ({} as UnknownRecord));
        throw new ChatwootChannelsError(
            classifyStatus(response.status),
            `La Platform API de Chatwoot rechazó la solicitud: ${cleanFirstMessage(body) || `HTTP ${response.status}`}.`,
            response.status,
        );
    }
    return toPlatformUser(asRecord(await response.json().catch(() => ({}))));
};

/**
 * Enlace de un solo uso que autentica el navegador como este usuario sin
 * password. `platformUserId` es el id devuelto por `ensurePlatformUser` —
 * un id de Platform API, distinto del id de agente de la API de cuenta.
 */
export const getPlatformSsoLoginUrl = async (
    baseUrl: string,
    platformApiKey: string,
    platformUserId: number,
): Promise<string> => {
    let response: Response;
    try {
        response = await timedFetch(`${baseUrl}/platform/api/v1/users/${platformUserId}/login`, {
            headers: { api_access_token: platformApiKey },
        });
    } catch (error) {
        throw new ChatwootChannelsError(
            "unreachable",
            `No se pudo obtener el enlace de acceso de la Platform API de Chatwoot (${describeError(error)}).`,
        );
    }
    if (!response.ok) {
        const body = await response.json().catch(() => ({} as UnknownRecord));
        throw new ChatwootChannelsError(
            classifyStatus(response.status),
            `La Platform API de Chatwoot rechazó la solicitud de acceso: ${cleanFirstMessage(body) || `HTTP ${response.status}`}.`,
            response.status,
        );
    }
    const parsed = asRecord(await response.json().catch(() => ({})));
    const ssoUrl = String(parsed.url ?? "");
    if (!ssoUrl) throw new Error("La Platform API de Chatwoot no devolvió un enlace de acceso.");
    return ssoUrl;
};

// Best-effort: an inbox with no assigned agents still works (conversations
// just start unassigned), so a failure here must never fail channel creation.
export const assignInboxAgents = async (
    baseUrl: string,
    accountId: number,
    apiToken: string,
    inboxId: number,
    userIds: number[],
): Promise<void> => {
    if (!userIds.length) return;
    try {
        await timedFetch(`${baseUrl}/api/v1/accounts/${accountId}/inbox_members`, {
            method: "POST",
            headers: jsonHeaders(apiToken),
            body: JSON.stringify({ inbox_id: inboxId, user_ids: userIds }),
        });
    } catch {
        // Swallowed by design — see comment above.
    }
};

const cleanFirstMessage = (body: UnknownRecord): string => {
    if (typeof body.error === "string") return body.error;
    if (typeof body.message === "string") return body.message;
    if (Array.isArray(body.errors) && body.errors.length) return String(body.errors[0]);
    return "";
};
