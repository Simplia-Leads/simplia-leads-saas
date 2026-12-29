/**
 * Entorno de pruebas (docs/operacion/ENTORNO_DE_PRUEBAS.md): desde pruebas
 * nunca puede salir nada hacia producción.
 *
 * Antes del 2026-12-09, `_shared/n8n.ts` fijaba n8n-padre y seis funciones
 * caían en `https://simplialeads.com` si faltaba una variable: desplegadas en
 * otro proyecto, habrían mandado mensajes, credenciales y enlaces de correo al
 * n8n y a la app reales. Ahora toda dirección que depende del entorno sale de
 * `_shared/environment.ts`, que en pruebas exige cada variable y rechaza los
 * hosts de producción.
 *
 * Estas pruebas fijan:
 *   1. Ninguna función trae fija una dirección de producción, salvo environment.ts.
 *   2. Ninguna función lee esas variables por su cuenta.
 *   3. Producción no cambia: sin variables, los valores son los de siempre.
 *   4. Pruebas falla en vez de caer en producción.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import createJiti from "jiti";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FUNCTIONS_DIR = join(ROOT, "supabase", "functions");
const ENVIRONMENT_MODULE = "_shared/environment.ts";
// Generado desde la base: describe tablas, no direcciones.
const IGNORED = new Set([ENVIRONMENT_MODULE, "_shared/database.types.ts"]);

const PRODUCTION_ADDRESS = /https?:\/\/(?:www\.)?simplialeads\.com|n8n-padre\.simpliaconsulting\.com|imfgvtcqisknzuyzhsur|leads\.simpliaconsulting\.com|recepcion\.simplialeads\.com/i;
const ENVIRONMENT_VARIABLE_READ = /Deno\.env\.get\(\s*["'`](APP_ENV|APP_BASE_URL|APP_PUBLIC_URL|N8N_BASE_URL|EMAIL_ASSET_BASE_URL|BILLING_REPLY_DOMAIN|EMAIL_ALLOWED_RECIPIENTS|META_TEST_EVENT_CODE|LEGAL_SYNC_PEER_URL)["'`]/;

const walk = (dir) => readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : walk(path);
    return /\.(ts|tsx|js|mjs)$/.test(name) ? [path] : [];
});

const functionSources = walk(FUNCTIONS_DIR)
    .map((path) => ({ file: relative(FUNCTIONS_DIR, path).split(sep).join("/"), text: readFileSync(path, "utf8") }))
    .filter(({ file }) => !IGNORED.has(file));

const offendingLines = (pattern) => functionSources.flatMap(({ file, text }) =>
    text.split("\n").flatMap((line, index) => (pattern.test(line) ? [`${file}:${index + 1}: ${line.trim()}`] : [])));

test("ninguna función trae fija una dirección de producción (solo _shared/environment.ts)", () => {
    assert.ok(functionSources.length > 100, "el recorrido encontró las funciones");
    assert.deepEqual(offendingLines(PRODUCTION_ADDRESS), []);
});

test("solo _shared/environment.ts lee las variables de entorno de direcciones", () => {
    assert.deepEqual(offendingLines(ENVIRONMENT_VARIABLE_READ), []);
    assert.deepEqual(offendingLines(/APP_PUBLIC_URL/), [], "APP_BASE_URL es el único nombre de la URL de la app");
});

const jiti = createJiti(import.meta.url);
const env = jiti("../../supabase/functions/_shared/environment.ts");

const withFakeDenoEnv = (vars, fn) => {
    const previous = globalThis.Deno;
    globalThis.Deno = { env: { get: (name) => vars[name] } };
    try {
        return fn();
    } finally {
        if (previous === undefined) delete globalThis.Deno;
        else globalThis.Deno = previous;
    }
};

const STAGING = {
    APP_ENV: "staging",
    APP_BASE_URL: "https://pruebas.simplialeads.com/",
    N8N_BASE_URL: "https://n8n-padre.simpliaconsulting.com",
    BILLING_REPLY_DOMAIN: "recepcion-pruebas.simplialeads.com",
};

test("producción sin variables: los valores de siempre", () => {
    for (const vars of [{}, { APP_ENV: "production" }, { APP_ENV: " Production " }]) {
        withFakeDenoEnv(vars, () => {
            assert.equal(env.appEnvironment(), "production");
            assert.equal(env.isStagingEnvironment(), false);
            assert.equal(env.resolveAppBaseUrl(), "https://simplialeads.com");
            assert.equal(env.resolveN8nBaseUrl(), "https://n8n-padre.simpliaconsulting.com");
            assert.equal(env.resolveEmailAssetBaseUrl(), "https://simplialeads.com");
            assert.equal(env.resolveBillingReplyDomain(), "recepcion.simplialeads.com");
        });
    }
});

test("sin Deno (Node) todo es producción", () => {
    assert.equal(globalThis.Deno, undefined);
    assert.equal(env.appEnvironment(), "production");
    assert.equal(env.resolveN8nBaseUrl(), "https://n8n-padre.simpliaconsulting.com");
});

test("producción con sus variables vivas (2026-12-09) devuelve lo mismo, sin barra final", () => {
    withFakeDenoEnv({
        APP_BASE_URL: "https://simplialeads.com/",
        EMAIL_ASSET_BASE_URL: "https://simplialeads.com",
        BILLING_REPLY_DOMAIN: "recepcion.simplialeads.com",
    }, () => {
        assert.equal(env.resolveAppBaseUrl(), "https://simplialeads.com");
        assert.equal(env.resolveEmailAssetBaseUrl(), "https://simplialeads.com");
        assert.equal(env.resolveBillingReplyDomain(), "recepcion.simplialeads.com");
    });
});

test("un APP_ENV desconocido es un error, nunca producción ni pruebas por accidente", () => {
    for (const value of ["pruebas", "stage", "prod", "dev"]) {
        withFakeDenoEnv({ APP_ENV: value }, () => {
            assert.throws(() => env.appEnvironment(), env.EnvironmentConfigError);
            assert.throws(() => env.resolveN8nBaseUrl(), env.EnvironmentConfigError);
        });
    }
});

test("pruebas usa sus propias direcciones", () => {
    withFakeDenoEnv(STAGING, () => {
        assert.equal(env.appEnvironment(), "staging");
        assert.equal(env.resolveAppBaseUrl(), "https://pruebas.simplialeads.com");
        assert.equal(env.resolveN8nBaseUrl(), "https://n8n-padre.simpliaconsulting.com", "el mismo n8n que producción (SHARED_N8N_HOST)");
        assert.equal(env.resolveEmailAssetBaseUrl(), "https://pruebas.simplialeads.com", "sin variable propia, las imágenes salen de la app de pruebas");
        assert.equal(env.resolveBillingReplyDomain(), "recepcion-pruebas.simplialeads.com");
    });
    withFakeDenoEnv({ ...STAGING, EMAIL_ASSET_BASE_URL: "https://assets-pruebas.simplialeads.com/" }, () => {
        assert.equal(env.resolveEmailAssetBaseUrl(), "https://assets-pruebas.simplialeads.com");
    });
});

test("pruebas sin una variable falla en vez de caer en producción", () => {
    const cases = [
        ["APP_BASE_URL", () => env.resolveAppBaseUrl()],
        ["N8N_BASE_URL", () => env.resolveN8nBaseUrl()],
        ["BILLING_REPLY_DOMAIN", () => env.resolveBillingReplyDomain()],
        ["APP_BASE_URL", () => env.resolveEmailAssetBaseUrl()],
    ];
    for (const [missing, resolve] of cases) {
        const vars = { ...STAGING, [missing]: "  " };
        withFakeDenoEnv(vars, () => {
            assert.throws(resolve, (error) => error instanceof env.EnvironmentConfigError && error.message.includes(`Falta ${missing}`));
        });
    }
});

test("pruebas rechaza cualquier host de producción", () => {
    const productionValues = {
        APP_BASE_URL: ["https://simplialeads.com", "https://www.simplialeads.com/", "https://leads.simpliaconsulting.com", "https://SIMPLIALEADS.com/ajustes"],
        N8N_BASE_URL: ["https://imfgvtcqisknzuyzhsur.supabase.co", "https://simplialeads.com", "https://leads.simpliaconsulting.com"],
        EMAIL_ASSET_BASE_URL: ["https://simplialeads.com"],
        BILLING_REPLY_DOMAIN: ["recepcion.simplialeads.com", "simplialeads.com"],
    };
    const resolvers = {
        APP_BASE_URL: () => env.resolveAppBaseUrl(),
        N8N_BASE_URL: () => env.resolveN8nBaseUrl(),
        EMAIL_ASSET_BASE_URL: () => env.resolveEmailAssetBaseUrl(),
        BILLING_REPLY_DOMAIN: () => env.resolveBillingReplyDomain(),
    };
    for (const [name, values] of Object.entries(productionValues)) {
        for (const value of values) {
            withFakeDenoEnv({ ...STAGING, [name]: value }, () => {
                assert.throws(resolvers[name], /apunta a producción/, `${name}=${value}`);
            });
        }
    }
});

test("n8n-padre es el único host de producción que pruebas acepta, y solo en N8N_BASE_URL", () => {
    // Los dos entornos comparten n8n (decisión del dueño, 2026-12-10); la app, las imágenes y la cobranza nunca.
    assert.equal(env.SHARED_N8N_HOST, "n8n-padre.simpliaconsulting.com");
    assert.ok(env.isProductionHost(`https://${env.SHARED_N8N_HOST}`), "sigue siendo un host de producción para todo lo demás");
    for (const name of ["APP_BASE_URL", "EMAIL_ASSET_BASE_URL"]) {
        withFakeDenoEnv({ ...STAGING, [name]: "https://n8n-padre.simpliaconsulting.com" }, () => {
            const resolve = name === "APP_BASE_URL" ? () => env.resolveAppBaseUrl() : () => env.resolveEmailAssetBaseUrl();
            assert.throws(resolve, /apunta a producción/, name);
        });
    }
    withFakeDenoEnv({ ...STAGING, BILLING_REPLY_DOMAIN: "n8n-padre.simpliaconsulting.com" }, () => {
        assert.throws(() => env.resolveBillingReplyDomain(), /apunta a producción/);
    });
});

test("lo que pruebas crea en n8n-padre lleva el sufijo de pruebas; producción no cambia", () => {
    // Mismo n8n en los dos entornos: sin el sufijo, la credencial de Google que crea pruebas no se distinguiría
    // de la de producción en la lista de n8n. Es el mismo sufijo que llevan los flujos de pruebas.
    const map = JSON.parse(readFileSync(join(ROOT, "n8n", "environments", "pruebas.json"), "utf8"));
    assert.equal(env.STAGING_N8N_NAME_SUFFIX, map.nameSuffix);
    const name = "correo - Negocio";
    withFakeDenoEnv({}, () => assert.equal(env.n8nObjectName(name), name));
    withFakeDenoEnv(STAGING, () => {
        assert.equal(env.n8nObjectName(name), `${name}${map.nameSuffix}`);
        assert.equal(env.n8nObjectName(env.n8nObjectName(name)), `${name}${map.nameSuffix}`, "una sola vez");
    });
    for (const file of ["organization-integrations-api/index.ts", "google-calendar-oauth-callback/index.ts"]) {
        const text = functionSources.find((source) => source.file === file).text;
        assert.match(text, /const credentialName = n8nObjectName\(/, `${file} nombra la credencial de Google con n8nObjectName`);
    }
});
test("pruebas exige https en las URLs", () => {
    withFakeDenoEnv({ ...STAGING, APP_BASE_URL: "http://pruebas.simplialeads.com" }, () => {
        assert.throws(() => env.resolveAppBaseUrl(), /https/);
    });
    withFakeDenoEnv({ ...STAGING, N8N_BASE_URL: "n8n-padre.simpliaconsulting.com" }, () => {
        assert.throws(() => env.resolveN8nBaseUrl(), env.EnvironmentConfigError);
    });
    withFakeDenoEnv({ ...STAGING, N8N_BASE_URL: "http://n8n-padre.simpliaconsulting.com" }, () => {
        assert.throws(() => env.resolveN8nBaseUrl(), /https/);
    });
});

const MIGRATIONS_DIR = join(ROOT, "supabase", "migrations");
const latestMigrationDefining = (signature) => {
    const files = readdirSync(MIGRATIONS_DIR).filter((name) => name.endsWith(".sql")).sort();
    const defining = files.filter((name) => readFileSync(join(MIGRATIONS_DIR, name), "utf8").includes(`create or replace function ${signature}`));
    assert.ok(defining.length > 0, `ninguna migración define ${signature}`);
    const name = defining.at(-1);
    return { name, sql: readFileSync(join(MIGRATIONS_DIR, name), "utf8") };
};

test("la base sabe en qué entorno está y solo acepta production o staging", () => {
    const { name, sql } = latestMigrationDefining("public.app_environment()");
    assert.match(sql, /check \(key <> 'environment' or value in \('"production"'::jsonb, '"staging"'::jsonb\)\)/, name);
    assert.match(sql, /drop constraint if exists billing_settings_environment_valid/, `${name}: repetible`);
    assert.match(sql, /'production'\s*\);/, `${name}: sin fila, producción`);
    assert.match(sql, /revoke all on function public\.app_environment\(\) from public, anon, authenticated;/, name);
});

test("la base de pruebas no devuelve destinatarios: sus avisos de cron no salen (los de n8n salen marcados por el nombre del flujo)", () => {
    // La última migración que redefine n8n_alert_targets manda: si una futura
    // la reescribe sin la rama de pruebas, esta prueba falla.
    const { name, sql } = latestMigrationDefining("public.n8n_alert_targets()");
    assert.match(sql, /v_staging boolean := public\.app_environment\(\) = 'staging'/, name);
    assert.match(sql, /case when v_staging then '' else 'justin\.gomezcoello@simpliaconsulting\.com' end/, `${name}: correo`);
    assert.match(sql, /case when v_staging then array\[\]::text\[\] else array\['\+593980267544'\]::text\[\] end/, `${name}: WhatsApp`);
    assert.match(sql, /revoke all on function public\.n8n_alert_targets\(\) from public, anon, authenticated;/, name);
});

test("isProductionHost compara el host exacto, sin importar mayúsculas", () => {
    for (const value of ["simplialeads.com", "https://SimpliaLeads.com/baja", "www.simplialeads.com", "https://n8n-padre.simpliaconsulting.com/webhook/x"]) {
        assert.equal(env.isProductionHost(value), true, value);
    }
    for (const value of ["pruebas.simplialeads.com", "https://n8n-pruebas.simpliaconsulting.com", "evilsimplialeads.com", "simplialeads.com.example.org", ""]) {
        assert.equal(env.isProductionHost(value), false, value);
    }
});
