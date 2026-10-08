/* eslint-disable @typescript-eslint/no-explicit-any */
type UnknownRecord = Record<string, any>;

const N8N_CREDENTIAL_TYPE_GOOGLE_CALENDAR = "googleCalendarOAuth2Api";

export type N8nCredentialResult = { credentialId: string; created: boolean };

const n8nHeaders = (apiKey: string) => ({ "X-N8N-API-KEY": apiKey, "Content-Type": "application/json" });

// Creates (or updates) an n8n Google Calendar OAuth2 credential and returns
// its id. Idempotent by the caller-supplied existingCredentialId (n8n has no
// lookup-by-name endpoint, so callers must persist the id themselves and pass
// it back in on subsequent saves — a second Save always PATCHes the same
// credential instead of creating a duplicate). If the stored id no longer
// exists on n8n's side (404), falls back to creating a fresh one.
//
// Note: n8n's public API never returns clientId/clientSecret back in reads —
// password-typed credential fields are redacted server-side. Our own vault
// storage of these values is therefore the only recoverable copy.
export const createOrUpdateN8nGoogleCalendarCredential = async (
    n8nBaseUrl: string,
    apiKey: string,
    name: string,
    clientId: string,
    clientSecret: string,
    existingCredentialId?: string | null,
): Promise<N8nCredentialResult> => {
    const data = { clientId, clientSecret };

    if (existingCredentialId) {
        const patchResponse = await fetch(`${n8nBaseUrl}/api/v1/credentials/${existingCredentialId}`, {
            method: "PATCH",
            headers: n8nHeaders(apiKey),
            body: JSON.stringify({ name, data }),
        });
        if (patchResponse.ok) return { credentialId: existingCredentialId, created: false };
        // 404: the stored id was deleted on n8n's side. 405: confirmed live
        // 2026-10-08 against n8n-padre — its public API only allows GET/POST
        // on /credentials, PATCH/PUT/DELETE all answer "method not allowed"
        // for every credential, not just this one. Neither case is worth
        // failing the save over: fall through and create a fresh credential,
        // orphaning the old one (n8n's API gives no way to delete it either).
        if (patchResponse.status !== 404 && patchResponse.status !== 405) {
            throw new Error(`No se pudo actualizar la credencial de Google Calendar en n8n (HTTP ${patchResponse.status}).`);
        }
    }

    const createResponse = await fetch(`${n8nBaseUrl}/api/v1/credentials`, {
        method: "POST",
        headers: n8nHeaders(apiKey),
        body: JSON.stringify({ name, type: N8N_CREDENTIAL_TYPE_GOOGLE_CALENDAR, data }),
    });
    if (!createResponse.ok) {
        throw new Error(`No se pudo crear la credencial de Google Calendar en n8n (HTTP ${createResponse.status}).`);
    }
    const created = await createResponse.json().catch(() => ({} as UnknownRecord));
    const credentialId = String(created?.id || "").trim();
    if (!credentialId) {
        throw new Error("n8n creó la credencial de Google Calendar pero no devolvió un id.");
    }
    return { credentialId, created: true };
};

// Misma instancia de n8n que usa organization-integrations-api y
// onboarding-bre-api (N8N_BOT_WEBHOOK_BASE_URLS en n8n-bot-webhook.ts) — exportada aquí para que ambas
// (y el callback de OAuth) no tengan que mantener su propia copia sincronizada.
export const N8N_BASE_URL = "https://n8n-padre.simpliaconsulting.com";

// Inyecta un token OAuth2 ya obtenido (fuera de n8n, ver
// google-calendar-oauth-callback) directo en una credencial existente. A
// diferencia de createOrUpdateN8nGoogleCalendarCredential (que crea o
// actualiza clientId/clientSecret), esta función asume que la credencial ya
// existe y solo completa su oauthTokenData — el paso que normalmente
// requeriría hacer clic en "Sign in with Google" dentro del editor de n8n.
// Validado empíricamente (2026-07-15): un token inyectado así autentica
// correctamente contra la API real de Google Calendar, incluyendo el ciclo
// de refresh automático de n8n tras la expiración de 1 hora del access_token.
export const attachN8nGoogleCalendarOAuthToken = async (
    n8nBaseUrl: string,
    apiKey: string,
    credentialId: string,
    name: string,
    clientId: string,
    clientSecret: string,
    oauthTokenData: Record<string, unknown>,
): Promise<void> => {
    const response = await fetch(`${n8nBaseUrl}/api/v1/credentials/${credentialId}`, {
        method: "PATCH",
        headers: n8nHeaders(apiKey),
        body: JSON.stringify({ name, data: { clientId, clientSecret, oauthTokenData } }),
    });
    if (!response.ok) {
        throw new Error(`No se pudo conectar la credencial de Google Calendar en n8n (HTTP ${response.status}).`);
    }
};
