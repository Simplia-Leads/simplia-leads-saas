/* eslint-disable @typescript-eslint/no-explicit-any */
// Self-service Chatwoot inbox management for /integraciones (Telegram y Sitio
// web). Verified against Chatwoot's actual Rails source (routes.rb +
// Api::V1::Accounts::InboxesController), not just the public API docs, which
// do NOT document DELETE /inboxes/{id} even though it exists (queues
// DeleteObjectJob — async, not instant). Mirrors the style of
// chatwoot-provisioning.ts: timedFetch with a hard timeout, api_access_token
// header, Spanish error messages, no `any` beyond the Chatwoot payload shape.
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
}

const toInboxSummary = (raw: UnknownRecord): ChatwootInboxSummary => ({
    id: Number(raw.id),
    name: String(raw.name ?? ""),
    channelType: String(raw.channel_type ?? ""),
    websiteUrl: raw.website_url != null ? String(raw.website_url) : null,
    websiteToken: raw.website_token != null ? String(raw.website_token) : null,
});

export const listChatwootInboxes = async (
    baseUrl: string,
    accountId: number,
    apiToken: string,
): Promise<ChatwootInboxSummary[]> => {
    const response = await timedFetch(`${baseUrl}/api/v1/accounts/${accountId}/inboxes`, {
        headers: { api_access_token: apiToken },
    });
    if (!response.ok) {
        throw new Error(`No se pudieron listar los canales de Chatwoot (HTTP ${response.status}).`);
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

export const listChatwootAgentIds = async (
    baseUrl: string,
    accountId: number,
    apiToken: string,
): Promise<number[]> => {
    const response = await timedFetch(`${baseUrl}/api/v1/accounts/${accountId}/agents`, {
        headers: { api_access_token: apiToken },
    });
    if (!response.ok) return [];
    return extractArray(await response.json().catch(() => []))
        .map((agent) => Number(agent.id))
        .filter((id) => Number.isFinite(id));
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
