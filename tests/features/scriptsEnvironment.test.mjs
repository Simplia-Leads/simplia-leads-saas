/**
 * Scripts por entorno (docs/operacion/ENTORNO_DE_PRUEBAS.md §14).
 *
 * Hasta el 2026-12-09 cada script de scripts/ traía fija la dirección de producción y leía sus llaves de
 * donde las encontrara. Con un entorno de pruebas al lado, eso significa que un script pensado para
 * pruebas puede terminar escribiendo en producción (o al revés). Ahora:
 *   1. Un script que escribe exige --env=pruebas|produccion, y producción además --confirmar-produccion
 *      (`scripts/lib/environment.mjs`).
 *   2. Las llaves de pruebas salen solo de .env.pruebas.local, nunca de la terminal, y nunca pueden ser
 *      las de producción.
 *   3. Las direcciones de producción de los scripts son las mismas que las de las funciones.
 *   4. Ningún script NUEVO trae fija una dirección de producción: la lista de los que ya la traían solo
 *      puede achicarse (scriptsEnvironment.baseline.json).
 *   5. Los scripts fechados de una sola vez llevan la marca «solo producción, no reutilizar».
 */
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import createJiti from "jiti";

import {
    branchProblems,
    CONFIRM_PRODUCTION_FLAG,
    ENVIRONMENT_BRANCHES,
    loadEnvironment,
    parseEnvironmentFlags,
    PRODUCTION_APP_BASE_URL,
    PRODUCTION_N8N_BASE_URL,
    productionAddressPattern,
    projectRefFromDatabaseUrl,
    resolveScriptEnvironment,
    ScriptEnvironmentError,
    STAGING_N8N_BASE_URL,
    STAGING_SECRETS_FILE,
    STAGING_SECRETS_TEMPLATE,
} from "../../scripts/lib/environment.mjs";
import { PERFILES, perfilDesdeArgumentos } from "../../scripts/n8n_set_wait_seconds.mjs";
import { sameAsVersioned } from "../../scripts/n8n_export_workflows.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SCRIPTS_DIR = join(ROOT, "scripts");
const BASELINE_FILE = join(ROOT, "tests", "features", "scriptsEnvironment.baseline.json");
const ENVIRONMENT_LIB = "scripts/lib/environment.mjs";

const productionRef = () => {
    const match = /^VITE_SUPABASE_URL=https:\/\/([a-z0-9]+)\.supabase\.co/m.exec(readFileSync(join(ROOT, ".env.production"), "utf8"));
    assert.ok(match, ".env.production trae la URL de Supabase de producción");
    return match[1];
};
const PRODUCTION_REF = productionRef();
const FAKE_STAGING_REF = "stagingfakeref000000";

const fakeJwt = (payload) => [
    Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
    Buffer.from(JSON.stringify(payload)).toString("base64url"),
    "firma-falsa",
].join(".");

/** Una raíz temporal con lo público del repo y las llaves que pida cada caso. */
const withRoot = ({ stagingSupabaseUrl = "", qa = null, local = null } = {}, fn) => {
    const root = mkdtempSync(join(tmpdir(), "scripts-env-"));
    try {
        copyFileSync(join(ROOT, ".env.production"), join(root, ".env.production"));
        copyFileSync(join(ROOT, "wrangler.staging.jsonc"), join(root, "wrangler.staging.jsonc"));
        const staging = readFileSync(join(ROOT, ".env.staging"), "utf8")
            .replace(/^VITE_SUPABASE_URL=.*$/m, `VITE_SUPABASE_URL=${stagingSupabaseUrl}`);
        writeFileSync(join(root, ".env.staging"), staging);
        if (qa) writeFileSync(join(root, ".env.qa"), Object.entries(qa).map(([k, v]) => `${k}=${v}`).join("\n"));
        if (local) writeFileSync(join(root, STAGING_SECRETS_FILE), Object.entries(local).map(([k, v]) => `${k}=${v}`).join("\n"));
        return fn(root);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
};

const quiet = () => {};
const rejects = (fn, pattern) => assert.throws(fn, (error) => error instanceof ScriptEnvironmentError && pattern.test(error.message));

// ── 1. Banderas ──────────────────────────────────────────────────────────────────────────────────────

test("--env: pegado, una sola vez y con un nombre conocido", () => {
    assert.deepEqual(parseEnvironmentFlags([]), { requested: null, confirmed: false });
    assert.deepEqual(parseEnvironmentFlags(["--env=pruebas"]), { requested: "pruebas", confirmed: false });
    assert.deepEqual(parseEnvironmentFlags(["--env=produccion", CONFIRM_PRODUCTION_FLAG]), { requested: "produccion", confirmed: true });
    rejects(() => parseEnvironmentFlags(["--env", "pruebas"]), /pegado/);
    rejects(() => parseEnvironmentFlags(["--env=pruebas", "--env=produccion"]), /más de una vez/);
    rejects(() => parseEnvironmentFlags(["--env=staging"]), /desconocido/);
    rejects(() => parseEnvironmentFlags(["--env=production"]), /desconocido/);
});

// Un estado de git en orden para el entorno pedido: su rama, limpio, subido y con main.
const cleanGit = (name) => ({ branch: ENVIRONMENT_BRANCHES[name], dirty: false, head: "abc", remoteHead: "abc", containsMain: true });

test("escribir exige --env, y producción además --confirmar-produccion", () => withRoot({}, (root) => {
    const resolve = (argv, writes) => resolveScriptEnvironment({ argv, writes, root, processEnv: {}, log: quiet, gitState: cleanGit });
    rejects(() => resolve([], true), /Este paso escribe/);
    rejects(() => resolve(["--env=produccion"], true), /exige además --confirmar-produccion/);
    rejects(() => resolve(["--env=pruebas", CONFIRM_PRODUCTION_FLAG], true), /solo vale junto a --env=produccion/);
    rejects(() => resolve(["--env=pruebas", CONFIRM_PRODUCTION_FLAG], false), /solo vale junto a --env=produccion/);
    assert.equal(resolve(["--env=produccion", CONFIRM_PRODUCTION_FLAG], true).name, "produccion");
    assert.equal(resolve(["--env=pruebas"], true).name, "pruebas");
    assert.throws(() => resolveScriptEnvironment({ argv: [], root, processEnv: {}, log: quiet }), TypeError, "writes es obligatorio");
}));

// ── 1 bis. Cada entorno, su rama de GitHub ───────────────────────────────────────────────────────────

test("cada entorno tiene su rama: producción = main, pruebas = staging", () => {
    assert.deepEqual({ ...ENVIRONMENT_BRANCHES }, { produccion: "main", pruebas: "staging" });
});

test("escribir en un entorno exige su rama, limpia, subida y (pruebas) con main", () => {
    assert.deepEqual(branchProblems("produccion", cleanGit("produccion")), []);
    assert.deepEqual(branchProblems("pruebas", cleanGit("pruebas")), []);

    const wrongBranch = branchProblems("produccion", { ...cleanGit("produccion"), branch: "staging" });
    assert.equal(wrongBranch.length, 1);
    assert.match(wrongBranch[0], /solo desde la rama main \(estás en staging\)/);
    assert.match(branchProblems("pruebas", { ...cleanGit("pruebas"), branch: "feat/algo" })[0], /solo desde la rama staging/);
    assert.match(branchProblems("pruebas", { ...cleanGit("pruebas"), branch: "" })[0], /estás en ninguna rama/);

    assert.match(branchProblems("pruebas", { ...cleanGit("pruebas"), dirty: true }).join(), /sin confirmar/);
    assert.match(branchProblems("pruebas", { ...cleanGit("pruebas"), remoteHead: null }).join(), /git push -u origin staging/);
    assert.match(branchProblems("produccion", { ...cleanGit("produccion"), head: "def" }).join(), /haz pull o push/);
    assert.match(branchProblems("pruebas", { ...cleanGit("pruebas"), containsMain: false }).join(), /no contiene origin\/main/);
});

test("la regla de ramas solo se aplica al escribir", () => withRoot({}, (root) => {
    const neverCalled = () => {
        throw new Error("leer no debe mirar git");
    };
    const base = { root, processEnv: {}, log: quiet };
    assert.equal(resolveScriptEnvironment({ ...base, argv: ["--env=pruebas"], writes: false, gitState: neverCalled }).name, "pruebas");
    rejects(
        () => resolveScriptEnvironment({ ...base, argv: ["--env=pruebas"], writes: true, gitState: () => ({ ...cleanGit("pruebas"), branch: "main" }) }),
        /solo desde la rama staging \(estás en main\)/,
    );
    rejects(
        () => resolveScriptEnvironment({
            ...base,
            argv: ["--env=produccion", CONFIRM_PRODUCTION_FLAG],
            writes: true,
            gitState: () => ({ ...cleanGit("produccion"), branch: "fix/urgente" }),
        }),
        /solo desde la rama main/,
    );
}));

test("leer sin --env es producción, y lo dice", () => withRoot({}, (root) => {
    const lines = [];
    const environment = resolveScriptEnvironment({ argv: [], writes: false, root, processEnv: {}, log: (line) => lines.push(line) });
    assert.equal(environment.name, "produccion");
    assert.equal(lines.length, 1);
    assert.match(lines[0], /por defecto, solo lectura; para pruebas: --env=pruebas/);
}));

// ── 2. Llaves ────────────────────────────────────────────────────────────────────────────────────────

test("producción: llaves del proceso primero y de .env.qa después", () => {
    withRoot({ qa: { N8N_API_KEY: "n8n-qa", SUPABASE_SERVICE_ROLE: "sr-qa" } }, (root) => {
        const fromQa = loadEnvironment("produccion", { root, processEnv: {} });
        assert.equal(fromQa.n8nApiKey(), "n8n-qa");
        assert.equal(fromQa.serviceRoleKey(), "sr-qa");
        const fromProcess = loadEnvironment("produccion", {
            root,
            processEnv: { N8N_API_TOKEN: "n8n-proc", SUPABASE_SERVICE_ROLE_KEY: "sr-proc" },
        });
        assert.equal(fromProcess.n8nApiKey(), "n8n-proc");
        assert.equal(fromProcess.serviceRoleKey(), "sr-proc");
        assert.equal(fromProcess.n8nBaseUrl, PRODUCTION_N8N_BASE_URL);
        assert.equal(fromProcess.appBaseUrl, PRODUCTION_APP_BASE_URL);
        assert.equal(fromProcess.supabaseRef, PRODUCTION_REF);
        assert.ok(fromProcess.isProduction);
    });
    withRoot({}, (root) => {
        const environment = loadEnvironment("produccion", { root, processEnv: {} });
        assert.equal(environment.hasN8nApiKey(), false);
        rejects(() => environment.n8nApiKey(), /Falta la llave de producción/);
    });
});

test("pruebas: las llaves salen SOLO de .env.pruebas.local, nunca del proceso", () => {
    const processEnv = { N8N_API_KEY: "n8n-de-la-terminal", SUPABASE_SERVICE_ROLE_KEY: "sr-de-la-terminal" };
    withRoot({}, (root) => {
        const environment = loadEnvironment("pruebas", { root, processEnv });
        rejects(() => environment.n8nApiKey(), new RegExp(`Falta ${STAGING_SECRETS_FILE.replace(".", "\\.")}.*${STAGING_SECRETS_TEMPLATE.replace(".", "\\.")}`));
        assert.equal(environment.hasN8nApiKey(), false);
    });
    withRoot({ local: { N8N_API_KEY: "n8n-pruebas-local" } }, (root) => {
        const environment = loadEnvironment("pruebas", { root, processEnv });
        assert.equal(environment.n8nApiKey(), "n8n-pruebas-local");
        assert.equal(environment.n8nBaseUrl, STAGING_N8N_BASE_URL);
        assert.equal(environment.isProduction, false);
        rejects(() => environment.serviceRoleKey(), /Falta la llave de pruebas/);
    });
});

test("pruebas: una llave igual a la de producción se rechaza", () => {
    withRoot({ qa: { N8N_API_KEY: "la-misma" }, local: { N8N_API_KEY: "la-misma" } }, (root) => {
        rejects(() => loadEnvironment("pruebas", { root, processEnv: {} }).n8nApiKey(), /es la de producción/);
    });
    withRoot({ local: { SUPABASE_SERVICE_ROLE_KEY: "la-misma" } }, (root) => {
        const processEnv = { SUPABASE_SERVICE_ROLE_KEY: "la-misma" };
        rejects(() => loadEnvironment("pruebas", { root, processEnv }).serviceRoleKey(), /es la de producción/);
    });
});

test("pruebas: la service_role se comprueba contra el proyecto", () => {
    const stagingSupabaseUrl = `https://${FAKE_STAGING_REF}.supabase.co`;
    withRoot({ stagingSupabaseUrl, local: { SUPABASE_SERVICE_ROLE_KEY: fakeJwt({ ref: PRODUCTION_REF, role: "service_role" }) } }, (root) => {
        rejects(() => loadEnvironment("pruebas", { root, processEnv: {} }).serviceRoleKey(), /es de producción/);
    });
    withRoot({ stagingSupabaseUrl, local: { SUPABASE_SERVICE_ROLE_KEY: fakeJwt({ ref: "otroproyecto00000000", role: "service_role" }) } }, (root) => {
        rejects(() => loadEnvironment("pruebas", { root, processEnv: {} }).serviceRoleKey(), /es de otro proyecto/);
    });
    const good = fakeJwt({ ref: FAKE_STAGING_REF, role: "service_role" });
    withRoot({ stagingSupabaseUrl, local: { SUPABASE_SERVICE_ROLE_KEY: good } }, (root) => {
        const environment = loadEnvironment("pruebas", { root, processEnv: {} });
        assert.equal(environment.serviceRoleKey(), good);
        assert.equal(environment.supabaseUrl, stagingSupabaseUrl);
        assert.equal(environment.requireSupabaseUrl(), stagingSupabaseUrl);
    });
});

test("Postgres directo: solo pruebas, y solo con una conexión de su propio proyecto", () => {
    const direct = (ref) => `postgresql://postgres:clave@db.${ref}.supabase.co:5432/postgres`;
    const pooler = (ref) => `postgresql://postgres.${ref}:clave@aws-0-us-east-2.pooler.supabase.com:5432/postgres?sslmode=require`;
    assert.equal(projectRefFromDatabaseUrl(direct(FAKE_STAGING_REF)), FAKE_STAGING_REF);
    assert.equal(projectRefFromDatabaseUrl(pooler(FAKE_STAGING_REF)), FAKE_STAGING_REF);
    assert.equal(projectRefFromDatabaseUrl("postgresql://postgres:clave@localhost:5432/postgres"), null);
    assert.equal(projectRefFromDatabaseUrl(`https://${FAKE_STAGING_REF}.supabase.co`), null);
    assert.equal(projectRefFromDatabaseUrl("no es una url"), null);

    // Producción nunca tiene conexión directa, ni aunque alguien la escriba en algún archivo.
    withRoot({ qa: { SUPABASE_DB_URL: direct(PRODUCTION_REF) } }, (root) => {
        rejects(() => loadEnvironment("produccion", { root, processEnv: { SUPABASE_DB_URL: direct(PRODUCTION_REF) } }).databaseUrl(),
            /Ningún script se conecta por Postgres a producción/);
    });

    const stagingSupabaseUrl = `https://${FAKE_STAGING_REF}.supabase.co`;
    withRoot({ stagingSupabaseUrl }, (root) => {
        rejects(() => loadEnvironment("pruebas", { root, processEnv: {} }).databaseUrl(), /Falta .*\.env\.pruebas\.local/);
    });
    withRoot({ stagingSupabaseUrl, local: { SUPABASE_DB_URL: direct(PRODUCTION_REF) } }, (root) => {
        rejects(() => loadEnvironment("pruebas", { root, processEnv: {} }).databaseUrl(), /SUPABASE_DB_URL .* es de producción/);
    });
    withRoot({ stagingSupabaseUrl, local: { SUPABASE_DB_URL: pooler("otroproyecto00000000") } }, (root) => {
        rejects(() => loadEnvironment("pruebas", { root, processEnv: {} }).databaseUrl(), /es de otro proyecto/);
    });
    withRoot({ stagingSupabaseUrl, local: { SUPABASE_DB_URL: "postgresql://postgres:clave@localhost:5432/postgres" } }, (root) => {
        rejects(() => loadEnvironment("pruebas", { root, processEnv: {} }).databaseUrl(), /no es una conexión de Supabase/);
    });
    // Del proceso nunca: una cadena exportada en la terminal no cuenta.
    withRoot({ stagingSupabaseUrl }, (root) => {
        rejects(() => loadEnvironment("pruebas", { root, processEnv: { SUPABASE_DB_URL: pooler(FAKE_STAGING_REF) } }).databaseUrl(),
            /Falta/);
    });
    withRoot({ stagingSupabaseUrl, local: { SUPABASE_DB_URL: pooler(FAKE_STAGING_REF), SUPABASE_DB_CA_FILE: "ca.crt" } }, (root) => {
        const environment = loadEnvironment("pruebas", { root, processEnv: {} });
        assert.equal(environment.databaseUrl(), pooler(FAKE_STAGING_REF));
        assert.equal(environment.databaseCaFile(), "ca.crt");
    });
});

test("pruebas: sin proyecto de Supabase todavía, lo dice en vez de inventar uno", () => withRoot({}, (root) => {
    const environment = loadEnvironment("pruebas", { root, processEnv: {} });
    assert.equal(environment.supabaseUrl, null);
    rejects(() => environment.requireSupabaseUrl(), /Falta VITE_SUPABASE_URL.*Fase 3/);
    assert.match(environment.describe(), /Supabase sin definir/);
}));

test("pruebas nunca acepta el Supabase de producción en .env.staging", () => {
    withRoot({ stagingSupabaseUrl: `https://${PRODUCTION_REF}.supabase.co` }, (root) => {
        rejects(() => loadEnvironment("pruebas", { root, processEnv: {} }), /apunta al Supabase de producción/);
    });
});

test("token de la Management API y valores locales: solo pruebas, y solo de .env.pruebas.local", () => {
    withRoot({}, (root) => {
        const production = loadEnvironment("produccion", { root, processEnv: { SUPABASE_ACCESS_TOKEN: "sbp_proceso" } });
        rejects(() => production.managementToken(), /existe solo en pruebas/);
        rejects(() => production.stagingLocalValue("OPENAI_API_KEY"), /existe solo en pruebas/);
    });
    const stagingSupabaseUrl = `https://${FAKE_STAGING_REF}.supabase.co`;
    withRoot({ stagingSupabaseUrl }, (root) => {
        const staging = loadEnvironment("pruebas", { root, processEnv: { SUPABASE_ACCESS_TOKEN: "sbp_proceso" } });
        rejects(() => staging.managementToken(), /Falta .*\.env\.pruebas\.local/);
    });
    withRoot({ stagingSupabaseUrl, local: { SUPABASE_DB_URL: "x" } }, (root) => {
        const staging = loadEnvironment("pruebas", { root, processEnv: { SUPABASE_ACCESS_TOKEN: "sbp_proceso", OPENAI_API_KEY: "sk_proceso" } });
        rejects(() => staging.managementToken(), /Falta la llave de pruebas: SUPABASE_ACCESS_TOKEN/);
        assert.equal(staging.stagingLocalValue("OPENAI_API_KEY"), "", "del proceso nunca");
    });
    withRoot({ stagingSupabaseUrl, local: { SUPABASE_ACCESS_TOKEN: "sbp_local", OPENAI_API_KEY: " sk_local " } }, (root) => {
        const staging = loadEnvironment("pruebas", { root, processEnv: {} });
        assert.equal(staging.managementToken(), "sbp_local");
        assert.equal(staging.stagingLocalValue("OPENAI_API_KEY"), "sk_local");
    });
});

test("la plantilla de las llaves de pruebas existe, está vacía y se versiona; las llaves reales no", () => {
    const template = readFileSync(join(ROOT, STAGING_SECRETS_TEMPLATE), "utf8");
    const assignments = template.split(/\r?\n/).filter((line) => /^[A-Z][A-Z0-9_]*=/.test(line));
    // Las llaves de los scripts primero; después, los secretos de las funciones (stagingProjectSetup.test.mjs).
    assert.deepEqual(assignments.slice(0, 5), [
        "N8N_API_KEY=",
        "SUPABASE_SERVICE_ROLE_KEY=",
        "SUPABASE_DB_URL=",
        "SUPABASE_DB_CA_FILE=",
        "SUPABASE_ACCESS_TOKEN=",
    ]);
    for (const line of assignments) assert.match(line, /^[A-Z0-9_]+=$/, `${line}: la plantilla va vacía`);
    const gitignore = readFileSync(join(ROOT, ".gitignore"), "utf8").split("\n").map((line) => line.trim());
    assert.ok(gitignore.includes(".env.*"), ".env.* sigue ignorado");
    assert.ok(gitignore.includes(`!${STAGING_SECRETS_TEMPLATE}`), "la plantilla es una excepción");
    assert.ok(!gitignore.includes(`!${STAGING_SECRETS_FILE}`), "las llaves reales nunca se versionan");
});

// ── 3. Las mismas direcciones que las funciones ──────────────────────────────────────────────────────

const jiti = createJiti(import.meta.url);
const functionsEnvironment = jiti("../../supabase/functions/_shared/environment.ts");

test("producción: las mismas direcciones que _shared/environment.ts", () => {
    // Sin Deno (Node), _shared/environment.ts es producción.
    assert.equal(functionsEnvironment.resolveAppBaseUrl(), PRODUCTION_APP_BASE_URL);
    assert.equal(functionsEnvironment.resolveN8nBaseUrl(), PRODUCTION_N8N_BASE_URL);
    const pattern = productionAddressPattern(ROOT);
    for (const host of functionsEnvironment.PRODUCTION_HOSTS) {
        assert.ok(pattern.test(`https://${host}/algo`), `el patrón de scripts reconoce ${host}`);
    }
});

test("el patrón reconoce producción y deja pasar pruebas", () => {
    const pattern = productionAddressPattern(ROOT);
    for (const sample of [
        PRODUCTION_APP_BASE_URL,
        "http://www.simplialeads.com/x",
        PRODUCTION_N8N_BASE_URL,
        `https://${PRODUCTION_REF}.supabase.co/rest/v1`,
        "https://leads.simpliaconsulting.com/",
        "recepcion.simplialeads.com",
    ]) assert.ok(pattern.test(sample), sample);
    for (const sample of [
        "https://pruebas.simplialeads.com",
        `https://${FAKE_STAGING_REF}.supabase.co`,
        "https://app.chatwoot.com",
        "soporte@simplialeads.com",
    ]) assert.ok(!pattern.test(sample), sample);
    // El n8n es el mismo en los dos entornos (decisión del dueño, 2026-12-10): sigue contando como dirección de
    // producción (ningún script la fija), y la frontera entre entornos son los ids de los flujos.
    assert.equal(STAGING_N8N_BASE_URL, PRODUCTION_N8N_BASE_URL);
});

// ── 4. Ratchet: ningún script nuevo con direcciones de producción ────────────────────────────────────

const SKIPPED_DIRS = new Set(["node_modules", "out", "__pycache__"]);
const SOURCE_EXTENSIONS = new Set([".mjs", ".js", ".cjs", ".mts", ".ts", ".py", ".sql", ".sh", ".ps1", ".json", ".html"]);
const walk = (dir) => readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name.startsWith(".") || SKIPPED_DIRS.has(name) ? [] : walk(full);
    return SOURCE_EXTENSIONS.has(extname(name)) ? [full] : [];
});
const scriptFiles = walk(SCRIPTS_DIR).map((full) => relative(ROOT, full).split(sep).join("/")).sort();
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, (char) => `\\${char}`);
// Las imágenes de marca de los correos (/brand/) son archivos públicos: pruebas también las usa.
const BRAND_ASSET = new RegExp(`${escapeRegExp(PRODUCTION_APP_BASE_URL)}/brand/`, "gi");

const ADOPTED = [
    "scripts/n8n_guarded_deploy.mjs",
    "scripts/n8n_export_workflows.mjs",
    "scripts/verify-n8n.mjs",
    "scripts/n8n_technical_support_workflow.mjs",
    "scripts/n8n_followup_campaigns_workflow.mjs",
    "scripts/n8n_set_wait_seconds.mjs",
    "scripts/n8n/environment-variant.mjs",
    "scripts/qa/bot-conversation.mjs",
    "scripts/qa/widget-multi-business-suite.mjs",
];

test("ningún script nuevo trae fija una dirección de producción (la lista vieja solo se achica)", () => {
    assert.ok(scriptFiles.length > 250, "el recorrido encontró los scripts");
    const pattern = productionAddressPattern(ROOT);
    const offenders = scriptFiles
        .filter((file) => file !== ENVIRONMENT_LIB)
        .filter((file) => pattern.test(readFileSync(join(ROOT, file), "utf8").replace(BRAND_ASSET, "")));
    const baseline = JSON.parse(readFileSync(BASELINE_FILE, "utf8")).files;
    const added = offenders.filter((file) => !baseline.includes(file));
    assert.deepEqual(added, [], "un script nuevo debe resolver sus direcciones con scripts/lib/environment.mjs");
    const fixed = baseline.filter((file) => !offenders.includes(file));
    assert.deepEqual(fixed, [], "ya no traen direcciones de producción: quítalos de scriptsEnvironment.baseline.json");
});

/**
 * El arnés de QA se importa ANTES de mirar `--plan` (`run-bot-suite.mjs` lo hace al cargarse), y `--plan`
 * es lo único permitido antes de una aprobación de costo, porque no toca la red. Si el entorno se
 * resolviera al importar, `--plan` moriría pidiendo un `--env` que no necesita. Por eso es perezoso.
 */
test("importar el arnés de QA no exige --env", async () => {
    const module = await import(pathToFileURL(join(ROOT, "scripts/qa/bot-conversation.mjs")).href);
    assert.equal(typeof module.environment, "function", "el entorno se resuelve al usarlo, no al importar");
    assert.equal(typeof module.turno, "function");
});

test("los scripts que adoptaron el entorno no están en la lista vieja", () => {
    const baseline = JSON.parse(readFileSync(BASELINE_FILE, "utf8")).files;
    for (const file of ADOPTED) assert.ok(!baseline.includes(file), file);
});

// ── 5. Los scripts que adoptaron el entorno ──────────────────────────────────────────────────────────

test("los scripts de n8n resuelven el entorno y declaran si escriben", () => {
    for (const file of ADOPTED) {
        const text = readFileSync(join(ROOT, file), "utf8");
        // Comillas simples o dobles: los scripts de qa/ usan simples.
        assert.match(text, /from ["']\.\.?\/(?:\.\.\/)?lib\/environment\.mjs["']/, `${file} importa scripts/lib/environment.mjs`);
        assert.match(text, /resolveScriptEnvironment\(\{[^}]*writes:/, `${file} declara writes`);
        assert.doesNotMatch(text, /process\.env\.N8N_API_(?:KEY|TOKEN)/, `${file} no lee la llave de n8n por su cuenta`);
    }
});

test("n8n_set_wait_seconds: el perfil ya no se llama como el entorno", () => {
    const warnings = [];
    const warn = (line) => warnings.push(line);
    assert.equal(perfilDesdeArgumentos(["--perfil-rapido"], warn), "rapido");
    assert.equal(perfilDesdeArgumentos(["--perfil-normal", "--env=pruebas"], warn), "normal");
    assert.deepEqual(warnings, []);
    assert.equal(perfilDesdeArgumentos(["--pruebas"], warn), "rapido");
    assert.equal(perfilDesdeArgumentos(["--produccion"], warn), "normal");
    assert.equal(warnings.length, 2, "los nombres viejos avisan");
    assert.throws(() => perfilDesdeArgumentos([], warn), /Indica un perfil/);
    assert.throws(() => perfilDesdeArgumentos(["--perfil-rapido", "--perfil-normal"], warn), /Indica un perfil/);
    assert.throws(() => perfilDesdeArgumentos(["--pruebas", "--perfil-normal"], warn), /Indica un perfil/);
    assert.deepEqual(Object.keys(PERFILES.rapido).sort(), Object.keys(PERFILES.normal).sort());
});

// ── 6. Scripts fechados de una sola vez ──────────────────────────────────────────────────────────────

// Lista congelada el 2026-12-09: cambios de una sola vez, escritos contra producción. Un script fechado
// NUEVO no entra solo (los de la Fase 5 se corren también en pruebas, con --env).
const DATED_PRODUCTION_ONLY = [
    "scripts/billing/deploy-billing-suspension-gate-2026-10-23.mjs",
    "scripts/billing/harden-billing-suspension-gate-2026-10-23.mjs",
    "scripts/n8n_add_durable_delivery_gate_2026-10-23.mjs",
    "scripts/n8n_answer5_keeps_going_2026-11-06.mjs",
    "scripts/n8n_availability_window_2026-10-28.mjs",
    "scripts/n8n_booking_anchor_guard_2026-10-28.mjs",
    "scripts/n8n_booking_direct_and_lopd_2026-10-27.mjs",
    "scripts/n8n_booking_guards_reuniones_2026-10-28.mjs",
    "scripts/n8n_calendar_failure_degrade_2026-10-28.mjs",
    "scripts/n8n_cancel_number_lenient_2026-10-28.mjs",
    "scripts/n8n_cita_confirmation_clean_2026-10-27.mjs",
    "scripts/n8n_contact_offer_2026-11-18.mjs",
    "scripts/n8n_continuity_only_when_idle_2026-10-27.mjs",
    "scripts/n8n_conversation_map_2026-11-05.mjs",
    "scripts/n8n_conversation_map_fase2_2026-11-05.mjs",
    "scripts/n8n_conversation_reentry_2026-11-04.mjs",
    "scripts/n8n_enforce_commercial_continuation_2026-10-23.mjs",
    "scripts/n8n_friendly_confirmation_2026-10-27.mjs",
    "scripts/n8n_handoff_after_data_2026-11-18.mjs",
    "scripts/n8n_lead_email_fallback_2026-10-28.mjs",
    "scripts/n8n_lead_link_in_booking_email_2026-11-05.mjs",
    "scripts/n8n_location_facts_2026-11-06.mjs",
    "scripts/n8n_meeting_confirmation_long_date_2026-11-05.mjs",
    "scripts/n8n_meeting_no_email_extractor_2026-10-28.mjs",
    "scripts/n8n_model_questions_and_effort_2026-11-04.mjs",
    "scripts/n8n_no_customer_left_2026-11-05.mjs",
    "scripts/n8n_no_customer_left_spine_2026-11-05.mjs",
    "scripts/n8n_openai_account_failure_2026-12-02.mjs",
    "scripts/n8n_owner_email_fallback_2026-11-06.mjs",
    "scripts/n8n_qa_chat_fixes_2026-11-05.mjs",
    "scripts/n8n_qualifying_question_polish_2026-10-27.mjs",
    "scripts/n8n_reuniones_redis_answer5_2026-11-06.mjs",
    "scripts/n8n_route_change_2026-11-05.mjs",
    "scripts/n8n_slot_full_guard_2026-10-28.mjs",
    "scripts/n8n_team_handoff_guard_2026-11-30.mjs",
    "scripts/qualification/deploy-runtime-tree-boundary-2026-10-23.mjs",
    "scripts/qualification/fix-identity-welcome-labels-2026-10-13.mjs",
    "scripts/qualification/fix-welcome-labels-all-businesses-2026-10-14.mjs",
    "scripts/qualification/harden-runtime-tree-boundary-2026-10-23.mjs",
];
const DATED_MARK = "SOLO PRODUCCIÓN, NO REUTILIZAR";

test("los scripts fechados de una sola vez llevan la marca «solo producción, no reutilizar»", () => {
    for (const file of DATED_PRODUCTION_ONLY) {
        assert.ok(scriptFiles.includes(file), `${file} existe`);
        const head = readFileSync(join(ROOT, file), "utf8").split("\n").slice(0, 6).join("\n");
        assert.ok(head.includes(DATED_MARK), `${file} lleva la marca en sus primeras líneas`);
    }
    // Un script sin fecha no lleva la marca: es reutilizable y debe resolver su entorno.
    const marked = scriptFiles.filter((file) => readFileSync(join(ROOT, file), "utf8").includes(DATED_MARK));
    assert.deepEqual(marked.sort(), [...DATED_PRODUCTION_ONLY].sort());
});

// ── 7. export --check en Windows ─────────────────────────────────────────────────────────────────────

test("export --check: un checkout con CRLF (core.autocrlf) no es DRIFT, un cambio real sí", () => {
    const exported = `${JSON.stringify({ name: "citas", nodes: [{ name: "A" }] }, null, 2)}\n`;
    assert.ok(sameAsVersioned(exported, exported));
    assert.ok(sameAsVersioned(exported.replace(/\n/g, "\r\n"), exported), "solo cambian los fines de línea");
    assert.ok(!sameAsVersioned(exported.replace('"A"', '"B"'), exported));
    assert.ok(!sameAsVersioned(exported.replace(/\n/g, "\r\n").replace('"A"', '"B"'), exported));
    assert.ok(!sameAsVersioned("", exported), "sin archivo versionado hay DRIFT");
});
