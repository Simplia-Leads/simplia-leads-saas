/**
 * URL del webhook "SimpliaLeads Bot" (Chatwoot -> n8n).
 *
 * Incidente 2026-09-24 (docs/operacion/INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md):
 * la URL era la misma para todos los negocios de un objetivo y n8n resolvía el
 * negocio solo por `account.id`. Dos Chatwoot self-hosted distintos numeran sus
 * cuentas desde 1, así que el tráfico de un negocio se procesó como si fuera del
 * otro. La URL lleva ahora `?integration=<webhook_route_token>` — el mismo token
 * opaco por organización que ya usa el webhook de etiquetas — y n8n resuelve por él.
 */
import { resolveN8nBaseUrl } from "./environment.ts";

/** Ruta del webhook del asistente por objetivo: igual en los dos entornos; cambia el host. */
const BOT_WEBHOOK_PATHS: Readonly<Record<string, string>> = {
    appointments: "/webhook/a78de2b5-d79a-458d-a7aa-29e6f7ad12be",
    meetings: "/webhook/d0a94982-0199-4cf8-9a10-fc517a470caa",
};

/**
 * URL base (sin token) del webhook del asistente de cada objetivo, en el n8n de
 * este entorno. Es una función y no una constante: el host se lee del entorno
 * en cada llamada (`_shared/environment.ts`), y en pruebas nunca es n8n-padre.
 */
export const n8nBotWebhookBaseUrls = (): Readonly<Record<string, string>> => {
    const base = resolveN8nBaseUrl();
    return Object.fromEntries(Object.entries(BOT_WEBHOOK_PATHS).map(([objective, path]) => [objective, `${base}${path}`]));
};

/** Quita cualquier query: normaliza una URL guardada (legacy o no) a su base. */
export const n8nBotWebhookBaseUrl = (url: string): string => {
    const parsed = new URL(url);
    parsed.search = "";
    return parsed.toString();
};

export const withIntegrationToken = (baseUrl: string, routeToken: string): string => {
    if (!routeToken) throw new Error("El webhook del bot necesita el webhook_route_token de la organización.");
    const parsed = new URL(n8nBotWebhookBaseUrl(baseUrl));
    parsed.searchParams.set("integration", routeToken);
    return parsed.toString();
};

/**
 * Toda variante de URL del bot que NO debe seguir suscrita una vez creada
 * `keepUrl`: la URL sin token de cada objetivo (legacy) y la URL con token de
 * cualquier otro objetivo. `ensureChatwootWebhook` es idempotente por URL
 * EXACTA, así que sin esta limpieza quedarían dos webhooks de bot y cada mensaje
 * dispararía dos respuestas.
 */
export const staleN8nBotWebhookUrls = (keepUrl: string, routeToken: string): string[] => {
    const variants = Object.values(n8nBotWebhookBaseUrls())
        .flatMap((base) => [base, withIntegrationToken(base, routeToken)]);
    return [...new Set(variants)].filter((url) => url !== keepUrl);
};
