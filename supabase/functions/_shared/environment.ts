/**
 * En qué entorno corre la función y las direcciones que dependen de él
 * (docs/operacion/ENTORNO_DE_PRUEBAS.md).
 *
 * - `APP_ENV` sin definir o `production`: producción. Cada dirección cae en su
 *   valor de producción, así que producción no necesita ninguna variable nueva.
 * - `APP_ENV=staging`: entorno de pruebas. Cada dirección es obligatoria y no
 *   puede ser un host de producción. Si falta, la acción falla en vez de caer
 *   en la de producción: desde pruebas saldrían mensajes y webhooks hacia la
 *   app real. La única excepción es n8n: los dos entornos usan n8n-padre
 *   (decisión del dueño, 2026-12-10), así que `N8N_BASE_URL` acepta ese host y
 *   lo que separa a pruebas son sus rutas de webhook (_shared/n8n-bot-webhook.ts),
 *   sus flujos y el sufijo de nombre de lo que crea ahí (`n8nObjectName`).
 * - Cualquier otro valor es un error: un typo no convierte pruebas en producción.
 *
 * Se lee en cada llamada, no al cargar el módulo: un valor faltante en pruebas
 * rompe solo la acción que lo usa, no el arranque de la función. Sin `Deno`
 * (pruebas de Node) todo es producción, salvo que la prueba instale un
 * `globalThis.Deno` falso.
 *
 * En el código de las funciones, las direcciones de producción viven solo
 * aquí: lo vigila tests/features/environmentIsolation.test.mjs.
 */

export type AppEnvironment = "production" | "staging";

export class EnvironmentConfigError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "EnvironmentConfigError";
    }
}

/** Lo que usa producción cuando la variable no está definida. */
const PRODUCTION_DEFAULTS = {
    APP_BASE_URL: "https://simplialeads.com",
    N8N_BASE_URL: "https://n8n-padre.simpliaconsulting.com",
    BILLING_REPLY_DOMAIN: "recepcion.simplialeads.com",
} as const;

/** La función de producción que recibe los textos legales publicados en pruebas (`resolveLegalSyncPeer`). */
const PRODUCTION_LEGAL_SYNC_URL = "https://imfgvtcqisknzuyzhsur.supabase.co/functions/v1/legal-terms-sync";

/** Hosts que el entorno de pruebas nunca puede usar. `pruebas.simplialeads.com` no está: es el de pruebas. */
export const PRODUCTION_HOSTS: readonly string[] = Object.freeze([
    "simplialeads.com",
    "www.simplialeads.com",
    "leads.simpliaconsulting.com",
    "recepcion.simplialeads.com",
    "n8n-padre.simpliaconsulting.com",
    "imfgvtcqisknzuyzhsur.supabase.co",
]);

const readEnv = (name: string): string =>
    typeof Deno === "undefined" ? "" : String(Deno.env.get(name) ?? "").trim();

export const appEnvironment = (): AppEnvironment => {
    const raw = readEnv("APP_ENV").toLowerCase();
    if (raw === "" || raw === "production") return "production";
    if (raw === "staging") return "staging";
    throw new EnvironmentConfigError(`APP_ENV="${raw}" no es un entorno válido: usa production o staging.`);
};

export const isStagingEnvironment = (): boolean => appEnvironment() === "staging";

/**
 * Sufijo de todo lo que pruebas crea en n8n-padre (flujos y credenciales), para que en la lista de n8n
 * se vea de qué entorno es. Igual a `nameSuffix` de n8n/environments/pruebas.json
 * (lo comprueba tests/features/environmentIsolation.test.mjs).
 */
export const STAGING_N8N_NAME_SUFFIX = " - Entorno Pruebas";

/** Nombre de algo que una función crea en n8n: en pruebas lleva el sufijo, una sola vez. */
export const n8nObjectName = (name: string): string =>
    !isStagingEnvironment() || name.endsWith(STAGING_N8N_NAME_SUFFIX) ? name : `${name}${STAGING_N8N_NAME_SUFFIX}`;

const hostOf = (value: string): string => {
    try {
        const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
        return new URL(withScheme).hostname.toLowerCase();
    } catch {
        return "";
    }
};

/** ¿Este valor (URL o dominio) es un host de producción? Compara el host exacto. */
export const isProductionHost = (value: string): boolean => {
    const host = hostOf(value);
    return host !== "" && PRODUCTION_HOSTS.includes(host);
};

/**
 * El n8n es uno solo para los dos entornos (decisión del dueño, 2026-12-10): los flujos de pruebas viven en
 * n8n-padre, en su propia carpeta, con otras rutas de webhook (`_shared/n8n-bot-webhook.ts`) y otras
 * credenciales de base. Por eso es el único host de producción que pruebas puede usar, y solo en N8N_BASE_URL.
 */
export const SHARED_N8N_HOST = "n8n-padre.simpliaconsulting.com";

const requireStagingValue = (name: string, value: string, sharedHost = ""): string => {
    if (!value) {
        throw new EnvironmentConfigError(
            `Falta ${name} en el entorno de pruebas. Sin ella se usaría la de producción, así que la acción no sigue.`,
        );
    }
    if (sharedHost && hostOf(value) === sharedHost) return value;
    if (isProductionHost(value)) {
        throw new EnvironmentConfigError(`${name} apunta a producción (${hostOf(value)}) en el entorno de pruebas.`);
    }
    return value;
};

const requireHttpsUrl = (name: string, value: string): string => {
    let parsed: URL;
    try {
        parsed = new URL(value);
    } catch {
        throw new EnvironmentConfigError(`${name} no es una URL válida en el entorno de pruebas.`);
    }
    if (parsed.protocol !== "https:") {
        throw new EnvironmentConfigError(`${name} debe usar https en el entorno de pruebas.`);
    }
    return value;
};

const stripTrailingSlashes = (value: string): string => value.replace(/\/+$/, "");

const environmentUrl = (name: "APP_BASE_URL" | "N8N_BASE_URL"): string => {
    const configured = stripTrailingSlashes(readEnv(name));
    if (!isStagingEnvironment()) return configured || PRODUCTION_DEFAULTS[name];
    const sharedHost = name === "N8N_BASE_URL" ? SHARED_N8N_HOST : "";
    return requireHttpsUrl(name, requireStagingValue(name, configured, sharedHost));
};

/** La app de este entorno: enlaces de los correos y regreso de OAuth. Sin barra final. */
export const resolveAppBaseUrl = (): string => environmentUrl("APP_BASE_URL");

/** El n8n de este entorno: webhooks del asistente y API de credenciales. Sin barra final. */
export const resolveN8nBaseUrl = (): string => environmentUrl("N8N_BASE_URL");

/** Base de las imágenes de los correos. Sin definir, la de la app del mismo entorno. Sin barra final. */
export const resolveEmailAssetBaseUrl = (): string => {
    const configured = stripTrailingSlashes(readEnv("EMAIL_ASSET_BASE_URL"));
    if (!isStagingEnvironment()) return configured || PRODUCTION_DEFAULTS.APP_BASE_URL;
    if (!configured) return resolveAppBaseUrl();
    return requireHttpsUrl("EMAIL_ASSET_BASE_URL", requireStagingValue("EMAIL_ASSET_BASE_URL", configured));
};

/** Dominio del Reply-To de los correos de cobranza (`pago+<token>@<dominio>`). */
export const resolveBillingReplyDomain = (): string => {
    const configured = readEnv("BILLING_REPLY_DOMAIN");
    if (!isStagingEnvironment()) return configured || PRODUCTION_DEFAULTS.BILLING_REPLY_DOMAIN;
    return requireStagingValue("BILLING_REPLY_DOMAIN", configured);
};

/**
 * `EMAIL_ALLOWED_RECIPIENTS` tal cual, solo en pruebas. En producción devuelve
 * null y no se filtra ningún correo, aunque la variable exista. En pruebas, vacía
 * significa que no sale ningún correo. La interpreta `staging-email-guard.ts`.
 */
export const readStagingEmailAllowList = (): string | null =>
    isStagingEnvironment() ? readEnv("EMAIL_ALLOWED_RECIPIENTS") : null;

/**
 * El código de evento de prueba de Meta que se agrega a todo evento CAPI que sale
 * de pruebas, si está definido. En producción, null: un evento real nunca lleva
 * código de prueba. En pruebas es opcional (decisión del dueño, 2026-12-13: Meta
 * CAPI en pruebas funciona igual que en producción). Sin él, el evento sale como
 * en producción y cuenta como real en el conjunto de datos del negocio; con él,
 * todo evento sale como prueba.
 */
export const resolveStagingMetaTestEventCode = (): string | null =>
    isStagingEnvironment() ? readEnv("META_TEST_EVENT_CODE") || null : null;

export interface LegalSyncPeer {
    /** La función `legal-terms-sync` del otro entorno. */
    url: string;
    /** El otro entorno: siempre el contrario a este. */
    environment: AppEnvironment;
}

/**
 * El otro entorno, al que se copian los textos legales publicados aquí (decisión del dueño, 2026-12-23: pruebas y
 * producción tienen siempre el mismo texto; docs/legal/README.md, «Pruebas y producción, siempre iguales»).
 *
 * Es la única dirección que va al revés del resto: desde pruebas DEBE ser producción (sin variable, la de siempre),
 * y desde producción nunca puede serlo. Producción sin `LEGAL_SYNC_PEER_URL` no copia a ningún lado (null).
 */
export const resolveLegalSyncPeer = (): LegalSyncPeer | null => {
    const configured = stripTrailingSlashes(readEnv("LEGAL_SYNC_PEER_URL"));
    if (isStagingEnvironment()) {
        const url = requireHttpsUrl("LEGAL_SYNC_PEER_URL", configured || PRODUCTION_LEGAL_SYNC_URL);
        if (!isProductionHost(url)) {
            throw new EnvironmentConfigError(`LEGAL_SYNC_PEER_URL debe ser la de producción en el entorno de pruebas (es ${hostOf(url)}).`);
        }
        return { url, environment: "production" };
    }
    if (!configured) return null;
    if (isProductionHost(configured)) {
        throw new EnvironmentConfigError("LEGAL_SYNC_PEER_URL apunta a producción desde producción: debe ser la de pruebas.");
    }
    return { url: requireHttpsUrl("LEGAL_SYNC_PEER_URL", configured), environment: "staging" };
};
