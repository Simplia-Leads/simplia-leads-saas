// Step-up (reautenticación reforzada) — Fase B del RBAC interno.
//
// El código de un solo uso lo verifica Supabase Auth (GoTrue), no este
// archivo: el frontend llama `supabase.auth.mfa.challenge`/`.verify`
// directamente, lo que emite un JWT nuevo con `aal: "aal2"` y una entrada
// `totp` reciente en `amr`. Este archivo solo sabe leer esas dos cosas del
// JWT ya autenticado (getAuthProfile ya lo validó vía `auth.getUser`) y
// calcular el hash del payload que ata un reto a una acción concreta.
import { encodeUtf8 } from "./encoding.ts";

export interface JwtAssurance {
    aal: string | null;
    /** Segundos desde epoch del método más reciente en `amr`, o null si no hay ninguno. */
    latestAmrTimestamp: number | null;
}

/**
 * Decodifica (sin verificar firma — el JWT ya fue validado por
 * `supabase.auth.getUser()` antes de llegar aquí) el payload de un JWT y
 * extrae `aal`/`amr`. Nunca lanza: un JWT con forma inesperada simplemente
 * no otorga assurance.
 */
export function decodeJwtAssurance(jwt: string): JwtAssurance {
    try {
        const segments = jwt.split(".");
        if (segments.length < 2) return { aal: null, latestAmrTimestamp: null };
        const payloadSegment = segments[1].replace(/-/g, "+").replace(/_/g, "/");
        const padded = payloadSegment.padEnd(payloadSegment.length + ((4 - (payloadSegment.length % 4)) % 4), "=");
        const json = atob(padded);
        const payload = JSON.parse(json) as { aal?: string; amr?: Array<{ method?: string; timestamp?: number }> };
        const amr = Array.isArray(payload.amr) ? payload.amr : [];
        const timestamps = amr
            .map((entry) => (typeof entry?.timestamp === "number" ? entry.timestamp : null))
            .filter((value): value is number => value !== null);
        return {
            aal: typeof payload.aal === "string" ? payload.aal : null,
            latestAmrTimestamp: timestamps.length > 0 ? Math.max(...timestamps) : null,
        };
    } catch {
        return { aal: null, latestAmrTimestamp: null };
    }
}

/**
 * ¿Este JWT prueba una reautenticación MFA fresca (dentro de `maxAgeSeconds`)?
 * Exige aal2 Y un método reciente en `amr` — aal2 sin más no basta, porque
 * persiste durante toda la sesión desde el login y no demuestra nada "ahora".
 */
export function hasFreshStepUpAssurance(jwt: string, maxAgeSeconds = 300): boolean {
    const { aal, latestAmrTimestamp } = decodeJwtAssurance(jwt);
    if (aal !== "aal2" || latestAmrTimestamp === null) return false;
    const ageSeconds = Date.now() / 1000 - latestAmrTimestamp;
    return ageSeconds >= 0 && ageSeconds <= maxAgeSeconds;
}

/** Serialización canónica (claves ordenadas) para que el mismo payload siempre produzca el mismo hash. */
function canonicalize(value: unknown): string {
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
    const keys = Object.keys(value as Record<string, unknown>).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalize((value as Record<string, unknown>)[key])}`).join(",")}}`;
}

/** SHA-256 hex del payload, canonicalizado para que el orden de claves no importe. */
export async function computePayloadHash(payload: unknown): Promise<string> {
    const digest = await crypto.subtle.digest("SHA-256", encodeUtf8(canonicalize(payload)));
    return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
