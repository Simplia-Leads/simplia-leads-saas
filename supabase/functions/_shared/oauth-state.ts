import { encodeUtf8 } from "./encoding.ts";

const toBase64Url = (bytes: Uint8Array): string => {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromBase64Url = (value: string): Uint8Array<ArrayBuffer> => {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), "=");
    const binary = atob(padded);
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
};

const hmacKey = (secret: string) =>
    crypto.subtle.importKey("raw", encodeUtf8(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

export interface OAuthStatePayload {
    organizationId: string;
    appOrigin: string;
    provider: string;
}

export const createOAuthState = async (
    organizationId: string,
    appOrigin: string,
    secret: string,
    provider: string,
): Promise<string> => {
    const payload = JSON.stringify({ organizationId, appOrigin, provider, exp: Date.now() + 10 * 60 * 1000 });
    const payloadB64 = toBase64Url(encodeUtf8(payload));
    const key = await hmacKey(secret);
    const signature = await crypto.subtle.sign("HMAC", key, encodeUtf8(payloadB64));
    return `${payloadB64}.${toBase64Url(new Uint8Array(signature))}`;
};

export const verifyOAuthState = async (
    token: string,
    secret: string,
    expectedProvider: string,
): Promise<OAuthStatePayload | null> => {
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
        if (typeof payload.provider === "string") {
            if (payload.provider !== expectedProvider) return null;
        } else if (expectedProvider !== "google_calendar") {
            return null;
        }
        return {
            organizationId: payload.organizationId,
            appOrigin: typeof payload.appOrigin === "string" ? payload.appOrigin : "",
            provider: typeof payload.provider === "string" ? payload.provider : expectedProvider,
        };
    } catch {
        return null;
    }
};

export const buildOAuthCallbackUrl = (supabaseUrl: string, functionName: string): string =>
    `${supabaseUrl.replace(/\/$/, "")}/functions/v1/${functionName}`;
