/**
 * Secretos que Chatwoot devuelve a un token de administrador y que nunca deben salir de una función ni guardarse
 * en `cw.*`.
 *
 * El token de Chatwoot de cada negocio es de administrador (crea bandejas, webhooks y atributos), y a un
 * administrador Chatwoot le devuelve, dentro de cada bandeja, el token permanente de WhatsApp Cloud
 * (`provider_config.api_key`), el `webhook_verify_token`, el `hmac_token` del sitio web y el `secret` de un canal
 * API. Hasta el 2026-12-11 eso llegaba entero al navegador de cualquier miembro del negocio, también de un asesor
 * o un visor, por dos caminos: `chatwoot-proxy` (`GET /inboxes`, que la app pide al cargar) y
 * `cw.inboxes_v2.raw_payload`, que `chatwoot-sync` guardaba tal cual y que la RLS deja leer a todo el equipo
 * (docs/operacion/INCIDENTE_SECRETOS_EN_BANDEJAS_CHATWOOT_2026-12-11.md).
 *
 * Se quitan por nombre de clave, a cualquier profundidad. `website_token` NO está en la lista: es público (va en
 * el script del widget) y la app lo usa.
 */
export const CHATWOOT_SECRET_KEYS: ReadonlySet<string> = new Set([
    "api_key",
    "webhook_verify_token",
    "hmac_token",
    "secret",
    "access_token",
    "page_access_token",
    "user_access_token",
    "bot_token",
    "auth_token",
    "imap_password",
    "smtp_password",
]);

/** Copia de `value` sin ninguna clave de `CHATWOOT_SECRET_KEYS`, a cualquier profundidad. No modifica `value`. */
export function redactChatwootSecrets(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(redactChatwootSecrets);
    if (value !== null && typeof value === "object") {
        const redacted: Record<string, unknown> = {};
        for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
            if (CHATWOOT_SECRET_KEYS.has(key)) continue;
            redacted[key] = redactChatwootSecrets(inner);
        }
        return redacted;
    }
    return value;
}
