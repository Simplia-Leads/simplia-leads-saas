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
import { N8N_BASE_URL } from "./n8n.ts";

export const N8N_BOT_WEBHOOK_BASE_URLS: Readonly<Record<string, string>> = {
    appointments: `${N8N_BASE_URL}/webhook/a78de2b5-d79a-458d-a7aa-29e6f7ad12be`,
    meetings: `${N8N_BASE_URL}/webhook/d0a94982-0199-4cf8-9a10-fc517a470caa`,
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
    const variants = Object.values(N8N_BOT_WEBHOOK_BASE_URLS)
        .flatMap((base) => [base, withIntegrationToken(base, routeToken)]);
    return [...new Set(variants)].filter((url) => url !== keepUrl);
};
