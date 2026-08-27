// Step-up (reautenticación reforzada) — Fase B del RBAC interno.
//
// El código de un solo uso lo verifica Supabase Auth (GoTrue), no este
// archivo: el frontend llama `supabase.auth.mfa.challenge`/`.verify`
// directamente, lo que emite un JWT nuevo con `aal: "aal2"` y una entrada
// `totp` reciente en `amr`. Este archivo solo sabe leer esas dos cosas del
// JWT ya autenticado (getAuthProfile ya lo validó vía `auth.getUser`) y
// calcular el hash del payload que ata un reto a una acción concreta.
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";
import { encodeUtf8 } from "./encoding.ts";

// deno-lint-ignore no-explicit-any
type UnknownRecord = Record<string, any>;
type SupabaseClient = ReturnType<typeof createClient<Database>>;

const cleanText = (value: unknown, max = 2000) => String(value ?? "").trim().slice(0, max);
const nullableText = (value: unknown, max = 2000) => cleanText(value, max) || null;

export interface JwtAssurance {
    aal: string | null;
    /** Segundos desde epoch del método más reciente en `amr`, o null si no hay ninguno. */
    latestAmrTimestamp: number | null;
    /** Segundos desde epoch en que se emitió este JWT (login), o null si no se pudo leer. */
    issuedAt: number | null;
}

/**
 * Decodifica (sin verificar firma) el payload base64url de un JWT. Nunca
 * lanza: una forma inesperada devuelve `null`, nunca rompe al llamador.
 */
function decodeJwtPayload(jwt: string): UnknownRecord | null {
    try {
        const segments = jwt.split(".");
        if (segments.length < 2) return null;
        const payloadSegment = segments[1].replace(/-/g, "+").replace(/_/g, "/");
        const padded = payloadSegment.padEnd(payloadSegment.length + ((4 - (payloadSegment.length % 4)) % 4), "=");
        return JSON.parse(atob(padded)) as UnknownRecord;
    } catch {
        return null;
    }
}

/**
 * Decodifica (sin verificar firma — el JWT ya fue validado por
 * `supabase.auth.getUser()` antes de llegar aquí) el payload de un JWT y
 * extrae `aal`/`amr`/`iat`. Nunca lanza: un JWT con forma inesperada
 * simplemente no otorga assurance.
 */
export function decodeJwtAssurance(jwt: string): JwtAssurance {
    const payload = decodeJwtPayload(jwt) as { aal?: string; amr?: Array<{ method?: string; timestamp?: number }>; iat?: number } | null;
    if (!payload) return { aal: null, latestAmrTimestamp: null, issuedAt: null };
    const amr = Array.isArray(payload.amr) ? payload.amr : [];
    const timestamps = amr
        .map((entry) => (typeof entry?.timestamp === "number" ? entry.timestamp : null))
        .filter((value): value is number => value !== null);
    return {
        aal: typeof payload.aal === "string" ? payload.aal : null,
        latestAmrTimestamp: timestamps.length > 0 ? Math.max(...timestamps) : null,
        issuedAt: typeof payload.iat === "number" ? payload.iat : null,
    };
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

export interface StepUpTarget {
    actionType: string;
    resourceType?: string | null;
    resourceId?: string | null;
    payload: unknown;
}

/**
 * Consume (de un solo uso) un reto de step-up ya verificado, comprobando que
 * está atado exactamente a esta acción/recurso/payload — doc §9.1: "Si el
 * recurso cambia, la solicitud se invalida". Lanza si algo no encaja.
 *
 * Genérico entre Edge Functions a propósito: `step_up_challenges` es una
 * tabla compartida — el reto se crea/confirma siempre vía
 * `internal-admin-api` (único lugar que sabe leer `aal`/`amr` del JWT), pero
 * cualquier función que vaya a EJECUTAR la acción protegida (p. ej.
 * organization-integrations-api al borrar una organización) debe poder
 * consumirlo ella misma — de ahí que esta función viva en `_shared/`, no
 * dentro de `internal-admin-api`.
 */
export async function requireVerifiedStepUp(
    supabase: SupabaseClient,
    userId: string,
    challengeId: string,
    target: StepUpTarget,
): Promise<void> {
    const { data, error } = await supabase
        .from("step_up_challenges")
        .select("id, action_type, resource_type, resource_id, payload_hash, verified_at, expires_at, consumed_at")
        .eq("id", challengeId)
        .eq("user_id", userId)
        .maybeSingle();
    if (error) throw new Error(error.message);
    const challenge = data as UnknownRecord | null;
    if (!challenge) throw new Error("Falta la reautenticación reforzada para esta acción.");
    if (challenge.consumed_at) throw new Error("Ese reto de reautenticación ya fue utilizado.");
    if (!challenge.verified_at) throw new Error("Debes completar la reautenticación reforzada antes de continuar.");
    if (new Date(cleanText(challenge.expires_at)).getTime() < Date.now()) {
        throw new Error("La reautenticación reforzada venció. Vuelve a intentarlo.");
    }
    if (cleanText(challenge.action_type) !== target.actionType) {
        throw new Error("La reautenticación no corresponde a esta acción.");
    }
    if ((nullableText(challenge.resource_type) ?? null) !== (target.resourceType ?? null)) {
        throw new Error("La reautenticación no corresponde a este recurso.");
    }
    if ((nullableText(challenge.resource_id) ?? null) !== (target.resourceId ?? null)) {
        throw new Error("La reautenticación no corresponde a este recurso.");
    }
    const expectedHash = await computePayloadHash(target.payload);
    if (cleanText(challenge.payload_hash) !== expectedHash) {
        throw new Error("Los datos de la acción cambiaron después de la reautenticación. Vuelve a intentarlo.");
    }

    const { error: consumeError } = await supabase
        .from("step_up_challenges")
        .update({ consumed_at: new Date().toISOString() })
        .eq("id", challengeId)
        .is("consumed_at", null);
    if (consumeError) throw new Error(consumeError.message);
}
