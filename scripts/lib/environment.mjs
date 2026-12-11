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
//   - Postgres directo (`databaseUrl()`) existe solo en pruebas (SUPABASE_DB_URL): a producción ningún
//     script se conecta así; la lee por PostgREST y la cambia con migraciones.
//   - Cada entorno tiene su rama de GitHub: producción = main, pruebas = staging. Escribir en un entorno
//     exige estar en su rama, sin cambios sin confirmar y con el commit ya subido (igual a origin/<rama>);
//     pruebas además debe contener origin/main. Lo publicado en un entorno es siempre un commit de su rama.
//   - Este archivo es el único de scripts/ que nombra los hosts de producción
//     (tests/features/scriptsEnvironment.test.mjs).
import { execFileSync } from "node:child_process";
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
// El n8n es uno solo para los dos entornos (decisión del dueño, 2026-12-10; SHARED_N8N_HOST en
// _shared/environment.ts). Los flujos de pruebas viven en n8n-padre con su sufijo, sus rutas de webhook y sus
// credenciales de base (n8n/environments/pruebas.json). La frontera entre entornos no es el host: son los ids
// de los flujos, que cada script toma de la variante de su entorno (scripts/n8n/environment-variant.mjs).
// La clave de API de pruebas es una segunda clave de n8n-padre, para poder revocarla sola.
export const SHARED_N8N_BASE_URL = PRODUCTION_N8N_BASE_URL;
export const STAGING_N8N_BASE_URL = SHARED_N8N_BASE_URL;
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

/**
 * Encabezados para hablarle a Supabase con una llave a mano (copia de supabaseKeyHeaders en
 * supabase/functions/_shared/supabase-keys.ts). Una llave nueva (`sb_publishable_…`, `sb_secret_…`) va solo
 * en `apikey`: no es un JWT, y en `Authorization: Bearer` la plataforma la intenta leer como uno. La antigua
 * (JWT) sigue yendo en los dos.
 */
export const supabaseKeyHeaders = (key) => {
    const value = clean(key);
    return value.startsWith("sb_") ? { apikey: value } : { apikey: value, Authorization: `Bearer ${value}` };
};

/**
 * El ref del proyecto de Supabase de una cadena de conexión de Postgres: la directa
 * (`db.<ref>.supabase.co`) o la del pooler (usuario `postgres.<ref>` en `*.pooler.supabase.com`).
 * `null` si no es de Supabase o no se puede leer.
 */
export const projectRefFromDatabaseUrl = (value) => {
    let url;
    try {
        url = new URL(clean(value));
    } catch {
        return null;
    }
    if (!/^postgres(?:ql)?:$/.test(url.protocol)) return null;
    const direct = /^db\.([a-z0-9]{20})\.supabase\.co$/i.exec(url.hostname);
    if (direct) return direct[1].toLowerCase();
    const pooler = /^postgres\.([a-z0-9]{20})$/i.exec(decodeURIComponent(url.username));
    if (pooler && /\.pooler\.supabase\.com$/i.test(url.hostname)) return pooler[1].toLowerCase();
    return null;
};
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
        serviceRoleKey: `SUPABASE_SERVICE_ROLE_KEY en ${STAGING_SECRETS_FILE} (la llave secreta sb_secret_… de pruebas)`,
        databaseUrl: `SUPABASE_DB_URL en ${STAGING_SECRETS_FILE} (Supabase de pruebas → Connect → Session pooler)`,
        managementToken: `SUPABASE_ACCESS_TOKEN en ${STAGING_SECRETS_FILE} (supabase.com → Account → Access Tokens)`,
    },
};

const STAGING_ONLY = (what) => `${what} existe solo en pruebas (--env=pruebas).`;

const NO_PRODUCTION_DATABASE =
    "Ningún script se conecta por Postgres a producción: se lee por PostgREST y se cambia con una migración.";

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
            publicKey: clean(production.anonKey),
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
            publicKey: clean(publicEnv.VITE_SUPABASE_ANON_KEY),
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
            databaseUrl: () => {
                const value = fromLocal("SUPABASE_DB_URL");
                if (!value) return value;
                const ref = projectRefFromDatabaseUrl(value);
                if (!ref) {
                    throw new ScriptEnvironmentError(
                        `SUPABASE_DB_URL de ${STAGING_SECRETS_FILE} no es una conexión de Supabase `
                        + "(db.<ref>.supabase.co, o el pooler con el usuario postgres.<ref>).",
                    );
                }
                if (ref === production.supabaseRef) {
                    throw new ScriptEnvironmentError(`SUPABASE_DB_URL de ${STAGING_SECRETS_FILE} es de producción.`);
                }
                if (base.supabaseRef && ref !== base.supabaseRef) {
                    throw new ScriptEnvironmentError(
                        `SUPABASE_DB_URL de ${STAGING_SECRETS_FILE} es de otro proyecto que ${STAGING_PUBLIC_ENV_FILE}.`,
                    );
                }
                return value;
            },
            databaseCaFile: () => fromLocal("SUPABASE_DB_CA_FILE") || null,
            // Token de la cuenta de Supabase: sirve para los dos proyectos. Quien lo use escribe solo en el ref de
            // pruebas y a producción solo le hace GET (scripts/pruebas/preparar-proyecto.mjs).
            managementToken: () => fromLocal("SUPABASE_ACCESS_TOKEN"),
            localValue: (key) => fromLocal(key),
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
        /** La llave pública del navegador (VITE_SUPABASE_ANON_KEY, versionada): la `anon` o la `sb_publishable_…`. */
        publicKey() {
            if (!base.publicKey) throw new ScriptEnvironmentError(`Falta VITE_SUPABASE_ANON_KEY de ${LABELS[name]}.`);
            return base.publicKey;
        },
        /** Cadena de conexión de Postgres. Solo pruebas: en producción lanza, siempre. */
        databaseUrl() {
            if (name === PRODUCTION) throw new ScriptEnvironmentError(NO_PRODUCTION_DATABASE);
            return secret("databaseUrl");
        },
        /** Certificado de Supabase para verificar el TLS de Postgres (opcional; sin él, cifra sin verificar). */
        databaseCaFile: () => (name === PRODUCTION ? null : secrets.databaseCaFile()),
        /** Token de la Management API de Supabase. Solo pruebas, de .env.pruebas.local. */
        managementToken() {
            if (name === PRODUCTION) throw new ScriptEnvironmentError(STAGING_ONLY("El token de la Management API para scripts"));
            return secret("managementToken");
        },
        /** Un valor de .env.pruebas.local ("" si falta), p. ej. un secreto de las funciones de pruebas. Solo pruebas. */
        stagingLocalValue(key) {
            if (name === PRODUCTION) throw new ScriptEnvironmentError(STAGING_ONLY(`${key} de ${STAGING_SECRETS_FILE}`));
            return secrets.localValue(key);
        },
        describe() {
            const supabase = base.supabaseRef ? `Supabase ${base.supabaseRef}` : "Supabase sin definir";
            return `${LABELS[name]} · n8n ${hostOf(base.n8nBaseUrl)} · ${supabase} · app ${hostOf(base.appBaseUrl)}`;
        },
    });
};

/** La rama de GitHub de cada entorno: lo que corre en un entorno sale siempre de su rama. */
export const ENVIRONMENT_BRANCHES = Object.freeze({ [PRODUCTION]: "main", [STAGING]: "staging" });
const MAIN_BRANCH = ENVIRONMENT_BRANCHES[PRODUCTION];

/**
 * Por qué no se puede escribir en `name` desde el estado de git dado; lista vacía = se puede.
 * `state`: { branch, dirty, head, remoteHead (null si origin/<rama> no existe), containsMain }.
 */
export const branchProblems = (name, state) => {
    const expected = ENVIRONMENT_BRANCHES[name];
    const problems = [];
    if (state.branch !== expected) {
        problems.push(
            `${LABELS[name]} se publica solo desde la rama ${expected} (estás en ${state.branch || "ninguna rama"}). `
            + `Integra tu rama en ${expected} con un pull request y corre esto desde ${expected}.`,
        );
        return problems;
    }
    if (state.dirty) problems.push("Hay cambios versionados sin confirmar: lo publicado debe ser exactamente un commit.");
    if (!state.remoteHead) {
        problems.push(`origin/${expected} no existe: sube la rama primero (git push -u origin ${expected}).`);
    } else if (state.head !== state.remoteHead) {
        problems.push(`${expected} local y origin/${expected} no coinciden: haz pull o push antes de publicar.`);
    }
    if (name === STAGING && !state.containsMain) {
        problems.push(
            `${expected} no contiene origin/${MAIN_BRANCH}: pruebas nunca corre algo sin lo que ya está en producción `
            + `(git merge origin/${MAIN_BRANCH}).`,
        );
    }
    return problems;
};

const gitIn = (root) => (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

/** El estado de git que mira `branchProblems`. Trae origin/<rama> y origin/main antes de comparar. */
export const readGitState = (name, root = REPO_ROOT) => {
    const git = gitIn(root);
    const expected = ENVIRONMENT_BRANCHES[name];
    for (const branch of new Set([expected, MAIN_BRANCH])) {
        try {
            git("fetch", "origin", branch);
        } catch {
            // La rama remota todavía no existe: branchProblems lo dice.
        }
    }
    const revParse = (ref) => {
        try {
            return git("rev-parse", "--verify", "--quiet", ref);
        } catch {
            return null;
        }
    };
    const head = revParse("HEAD");
    let containsMain = false;
    try {
        git("merge-base", "--is-ancestor", `origin/${MAIN_BRANCH}`, "HEAD");
        containsMain = true;
    } catch {
        containsMain = false;
    }
    return {
        branch: git("branch", "--show-current"),
        dirty: git("status", "--porcelain", "-uno") !== "",
        head,
        remoteHead: revParse(`origin/${expected}`),
        containsMain,
    };
};

/**
 * El entorno de un script según sus argumentos. `writes` lo declara cada script: true si esta corrida
 * va a escribir algo fuera de la máquina (normalmente, si trae --apply). Escribir exige además la rama
 * del entorno (`branchProblems`); `gitState` se inyecta en las pruebas.
 */
export const resolveScriptEnvironment = ({
    argv = process.argv.slice(2),
    writes,
    root = REPO_ROOT,
    processEnv = process.env,
    log = (message) => console.error(message),
    gitState = readGitState,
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
    if (writes) {
        const problems = branchProblems(requested, gitState(requested, root));
        if (problems.length) throw new ScriptEnvironmentError(problems.join("\n"));
    }
    const environment = loadEnvironment(requested ?? PRODUCTION, { root, processEnv });
    const note = requested ? "" : " (por defecto, solo lectura; para pruebas: --env=pruebas)";
    log(`Entorno: ${environment.describe()}${note}`);
    return environment;
};
