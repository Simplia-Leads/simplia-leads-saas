// Entorno de un script: producción o pruebas (docs/operacion/ENTORNO_DE_PRUEBAS.md §14).
//
// Reglas:
//   - Un script que ESCRIBE (en n8n, en Supabase, en un Chatwoot) exige --env=pruebas|produccion, y
//     producción además --confirmar-produccion. Sin eso no hace nada.
//   - Un script de solo lectura sin --env lee producción y lo dice.
//   - Producción: lo público sale de .env.production (versionado) y las llaves del proceso o de .env.qa.
//   - Pruebas: lo público sale de .env.staging y wrangler.staging.jsonc, y las llaves SOLO de
//     .env.pruebas.local (en .gitignore). Nunca del proceso: así una llave de producción exportada en la
//     terminal no puede terminar escribiendo en pruebas, ni al revés.
//   - Este archivo es el único de scripts/ que nombra los hosts de producción
//     (tests/features/scriptsEnvironment.test.mjs).
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
    jwtProjectRef,
    parseEnvFile,
    parseJsonc,
    projectRefFromHost,
    readProductionReference,
    stagingAppUrlFromWrangler,
    STAGING_WRANGLER_CONFIG,
    supabaseHostOf,
} from "./build-environment.mjs";

export const PRODUCTION = "produccion";
export const STAGING = "pruebas";
export const ENVIRONMENT_NAMES = Object.freeze([PRODUCTION, STAGING]);
export const CONFIRM_PRODUCTION_FLAG = "--confirmar-produccion";

export const PRODUCTION_SECRETS_FILE = ".env.qa";
export const STAGING_SECRETS_FILE = ".env.pruebas.local";
export const STAGING_SECRETS_TEMPLATE = ".env.pruebas.example";
const STAGING_PUBLIC_ENV_FILE = ".env.staging";

// Los mismos valores por defecto de producción que supabase/functions/_shared/environment.ts
// (resolveAppBaseUrl, resolveN8nBaseUrl): la prueba los compara.
export const PRODUCTION_APP_BASE_URL = "https://simplialeads.com";
export const PRODUCTION_N8N_BASE_URL = "https://n8n-padre.simpliaconsulting.com";
export const STAGING_N8N_BASE_URL = "https://n8n-pruebas.simpliaconsulting.com";
// Hosts viejos que siguen llevando a producción (redirección 301 y el host de recepción).
const LEGACY_PRODUCTION_HOSTS = ["leads.simpliaconsulting.com", "recepcion.simplialeads.com"];

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export class ScriptEnvironmentError extends Error {
    constructor(message) {
        super(message);
        this.name = "ScriptEnvironmentError";
    }
}

const LABELS = { [PRODUCTION]: "producción", [STAGING]: "pruebas" };
const clean = (value) => (typeof value === "string" ? value.trim() : "");
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, (char) => `\\${char}`);
const hostOf = (url) => new URL(url).hostname;

/**
 * Toda dirección que lleva a producción. El ref del proyecto se lee de .env.production, no se escribe aquí.
 * Lo usan la prueba de aislamiento de scripts/ y la comprobación de los flujos de n8n de pruebas.
 */
export const productionAddressPattern = (root = REPO_ROOT) => {
    const { supabaseRef } = readProductionReference(root);
    const alternatives = [
        `https?://(?:www\\.)?${escapeRegExp(hostOf(PRODUCTION_APP_BASE_URL))}`,
        escapeRegExp(hostOf(PRODUCTION_N8N_BASE_URL)),
        ...LEGACY_PRODUCTION_HOSTS.map(escapeRegExp),
        ...(supabaseRef ? [escapeRegExp(supabaseRef)] : []),
    ];
    return new RegExp(alternatives.join("|"), "i");
};

/** `--env=<nombre>` y `--confirmar-produccion`. Lanza con un valor desconocido o repetido. */
export const parseEnvironmentFlags = (argv) => {
    const envArgs = argv.filter((item) => item === "--env" || item.startsWith("--env="));
    if (envArgs.includes("--env")) {
        throw new ScriptEnvironmentError("Escribe el entorno pegado: --env=pruebas o --env=produccion.");
    }
    if (envArgs.length > 1) throw new ScriptEnvironmentError("--env aparece más de una vez.");
    const requested = envArgs.length ? envArgs[0].slice("--env=".length) : null;
    if (requested !== null && !ENVIRONMENT_NAMES.includes(requested)) {
        throw new ScriptEnvironmentError(`Entorno desconocido «${requested}». Usa --env=pruebas o --env=produccion.`);
    }
    return { requested, confirmed: argv.includes(CONFIRM_PRODUCTION_FLAG) };
};

const readEnvFile = (root, file) => {
    const full = path.join(root, file);
    return existsSync(full) ? parseEnvFile(readFileSync(full, "utf8")) : null;
};

const firstValue = (...values) => values.map(clean).find(Boolean) ?? "";

const productionSecretSources = (root, processEnv) => {
    let qa;
    const fromQa = (key) => {
        qa ??= readEnvFile(root, PRODUCTION_SECRETS_FILE) ?? {};
        return qa[key];
    };
    return {
        n8nApiKey: () => firstValue(processEnv.N8N_API_KEY, processEnv.N8N_API_TOKEN, fromQa("N8N_API_KEY")),
        serviceRoleKey: () => firstValue(
            processEnv.SUPABASE_SERVICE_ROLE_KEY,
            processEnv.SUPABASE_SERVICE_ROLE,
            fromQa("SUPABASE_SERVICE_ROLE"),
        ),
    };
};

const SECRET_HINTS = {
    [PRODUCTION]: {
        n8nApiKey: `N8N_API_KEY (en el proceso o en ${PRODUCTION_SECRETS_FILE}) o N8N_API_TOKEN`,
        serviceRoleKey: `SUPABASE_SERVICE_ROLE_KEY en el proceso o SUPABASE_SERVICE_ROLE en ${PRODUCTION_SECRETS_FILE}`,
    },
    [STAGING]: {
        n8nApiKey: `N8N_API_KEY en ${STAGING_SECRETS_FILE}`,
        serviceRoleKey: `SUPABASE_SERVICE_ROLE_KEY en ${STAGING_SECRETS_FILE}`,
    },
};

/**
 * El entorno `name` ya resuelto. No lee ninguna llave hasta que se pide (`n8nApiKey()`,
 * `serviceRoleKey()`), así que un script que no las usa no necesita tenerlas.
 */
export const loadEnvironment = (name, { root = REPO_ROOT, processEnv = process.env } = {}) => {
    if (!ENVIRONMENT_NAMES.includes(name)) throw new ScriptEnvironmentError(`Entorno desconocido «${name}».`);
    const production = readProductionReference(root);

    let base;
    let secrets;
    if (name === PRODUCTION) {
        base = {
            appBaseUrl: PRODUCTION_APP_BASE_URL,
            n8nBaseUrl: PRODUCTION_N8N_BASE_URL,
            supabaseHost: production.supabaseHost,
            supabaseRef: production.supabaseRef,
            supabaseMissing: "",
        };
        secrets = productionSecretSources(root, processEnv);
    } else {
        const publicEnv = readEnvFile(root, STAGING_PUBLIC_ENV_FILE) ?? {};
        const supabaseHost = supabaseHostOf(publicEnv.VITE_SUPABASE_URL);
        if (supabaseHost && supabaseHost === production.supabaseHost) {
            throw new ScriptEnvironmentError(`${STAGING_PUBLIC_ENV_FILE} apunta al Supabase de producción.`);
        }
        const appBaseUrl = stagingAppUrlFromWrangler(
            parseJsonc(readFileSync(path.join(root, STAGING_WRANGLER_CONFIG), "utf8")),
        );
        base = {
            appBaseUrl,
            n8nBaseUrl: STAGING_N8N_BASE_URL,
            supabaseHost,
            supabaseRef: supabaseHost ? projectRefFromHost(supabaseHost) : null,
            supabaseMissing: supabaseHost
                ? ""
                : `Falta VITE_SUPABASE_URL en ${STAGING_PUBLIC_ENV_FILE}: el proyecto de pruebas se llena en la Fase 3.`,
        };
        let local;
        const fromLocal = (key) => {
            local ??= readEnvFile(root, STAGING_SECRETS_FILE);
            if (!local) {
                throw new ScriptEnvironmentError(
                    `Falta ${STAGING_SECRETS_FILE}. Cópialo de ${STAGING_SECRETS_TEMPLATE} y llénalo (lo llena el dueño).`,
                );
            }
            return clean(local[key]);
        };
        // Lo que no puede ser igual a producción: se compara en memoria y nunca se imprime.
        const productionSecrets = productionSecretSources(root, processEnv);
        const differentFromProduction = (value, readProduction, what) => {
            let productionValue = "";
            try {
                productionValue = readProduction();
            } catch {
                productionValue = "";
            }
            if (value && productionValue && value === productionValue) {
                throw new ScriptEnvironmentError(`${what} de ${STAGING_SECRETS_FILE} es la de producción.`);
            }
            return value;
        };
        secrets = {
            n8nApiKey: () => differentFromProduction(fromLocal("N8N_API_KEY"), productionSecrets.n8nApiKey, "N8N_API_KEY"),
            serviceRoleKey: () => {
                const value = differentFromProduction(
                    fromLocal("SUPABASE_SERVICE_ROLE_KEY"),
                    productionSecrets.serviceRoleKey,
                    "SUPABASE_SERVICE_ROLE_KEY",
                );
                const ref = jwtProjectRef(value);
                if (ref && ref === production.supabaseRef) {
                    throw new ScriptEnvironmentError(`SUPABASE_SERVICE_ROLE_KEY de ${STAGING_SECRETS_FILE} es de producción.`);
                }
                if (ref && base.supabaseRef && ref !== base.supabaseRef) {
                    throw new ScriptEnvironmentError(
                        `SUPABASE_SERVICE_ROLE_KEY de ${STAGING_SECRETS_FILE} es de otro proyecto que ${STAGING_PUBLIC_ENV_FILE}.`,
                    );
                }
                return value;
            },
        };
    }

    const secret = (key) => {
        const value = secrets[key]();
        if (!value) throw new ScriptEnvironmentError(`Falta la llave de ${LABELS[name]}: ${SECRET_HINTS[name][key]}.`);
        return value;
    };
    const hasSecret = (key) => {
        try {
            return Boolean(secrets[key]());
        } catch {
            return false;
        }
    };

    return Object.freeze({
        name,
        label: LABELS[name],
        isProduction: name === PRODUCTION,
        appBaseUrl: base.appBaseUrl,
        n8nBaseUrl: base.n8nBaseUrl,
        supabaseUrl: base.supabaseHost ? `https://${base.supabaseHost}` : null,
        supabaseRef: base.supabaseRef,
        requireSupabaseUrl() {
            if (!base.supabaseHost) throw new ScriptEnvironmentError(base.supabaseMissing);
            return `https://${base.supabaseHost}`;
        },
        n8nApiKey: () => secret("n8nApiKey"),
        hasN8nApiKey: () => hasSecret("n8nApiKey"),
        serviceRoleKey: () => secret("serviceRoleKey"),
        describe() {
            const supabase = base.supabaseRef ? `Supabase ${base.supabaseRef}` : "Supabase sin definir";
            return `${LABELS[name]} · n8n ${hostOf(base.n8nBaseUrl)} · ${supabase} · app ${hostOf(base.appBaseUrl)}`;
        },
    });
};

/**
 * El entorno de un script según sus argumentos. `writes` lo declara cada script: true si esta corrida
 * va a escribir algo fuera de la máquina (normalmente, si trae --apply).
 */
export const resolveScriptEnvironment = ({
    argv = process.argv.slice(2),
    writes,
    root = REPO_ROOT,
    processEnv = process.env,
    log = (message) => console.error(message),
} = {}) => {
    if (typeof writes !== "boolean") throw new TypeError("resolveScriptEnvironment: indica writes: true|false.");
    const { requested, confirmed } = parseEnvironmentFlags(argv);
    if (confirmed && requested !== PRODUCTION) {
        throw new ScriptEnvironmentError(`${CONFIRM_PRODUCTION_FLAG} solo vale junto a --env=produccion.`);
    }
    if (writes && !requested) {
        throw new ScriptEnvironmentError("Este paso escribe: indica --env=pruebas o --env=produccion.");
    }
    if (writes && requested === PRODUCTION && !confirmed) {
        throw new ScriptEnvironmentError(
            `Escribir en producción exige además ${CONFIRM_PRODUCTION_FLAG}. Lo no urgente va primero a pruebas.`,
        );
    }
    const environment = loadEnvironment(requested ?? PRODUCTION, { root, processEnv });
    const note = requested ? "" : " (por defecto, solo lectura; para pruebas: --env=pruebas)";
    log(`Entorno: ${environment.describe()}${note}`);
    return environment;
};
