import { encodeUtf8 } from "./encoding.ts";
// Firma/verifica el "state" de OAuth de Google Calendar sin tabla en la base
// de datos: el organization_id viaja firmado (HMAC-SHA256) dentro del propio
// token, con expiración corta. Cualquiera que reciba este token puede leer el
// organization_id, pero nadie puede fabricar uno válido para OTRO negocio sin
// conocer GOOGLE_OAUTH_STATE_SECRET (secreto de servidor). Usa solo Web
// Crypto API (crypto.subtle), disponible tanto en Deno (runtime real de esta
// función) como en Node 18+ (para poder testear este archivo con node/jiti
// igual que el resto de tests/features/*.test.mjs).
const toBase64Url = (bytes: Uint8Array): string => {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

// Uint8Array<ArrayBuffer> (no el genérico) para que crypto.subtle lo acepte
// como BufferSource — mismo motivo que encodeUtf8, ver _shared/encoding.ts.
const fromBase64Url = (value: string): Uint8Array<ArrayBuffer> => {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), "=");
    const binary = atob(padded);
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
};

const hmacKey = (secret: string) =>
    crypto.subtle.importKey("raw", encodeUtf8(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

// appOrigin es el origen (protocolo+host) donde corre la app que inició el
// flujo — lo pasa el frontend (window.location.origin) para que el callback
// pueda devolver al usuario a ESE dominio exacto, sin depender de una URL
// hardcodeada por entorno. Va firmado, así que no se puede alterar en tránsito.
export const createGoogleOAuthState = async (organizationId: string, appOrigin: string, secret: string): Promise<string> => {
    const payload = JSON.stringify({ organizationId, appOrigin, exp: Date.now() + 10 * 60 * 1000 });
    const payloadB64 = toBase64Url(encodeUtf8(payload));
    const key = await hmacKey(secret);
    const signature = await crypto.subtle.sign("HMAC", key, encodeUtf8(payloadB64));
    return `${payloadB64}.${toBase64Url(new Uint8Array(signature))}`;
};

export const verifyGoogleOAuthState = async (token: string, secret: string): Promise<{ organizationId: string; appOrigin: string } | null> => {
    const [payloadB64, signatureB64] = String(token || "").split(".");
    if (!payloadB64 || !signatureB64) return null;
    const key = await hmacKey(secret);
    let signatureBytes: Uint8Array<ArrayBuffer>;
    try {
        signatureBytes = fromBase64Url(signatureB64);
    } catch {
        return null;
    }
    const valid = await crypto.subtle.verify("HMAC", key, signatureBytes, encodeUtf8(payloadB64));
    if (!valid) return null;
    try {
        const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(payloadB64)));
        if (typeof payload.organizationId !== "string" || !payload.organizationId) return null;
        if (typeof payload.exp !== "number" || payload.exp < Date.now()) return null;
        return {
            organizationId: payload.organizationId,
            appOrigin: typeof payload.appOrigin === "string" ? payload.appOrigin : "",
        };
    } catch {
        return null;
    }
};

// Mismo patrón que buildWebhookUrl (organization-integrations-api/index.ts)
// para el webhook de Chatwoot: se deriva de SUPABASE_URL en vez de
// hardcodear el project ref, así nunca hay que sincronizar manualmente si el
// proyecto de Supabase cambia.
export const buildGoogleCalendarOAuthCallbackUrl = (supabaseUrl: string): string =>
    `${supabaseUrl.replace(/\/$/, "")}/functions/v1/google-calendar-oauth-callback`;
