/**
 * App de pruebas (docs/operacion/ENTORNO_DE_PRUEBAS.md §13):
 * - un build de pruebas nunca sale hablando con producción;
 * - nunca se publica en el Worker ni en la carpeta de producción;
 * - nunca se indexa;
 * - producción nunca sale con la banda de pruebas.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";
import { loadEnv } from "vite";
import {
    BuildEnvironmentError,
    PRODUCTION_OUT_DIR,
    STAGING_OUT_DIR,
    STAGING_ROBOTS_META,
    STAGING_ROBOTS_TXT,
    STAGING_TITLE_PREFIX,
    STAGING_WRANGLER_CONFIG,
    assertBuildEnvironment,
    jwtProjectRef,
    parseEnvFile,
    parseJsonc,
    productionBundleProblems,
    readProductionReference,
    stagingAppUrlFromWrangler,
    stagingBundleProblems,
    stagingIndexHtml,
    supabaseHostOf,
    waitForServed,
} from "../../scripts/lib/build-environment.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (relative) => readFileSync(path.join(root, relative), "utf8");

const production = readProductionReference(root);
const PRODUCTION_ENV = parseEnvFile(read(".env.production"));

/** Llave con forma de JWT de Supabase: la regla solo lee el `ref` de su contenido, nunca la firma. */
const fakeJwt = (payload) =>
    ["eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9", Buffer.from(JSON.stringify(payload)).toString("base64url"), "firma"].join(".");
const STAGING_REF = "abcdefghijklmnopqrst";
const STAGING_HOST = `${STAGING_REF}.supabase.co`;
const STAGING_ENV = {
    VITE_APP_ENV: "staging",
    VITE_SUPABASE_URL: `https://${STAGING_HOST}`,
    VITE_SUPABASE_ANON_KEY: fakeJwt({ iss: "supabase", ref: STAGING_REF, role: "anon" }),
};

const throwsBuildError = (input, pattern, label) =>
    assert.throws(
        () => assertBuildEnvironment(input),
        (error) => error instanceof BuildEnvironmentError && pattern.test(error.message),
        label,
    );

/** Variables `VITE_*` que lee la app (sin contar las que solo aparecen en comentarios). */
const viteVariablesReadBySrc = () => {
    const walk = (dir) =>
        readdirSync(dir).flatMap((name) => {
            const full = path.join(dir, name);
            return statSync(full).isDirectory() ? walk(full) : /\.(ts|tsx)$/.test(name) ? [full] : [];
        });
    const names = new Set();
    for (const file of walk(path.join(root, "src"))) {
        for (const line of readFileSync(file, "utf8").split("\n")) {
            if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue;
            for (const match of line.matchAll(/import\.meta\.env\.(VITE_[A-Z0-9_]+)/g)) names.add(match[1]);
        }
    }
    return names;
};

test("el Supabase de producción sale de .env.production, sin repetirlo en el código", () => {
    assert.ok(production.supabaseHost.endsWith(".supabase.co"));
    assert.equal(production.supabaseHost, `${production.supabaseRef}.supabase.co`);
    assert.equal(production.anonKey, PRODUCTION_ENV.VITE_SUPABASE_ANON_KEY);
    // La pública de su propio proyecto: la «publishable» nueva (sin `ref` que leer) o una anon (JWT) con su `ref`.
    assert.ok(
        production.anonKey.startsWith("sb_publishable_") || jwtProjectRef(production.anonKey) === production.supabaseRef,
        "la llave de producción es la pública de su propio proyecto",
    );
    const source = read("scripts/lib/build-environment.mjs");
    assert.ok(!source.includes(production.supabaseRef), "build-environment.mjs no trae fijo el proyecto de producción");
});

test("build de pruebas: pasa con un proyecto propio y VITE_APP_ENV=staging", () => {
    assert.doesNotThrow(() => assertBuildEnvironment({ mode: "staging", env: STAGING_ENV, production }));
    assert.doesNotThrow(
        () => assertBuildEnvironment({ mode: "staging", env: { ...STAGING_ENV, VITE_SUPABASE_ANON_KEY: "sb_publishable_abc123" }, production }),
        "una llave «publishable» (sin ref) también vale",
    );
});

test("build de pruebas: se frena si algo de producción se cuela o falta algo", () => {
    const cases = [
        [{ ...STAGING_ENV, VITE_APP_ENV: "" }, /VITE_APP_ENV=staging/, "sin VITE_APP_ENV"],
        [{ ...STAGING_ENV, VITE_APP_ENV: "production" }, /VITE_APP_ENV=staging/, "VITE_APP_ENV de producción"],
        [{ ...STAGING_ENV, VITE_SUPABASE_URL: "" }, /Falta VITE_SUPABASE_URL/, "URL vacía"],
        [{ ...STAGING_ENV, VITE_SUPABASE_URL: `http://${STAGING_HOST}` }, /Falta VITE_SUPABASE_URL/, "URL sin https"],
        [{ ...STAGING_ENV, VITE_SUPABASE_URL: PRODUCTION_ENV.VITE_SUPABASE_URL }, /Supabase de producción/, "URL de producción"],
        [
            { ...STAGING_ENV, VITE_SUPABASE_URL: `${PRODUCTION_ENV.VITE_SUPABASE_URL.toUpperCase()}/` },
            /Supabase de producción/,
            "URL de producción en mayúsculas y con barra",
        ],
        [{ ...STAGING_ENV, VITE_SUPABASE_ANON_KEY: "" }, /Falta VITE_SUPABASE_ANON_KEY/, "sin llave"],
        [{ ...STAGING_ENV, VITE_SUPABASE_ANON_KEY: PRODUCTION_ENV.VITE_SUPABASE_ANON_KEY }, /llave de producción/, "llave de producción"],
        [
            { ...STAGING_ENV, VITE_SUPABASE_ANON_KEY: fakeJwt({ ref: production.supabaseRef, role: "anon" }) },
            /llave de producción/,
            "otra llave del proyecto de producción",
        ],
        [
            { ...STAGING_ENV, VITE_SUPABASE_ANON_KEY: fakeJwt({ ref: "zyxwvutsrqponmlkjihg", role: "anon" }) },
            /mismo proyecto/,
            "llave de un proyecto y URL de otro",
        ],
    ];
    for (const [env, pattern, label] of cases) throwsBuildError({ mode: "staging", env, production }, pattern, label);
});

test("build de producción: el de siempre pasa; con la banda de pruebas o con otro Supabase, no", () => {
    assert.doesNotThrow(() => assertBuildEnvironment({ mode: "production", env: PRODUCTION_ENV, production }));
    assert.doesNotThrow(() =>
        assertBuildEnvironment({ mode: "production", env: { ...PRODUCTION_ENV, VITE_APP_ENV: "production" }, production }),
    );
    throwsBuildError(
        { mode: "production", env: { ...PRODUCTION_ENV, VITE_APP_ENV: "staging" }, production },
        /npm run build:staging/,
        "producción con VITE_APP_ENV=staging",
    );
    throwsBuildError(
        { mode: "production", env: { ...PRODUCTION_ENV, VITE_SUPABASE_URL: STAGING_ENV.VITE_SUPABASE_URL }, production },
        /\.env\.production/,
        "producción con el Supabase de pruebas",
    );
    throwsBuildError(
        { mode: "production", env: { ...PRODUCTION_ENV, VITE_SUPABASE_ANON_KEY: STAGING_ENV.VITE_SUPABASE_ANON_KEY }, production },
        /otro proyecto/,
        "producción con la llave de pruebas",
    );
    // Una «publishable» no dice de qué proyecto es: el build de producción lleva exactamente la de .env.production.
    throwsBuildError(
        { mode: "production", env: { ...PRODUCTION_ENV, VITE_SUPABASE_ANON_KEY: "sb_publishable_deOtroProyecto" }, production },
        /\.env\.production/,
        "producción con otra llave publishable",
    );
});

test("una llave secreta nunca entra al bundle: ni sb_secret_ ni un JWT service_role (2026-12-13)", () => {
    // El bundle lo descarga cualquiera: con la secreta, quien abra el sitio se salta la RLS de todos los negocios.
    const cases = [
        ["staging", STAGING_ENV, "sb_secret_abc123"],
        ["staging", STAGING_ENV, fakeJwt({ iss: "supabase", ref: STAGING_REF, role: "service_role" })],
        ["production", PRODUCTION_ENV, "sb_secret_abc123"],
        ["production", PRODUCTION_ENV, fakeJwt({ iss: "supabase", ref: production.supabaseRef, role: "service_role" })],
    ];
    for (const [mode, env, key] of cases) {
        throwsBuildError({ mode, env: { ...env, VITE_SUPABASE_ANON_KEY: key }, production }, /llave secreta/, `${mode}: ${key.slice(0, 10)}`);
    }
});

test("desarrollo: sin reglas (npm run dev y build:dev usan .env)", () => {
    assert.doesNotThrow(() => assertBuildEnvironment({ mode: "development", env: {}, production }));
});

test(".env.staging declara toda variable que lee la app: ninguna llega desde .env", () => {
    const staging = parseEnvFile(read(".env.staging"));
    assert.equal(staging.VITE_APP_ENV, "staging");
    const required = new Set([
        ...Object.keys(PRODUCTION_ENV).filter((key) => key.startsWith("VITE_")),
        ...viteVariablesReadBySrc(),
    ]);
    assert.ok(required.has("VITE_SUPABASE_URL") && required.has("VITE_APP_ENV"), "la búsqueda encontró las variables de la app");
    for (const key of required) assert.ok(Object.hasOwn(staging, key), `${key} falta en .env.staging`);
    assert.notEqual(supabaseHostOf(staging.VITE_SUPABASE_URL), production.supabaseHost);
    assert.notEqual(staging.VITE_SUPABASE_ANON_KEY, production.anonKey);
});

test("con la mezcla real de Vite, el build de pruebas nunca recibe el Supabase de producción", () => {
    const merged = loadEnv("staging", root, "VITE_");
    assert.equal(merged.VITE_APP_ENV, "staging");
    assert.notEqual(supabaseHostOf(merged.VITE_SUPABASE_URL), production.supabaseHost, "el valor de .env no se cuela");
    if (supabaseHostOf(merged.VITE_SUPABASE_URL)) {
        assert.doesNotThrow(() => assertBuildEnvironment({ mode: "staging", env: merged, production }));
    } else {
        throwsBuildError({ mode: "staging", env: merged, production }, /Falta VITE_SUPABASE_URL/, "hasta la Fase 3, el build de pruebas se frena");
    }
});

test("wrangler.staging.jsonc: Worker propio, carpeta propia, misma cuenta y solo su dominio", () => {
    const live = parseJsonc(read("wrangler.jsonc"));
    const staging = parseJsonc(read(STAGING_WRANGLER_CONFIG));
    assert.equal(staging.name, "simplia-leads-saas-pruebas");
    assert.notEqual(staging.name, live.name);
    assert.equal(staging.account_id, live.account_id);
    assert.equal(path.normalize(staging.assets.directory), path.normalize(STAGING_OUT_DIR));
    assert.equal(path.normalize(live.assets.directory), path.normalize(PRODUCTION_OUT_DIR));
    assert.equal(staging.assets.not_found_handling, "single-page-application");
    assert.equal(stagingAppUrlFromWrangler(staging), "https://pruebas.simplialeads.com");
    assert.equal(staging.workers_dev, false);
    assert.equal(staging.preview_urls, false);
    assert.equal(staging.observability?.traces, undefined, "pruebas no exporta trazas a Grafana");
    assert.equal(staging.observability?.logs, undefined, "pruebas no exporta logs a Grafana");
});

test("parseJsonc: quita comentarios y respeta las cadenas con //", () => {
    const parsed = parseJsonc('{\n  // comentario\n  "url": "https://a.b/c", /* otro */ "n": 1\n}');
    assert.deepEqual(parsed, { url: "https://a.b/c", n: 1 });
    assert.throws(() => stagingAppUrlFromWrangler({ routes: [{ pattern: "x.example.com" }] }), BuildEnvironmentError);
});

test("el HTML de pruebas no se indexa y lleva [PRUEBAS]; aplicarlo dos veces no cambia nada", () => {
    const html = read("index.html");
    const staged = stagingIndexHtml(html);
    assert.ok(staged.includes(STAGING_ROBOTS_META));
    assert.ok(staged.includes(`<title>${STAGING_TITLE_PREFIX}SimpliaLeads</title>`));
    assert.equal(stagingIndexHtml(staged), staged);
    assert.ok(!/name=["']robots["']/.test(html), "el index.html de producción no lleva robots");
    assert.ok(!read("src/main.tsx").includes('"robots"'), "una sola fuente: el HTML del build, no el JavaScript");
});

test("el prefijo del título es el mismo que pone la app en el navegador", () => {
    const jiti = createJiti(import.meta.url);
    const { STAGING_TITLE_PREFIX: appPrefix } = jiti("../../src/domain/environment/appEnvironment.ts");
    assert.equal(STAGING_TITLE_PREFIX, appPrefix);
});

test("robots.txt: producción deja indexar y pruebas no", () => {
    assert.match(read("public/robots.txt"), /User-agent: \*\s+Allow: \//);
    assert.equal(STAGING_ROBOTS_TXT, "User-agent: *\nDisallow: /\n");
});

test("antes de publicar se revisa el build: pruebas sin producción, producción sin pruebas", () => {
    const stagingBundle = {
        indexHtml: stagingIndexHtml(read("index.html")),
        robotsTxt: STAGING_ROBOTS_TXT,
        javascript: `const url="https://${STAGING_HOST}";`,
    };
    assert.deepEqual(stagingBundleProblems({ ...stagingBundle, stagingHost: STAGING_HOST, production }), []);
    assert.equal(
        stagingBundleProblems({
            ...stagingBundle,
            javascript: `${stagingBundle.javascript}"https://${production.supabaseHost}"`,
            stagingHost: STAGING_HOST,
            production,
        }).length,
        1,
    );
    assert.equal(stagingBundleProblems({ ...stagingBundle, robotsTxt: read("public/robots.txt"), stagingHost: STAGING_HOST, production }).length, 1);
    assert.equal(stagingBundleProblems({ ...stagingBundle, stagingHost: null, production }).length, 1);

    const productionBundle = {
        indexHtml: read("index.html"),
        robotsTxt: read("public/robots.txt"),
        javascript: `const url="https://${production.supabaseHost}";`,
    };
    assert.deepEqual(productionBundleProblems({ ...productionBundle, production }), []);
    assert.equal(productionBundleProblems({ ...stagingBundle, production }).length, 4, "un build de pruebas no pasa a producción");
});

test("vite.config.ts aplica la regla antes de compilar y compila pruebas en su carpeta", () => {
    const config = read("vite.config.ts");
    assert.match(config, /assertBuildEnvironment\(\{\s*mode,\s*env: loadEnv\(mode, __dirname, "VITE_"\)/);
    assert.match(config, /envDir: __dirname/);
    assert.match(config, /staging && stagingAppPlugin\(\)/);
    assert.match(config, /outDir: staging \? STAGING_OUT_DIR : PRODUCTION_OUT_DIR/);
});

test("package.json: pruebas compila y publica por su propio camino", () => {
    const { scripts } = JSON.parse(read("package.json"));
    assert.equal(scripts["build:staging"], "vite build --mode staging");
    assert.equal(scripts["deploy:staging"], "node scripts/deploy-staging.mjs");
    assert.equal(scripts.build, "vite build", "el build de producción no cambia");
});

test("deploy-staging: exige la rama staging (con origin/main), pasa por check y publica solo con su configuración", () => {
    const source = read("scripts/deploy-staging.mjs");
    // La regla de rama es la de scripts/lib/environment.mjs (probada en scriptsEnvironment.test.mjs):
    // rama staging, sin cambios sin confirmar, igual a origin/staging y conteniendo origin/main.
    assert.match(source, /branchProblems\(STAGING, readGitState\(STAGING, root\)\)/);
    assert.match(source, /if \(!dryRun\) throw new Error/);
    // Verifica salvo que GitHub ya haya aprobado exactamente este código (ciVerifiedSkip.test.mjs).
    assert.match(source, /if \(verified\.runId\) \{[\s\S]*?\} else \{[\s\S]*?run\("npm run check:sin-build"\);\s*\}/);
    assert.match(source, /run\("npm run build:staging"\)/);
    assert.match(source, /stagingBundleProblems\(/);
    assert.match(source, /version\.json/);
    assert.match(source, /waitForServed\(\{ url: `\$\{appUrl\}\/version\.json`/, "comprueba con reintentos, no con un fetch suelto");
    const deployLines = source.split("\n").filter((line) => line.includes("wrangler deploy"));
    assert.ok(deployLines.length > 0);
    for (const line of deployLines) assert.match(line, /--config/, `sin --config publicaría en producción: ${line.trim()}`);
});

test("deploy-production: revisa el build y comprueba simplialeads.com", () => {
    const source = read("scripts/deploy-production.mjs");
    assert.match(source, /const PRODUCTION_APP_URL = 'https:\/\/simplialeads\.com'/);
    assert.match(source, /productionBundleProblems\(/);
    assert.ok(!/fetch\(`https:\/\/leads\.simpliaconsulting\.com/.test(source), "ya no comprueba la dirección que solo redirige");
});

test(".gitignore versiona .env.staging e ignora el build de pruebas", () => {
    const lines = read(".gitignore").split(/\r?\n/).map((line) => line.trim());
    assert.ok(lines.includes("!.env.staging"));
    assert.ok(lines.indexOf("!.env.staging") > lines.indexOf(".env.*"), "la excepción va después de .env.*");
    assert.ok(lines.includes("dist-staging"));
});

test("waitForServed: espera a que el dominio nuevo resuelva y no lanza si nunca lo hace (2026-12-12)", async () => {
    const dnsError = Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } });
    const sleeps = [];
    const sleep = async (ms) => { sleeps.push(ms); };

    // La primera publicación: dos consultas sin DNS, una con la versión anterior y después la nueva.
    const answers = [dnsError, dnsError, { ok: true, text: '{"commit":"viejo"}' }, { ok: true, text: '{"commit":"nuevo"}' }];
    const served = await waitForServed({
        url: "https://pruebas.example/version.json",
        accept: (text) => text.includes("nuevo"),
        fetchText: async () => { const next = answers.shift(); if (next instanceof Error) throw next; return next; },
        sleep,
        delayMs: 5,
    });
    assert.equal(served.ok, true);
    assert.equal(served.attempts, 4);
    assert.deepEqual(sleeps, [5, 5, 5]);

    // Nunca resuelve: devuelve el error para el mensaje, sin lanzar y sin dormir después del último intento.
    sleeps.length = 0;
    const never = await waitForServed({
        url: "https://pruebas.example/version.json",
        accept: () => true,
        fetchText: async () => { throw dnsError; },
        sleep,
        attempts: 3,
        delayMs: 5,
    });
    assert.equal(never.ok, false);
    assert.equal(never.error.cause.code, "ENOTFOUND");
    assert.equal(never.attempts, 3);
    assert.equal(sleeps.length, 2);
});
