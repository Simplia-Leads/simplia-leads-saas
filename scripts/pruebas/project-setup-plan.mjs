// Plan de la preparación del proyecto de Supabase de PRUEBAS (docs/operacion/ENTORNO_DE_PRUEBAS.md §16).
//
// Puro: sin red ni base de datos. Lo usan scripts/pruebas/preparar-proyecto.mjs (la herramienta) y
// tests/features/stagingProjectSetup.test.mjs.
//
// Reglas que este archivo fija:
//   - Toda variable de entorno que lee una Edge Function está clasificada en FUNCTION_SECRET_PLAN: de dónde
//     sale en pruebas, o por qué no se define. Una nueva sin clasificar hace fallar la prueba.
//   - Los secretos que pone el dueño salen solo de .env.pruebas.local; los internos se generan una vez y
//     nunca se reescriben; ningún valor se imprime.
//   - Auth copia de producción solo una lista cerrada de ajustes sin secretos.
//   - Cada función se despliega con el verify_jwt vivo de producción (CLAUDE.md: la lista se lee del
//     proyecto vivo, nunca de memoria).
//   - Los datos propios de pruebas (entorno, emisor y cuenta ficticios, cobranza en ensayo, avisos apagados)
//     son un solo SQL idempotente.
//   - Vault lo carga el dueño: aquí solo se arma el SQL, con los nombres que leen las migraciones.
import { randomBytes } from "node:crypto";
import { SHARED_N8N_BASE_URL } from "../lib/environment.mjs";

export class ProjectSetupError extends Error {
    constructor(message) {
        super(message);
        this.name = "ProjectSetupError";
    }
}

/** El proyecto de pruebas existe y no es el de producción. */
export const assertStagingProject = ({ environment, productionRef }) => {
    if (!environment || environment.isProduction || environment.name !== "pruebas") {
        throw new ProjectSetupError("La preparación del proyecto es solo para pruebas (--env=pruebas).");
    }
    const ref = environment.supabaseRef;
    if (!ref) throw new ProjectSetupError("Falta VITE_SUPABASE_URL en .env.staging: el proyecto de pruebas se llena en la Fase 3.");
    if (!productionRef || ref === productionRef) {
        throw new ProjectSetupError("El proyecto de .env.staging es el de producción: la preparación no sigue.");
    }
    return ref;
};

// ---------------------------------------------------------------------------------------------------------
// Secretos de las funciones
// ---------------------------------------------------------------------------------------------------------

const derived = (value, why) => Object.freeze({ source: "derived", value, why });
const local = (required, why) => Object.freeze({ source: "local", required, why });
// `fallback`: el código lee esa otra variable si esta falta (scripts/publicar.mjs no la da por faltante si la otra está).
const generated = (why, { fallback } = {}) => Object.freeze({ source: "generated", why, ...(fallback ? { fallback } : {}) });
const PLATFORM = Object.freeze({ source: "platform", why: "la pone Supabase en cada función (el prefijo SUPABASE_ está reservado)" });
const codeDefault = (why = "vale lo que trae el código") => Object.freeze({ source: "default", why });
const off = (why) => Object.freeze({ source: "off", why });

export const AUTH_HOOK_SECRET_NAME = "AUTH_EMAIL_HOOK_SECRET";

export const FUNCTION_SECRET_PLAN = Object.freeze({
    // --- Se derivan del entorno (públicos) ----------------------------------------------------------------
    APP_ENV: derived(() => "staging", "el código sabe que corre en pruebas (_shared/environment.ts)"),
    APP_BASE_URL: derived((context) => context.appBaseUrl, "enlaces de los correos y regreso de OAuth"),
    N8N_BASE_URL: derived((context) => context.n8nBaseUrl, "webhooks del asistente: n8n-padre, el mismo de producción, con las rutas de pruebas (_shared/n8n-bot-webhook.ts)"),
    BILLING_REPLY_DOMAIN: derived(
        (context) => new URL(context.appBaseUrl).hostname,
        "Reply-To de la cobranza; la recepción de comprobantes por correo está apagada, así que una respuesta rebota",
    ),
    CHATWOOT_BASE_URL: derived((context) => context.chatwootBaseUrl, "Chatwoot Cloud por defecto; cada negocio usa la suya"),
    VITE_CHATWOOT_BASE_URL: derived((context) => context.chatwootBaseUrl, "respaldo de CHATWOOT_BASE_URL que leen algunas funciones"),

    // --- Las pone el dueño en .env.pruebas.local -----------------------------------------------------------
    N8N_API_KEY: local(true, "una segunda clave de API de n8n-padre solo para pruebas (se revoca sin tocar producción), la misma de los scripts"),
    OPENAI_API_KEY: local(true, "la clave global del proyecto «SimpliaLeads Pruebas» de OpenAI (Service account)"),
    SMTP_USERNAME: local(true, "el usuario SMTP de SES; el mismo de producción (decisión del dueño, 2026-12-11)"),
    SMTP_PASSWORD: local(true, "la contraseña de ese usuario"),
    SMTP_HOST: local(false, "sin él, el host de SES del código"),
    SMTP_PORT: local(false, "sin él, el puerto del código"),
    TURNSTILE_SECRET_KEY: local(true, "la del mismo widget que producción, con el host de pruebas agregado"),
    EMAIL_ALLOWED_RECIPIENTS: local(true, "los únicos correos a los que sale algo desde pruebas, separados por comas"),
    META_TEST_EVENT_CODE: local(false, "opcional: con él, todo evento de Meta CAPI sale de pruebas como prueba; sin él, como en producción"),
    PAYPHONE_TOKEN: local(false, "el token de la app de PayPhone en modo Prueba"),
    PAYPHONE_STORE_ID: local(false, "el store id de esa app"),
    PAYPHONE_PROXY_URL: local(false, "el proxy hacia PayPhone, si pruebas lo usa"),
    PAYPHONE_PROXY_SECRET: local(false, "el secreto de ese proxy"),
    LEAD_PAYMENTS_WORKER_SECRET: local(false, "el mismo valor que la credencial «Lead Payments Worker Secret (pruebas)» de n8n-padre"),
    LEGAL_SYNC_SECRET: local(false, "firma la copia de los textos legales entre pruebas y producción: el MISMO valor en los dos proyectos (docs/legal/README.md); sin él, lo que se publica en /admin → Legal rige solo en pruebas"),

    // --- Se generan una vez y no se reescriben ---------------------------------------------------------------
    [AUTH_HOOK_SECRET_NAME]: generated("se genera junto con el gancho de correo de Auth, con el mismo valor en los dos"),
    BILLING_REPLY_TOKEN_SECRET: generated("firma el token del Reply-To de la cobranza"),
    BRE_WORKER_SECRET: generated("el worker de scraping no corre en pruebas; existe para que la API no falle"),
    CAMPAIGN_UNSUBSCRIBE_SECRET: generated("firma los enlaces de baja de las campañas de pruebas"),
    GOOGLE_OAUTH_STATE_SECRET: generated("firma el estado del OAuth de Google"),
    OAUTH_STATE_SECRET: generated("firma el estado del OAuth de Microsoft y Meta", { fallback: "GOOGLE_OAUTH_STATE_SECRET" }),
    LEAD_FILE_LINK_SECRET: generated("firma los enlaces de archivos de leads"),
    MARKETING_UNSUBSCRIBE_SECRET: generated("firma las bajas del marketing interno"),
    TRIAL_IDENTITY_PEPPER: generated("la memoria antiabuso de la prueba gratuita empieza de cero en pruebas"),

    // --- Las pone Supabase -------------------------------------------------------------------------------------
    SUPABASE_URL: PLATFORM,
    SUPABASE_ANON_KEY: PLATFORM,
    SUPABASE_SERVICE_ROLE_KEY: PLATFORM,
    SUPABASE_PUBLISHABLE_KEYS: PLATFORM,
    SUPABASE_SECRET_KEYS: PLATFORM,

    // --- Valen lo que trae el código ------------------------------------------------------------------------
    EMAIL_ASSET_BASE_URL: codeDefault("sin ella, la app de pruebas"),
    LEGAL_SYNC_PEER_URL: codeDefault("en pruebas, la función legal-terms-sync de producción que trae _shared/environment.ts; solo producción la define, con la de pruebas"),
    META_CACHE_TTL_SECONDS: codeDefault(),
    META_GRAPH_API_VERSION: codeDefault(),
    WHATSAPP_GRAPH_VERSION: codeDefault(),
    BRE_BRAIN_MODEL: codeDefault(),
    BRE_NORMALIZATION_MODEL: codeDefault(),
    BRE_VALIDATION_MODEL: codeDefault(),
    OPENAI_REPORT_MODEL: codeDefault(),
    OPENAI_REPORT_MAX_OUTPUT_TOKENS: codeDefault(),
    OPENAI_REPORT_REASONING_EFFORT: codeDefault(),

    // --- Apagadas en pruebas ------------------------------------------------------------------------------
    HEALTHCHECKS_PING_URL: off("healthchecks.io vigila solo producción"),
    GCP_CLOUD_RUN_JOB_NAME: off("el worker de scraping no corre en pruebas"),
    GCP_CLOUD_RUN_REGION: off("el worker de scraping no corre en pruebas"),
    GCP_SERVICE_ACCOUNT_KEY_JSON: off("el worker de scraping no corre en pruebas"),
    LEAD_FILE_SCANNER_URL: off("los archivos de leads están deshabilitados hasta tener un escáner"),
    LEAD_FILE_SCANNER_TOKEN: off("los archivos de leads están deshabilitados hasta tener un escáner"),
    LEAD_FILE_UPLOADS_ENABLED: off("los archivos de leads están deshabilitados hasta tener un escáner"),
});

/** Variables con nombre armado en tiempo de ejecución: `EMAIL_FROM_<ROL>` (ses-email.ts). */
export const DYNAMIC_SECRET_PREFIXES = Object.freeze({
    EMAIL_FROM_: codeDefault("sin ella, la dirección fija de cada rol"),
});

/** Cómo leen el entorno las funciones: Deno.env.get, env.get (inyectado), readEnv/getEnv y environmentUrl. */
export const ENV_READ_PATTERN = /(?:Deno\.env\.get|\benv\.get|\breadEnv|\bgetEnv|\brequireEnv|\benvironmentUrl)\(\s*["'`]([A-Z][A-Z0-9_]+)["'`]/g;

/** Nombres que leen las funciones, a partir de su código. */
export const functionEnvNames = (sources) => {
    const names = new Set();
    for (const source of sources) {
        for (const match of source.matchAll(ENV_READ_PATTERN)) names.add(match[1]);
    }
    return names;
};

export const secretPlanFor = (name) => FUNCTION_SECRET_PLAN[name]
    ?? Object.entries(DYNAMIC_SECRET_PREFIXES).find(([prefix]) => name.startsWith(prefix))?.[1]
    ?? null;

export const unclassifiedEnvNames = (names) => [...names].filter((name) => !secretPlanFor(name)).sort();

export const LOCAL_SECRET_NAMES = Object.freeze(
    Object.keys(FUNCTION_SECRET_PLAN).filter((name) => FUNCTION_SECRET_PLAN[name].source === "local"),
);

/** Un secreto interno: 32 bytes aleatorios. */
export const generateSecret = () => randomBytes(32).toString("base64url");
/** El secreto del gancho de correo, en el formato de Standard Webhooks que esperan Auth y la función. */
export const generateHookSecret = () => `v1,whsec_${randomBytes(32).toString("base64")}`;

const looksLikeUrl = (value) => /^https?:\/\//i.test(value);
const hostOfUrl = (value) => {
    try {
        return new URL(value).hostname.toLowerCase();
    } catch {
        return "";
    }
};

/**
 * El único host de producción que pruebas puede usar, y solo en N8N_BASE_URL: el n8n es uno solo (decisión del
 * dueño, 2026-12-10). Es la misma excepción que SHARED_N8N_HOST en supabase/functions/_shared/environment.ts,
 * que la función acepta al leer la variable. Host exacto: un parecido sigue chocando con el patrón.
 */
const SHARED_PRODUCTION_HOSTS = Object.freeze({ N8N_BASE_URL: hostOfUrl(SHARED_N8N_BASE_URL) });

/** Un secreto que no puede apuntar a producción: se comprueban las URL y todo lo derivado. */
const assertNotProduction = ({ name, value, source }, productionPattern) => {
    if (name.startsWith("SUPABASE_")) throw new ProjectSetupError(`${name}: el prefijo SUPABASE_ lo reserva la plataforma.`);
    if (!productionPattern) return;
    // BILLING_REPLY_DOMAIN es un host sin esquema: se le pone uno para compararlo con el patrón.
    const checked = source === "derived" || looksLikeUrl(value);
    const asUrl = looksLikeUrl(value) ? value : `https://${value}`;
    if (SHARED_PRODUCTION_HOSTS[name] && hostOfUrl(asUrl) === SHARED_PRODUCTION_HOSTS[name]) return;
    if (checked && productionPattern.test(asUrl)) {
        throw new ProjectSetupError(`${name} apunta a producción: la preparación no sigue.`);
    }
};

/**
 * Qué secretos poner en pruebas. Nunca devuelve un valor para imprimir: `toSet` va directo a la API.
 * `localValue(name)` lee .env.pruebas.local; `stagingNames` son los que pruebas ya tiene.
 * El secreto del gancho de correo no está aquí: lo pone el paso de Auth (`hookSecretPlan`), porque tiene
 * que quedar igual en la función y en Auth, y la API nunca lo devuelve para compararlo.
 */
export const buildSecretsPlan = ({ context, localValue, stagingNames, productionPattern = null, generate = generateSecret }) => {
    const toSet = [];
    const missingRequired = [];
    const missingOptional = [];
    const kept = [];
    for (const [name, entry] of Object.entries(FUNCTION_SECRET_PLAN)) {
        if (entry.source === "derived") {
            toSet.push({ name, value: entry.value(context), source: entry.source });
        } else if (entry.source === "local") {
            const value = localValue(name);
            if (value) toSet.push({ name, value, source: entry.source });
            else (entry.required ? missingRequired : missingOptional).push(name);
        } else if (entry.source === "generated" && name !== AUTH_HOOK_SECRET_NAME) {
            if (stagingNames.has(name)) kept.push(name);
            else toSet.push({ name, value: generate(), source: entry.source });
        }
    }
    for (const secret of toSet) assertNotProduction(secret, productionPattern);
    return { toSet, missingRequired, missingOptional, kept };
};

/**
 * El gancho de correo de Auth: se (re)hace si la función no tiene su secreto, si Auth no apunta a ella, o si
 * se pide (`rotate`). Entonces el mismo secreto nuevo va a la función y a Auth.
 */
export const hookSecretPlan = ({ stagingNames, stagingAuth, supabaseUrl, rotate = false, generateHook = generateHookSecret }) => {
    const needed = rotate || hookNeedsSetup({ stagingNames, stagingAuth, supabaseUrl });
    return { needed, secret: needed ? generateHook() : null };
};

/** Lo que producción define y pruebas deja con el valor del código o apagado: se informa, por nombre. */
export const productionOnlySecretNames = (productionNames) => [...productionNames]
    .filter((name) => !name.startsWith("SUPABASE_"))
    .map((name) => ({ name, plan: secretPlanFor(name) }))
    .filter(({ plan }) => !plan || plan.source === "default" || plan.source === "off")
    .map(({ name, plan }) => ({ name, source: plan?.source ?? "unknown", why: plan?.why ?? "las funciones del repo no la leen" }))
    .sort((a, b) => a.name.localeCompare(b.name));

// ---------------------------------------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------------------------------------

/** Ajustes de Auth que se copian de producción: ninguno guarda un secreto. */
export const AUTH_COPIED_KEYS = Object.freeze([
    "disable_signup",
    "external_email_enabled",
    "external_phone_enabled",
    "external_anonymous_users_enabled",
    "mailer_autoconfirm",
    "mailer_secure_email_change_enabled",
    "mailer_otp_exp",
    "mailer_otp_length",
    "password_min_length",
    "password_required_characters",
    "password_hibp_enabled",
    "mfa_max_enrolled_factors",
    "mfa_totp_enroll_enabled",
    "mfa_totp_verify_enabled",
    "jwt_exp",
    "refresh_token_rotation_enabled",
    "security_refresh_token_reuse_interval",
    "security_update_password_require_reauthentication",
    "security_manual_linking_enabled",
    "sessions_timebox",
    "sessions_inactivity_timeout",
    "sessions_single_per_user",
    "rate_limit_email_sent",
    "rate_limit_otp",
    "rate_limit_token_refresh",
    "rate_limit_verify",
    "rate_limit_anonymous_users",
    "smtp_max_frequency",
]);

const SECRET_LIKE_KEY = /secret|pass(word)?$|token$|_key$|client_id|private/i;

export const authHookUri = (supabaseUrl) => `${supabaseUrl}/functions/v1/auth-email-hook`;

/** ¿Hay que (re)hacer el gancho de correo? Si la función no tiene su secreto, o Auth no apunta a ella. */
export const hookNeedsSetup = ({ stagingNames, stagingAuth, supabaseUrl }) => !stagingNames.has(AUTH_HOOK_SECRET_NAME)
    || stagingAuth?.hook_send_email_enabled !== true
    || stagingAuth?.hook_send_email_uri !== authHookUri(supabaseUrl);

/**
 * El cambio de Auth de pruebas: lo copiable de producción, las plantillas del repo, y lo propio de pruebas
 * (site_url, redirecciones y gancho de correo). `hookSecret` solo si se acaba de generar.
 */
export const buildAuthPatch = ({ productionAuth, appBaseUrl, supabaseUrl, hookSecret = null, mailerPatch = {} }) => {
    const copied = Object.fromEntries(
        AUTH_COPIED_KEYS
            .filter((key) => productionAuth?.[key] !== undefined && productionAuth?.[key] !== null)
            .map((key) => [key, productionAuth[key]]),
    );
    return {
        ...copied,
        ...mailerPatch,
        site_url: appBaseUrl,
        uri_allow_list: `${appBaseUrl}/**`,
        hook_send_email_enabled: true,
        hook_send_email_uri: authHookUri(supabaseUrl),
        ...(hookSecret ? { hook_send_email_secrets: hookSecret } : {}),
    };
};

/**
 * Lo que producción tiene encendido y pruebas no copia, porque necesita un secreto o un proveedor propio:
 * captcha de Auth, otros ganchos, proveedores externos, SMTP propio. Solo nombres.
 */
export const authNotCopied = (productionAuth) => Object.entries(productionAuth ?? {})
    .filter(([key, value]) => {
        if (!value) return false;
        if (/^security_captcha_enabled$/.test(key)) return true;
        if (/^hook_(?!send_email)[a-z_]+_enabled$/.test(key)) return true;
        if (/^external_(?!email_|phone_|anonymous_users_)[a-z0-9_]+_enabled$/.test(key)) return true;
        if (/^saml_enabled$/.test(key)) return true;
        return key === "smtp_host";
    })
    .map(([key]) => key)
    .sort();

/** Claves del cambio que difieren de lo que pruebas ya tiene. */
export const authChanges = (patch, stagingAuth) => Object.keys(patch)
    .filter((key) => JSON.stringify(stagingAuth?.[key] ?? null) !== JSON.stringify(patch[key]))
    .sort();

/** Cómo mostrar un valor del cambio sin exponer nada: las plantillas y el secreto no se muestran. */
export const describeAuthValue = (key, value) => {
    if (key === "hook_send_email_secrets") return "(secreto nuevo)";
    if (key.startsWith("mailer_templates_") || key.startsWith("mailer_subjects_")) return "(plantilla del repo)";
    if (SECRET_LIKE_KEY.test(key)) return "(oculto)";
    return JSON.stringify(value);
};

// ---------------------------------------------------------------------------------------------------------
// API de datos (PostgREST)
// ---------------------------------------------------------------------------------------------------------

/**
 * Ajustes de la API de datos que se copian de producción. Un proyecto nuevo expone solo `public` y
 * `graphql_public`, y el código lee `cw` y `bre` por PostgREST: sin copiar `db_schema`, toda función que toca
 * `cw.*` falla con «Invalid schema: cw» (encontrado el 2026-12-11 con la sonda de los cron).
 * Lista blanca: la misma respuesta de la Management API trae `jwt_secret`, que nunca se lee ni se imprime.
 */
export const POSTGREST_COPIED_KEYS = Object.freeze(["db_schema", "db_extra_search_path", "max_rows"]);

/** Solo los ajustes copiables de una respuesta de `/postgrest`; lo demás (con `jwt_secret`) se descarta aquí. */
export const pickPostgrestSettings = (config) => Object.fromEntries(
    POSTGREST_COPIED_KEYS
        .filter((key) => config?.[key] !== undefined && config?.[key] !== null)
        .map((key) => [key, config[key]]),
);

/** `"public, cw"` y `"public,cw"` son lo mismo para PostgREST. */
const normalizeSetting = (value) => (typeof value === "string"
    ? value.split(",").map((item) => item.trim()).filter(Boolean).join(",")
    : value);

/** Lo que hay que cambiar en pruebas para que su API de datos quede como la de producción. */
export const postgrestPatch = ({ productionApi, stagingApi }) => {
    const wanted = pickPostgrestSettings(productionApi);
    const current = pickPostgrestSettings(stagingApi);
    return Object.fromEntries(
        Object.entries(wanted).filter(([key, value]) => normalizeSetting(current[key]) !== normalizeSetting(value)),
    );
};

/** Claves de `patch` que la API de pruebas todavía no tiene así. */
export const postgrestPending = (patch, stagingApi) => {
    const current = pickPostgrestSettings(stagingApi);
    return Object.keys(patch).filter((key) => normalizeSetting(current[key]) !== normalizeSetting(patch[key])).sort();
};

// ---------------------------------------------------------------------------------------------------------
// Funciones
// ---------------------------------------------------------------------------------------------------------

/**
 * Las funciones que llaman los cron (supabase/migrations/20261211120000_cron_service_key.sql, más los cron agendados
 * después: lead-attend-reminder-sweep, 20261225100000). Autorizan al cron en
 * su código con verifyServiceCaller (_shared/service-caller.ts) y corren con verify_jwt = false: la llave secreta
 * nueva (`sb_secret_…`) no es un JWT y el portón verify_jwt la rechazaría. Fuente única para el despliegue, la sonda
 * (scripts/ops/probe-service-caller-auth.mjs) y tests/features/serviceCallerAuth.test.mjs.
 */
export const SERVICE_CALLER_FUNCTIONS = Object.freeze([
    "archive-onboarding-live-data",
    "bot-delivery-worker",
    "campaign-dispatch-worker",
    "chatwoot-sync",
    "cleanup-expired-trials",
    "cron-heartbeat-monitor",
    "lead-attend-reminder-sweep",
    "lead-file-maintenance-api",
    "marketing-api",
    "meta-capi-sweeper",
    "operational-reminders-sweep",
    "partners-api",
    "payments-onboarding-api",
    "provider-status-api",
    "qualification-handoff-dispatcher",
    "send-billing-reminders",
    "send-scheduled-reports",
    "support-api",
]);

/**
 * Con qué verify_jwt se despliega cada función del repo: lo que se pida a mano; si no, apagado para las que llaman
 * los cron (`serviceCallers`, Fase 4); si no, lo vivo de producción; si no, lo vivo de pruebas (una función que aún
 * no sube). Sin ninguno, es un problema: se decide a mano.
 */
// `localSlugs` son las que se despliegan (con --funciones=, solo esas); `repoSlugs`, todas las del repo: con ellas se
// dice qué vive en producción y ya no en el repo. Hasta el 2026-12-11 se usaba `localSlugs`, y --funciones=chatwoot-sync
// listaba las otras 37 como «no están en el repo».
export const functionDeployPlan = ({ localSlugs, repoSlugs = localSlugs, productionFunctions, stagingFunctions = [], overrides = {}, serviceCallers = [] }) => {
    const production = new Map(productionFunctions.map((fn) => [fn.slug, Boolean(fn.verify_jwt)]));
    const staging = new Map(stagingFunctions.map((fn) => [fn.slug, Boolean(fn.verify_jwt)]));
    const callers = new Set(serviceCallers);
    const deploys = [];
    const problems = [];
    for (const slug of [...localSlugs].sort()) {
        if (Object.hasOwn(overrides, slug)) deploys.push({ slug, verifyJwt: overrides[slug], from: "a mano" });
        else if (callers.has(slug)) deploys.push({ slug, verifyJwt: false, from: "cron con llave nueva" });
        else if (production.has(slug)) deploys.push({ slug, verifyJwt: production.get(slug), from: "producción" });
        else if (staging.has(slug)) deploys.push({ slug, verifyJwt: staging.get(slug), from: "pruebas" });
        else problems.push(`${slug}: ni producción ni pruebas la tienen. Decide con --verificar-jwt=${slug} o --sin-verificar-jwt=${slug}.`);
    }
    const unknownOverrides = Object.keys(overrides).filter((slug) => !localSlugs.includes(slug));
    for (const slug of unknownOverrides) problems.push(`${slug}: no es una función del repo.`);
    const productionOnly = [...production.keys()].filter((slug) => !repoSlugs.includes(slug)).sort();
    return { deploys, problems, productionOnly };
};

const FUNCTION_SLUG = /^[a-z][a-z0-9_-]*$/;
const PROJECT_REF = /^[a-z0-9]{20}$/;

/** Las funciones en dos tandas: las que verifican el JWT y las que no (cada tanda es una llamada al CLI). */
export const deployBatches = (deploys) => [true, false]
    .map((verifyJwt) => ({ verifyJwt, slugs: deploys.filter((item) => item.verifyJwt === verifyJwt).map((item) => item.slug) }))
    .filter((batch) => batch.slugs.length);

/**
 * Argumentos de `npx` para desplegar una tanda en pruebas. El destino va siempre explícito (`--remote=`;
 * `--project-ref` está deprecado desde el CLI 3.x): sin él, el CLI usaría el proyecto enlazado.
 * Sin supabase/config.toml, verify_jwt queda encendido salvo con --no-verify-jwt.
 */
export const deployArgs = ({ slugs, verifyJwt }, stagingRef, { jobs = 4 } = {}) => {
    if (!PROJECT_REF.test(String(stagingRef))) throw new ProjectSetupError(`Ref de pruebas inválido: ${stagingRef}`);
    const bad = slugs.filter((slug) => !FUNCTION_SLUG.test(slug));
    if (!slugs.length || bad.length) throw new ProjectSetupError(`Nombres de función inválidos: ${bad.join(", ") || "(ninguno)"}`);
    return [
        "supabase", "functions", "deploy", ...slugs,
        `--remote=${stagingRef}`,
        "--use-api",
        `--jobs=${jobs}`,
        "--yes",
        ...(verifyJwt ? [] : ["--no-verify-jwt"]),
    ];
};

/** Diferencias entre lo pedido y lo que quedó vivo en pruebas. */
export const deployMismatches = (deploys, stagingFunctions) => {
    const live = new Map(stagingFunctions.map((fn) => [fn.slug, Boolean(fn.verify_jwt)]));
    return deploys
        .filter(({ slug, verifyJwt }) => live.get(slug) !== verifyJwt)
        .map(({ slug, verifyJwt }) => `${slug}: se pidió verify_jwt=${verifyJwt} y quedó ${live.has(slug) ? live.get(slug) : "sin desplegar"}`);
};

// ---------------------------------------------------------------------------------------------------------
// Datos propios de pruebas
// ---------------------------------------------------------------------------------------------------------

export const FICTITIOUS_BANK = Object.freeze({
    bank: "Banco de pruebas (FICTICIO)",
    accountNumber: "0000000000",
    holder: "SIMPLIA PRUEBAS (FICTICIO)",
});

/** Idempotente: se corre las veces que haga falta, siempre en una transacción. */
export const STAGING_DATA_SQL = `
-- 1. Esta base es la de pruebas: app_environment() = 'staging'.
insert into public.billing_settings (key, value, is_public)
values ('environment', '"staging"'::jsonb, false)
on conflict (key) do update set value = excluded.value, updated_at = now();

-- 2. La cobranza corre en ensayo.
update public.billing_settings
   set value = coalesce(value, '{}'::jsonb) || '{"dry_run": true}'::jsonb, updated_at = now()
 where key = 'billing_collection_features';

-- 3. El emisor de las facturas es ficticio.
insert into public.billing_settings (key, value, is_public)
values ('invoice_seller', jsonb_build_object(
    'legal_name', '${FICTITIOUS_BANK.holder}',
    'tax_id', '9999999999999',
    'tax_id_country', 'EC',
    'address', 'Entorno de pruebas: sin validez tributaria',
    'email', '',
    'phone', ''
), false)
on conflict (key) do update set value = excluded.value, updated_at = now();

-- 4. La cuenta para transferencias es ficticia, y las reales no se muestran.
update public.billing_settings
   set value = jsonb_build_object(
        'bank', '${FICTITIOUS_BANK.bank}',
        'account_type', 'Cuenta de ahorro',
        'account_number', '${FICTITIOUS_BANK.accountNumber}',
        'holder', '${FICTITIOUS_BANK.holder}',
        'account_holder', '${FICTITIOUS_BANK.holder}',
        'holder_id', '9999999999999',
        'tax_id', '9999999999999',
        'country_code', 'EC',
        'currency', 'USD',
        'email', '',
        'phone', '',
        'instructions', 'Cuenta ficticia del entorno de pruebas: no transfieras dinero real.'
       ),
       updated_at = now()
 where key = 'payment_bank_account_public';
update public.payment_bank_accounts
   set is_active = false, updated_at = now()
 where is_active
   and not (bank_name = '${FICTITIOUS_BANK.bank}' and account_number = '${FICTITIOUS_BANK.accountNumber}');
insert into public.payment_bank_accounts (
    country_code, bank_name, account_type, account_number, holder_name, holder_tax_id, currency, instructions, is_active, sort_order, metadata
)
values (
    'EC', '${FICTITIOUS_BANK.bank}', 'Cuenta de ahorro', '${FICTITIOUS_BANK.accountNumber}', '${FICTITIOUS_BANK.holder}', '9999999999999', 'USD',
    'Cuenta ficticia del entorno de pruebas: no transfieras dinero real. Sube cualquier imagen como comprobante.',
    true, 1, '{"environment": "staging"}'::jsonb
)
on conflict (country_code, bank_name, account_number) do update
   set is_active = true, instructions = excluded.instructions;

-- 5. Los destinatarios que siembran las migraciones se apagan: los avisos de la base de pruebas (cron y estado
--    de proveedores) no llegan a nadie. Los de n8n sí: Soporte Técnico de pruebas cae a su respaldo fijo y el aviso
--    lleva « - Entorno Pruebas» en el nombre del flujo (decisión del dueño, 2026-12-10).
update public.n8n_alert_recipients set enabled = false where enabled;
update public.provider_status_notification_recipients set is_active = false where is_active;

-- 6. Partners está apagado en pruebas.
do $staging$
begin
    if to_regclass('cron.job') is not null then
        perform cron.alter_job(j.jobid, active := false) from cron.job j where j.jobname like 'partner-%' and j.active;
    end if;
end
$staging$;

-- El límite de capacidad de Pro no va aquí: lo pone la migración 20261210120000, igual en los dos proyectos.
`;

/** Cómo quedó: lo que el informe muestra después de aplicar (o en el ensayo, antes del rollback). */
export const STAGING_DATA_CHECK_SQL = `
select
    public.app_environment() as environment,
    (select value ->> 'dry_run' from public.billing_settings where key = 'billing_collection_features') as collection_dry_run,
    (select value ->> 'legal_name' from public.billing_settings where key = 'invoice_seller') as invoice_seller,
    (select count(*) from public.payment_bank_accounts where is_active) as active_bank_accounts,
    (select count(*) from public.n8n_alert_recipients where enabled) as enabled_alert_recipients,
    (select count(*) from public.provider_status_notification_recipients where is_active) as active_provider_recipients`;

// ---------------------------------------------------------------------------------------------------------
// Vault (lo carga el dueño)
// ---------------------------------------------------------------------------------------------------------

/**
 * Lo que leen las migraciones de Vault y hay que cargar en pruebas. Los cron entran con la llave secreta nueva
 * (`sb_secret_…`) del proyecto de pruebas, que `public.cron_service_headers()` manda en `apikey` y cada función
 * comprueba con verifyServiceCaller (migración 20261211120000, Fase 4). Pruebas no tiene llaves antiguas.
 */
export const STAGING_VAULT_SECRETS = Object.freeze([
    Object.freeze({
        name: "chatwoot_sync_project_url",
        value: (context) => context.supabaseUrl,
        why: "a qué proyecto llaman los cron",
    }),
    Object.freeze({
        name: "cron_service_key",
        placeholder: "PEGA AQUÍ la llave secreta (sb_secret_…) del proyecto de PRUEBAS",
        // Lo pegado tiene que empezar así, o el SQL no guarda nada. El 2026-12-11 se guardó el texto de ejemplo
        // tal cual, y cron_service_headers() habría mandado «Bearer <PEGA AQUÍ…>» en cada cron.
        prefix: "sb_secret_",
        why: "con qué entran los cron a las funciones",
        // El job de provider-status-chatwoot solo se agenda con la llave ya cargada (§12).
        after: "select public.schedule_provider_status_cron();",
    }),
]);

/** Nombres de Vault que leen las migraciones o las funciones y no carga nadie en pruebas, con el motivo. */
export const VAULT_NOT_LOADED = Object.freeze({
    chatwoot_sync_jwt: "llave antigua (JWT) de los cron: solo la nombran los comandos originales de migraciones viejas, que 20261211120000 reescribe, y cron_service_headers() ya no la lee (20261224130000); pruebas no tiene llaves antiguas",
    provider_status_cron_jwt: "llave antigua del monitor de proveedores: solo la nombra 20260729121000, reemplazada; igual que la anterior",
    qualification_runtime_shared_secret: "lo genera su propia migración (20261011170000) en una base nueva",
    partner_network_supabase_url: "Partners está apagado en pruebas: sin ella, partners-api dice que falta y nunca toca la red de partners real",
    partner_network_supabase_service_role_key: "Partners está apagado en pruebas (igual que la anterior)",
});

/** Nombres de Vault que piden las funciones por RPC (`getPartnerNetworkSecret(supabase, "…")`). */
export const vaultNamesInFunctions = (sources) => {
    const names = new Set();
    for (const source of sources) {
        for (const match of source.matchAll(/getPartnerNetworkSecret\(\s*\w+\s*,\s*["'`]([a-z0-9_]+)["'`]/g)) names.add(match[1]);
    }
    return names;
};

const sqlLiteral = (value) => `'${String(value).replaceAll("'", "''")}'`;

/**
 * Qué secretos de Vault de pruebas ya sirven: el valor conocido es igual, o lo pegado empieza con su prefijo.
 * Devuelve solo `name` y `usable`, nunca un valor.
 */
export const vaultStatusSql = ({ supabaseUrl }) => {
    const cases = STAGING_VAULT_SECRETS.map((secret) => (secret.value
        ? `when ${sqlLiteral(secret.name)} then decrypted_secret = ${sqlLiteral(secret.value({ supabaseUrl }))}`
        : `when ${sqlLiteral(secret.name)} then left(decrypted_secret, ${secret.prefix.length}) = ${sqlLiteral(secret.prefix)}`));
    const names = STAGING_VAULT_SECRETS.map((secret) => sqlLiteral(secret.name)).join(", ");
    return `select name, coalesce(case name ${cases.join(" ")} end, false) as usable
from vault.decrypted_secrets where name in (${names}) order by name`;
};

/**
 * El SQL de Vault para el dueño: solo lo que falta o no sirve, con el valor público ya puesto y el resto por
 * pegar. Cada secreto va en un bloque que lo crea o lo reemplaza, así el mismo SQL arregla un valor mal
 * pegado. Si lo pegado no empieza con su prefijo, el bloque falla y no se guarda nada.
 */
export const vaultSql = ({ supabaseRef, supabaseUrl, usableNames = new Set() }) => {
    const pending = STAGING_VAULT_SECRETS.filter((secret) => !usableNames.has(secret.name));
    if (!pending.length) return null;
    const lines = [
        `-- Vault del proyecto de PRUEBAS (${supabaseRef}). Córrelo en su SQL Editor, nunca en producción.`,
        "-- docs/operacion/ENTORNO_DE_PRUEBAS.md §16.5",
    ];
    for (const secret of pending) {
        const value = secret.value ? sqlLiteral(secret.value({ supabaseUrl })) : sqlLiteral(`<${secret.placeholder}>`);
        const name = sqlLiteral(secret.name);
        const guard = secret.prefix ? [
            `    if left(v_value, ${secret.prefix.length}) <> ${sqlLiteral(secret.prefix)} then`,
            `        raise exception ${sqlLiteral(`${secret.name}: pega la llave que empieza con ${secret.prefix} en lugar del texto de ejemplo. No se guardó nada.`)};`,
            "    end if;",
        ] : [];
        lines.push(
            "do $vault$",
            `declare v_value text := ${value};`,
            "begin",
            ...guard,
            `    if exists (select 1 from vault.secrets where name = ${name}) then`,
            `        perform vault.update_secret((select id from vault.secrets where name = ${name}), v_value);`,
            "    else",
            `        perform vault.create_secret(v_value, ${name}, ${sqlLiteral(secret.why)});`,
            "    end if;",
            "end",
            "$vault$;",
        );
    }
    for (const secret of pending) if (secret.after) lines.push(secret.after);
    return lines.join("\n");
};

/** Nombres de Vault que lee el SQL de las migraciones (`vault.decrypted_secrets … name = '…'`). */
export const vaultNamesInMigrations = (sources) => {
    const names = new Set();
    for (const source of sources) {
        for (const match of source.matchAll(/vault\.decrypted_secrets[\s\S]{0,240}?\bname\s*=\s*'([a-z0-9_]+)'/gi)) {
            names.add(match[1]);
        }
    }
    return names;
};
