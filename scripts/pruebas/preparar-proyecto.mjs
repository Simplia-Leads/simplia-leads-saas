// Prepara el proyecto de Supabase de PRUEBAS (docs/operacion/ENTORNO_DE_PRUEBAS.md §16).
//
// Uso:
//   node scripts/pruebas/preparar-proyecto.mjs --env=pruebas              ensayo: lee todo y dice qué cambiaría
//   node scripts/pruebas/preparar-proyecto.mjs --env=pruebas --apply      aplica (exige la rama staging, §4)
//     --pasos=secretos,funciones,auth,api,datos,vault   solo esos (siempre en ese orden); sin él, todos
//     --funciones=<slug>,<slug>                      solo esas en el paso «funciones»
//     --verificar-jwt=<slug>,…  --sin-verificar-jwt=<slug>,…   para una función que producción aún no tiene
//     --rotar-gancho                                 secreto nuevo para el gancho de correo de Auth
//
// A producción solo se le hace GET por la Management API: la lista de funciones (su verify_jwt), los ajustes
// de Auth (de los que se copian solo AUTH_COPIED_KEYS, ninguno secreto), los de la API de datos (solo
// POSTGREST_COPIED_KEYS: la respuesta trae jwt_secret y se filtra en el cliente) y los NOMBRES de sus secretos. Toda
// escritura va al ref de pruebas: el cliente se niega a otro método contra otro ref. Ningún secreto se
// imprime. Vault no se escribe nunca: se imprime el SQL que corre el dueño. Qué se configura y por qué:
// scripts/pruebas/project-setup-plan.mjs.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import pg from "pg";

import { buildAuthMailerPatch } from "../../supabase/templates/email/auth-email-templates.mjs";
import { parseEnvFile } from "../lib/build-environment.mjs";
import {
    loadEnvironment,
    PRODUCTION,
    productionAddressPattern,
    REPO_ROOT,
    resolveScriptEnvironment,
} from "../lib/environment.mjs";
import { sslOptions, withoutSslParams } from "./clonar-negocios.mjs";
import {
    assertStagingProject,
    AUTH_HOOK_SECRET_NAME,
    authChanges,
    authNotCopied,
    buildAuthPatch,
    buildSecretsPlan,
    deployArgs,
    deployBatches,
    deployMismatches,
    describeAuthValue,
    FUNCTION_SECRET_PLAN,
    functionDeployPlan,
    functionEnvNames,
    hookSecretPlan,
    pickPostgrestSettings,
    postgrestPatch,
    postgrestPending,
    ProjectSetupError,
    productionOnlySecretNames,
    SERVICE_CALLER_FUNCTIONS,
    STAGING_DATA_CHECK_SQL,
    STAGING_DATA_SQL,
    unclassifiedEnvNames,
    vaultSql,
    vaultStatusSql,
} from "./project-setup-plan.mjs";

export const STEPS = Object.freeze(["secretos", "funciones", "auth", "api", "datos", "vault"]);
const MANAGEMENT_API = "https://api.supabase.com/v1";
const FUNCTIONS_DIR = path.join(REPO_ROOT, "supabase", "functions");
const AUTH_HOOK_FUNCTION = "auth-email-hook";

// ---------------------------------------------------------------------------------------------------------
// Management API
// ---------------------------------------------------------------------------------------------------------

/**
 * Cliente de la Management API. `production` solo tiene lecturas; `staging` además escribe, y `request`
 * se niega a cualquier método que no sea GET contra un ref que no sea el de pruebas
 * (tests/features/stagingProjectSetup.test.mjs lo comprueba con un fetch falso).
 */
export const createManagementClient = ({ token, stagingRef, productionRef, fetchImpl = fetch }) => {
    if (!token) throw new ProjectSetupError("Falta el token de la Management API.");
    if (!stagingRef || stagingRef === productionRef) throw new ProjectSetupError("El ref de pruebas es el de producción o falta.");
    const label = (ref) => (ref === stagingRef ? "pruebas" : "producción");
    const request = async (ref, method, suffix, body) => {
        if (method !== "GET" && ref !== stagingRef) {
            throw new ProjectSetupError(`Solo se escribe en pruebas: se intentó ${method} ${suffix} en ${label(ref)}.`);
        }
        const response = await fetchImpl(`${MANAGEMENT_API}/projects/${ref}${suffix}`, {
            method,
            headers: {
                Authorization: `Bearer ${token}`,
                ...(body === undefined ? {} : { "Content-Type": "application/json" }),
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        const text = await response.text();
        if (!response.ok) {
            throw new ProjectSetupError(`Management API, ${method} ${suffix} en ${label(ref)}: HTTP ${response.status} ${text.slice(0, 300)}`);
        }
        return text ? JSON.parse(text) : null;
    };
    const reader = (ref) => ({
        functions: async () => (await request(ref, "GET", "/functions")) ?? [],
        auth: () => request(ref, "GET", "/config/auth"),
        // La respuesta trae jwt_secret: aquí mismo se queda solo con la lista blanca, y nada más sale del cliente.
        postgrest: async () => pickPostgrestSettings(await request(ref, "GET", "/postgrest")),
        // Solo los nombres: el valor que devuelve la API (un resumen) nunca sale de aquí.
        secretNames: async () => new Set(((await request(ref, "GET", "/secrets")) ?? []).map((secret) => secret.name)),
        // Las versiones aplicadas (scripts/publicar.mjs): solo `version`, sin el SQL.
        migrations: async () => ((await request(ref, "GET", "/database/migrations")) ?? []).map((row) => String(row.version)),
        // Los respaldos diarios: solo fecha y estado.
        backups: async () => {
            const result = (await request(ref, "GET", "/database/backups")) ?? {};
            return {
                pitrEnabled: Boolean(result.pitr_enabled),
                backups: (result.backups ?? []).map((backup) => ({ insertedAt: backup.inserted_at, status: backup.status })),
            };
        },
    });
    return Object.freeze({
        production: Object.freeze(reader(productionRef)),
        staging: Object.freeze({
            ...reader(stagingRef),
            setSecrets: (secrets) => request(stagingRef, "POST", "/secrets", secrets.map(({ name, value }) => ({ name, value }))),
            patchAuth: (patch) => request(stagingRef, "PATCH", "/config/auth", patch),
            // La respuesta del PATCH también trae jwt_secret: no se devuelve.
            patchPostgrest: async (patch) => {
                await request(stagingRef, "PATCH", "/postgrest", patch);
            },
        }),
    });
};

// ---------------------------------------------------------------------------------------------------------
// Lo local: funciones del repo y su código
// ---------------------------------------------------------------------------------------------------------

/** Las funciones del repo: carpetas de supabase/functions con index.ts, sin `_shared`. */
export const localFunctionSlugs = (dir = FUNCTIONS_DIR) => readdirSync(dir)
    .filter((name) => !name.startsWith("_") && existsSync(path.join(dir, name, "index.ts")))
    .sort();

/** El código de todas las funciones (con _shared), sin las pruebas. */
export const functionSources = (dir = FUNCTIONS_DIR) => {
    const sources = [];
    const walk = (current) => {
        for (const name of readdirSync(current)) {
            const full = path.join(current, name);
            if (statSync(full).isDirectory()) walk(full);
            else if (/\.(?:ts|mts|js|mjs)$/.test(name) && !/\.test\.[a-z]+$/.test(name)) sources.push(readFileSync(full, "utf8"));
        }
    };
    walk(dir);
    return sources;
};

const listArgument = (argv, name) => {
    const value = argv.find((item) => item.startsWith(`${name}=`));
    return value ? value.slice(name.length + 1).split(",").map((item) => item.trim()).filter(Boolean) : [];
};

/** Los pasos pedidos, en el orden fijo de STEPS. */
export const parseSteps = (requested) => {
    if (!requested.length) return [...STEPS];
    const unknown = requested.filter((step) => !STEPS.includes(step));
    if (unknown.length) throw new ProjectSetupError(`Pasos desconocidos: ${unknown.join(", ")}. Usa ${STEPS.join(",")}.`);
    return STEPS.filter((step) => requested.includes(step));
};

/**
 * Auth y la API de datos aceptan un cambio y lo aplican segundos después (se reinician): una lectura inmediata
 * todavía da lo de antes. El 2026-12-11 eso hizo reportar 33 ajustes de Auth «sin aplicar» que sí se aplicaron.
 * Se relee hasta `attempts` veces; devuelve lo que sigue pendiente.
 */
export const SETTINGS_WAIT = Object.freeze({ attempts: 12, delayMs: 5000 });
export const waitForSettings = async ({ read, pending, sleep, attempts = SETTINGS_WAIT.attempts, delayMs = SETTINGS_WAIT.delayMs }) => {
    let left = pending(await read());
    for (let attempt = 1; left.length && attempt < attempts; attempt += 1) {
        await sleep(delayMs);
        left = pending(await read());
    }
    return left;
};
const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** --verificar-jwt / --sin-verificar-jwt, sin una función en las dos. */
export const parseJwtOverrides = (argv) => {
    const on = listArgument(argv, "--verificar-jwt");
    const off = listArgument(argv, "--sin-verificar-jwt");
    const both = on.filter((slug) => off.includes(slug));
    if (both.length) throw new ProjectSetupError(`En --verificar-jwt y --sin-verificar-jwt a la vez: ${both.join(", ")}.`);
    return Object.fromEntries([...on.map((slug) => [slug, true]), ...off.map((slug) => [slug, false])]);
};

const stagingChatwootBaseUrl = (root) => {
    const file = path.join(root, ".env.staging");
    const value = existsSync(file) ? parseEnvFile(readFileSync(file, "utf8")).VITE_CHATWOOT_BASE_URL : "";
    if (!value) throw new ProjectSetupError("Falta VITE_CHATWOOT_BASE_URL en .env.staging.");
    return value.replace(/\/+$/, "");
};

const runNpx = (args, token) => {
    const isWindows = process.platform === "win32";
    // En Windows, npx es un .cmd y necesita la shell; los argumentos ya vienen validados (deployArgs).
    const result = spawnSync(isWindows ? "npx.cmd" : "npx", args, {
        cwd: REPO_ROOT,
        stdio: "inherit",
        shell: isWindows,
        env: { ...process.env, SUPABASE_ACCESS_TOKEN: token },
    });
    return result.status ?? 1;
};

const connectStagingDatabase = async (environment) => {
    const client = new pg.Client({
        connectionString: withoutSslParams(environment.databaseUrl()),
        ssl: sslOptions(environment.databaseCaFile()),
    });
    await client.connect();
    return client;
};

// ---------------------------------------------------------------------------------------------------------
// Principal
// ---------------------------------------------------------------------------------------------------------

/**
 * `deps` existe para las pruebas: entorno, cliente de la Management API, despliegue y base falsos.
 * Primero se lee y se planea todo; si algo no cuadra, con --apply no se escribe nada.
 */
export const main = async (argv = process.argv.slice(2), deps = {}) => {
    const log = deps.log ?? ((message) => console.log(message));
    const apply = argv.includes("--apply");
    const steps = parseSteps(listArgument(argv, "--pasos"));
    const has = (step) => steps.includes(step);

    const environment = (deps.resolveEnvironment ?? resolveScriptEnvironment)({ argv, writes: apply, ...(deps.log ? { log: deps.log } : {}) });
    const production = deps.productionEnvironment ?? loadEnvironment(PRODUCTION);
    const stagingRef = assertStagingProject({ environment, productionRef: production.supabaseRef });
    const supabaseUrl = environment.requireSupabaseUrl();
    const root = deps.root ?? REPO_ROOT;
    const context = {
        appBaseUrl: environment.appBaseUrl,
        n8nBaseUrl: environment.n8nBaseUrl,
        chatwootBaseUrl: deps.chatwootBaseUrl ?? stagingChatwootBaseUrl(root),
        supabaseUrl,
    };
    const token = deps.management ? null : environment.managementToken();
    const management = deps.management
        ?? createManagementClient({ token, stagingRef, productionRef: production.supabaseRef });
    const runDeploy = deps.runDeploy ?? ((args) => runNpx(args, token));
    const sleep = deps.sleep ?? realSleep;
    const connect = deps.connectDatabase ?? (() => connectStagingDatabase(environment));

    // Ninguna variable que lean las funciones queda sin decidir.
    const unclassified = unclassifiedEnvNames(functionEnvNames(deps.functionSources ?? functionSources()));
    if (unclassified.length) {
        throw new ProjectSetupError(
            `Las funciones leen variables que FUNCTION_SECRET_PLAN no clasifica: ${unclassified.join(", ")}. `
            + "Decide de dónde salen en pruebas (scripts/pruebas/project-setup-plan.mjs).",
        );
    }

    log(`\nPreparación del proyecto de pruebas → ${environment.describe()}  [${apply ? "APLICAR" : "ENSAYO"}]`);
    log(`Pasos: ${steps.join(", ")}`);

    const problems = [];
    const stagingNames = await management.staging.secretNames();
    const stagingFunctions = await management.staging.functions();

    // --- Plan: secretos -------------------------------------------------------------------------------------
    let secretsPlan = null;
    if (has("secretos")) {
        secretsPlan = buildSecretsPlan({
            context,
            localValue: (name) => environment.stagingLocalValue(name),
            stagingNames,
            productionPattern: deps.productionPattern ?? productionAddressPattern(),
        });
        for (const name of secretsPlan.missingRequired) problems.push(`Falta ${name} en .env.pruebas.local (${FUNCTION_SECRET_PLAN[name].why}).`);
        log("\n[secretos] de las funciones (solo nombres):");
        for (const { name, source } of secretsPlan.toSet) {
            const verb = source === "generated" ? "se genera" : stagingNames.has(name) ? "se actualiza" : "se crea";
            log(`  ${name} — ${verb} (${source === "derived" ? "derivado" : source === "local" ? ".env.pruebas.local" : "aleatorio"})`);
        }
        for (const name of secretsPlan.kept) log(`  ${name} — ya existe, no se toca`);
        log(`  ${AUTH_HOOK_SECRET_NAME} — lo pone el paso auth, junto con el gancho`);
        for (const name of secretsPlan.missingOptional) log(`  ${name} — sin valor en .env.pruebas.local: ${FUNCTION_SECRET_PLAN[name].why}`);
        const productionOnly = productionOnlySecretNames(await management.production.secretNames());
        if (productionOnly.length) {
            log("  Producción define y pruebas no (valor del código o apagado):");
            for (const item of productionOnly) log(`    ${item.name} — ${item.why}`);
        }
    }

    // --- Plan: funciones ------------------------------------------------------------------------------------
    let deployPlan = null;
    if (has("funciones")) {
        const allSlugs = deps.localSlugs ?? localFunctionSlugs();
        const only = listArgument(argv, "--funciones");
        const unknown = only.filter((slug) => !allSlugs.includes(slug));
        if (unknown.length) problems.push(`--funciones nombra lo que no es una función del repo: ${unknown.join(", ")}.`);
        const localSlugs = only.length ? allSlugs.filter((slug) => only.includes(slug)) : allSlugs;
        deployPlan = functionDeployPlan({
            localSlugs,
            repoSlugs: allSlugs,
            productionFunctions: await management.production.functions(),
            stagingFunctions,
            overrides: parseJwtOverrides(argv),
            serviceCallers: SERVICE_CALLER_FUNCTIONS,
        });
        problems.push(...deployPlan.problems);
        log(`\n[funciones] ${deployPlan.deploys.length} a desplegar:`);
        for (const item of deployPlan.deploys) log(`  ${item.slug} — verify_jwt=${item.verifyJwt} (de ${item.from})`);
        if (deployPlan.productionOnly.length) log(`  Viven en producción y no en el repo (no se despliegan): ${deployPlan.productionOnly.join(", ")}`);
    }

    // --- Plan: Auth -----------------------------------------------------------------------------------------
    let authPlan = null;
    if (has("auth")) {
        const productionAuth = await management.production.auth();
        const stagingAuth = await management.staging.auth();
        const hook = hookSecretPlan({ stagingNames, stagingAuth, supabaseUrl, rotate: argv.includes("--rotar-gancho") });
        const patch = buildAuthPatch({
            productionAuth,
            appBaseUrl: environment.appBaseUrl,
            supabaseUrl,
            hookSecret: hook.secret,
            mailerPatch: deps.mailerPatch ?? buildAuthMailerPatch(),
        });
        const changes = authChanges(patch, stagingAuth);
        const hookDeployed = stagingFunctions.some((fn) => fn.slug === AUTH_HOOK_FUNCTION)
            || Boolean(deployPlan?.deploys.some((item) => item.slug === AUTH_HOOK_FUNCTION));
        if (!hookDeployed) {
            problems.push(`${AUTH_HOOK_FUNCTION} no está en pruebas: el gancho de correo apuntaría a la nada. Corre antes el paso funciones.`);
        }
        authPlan = { patch, changes, hook };
        log(`\n[auth] ${changes.length ? `${changes.length} ajustes cambian:` : "nada que cambiar"}`);
        for (const key of changes) log(`  ${key} = ${describeAuthValue(key, patch[key])}`);
        if (hook.needed) log(`  ${AUTH_HOOK_SECRET_NAME} — secreto nuevo, el mismo en la función y en Auth`);
        const skipped = authNotCopied(productionAuth);
        if (skipped.length) log(`  Encendido en producción y no copiado (necesita su propio secreto o proveedor): ${skipped.join(", ")}`);
    }

    // --- Plan: API de datos ---------------------------------------------------------------------------------
    let apiPlan = null;
    if (has("api")) {
        const patch = postgrestPatch({
            productionApi: await management.production.postgrest(),
            stagingApi: await management.staging.postgrest(),
        });
        apiPlan = { patch };
        const keys = Object.keys(patch);
        log(`\n[api] ${keys.length ? `${keys.length} ajustes cambian (como en producción):` : "igual que producción"}`);
        for (const key of keys) log(`  ${key} = ${JSON.stringify(patch[key])}`);
    }

    // --- Base de pruebas: datos y Vault ---------------------------------------------------------------------
    let client = null;
    if (has("datos") || has("vault")) {
        try {
            client = await connect();
        } catch (error) {
            problems.push(`No se pudo conectar a la base de pruebas (SUPABASE_DB_URL): ${error.message}`);
        }
    }

    try {
        if (problems.length) {
            log(`\nNo cuadra:\n- ${problems.join("\n- ")}`);
            if (apply) {
                log("\nNo se escribió nada.");
                return 1;
            }
        }

        // --- Escritura, en orden ----------------------------------------------------------------------------
        const failures = [];
        if (secretsPlan && apply) {
            if (secretsPlan.toSet.length) await management.staging.setSecrets(secretsPlan.toSet);
            log(`\n[secretos] puestos: ${secretsPlan.toSet.length}.`);
        }

        if (deployPlan && apply && deployPlan.deploys.length) {
            for (const batch of deployBatches(deployPlan.deploys)) {
                log(`\n[funciones] desplegando ${batch.slugs.length} con verify_jwt=${batch.verifyJwt}…`);
                const status = await runDeploy(deployArgs(batch, stagingRef));
                if (status !== 0) failures.push(`El despliegue de la tanda verify_jwt=${batch.verifyJwt} terminó con código ${status}.`);
            }
            const mismatches = deployMismatches(deployPlan.deploys, await management.staging.functions());
            failures.push(...mismatches);
            log(`[funciones] comprobado en pruebas: ${deployPlan.deploys.length - mismatches.length} de ${deployPlan.deploys.length} con su verify_jwt.`);
        }

        if (authPlan && apply && (authPlan.changes.length || authPlan.hook.needed)) {
            if (authPlan.hook.needed) {
                await management.staging.setSecrets([{ name: AUTH_HOOK_SECRET_NAME, value: authPlan.hook.secret }]);
            }
            try {
                await management.staging.patchAuth(authPlan.patch);
            } catch (error) {
                throw new ProjectSetupError(
                    `${error.message}\nEl secreto del gancho puede haber quedado distinto en la función y en Auth: `
                    + "corre otra vez con --pasos=auth --rotar-gancho.",
                );
            }
            const notApplied = await waitForSettings({
                read: () => management.staging.auth(),
                pending: (live) => Object.keys(authPlan.patch)
                    .filter((key) => key !== "hook_send_email_secrets")
                    .filter((key) => JSON.stringify(live?.[key] ?? null) !== JSON.stringify(authPlan.patch[key])),
                sleep,
            });
            if (notApplied.length) failures.push(`Auth no quedó como se pidió en: ${notApplied.join(", ")}.`);
            log(`\n[auth] aplicado${notApplied.length ? " con diferencias" : " y comprobado"}.`);
        }

        if (apiPlan && apply && Object.keys(apiPlan.patch).length) {
            await management.staging.patchPostgrest(apiPlan.patch);
            const notApplied = await waitForSettings({
                read: () => management.staging.postgrest(),
                pending: (live) => postgrestPending(apiPlan.patch, live),
                sleep,
            });
            if (notApplied.length) failures.push(`La API de datos no quedó como se pidió en: ${notApplied.join(", ")}.`);
            log(`\n[api] aplicado${notApplied.length ? " con diferencias" : " y comprobado"}.`);
        }

        if (has("datos") && client) {
            await client.query("begin");
            try {
                const before = (await client.query(STAGING_DATA_CHECK_SQL)).rows[0];
                await client.query(STAGING_DATA_SQL);
                const after = (await client.query(STAGING_DATA_CHECK_SQL)).rows[0];
                await client.query(apply ? "commit" : "rollback");
                log(`\n[datos] ${apply ? "aplicado" : "ensayo (se deshizo)"}:`);
                for (const key of Object.keys(after)) log(`  ${key}: ${before[key]} → ${after[key]}`);
            } catch (error) {
                await client.query("rollback").catch(() => {});
                throw new ProjectSetupError(
                    `[datos] falló y no quedó nada: ${error.message}. ¿Están aplicadas las migraciones en pruebas (db push)?`,
                );
            }
        }

        if (has("vault") && client) {
            const status = (await client.query(vaultStatusSql({ supabaseUrl }))).rows;
            const usable = new Set(status.filter((row) => row.usable === true).map((row) => row.name));
            const unusable = status.filter((row) => row.usable !== true).map((row) => row.name);
            if (unusable.length) {
                log(`\n[vault] ${unusable.join(", ")} existe, pero su valor no sirve (¿quedó el texto de ejemplo?): el SQL lo reemplaza.`);
            }
            const sql = vaultSql({ supabaseRef: stagingRef, supabaseUrl, usableNames: usable });
            log(sql
                ? `\n[vault] lo corre el dueño en el SQL Editor de PRUEBAS (esta herramienta no escribe en Vault):\n\n${sql}\n`
                : "\n[vault] completo: los secretos que leen los cron ya están.");
        }

        if (failures.length) {
            log(`\nTerminó con fallas:\n- ${failures.join("\n- ")}`);
            return 1;
        }
        log(apply ? "\nListo." : "\nEnsayo: no se escribió nada. Para aplicar: --apply, desde la rama staging.");
        return problems.length ? 1 : 0;
    } finally {
        await client?.end();
    }
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().then((code) => process.exit(code), (error) => {
        console.error(error.message);
        process.exit(2);
    });
}
