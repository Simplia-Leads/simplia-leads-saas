/* eslint-disable @typescript-eslint/no-explicit-any */
type UnknownRecord = Record<string, any>;

export type ChatwootWebhookResult = { secret: string; created: boolean };

// Creates (or reuses) a Chatwoot webhook pointed at targetUrl and returns the
// signing secret Chatwoot generates for it. Idempotent by URL: Chatwoot has
// no per-business webhook config beyond token + account id, so calling this
// again is always safe and never creates a duplicate.
// Per-request timeout so a slow/hung Chatwoot never blocks activation forever.
const WEBHOOK_TIMEOUT_MS = 15000;

const findWebhookSecretByUrl = async (baseUrl: string, accountId: number, apiToken: string, targetUrl: string) => {
    const listResponse = await fetch(`${baseUrl}/api/v1/accounts/${accountId}/webhooks`, {
        headers: { api_access_token: apiToken },
        signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });
    if (!listResponse.ok) {
        throw new Error(`No se pudo leer los webhooks de Chatwoot (HTTP ${listResponse.status}). ¿El token tiene rol de administrador?`);
    }
    const listPayload = await listResponse.json().catch(() => ({} as UnknownRecord));
    const existing = (listPayload?.payload?.webhooks as UnknownRecord[] | undefined)?.find((w) => w.url === targetUrl);
    return existing?.secret ? String(existing.secret).trim() : "";
};

export const ensureChatwootWebhook = async (
    baseUrl: string,
    accountId: number,
    apiToken: string,
    targetUrl: string,
    name: string,
    subscriptions: string[],
): Promise<ChatwootWebhookResult> => {
    const existingSecret = await findWebhookSecretByUrl(baseUrl, accountId, apiToken, targetUrl);
    if (existingSecret) {
        return { secret: existingSecret, created: false };
    }

    const createResponse = await fetch(`${baseUrl}/api/v1/accounts/${accountId}/webhooks`, {
        method: "POST",
        headers: { api_access_token: apiToken, "Content-Type": "application/json" },
        // Chatwoot's webhook_create_update_payload schema is flat: { url, name, subscriptions } —
        // not nested under a "webhook" key.
        body: JSON.stringify({ url: targetUrl, name, subscriptions }),
        signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });
    if (!createResponse.ok) {
        throw new Error(`No se pudo crear el webhook en Chatwoot (HTTP ${createResponse.status}). El token necesita rol de administrador en la cuenta.`);
    }
    // Response schema is also flat: { id, url, name, subscriptions, secret, account_id }.
    const created = await createResponse.json().catch(() => ({} as UnknownRecord));
    const secret = String(created?.secret || "").trim();
    if (secret) return { secret, created: true };

    // Chatwoot's create response occasionally omits "secret" (seen under
    // concurrent/duplicate create attempts for the same URL); the webhook
    // still exists at this point, so re-read it once before giving up.
    const recoveredSecret = await findWebhookSecretByUrl(baseUrl, accountId, apiToken, targetUrl);
    if (recoveredSecret) return { secret: recoveredSecret, created: true };

    throw new Error("Chatwoot creó el webhook pero no devolvió un secreto de firma (campo \"secret\" vacío). Intenta de nuevo o revisa la versión de tu cuenta de Chatwoot.");
};
