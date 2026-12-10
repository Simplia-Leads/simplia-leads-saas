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
const generated = (why) => Object.freeze({ source: "generated", why });
const PLATFORM = Object.freeze({ source: "platform", why: "la pone Supabase en cada función (el prefijo SUPABASE_ está reservado)" });
const codeDefault = (why = "vale lo que trae el código") => Object.freeze({ source: "default", why });
const off = (why) => Object.freeze({ source: "off", why });

export const AUTH_HOOK_SECRET_NAME = "AUTH_EMAIL_HOOK_SECRET";

export const FUNCTION_SECRET_PLAN = Object.freeze({
    // --- Se derivan del entorno (públicos) ----------------------------------------------------------------
    APP_ENV: derived(() => "staging", "el código sabe que corre en pruebas (_shared/environment.ts)"),
    APP_BASE_URL: derived((context) => context.appBaseUrl, "enlaces de los correos y regreso de OAuth"),
    N8N_BASE_URL: derived((context) => context.n8nBaseUrl, "webhooks del asistente hacia n8n-pruebas"),
    BILLING_REPLY_DOMAIN: derived(
        (context) => new URL(context.appBaseUrl).hostname,
        "Reply-To de la cobranza; la recepción de comprobantes por correo está apagada, así que una respuesta rebota",
    ),
    CHATWOOT_BASE_URL: derived((context) => context.chatwootBaseUrl, "Chatwoot Cloud por defecto; cada negocio usa la suya"),
    VITE_CHATWOOT_BASE_URL: derived((context) => context.chatwootBaseUrl, "respaldo de CHATWOOT_BASE_URL que leen algunas funciones"),

    // --- Las pone el dueño en .env.pruebas.local -----------------------------------------------------------
    N8N_API_KEY: local(true, "la clave de API de n8n-pruebas, la misma de los scripts"),
    OPENAI_API_KEY: local(true, "la clave global del proyecto «SimpliaLeads Pruebas» de OpenAI (Service account)"),
    SMTP_USERNAME: local(true, "el usuario SMTP de SES propio de pruebas"),
    SMTP_PASSWORD: local(true, "la contraseña de ese usuario"),
    SMTP_HOST: local(false, "sin él, el host de SES del código"),
    SMTP_PORT: local(false, "sin él, el puerto del código"),
    TURNSTILE_SECRET_KEY: local(true, "la del mismo widget que producción, con el host de pruebas agregado"),
    EMAIL_ALLOWED_RECIPIENTS: local(true, "los únicos correos a los que sale algo desde pruebas, separados por comas"),
    META_TEST_EVENT_CODE: local(false, "sin él, ningún evento de Meta CAPI sale de pruebas"),
    PAYPHONE_TOKEN: local(false, "el token de la app de PayPhone en modo Prueba"),
    PAYPHONE_STORE_ID: local(false, "el store id de esa app"),
    PAYPHONE_PROXY_URL: local(false, "el proxy hacia PayPhone, si pruebas lo usa"),
    PAYPHONE_PROXY_SECRET: local(false, "el secreto de ese proxy"),
    LEAD_PAYMENTS_WORKER_SECRET: local(false, "el mismo valor que la credencial «Lead Payments Worker Secret (pruebas)» de n8n-pruebas"),

    // --- Se generan una vez y no se reescriben ---------------------------------------------------------------
    [AUTH_HOOK_SECRET_NAME]: generated("se genera junto con el gancho de correo de Auth, con el mismo valor en los dos"),
    BILLING_REPLY_TOKEN_SECRET: generated("firma el token del Reply-To de la cobranza"),
    BRE_WORKER_SECRET: generated("el worker de scraping no corre en pruebas; existe para que la API no falle"),
    CAMPAIGN_UNSUBSCRIBE_SECRET: generated("firma los enlaces de baja de las campañas de pruebas"),
    GOOGLE_OAUTH_STATE_SECRET: generated("firma el estado del OAuth de Google"),
    OAUTH_STATE_SECRET: generated("firma el estado del OAuth de Microsoft y Meta"),
    LEAD_FILE_LINK_SECRET: generated("firma los enlaces de archivos de leads"),
    MARKETING_UNSUBSCRIBE_SECRET: generated("firma las bajas del marketing interno"),
    TRIAL_IDENTITY_PEPPER: generated("la memoria antiabuso de la prueba gratuita empieza de cero en pruebas"),

    // --- Las pone Supabase -------------------------------------------------------------------------------------
    SUPABASE_URL: PLATFORM,
    SUPABASE_ANON_KEY: PLATFORM,
    SUPABASE_SERVICE_ROLE_KEY: PLATFORM,
    SUPABASE_SECRET_KEYS: PLATFORM,

    // --- Valen lo que trae el código ------------------------------------------------------------------------
    EMAIL_ASSET_BASE_URL: codeDefault("sin ella, la app de pruebas"),
    META_CACHE_TTL_SECONDS: codeDefault(),
    META_GRAPH_API_VERSION: codeDefault(),
    WHATSAPP_GRAPH_VERSION: codeDefault(),
    BRE_BRAIN_MODEL: codeDefault(),
    BRE_GEO_ENRICHER_MODEL: codeDefault(),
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

/**
 * Qué secretos poner en pruebas. Nunca devuelve un valor para imprimir: `toSet` va directo a la API.
 * `localValue(name)` lee .env.pruebas.local; `stagingNames` son los que pruebas ya tiene; `rotateHook`
 * regenera el secreto del gancho (cuando Auth no lo tiene configurado con esta función).
 */
export const buildSecretsPlan = ({
    context,
    localValue,
    stagingNames,
    rotateHook = false,
    productionPattern = null,
    generate = generateSecret,
    generateHook = generateHookSecret,
}) => {
    const toSet = [];
    const missingRequired = [];
    const missingOptional = [];
    const kept = [];
    let hookSecret = null;
    for (const [name, entry] of Object.entries(FUNCTION_SECRET_PLAN)) {
        if (entry.source === "derived") {
            toSet.push({ name, value: entry.value(context), source: entry.source });
        } else if (entry.source === "local") {
            const value = localValue(name);
            if (value) toSet.push({ name, value, source: entry.source });
            else (entry.required ? missingRequired : missingOptional).push(name);
        } else if (entry.source === "generated") {
            if (name === AUTH_HOOK_SECRET_NAME) {
                if (rotateHook || !stagingNames.has(name)) {
                    hookSecret = generateHook();
                    toSet.push({ name, value: hookSecret, source: entry.source });
                } else {
                    kept.push(name);
                }
            } else if (stagingNames.has(name)) {
                kept.push(name);
            } else {
                toSet.push({ name, value: generate(), source: entry.source });
            }
        }
    }
    for (const { name, value } of toSet) {
        if (name.startsWith("SUPABASE_")) throw new ProjectSetupError(`${name}: el prefijo SUPABASE_ lo reserva la plataforma.`);
        if (productionPattern && looksLikeUrl(value) && productionPattern.test(value)) {
            throw new ProjectSetupError(`${name} apunta a producción: la preparación no sigue.`);
        }
    }
    return { toSet, missingRequired, missingOptional, kept, hookSecret };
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
// Funciones
// ---------------------------------------------------------------------------------------------------------

/**
 * Con qué verify_jwt se despliega cada función del repo: lo que se pida a mano, si no lo vivo de producción,
 * si no lo vivo de pruebas (una función que aún no sube). Sin ninguno, es un problema: se decide a mano.
 */
export const functionDeployPlan = ({ localSlugs, productionFunctions, stagingFunctions = [], overrides = {} }) => {
    const production = new Map(productionFunctions.map((fn) => [fn.slug, Boolean(fn.verify_jwt)]));
    const staging = new Map(stagingFunctions.map((fn) => [fn.slug, Boolean(fn.verify_jwt)]));
    const deploys = [];
    const problems = [];
    for (const slug of [...localSlugs].sort()) {
        if (Object.hasOwn(overrides, slug)) deploys.push({ slug, verifyJwt: overrides[slug], from: "a mano" });
        else if (production.has(slug)) deploys.push({ slug, verifyJwt: production.get(slug), from: "producción" });
        else if (staging.has(slug)) deploys.push({ slug, verifyJwt: staging.get(slug), from: "pruebas" });
        else problems.push(`${slug}: ni producción ni pruebas la tienen. Decide con --verificar-jwt=${slug} o --sin-verificar-jwt=${slug}.`);
    }
    const unknownOverrides = Object.keys(overrides).filter((slug) => !localSlugs.includes(slug));
    for (const slug of unknownOverrides) problems.push(`${slug}: no es una función del repo.`);
    const productionOnly = [...production.keys()].filter((slug) => !localSlugs.includes(slug)).sort();
    return { deploys, problems, productionOnly };
};

/** Argumentos de `npx` para desplegar una función en pruebas. */
export const deployArgs = ({ slug, verifyJwt }, stagingRef) => [
    "supabase", "functions", "deploy", slug,
    "--project-ref", stagingRef,
    "--use-api",
    "--yes",
    ...(verifyJwt ? [] : ["--no-verify-jwt"]),
];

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
        'holder_id', '9999999999999',
        'country_code', 'EC',
        'currency', 'USD',
        'instructions', 'Cuenta ficticia del entorno de pruebas: no transfieras dinero real.'
       ),
       updated_at = now()
 where key = 'payment_bank_account_public';
update public.payment_bank_accounts
   set is_active = false
 where is_active
   and not (bank_name = '${FICTITIOUS_BANK.bank}' and account_number = '${FICTITIOUS_BANK.accountNumber}');
insert into public.payment_bank_accounts (
    country_code, bank_name, account_type, account_number, holder_name, currency, instructions, is_active, sort_order, metadata
)
values (
    'EC', '${FICTITIOUS_BANK.bank}', 'Cuenta de ahorro', '${FICTITIOUS_BANK.accountNumber}', '${FICTITIOUS_BANK.holder}', 'USD',
    'Cuenta ficticia del entorno de pruebas: no transfieras dinero real. Sube cualquier imagen como comprobante.',
    true, 1, '{"environment": "staging"}'::jsonb
)
on conflict (country_code, bank_name, account_number) do update
   set is_active = true, instructions = excluded.instructions;

-- 5. Ningún aviso de pruebas llega a una persona: los destinatarios que siembran las migraciones se apagan.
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

-- 7. Plan Pro: 8 GB de disco incluidos por proyecto.
update public.billing_settings
   set value = coalesce(value, '{}'::jsonb) || '{"database_limit_mb": 8192}'::jsonb, updated_at = now()
 where key = 'log_retention';
`;

/** Cómo quedó: lo que el informe muestra después de aplicar (o en el ensayo, antes del rollback). */
export const STAGING_DATA_CHECK_SQL = `
select
    public.app_environment() as environment,
    (select value ->> 'dry_run' from public.billing_settings where key = 'billing_collection_features') as collection_dry_run,
    (select value ->> 'legal_name' from public.billing_settings where key = 'invoice_seller') as invoice_seller,
    (select count(*) from public.payment_bank_accounts where is_active) as active_bank_accounts,
    (select count(*) from public.n8n_alert_recipients where enabled) as enabled_alert_recipients,
    (select count(*) from public.provider_status_notification_recipients where is_active) as active_provider_recipients,
    (select value ->> 'database_limit_mb' from public.billing_settings where key = 'log_retention') as database_limit_mb`;

// ---------------------------------------------------------------------------------------------------------
// Vault (lo carga el dueño)
// ---------------------------------------------------------------------------------------------------------

/** Lo que leen las migraciones de Vault y hay que cargar en pruebas. */
export const STAGING_VAULT_SECRETS = Object.freeze([
    Object.freeze({
        name: "chatwoot_sync_project_url",
        value: (context) => context.supabaseUrl,
        why: "a qué proyecto llaman los cron",
    }),
    Object.freeze({
        name: "chatwoot_sync_jwt",
        placeholder: "PEGA AQUÍ la llave secreta de servicio de PRUEBAS (service_role o sb_secret_…)",
        why: "con qué entran los cron a las funciones",
    }),
    Object.freeze({
        name: "provider_status_cron_jwt",
        placeholder: "PEGA AQUÍ la misma llave",
        why: "con qué entra el cron del monitor de proveedores",
    }),
]);

/** Nombres de Vault que leen las migraciones y no carga nadie en pruebas, con el motivo. */
export const VAULT_NOT_LOADED = Object.freeze({
    qualification_runtime_shared_secret: "lo genera su propia migración (20261011170000) en una base nueva",
});

const sqlLiteral = (value) => `'${String(value).replaceAll("'", "''")}'`;

/** El SQL de Vault para el dueño: solo lo que falta, con el valor público ya puesto y el resto por pegar. */
export const vaultSql = ({ supabaseRef, supabaseUrl, existingNames = new Set() }) => {
    const missing = STAGING_VAULT_SECRETS.filter((secret) => !existingNames.has(secret.name));
    if (!missing.length) return null;
    const lines = [
        `-- Vault del proyecto de PRUEBAS (${supabaseRef}). Córrelo en su SQL Editor, nunca en producción.`,
        "-- docs/operacion/ENTORNO_DE_PRUEBAS.md §16.5",
    ];
    for (const secret of missing) {
        const value = secret.value ? sqlLiteral(secret.value({ supabaseUrl })) : sqlLiteral(`<${secret.placeholder}>`);
        lines.push(`select vault.create_secret(${value}, ${sqlLiteral(secret.name)}, ${sqlLiteral(secret.why)});`);
    }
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
