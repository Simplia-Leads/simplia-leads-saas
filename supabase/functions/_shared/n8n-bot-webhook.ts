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
import { type AppEnvironment, appEnvironment, resolveN8nBaseUrl } from "./environment.ts";

/**
 * Ruta del webhook del asistente por objetivo y entorno. Los dos entornos usan el mismo n8n (n8n-padre,
 * decisión del dueño 2026-12-10), así que cada uno tiene la suya:
 *   - n8n no activa dos flujos en la misma ruta;
 *   - `deleteForeignSimpliaWebhooks` solo borra URLs de su propio entorno, así que el barrido de producción
 *     nunca toca el webhook de pruebas en un Chatwoot de prueba, ni al revés.
 * Las de pruebas son las mismas que `webhookPaths` de n8n/environments/pruebas.json, que arma los flujos de
 * pruebas (tests/features/n8nEnvironmentVariant.test.mjs las compara).
 */
export const BOT_WEBHOOK_PATHS: Readonly<Record<AppEnvironment, Readonly<Record<string, string>>>> = {
    production: {
        appointments: "/webhook/a78de2b5-d79a-458d-a7aa-29e6f7ad12be",
        meetings: "/webhook/d0a94982-0199-4cf8-9a10-fc517a470caa",
    },
    staging: {
        appointments: "/webhook/9b02205a-8100-4f1f-84a9-32b07d816d82",
        meetings: "/webhook/461f9f54-c012-4304-b284-b0629b96ee6a",
    },
};

/**
 * URL base (sin token) del webhook del asistente de cada objetivo, en el n8n y con las rutas de este
 * entorno. Es una función y no una constante: el entorno se lee en cada llamada (`_shared/environment.ts`).
 */
export const n8nBotWebhookBaseUrls = (): Readonly<Record<string, string>> => {
    const base = resolveN8nBaseUrl();
    return Object.fromEntries(
        Object.entries(BOT_WEBHOOK_PATHS[appEnvironment()]).map(([objective, path]) => [objective, `${base}${path}`]),
    );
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
