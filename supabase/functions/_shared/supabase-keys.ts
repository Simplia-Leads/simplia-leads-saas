// Con qué llave le habla una función a Supabase (2026-12-11, Fase 4 del entorno de pruebas).
//
// Supabase reemplaza las llaves antiguas (`anon` y `service_role`, que son JWT) por las nuevas
// (`sb_publishable_…` y `sb_secret_…`). El runtime trae las dos familias:
//   - antiguas: SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY (una cadena cada una);
//   - nuevas: SUPABASE_PUBLISHABLE_KEYS y SUPABASE_SECRET_KEYS (JSON {"default": "sb_…", …}).
// Se usa la nueva si existe: con las antiguas apagadas (pruebas, desde el día uno; producción,
// cuando se apaguen allá) la antigua ya no abre nada, y la nueva sirve igual con las antiguas
// encendidas. Doc: docs/operacion/ENTORNO_DE_PRUEBAS.md, «Fase 4 — Llaves nuevas de Supabase».
//
// Nunca leas SUPABASE_SERVICE_ROLE_KEY ni SUPABASE_ANON_KEY directo en una función: falla
// tests/features/supabaseKeys.test.mjs.

type EnvReader = { get(name: string): string | undefined };

/** La llave «default» de un JSON de llaves nuevas; si no hay «default», la primera. Vacío si no hay ninguna. */
export const preferredNewKey = (raw: string | undefined | null): string => {
    const text = String(raw ?? "").trim();
    if (!text) return "";
    if (!text.startsWith("{")) return text.startsWith("sb_") ? text : "";
    try {
        const parsed: unknown = JSON.parse(text);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return "";
        const keys = parsed as Record<string, unknown>;
        const preferred = typeof keys.default === "string" ? keys.default.trim() : "";
        if (preferred) return preferred;
        const first = Object.values(keys).find((value): value is string => typeof value === "string" && value.trim() !== "");
        return first?.trim() ?? "";
    } catch {
        return "";
    }
};

/** La llave de servicio (salta la RLS): la secreta nueva si existe, si no la `service_role` antigua. */
export const supabaseServiceKey = (env: EnvReader = Deno.env): string =>
    preferredNewKey(env.get("SUPABASE_SECRET_KEYS")) || String(env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "").trim();

/** La llave pública (la de la RLS): la publicable nueva si existe, si no la `anon` antigua. */
export const supabasePublicKey = (env: EnvReader = Deno.env): string =>
    preferredNewKey(env.get("SUPABASE_PUBLISHABLE_KEYS")) || String(env.get("SUPABASE_ANON_KEY") ?? "").trim();

/**
 * Encabezados para llamar a Supabase o a otra función con una llave a mano (sin supabase-js). Una llave
 * nueva va solo en `apikey`: no es un JWT, y en `Authorization: Bearer` la plataforma la intenta leer
 * como uno. La antigua sigue yendo en los dos, como siempre.
 */
export const supabaseKeyHeaders = (key: string): Record<string, string> =>
    key.startsWith("sb_") ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` };
