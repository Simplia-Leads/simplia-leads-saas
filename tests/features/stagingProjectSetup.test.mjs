/**
 * Preparación del proyecto de Supabase de pruebas (scripts/pruebas/, docs/operacion/ENTORNO_DE_PRUEBAS.md §16).
 *
 * Qué protege:
 *   - Toda variable que leen las Edge Functions está decidida para pruebas (de dónde sale, o por qué no se
 *     define), y no quedan decisiones sobre variables que ya nadie lee.
 *   - La plantilla .env.pruebas.example trae cada secreto que pone el dueño.
 *   - Nunca se fija un SUPABASE_*, nunca se reescribe un secreto generado y nada derivado apunta a producción.
 *   - De Auth de producción solo se copian ajustes sin secreto. El gancho de correo usa el formato que verifica
 *     auth-email-hook, y el mismo secreto va a la función y a Auth.
 *   - La API de datos de pruebas expone los mismos esquemas que producción, y su jwt_secret nunca sale del cliente.
 *   - Auth y la API aplican un cambio segundos después: se relee antes de dar algo por no aplicado.
 *   - Cada función se despliega con su verify_jwt vivo, contra el ref de pruebas escrito explícito.
 *   - A producción solo se le hace GET.
 *   - Los datos propios de pruebas se aplican dos veces sin cambiar nada (PGlite, sobre las tablas tal como las
 *     crean las migraciones), con y sin pg_cron.
 *   - Vault: cada nombre que leen las migraciones o las funciones está cubierto o descartado con su motivo.
 *   - La herramienta entera: el ensayo no escribe nada; --apply escribe solo en pruebas y en orden; si falta
 *     algo, no escribe nada; ningún secreto se imprime; producción se rechaza.
 */
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import createJiti from "jiti";

import { productionAddressPattern, ScriptEnvironmentError, STAGING_N8N_BASE_URL, STAGING_SECRETS_TEMPLATE } from "../../scripts/lib/environment.mjs";
import {
    createManagementClient,
    functionSources,
    localFunctionSlugs,
    main,
    parseJwtOverrides,
    parseSteps,
    STEPS,
    waitForSettings,
} from "../../scripts/pruebas/preparar-proyecto.mjs";
import {
    assertStagingProject,
    AUTH_COPIED_KEYS,
    AUTH_HOOK_SECRET_NAME,
    authChanges,
    authHookUri,
    authNotCopied,
    buildAuthPatch,
    buildSecretsPlan,
    deployArgs,
    deployBatches,
    deployMismatches,
    describeAuthValue,
    FICTITIOUS_BANK,
    FUNCTION_SECRET_PLAN,
    functionDeployPlan,
    functionEnvNames,
    generateHookSecret,
    generateSecret,
    hookNeedsSetup,
    hookSecretPlan,
    LOCAL_SECRET_NAMES,
    pickPostgrestSettings,
    POSTGREST_COPIED_KEYS,
    postgrestPatch,
    postgrestPending,
    productionOnlySecretNames,
    secretPlanFor,
    STAGING_DATA_CHECK_SQL,
    STAGING_DATA_SQL,
    STAGING_VAULT_SECRETS,
    unclassifiedEnvNames,
    VAULT_NOT_LOADED,
    vaultNamesInFunctions,
    vaultNamesInMigrations,
    vaultSql,
    vaultStatusSql,
} from "../../scripts/pruebas/project-setup-plan.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const MIGRATIONS_DIR = join(ROOT, "supabase", "migrations");
const PRODUCTION_REF = (() => {
    const match = /^VITE_SUPABASE_URL=https:\/\/([a-z0-9]+)\.supabase\.co/m.exec(readFileSync(join(ROOT, ".env.production"), "utf8"));
    assert.ok(match, ".env.production trae la URL de Supabase de producción");
    return match[1];
})();
const STAGING_REF = "stagingfakeref000000";
const STAGING_SUPABASE_URL = `https://${STAGING_REF}.supabase.co`;
const STAGING_APP_URL = "https://pruebas.simplialeads.com";
const PRODUCTION_PATTERN = productionAddressPattern(ROOT);
const CONTEXT = Object.freeze({
    appBaseUrl: STAGING_APP_URL,
    // El mismo que pasa preparar-proyecto.mjs (environment.n8nBaseUrl): n8n-padre, compartido con producción.
    n8nBaseUrl: STAGING_N8N_BASE_URL,
    chatwootBaseUrl: "https://app.chatwoot.com",
    supabaseUrl: STAGING_SUPABASE_URL,
});
const REQUIRED_LOCAL = Object.freeze({
    N8N_API_KEY: "n8n-SECRETO-uno",
    OPENAI_API_KEY: "sk-SECRETO-dos",
    SMTP_USERNAME: "smtp-SECRETO-tres",
    SMTP_PASSWORD: "smtp-SECRETO-cuatro",
    TURNSTILE_SECRET_KEY: "ts-SECRETO-cinco",
    EMAIL_ALLOWED_RECIPIENTS: "equipo@example.com",
});
const quiet = () => {};

// ── 1. Secretos de las funciones ─────────────────────────────────────────────────────────────────────

test("toda variable que leen las funciones está decidida para pruebas, y ninguna decisión sobra", () => {
    const read = functionEnvNames(functionSources());
    assert.ok(read.size > 30, "se leyó el código de las funciones");
    assert.deepEqual(unclassifiedEnvNames(read), [], "variable nueva: decide en FUNCTION_SECRET_PLAN de dónde sale en pruebas");
    const stale = Object.keys(FUNCTION_SECRET_PLAN).filter((name) => !read.has(name));
    assert.deepEqual(stale, [], "ninguna función lee ya estas variables: sácalas del plan");

    // Las formas de leer el entorno que usan las funciones.
    const forms = [`Deno.env.get("A_B")`, `env.get('C_D')`, "environmentUrl(`E_F`)", `readEnv("G_H")`, `requireEnv( "I_J" )`];
    assert.deepEqual([...functionEnvNames(forms)].sort(), ["A_B", "C_D", "E_F", "G_H", "I_J"]);
    // El remitente por rol se arma en tiempo de ejecución (ses-email.ts).
    assert.equal(secretPlanFor("EMAIL_FROM_REPORTES").source, "default");
    assert.equal(secretPlanFor("NADIE_LA_LEE"), null);
});

test("la plantilla de .env.pruebas.local trae, vacío, cada secreto que pone el dueño", () => {
    const template = readFileSync(join(ROOT, STAGING_SECRETS_TEMPLATE), "utf8");
    const assigned = template.split(/\r?\n/).filter((line) => /^[A-Z][A-Z0-9_]*=/.test(line));
    for (const line of assigned) assert.match(line, /^[A-Z0-9_]+=$/, `${line}: la plantilla va vacía`);
    const names = assigned.map((line) => line.slice(0, -1));
    assert.equal(new Set(names).size, names.length, "sin nombres repetidos");
    for (const name of [...LOCAL_SECRET_NAMES, "SUPABASE_ACCESS_TOKEN"]) {
        assert.ok(names.includes(name), `${name} falta en ${STAGING_SECRETS_TEMPLATE}`);
    }
});

test("secretos: nunca SUPABASE_*, lo generado una sola vez, lo obligatorio que falta se dice, el gancho aparte", () => {
    const { EMAIL_ALLOWED_RECIPIENTS: _missing, ...local } = REQUIRED_LOCAL;
    let counter = 0;
    const plan = buildSecretsPlan({
        context: CONTEXT,
        localValue: (name) => local[name] ?? "",
        stagingNames: new Set(["BRE_WORKER_SECRET"]),
        productionPattern: PRODUCTION_PATTERN,
        generate: () => `generado-${(counter += 1)}`,
    });
    const byName = Object.fromEntries(plan.toSet.map((secret) => [secret.name, secret]));
    assert.ok(!plan.toSet.some((secret) => secret.name.startsWith("SUPABASE_")));
    assert.ok(!(AUTH_HOOK_SECRET_NAME in byName), "el secreto del gancho lo pone el paso auth");
    assert.deepEqual(plan.kept, ["BRE_WORKER_SECRET"], "un secreto generado que ya existe no se reescribe");
    assert.deepEqual(plan.missingRequired, ["EMAIL_ALLOWED_RECIPIENTS"]);
    assert.equal(byName.APP_ENV.value, "staging");
    assert.equal(byName.APP_BASE_URL.value, STAGING_APP_URL);
    assert.equal(byName.N8N_BASE_URL.value, CONTEXT.n8nBaseUrl);
    assert.equal(byName.BILLING_REPLY_DOMAIN.value, "pruebas.simplialeads.com");
    assert.equal(byName.OPENAI_API_KEY.value, REQUIRED_LOCAL.OPENAI_API_KEY);
    const expectedGenerated = Object.keys(FUNCTION_SECRET_PLAN)
        .filter((name) => FUNCTION_SECRET_PLAN[name].source === "generated")
        .filter((name) => name !== AUTH_HOOK_SECRET_NAME && name !== "BRE_WORKER_SECRET")
        .sort();
    assert.deepEqual(plan.toSet.filter((secret) => secret.source === "generated").map((secret) => secret.name).sort(), expectedGenerated);
    for (const secret of plan.toSet) {
        assert.ok(["derived", "local", "generated"].includes(FUNCTION_SECRET_PLAN[secret.name].source), `${secret.name} no se define en pruebas`);
    }

    // Nada derivado puede apuntar a producción.
    const withContext = (context) => () => buildSecretsPlan({
        context,
        localValue: (name) => REQUIRED_LOCAL[name] ?? "",
        stagingNames: new Set(),
        productionPattern: PRODUCTION_PATTERN,
    });
    assert.throws(withContext({ ...CONTEXT, appBaseUrl: "https://simplialeads.com" }), /APP_BASE_URL apunta a producción/);
    // n8n-padre es el único host de producción permitido, y solo en N8N_BASE_URL (decisión del dueño, 2026-12-10;
    // SHARED_N8N_HOST en _shared/environment.ts). Hasta el 2026-12-11 la preparación lo rechazaba y no seguía.
    assert.equal(new URL(CONTEXT.n8nBaseUrl).hostname, "n8n-padre.simpliaconsulting.com");
    assert.throws(withContext({ ...CONTEXT, n8nBaseUrl: "https://simplialeads.com" }), /N8N_BASE_URL apunta a producción/);
    assert.throws(withContext({ ...CONTEXT, n8nBaseUrl: `https://${PRODUCTION_REF}.supabase.co` }), /N8N_BASE_URL apunta a producción/);
    assert.throws(withContext({ ...CONTEXT, n8nBaseUrl: "https://n8n-padre.simpliaconsulting.com.example.org" }), /N8N_BASE_URL apunta a producción/);
    assert.throws(withContext({ ...CONTEXT, appBaseUrl: STAGING_N8N_BASE_URL }), /APP_BASE_URL apunta a producción/);
    assert.throws(withContext({ ...CONTEXT, chatwootBaseUrl: STAGING_N8N_BASE_URL }), /CHATWOOT_BASE_URL apunta a producción/);
    assert.throws(withContext({ ...CONTEXT, chatwootBaseUrl: `https://${PRODUCTION_REF}.supabase.co` }), /CHATWOOT_BASE_URL apunta a producción/);
    assert.doesNotThrow(withContext(CONTEXT));

    // Los secretos internos: 32 bytes aleatorios, distintos cada vez.
    assert.match(generateSecret(), /^[A-Za-z0-9_-]{43}$/);
    assert.notEqual(generateSecret(), generateSecret());
});

test("lo que producción define y pruebas no, se informa solo por nombre", () => {
    const report = productionOnlySecretNames(new Set(["HEALTHCHECKS_PING_URL", "OPENAI_API_KEY", "SUPABASE_URL", "VARIABLE_VIEJA"]));
    assert.deepEqual(report.map((item) => [item.name, item.source]), [["HEALTHCHECKS_PING_URL", "off"], ["VARIABLE_VIEJA", "unknown"]]);
});

// ── 2. Auth ──────────────────────────────────────────────────────────────────────────────────────────

test("el secreto del gancho tiene el formato que verifica auth-email-hook", async () => {
    const secret = generateHookSecret();
    assert.match(secret, /^v1,whsec_[A-Za-z0-9+/]{43}=$/);
    const webhooks = createJiti(import.meta.url)("../../supabase/functions/_shared/standard-webhooks.ts");
    assert.equal(webhooks.parseWebhookSecret(secret).length, 32);

    const body = JSON.stringify({ user: { email: "alguien@example.com" } });
    const id = "msg_prueba";
    const timestamp = String(Math.floor(Date.now() / 1000));
    const key = Buffer.from(secret.slice("v1,whsec_".length), "base64");
    const signature = `v1,${createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64")}`;
    await webhooks.verifyStandardWebhook(body, { id, timestamp, signature }, secret);
    await assert.rejects(webhooks.verifyStandardWebhook(body, { id, timestamp, signature }, generateHookSecret()));
});

test("Auth: de producción solo lo que no es secreto; lo propio de pruebas apunta a pruebas", () => {
    const productionAuth = {
        ...Object.fromEntries(AUTH_COPIED_KEYS.map((key) => [key, `valor-${key}`])),
        site_url: "https://simplialeads.com",
        uri_allow_list: "https://simplialeads.com/**",
        smtp_host: "smtp.example.com",
        smtp_pass: "NUNCA",
        external_google_enabled: true,
        external_google_secret: "NUNCA",
        security_captcha_enabled: true,
        security_captcha_secret: "NUNCA",
        hook_custom_access_token_enabled: true,
        hook_custom_access_token_secrets: "NUNCA",
        hook_send_email_enabled: true,
        hook_send_email_secrets: "v1,whsec_NUNCA",
        hook_send_email_uri: `https://${PRODUCTION_REF}.supabase.co/functions/v1/auth-email-hook`,
        mailer_templates_invite_content: "<p>la de producción</p>",
    };
    const mailerPatch = { mailer_subjects_invite: "Invitación", mailer_templates_invite_content: "<p>la del repo</p>" };
    const patch = buildAuthPatch({
        productionAuth,
        appBaseUrl: STAGING_APP_URL,
        supabaseUrl: STAGING_SUPABASE_URL,
        hookSecret: "v1,whsec_NUEVO",
        mailerPatch,
    });
    const allowed = new Set([
        ...AUTH_COPIED_KEYS,
        ...Object.keys(mailerPatch),
        "site_url",
        "uri_allow_list",
        "hook_send_email_enabled",
        "hook_send_email_uri",
        "hook_send_email_secrets",
    ]);
    for (const key of Object.keys(patch)) assert.ok(allowed.has(key), `${key} no debería copiarse`);
    assert.ok(!JSON.stringify(patch).includes("NUNCA"));
    assert.ok(!PRODUCTION_PATTERN.test(JSON.stringify(patch)), "nada del cambio apunta a producción");
    assert.equal(patch.site_url, STAGING_APP_URL);
    assert.equal(patch.uri_allow_list, `${STAGING_APP_URL}/**`);
    assert.equal(patch.hook_send_email_uri, `${STAGING_SUPABASE_URL}/functions/v1/auth-email-hook`);
    assert.equal(patch.hook_send_email_secrets, "v1,whsec_NUEVO");
    assert.equal(patch.mailer_templates_invite_content, "<p>la del repo</p>");
    assert.equal(patch.password_min_length, "valor-password_min_length");
    assert.ok(!("hook_send_email_secrets" in buildAuthPatch({ productionAuth, appBaseUrl: STAGING_APP_URL, supabaseUrl: STAGING_SUPABASE_URL })));

    for (const key of AUTH_COPIED_KEYS) {
        assert.doesNotMatch(key, /secret|pass(word)?$|_key$|client_id|private|^hook_|^smtp_(?!max_frequency$)|captcha|^saml|site_url|uri_allow_list/);
    }
    assert.deepEqual(authNotCopied(productionAuth), [
        "external_google_enabled",
        "hook_custom_access_token_enabled",
        "security_captcha_enabled",
        "smtp_host",
    ]);
    assert.equal(describeAuthValue("hook_send_email_secrets", "v1,whsec_x"), "(secreto nuevo)");
    assert.equal(describeAuthValue("mailer_templates_invite_content", "<p>"), "(plantilla del repo)");
    assert.equal(describeAuthValue("external_github_secret", "x"), "(oculto)");
    assert.equal(describeAuthValue("password_min_length", 12), "12");
    assert.deepEqual(authChanges({ a: 1, b: "x", c: null }, { a: 1, b: "y" }), ["b"]);
});

test("el gancho de correo se rehace solo si falta algo, o si se pide", () => {
    const ready = { hook_send_email_enabled: true, hook_send_email_uri: authHookUri(STAGING_SUPABASE_URL) };
    const withSecret = new Set([AUTH_HOOK_SECRET_NAME]);
    const needs = (stagingNames, stagingAuth) => hookNeedsSetup({ stagingNames, stagingAuth, supabaseUrl: STAGING_SUPABASE_URL });
    assert.equal(needs(withSecret, ready), false);
    assert.equal(needs(new Set(), ready), true, "la función no tiene su secreto");
    assert.equal(needs(withSecret, { ...ready, hook_send_email_enabled: false }), true, "Auth no lo usa");
    assert.equal(needs(withSecret, { ...ready, hook_send_email_uri: authHookUri(`https://${PRODUCTION_REF}.supabase.co`) }), true);
    assert.equal(needs(withSecret, null), true);

    const plan = (rotate) => hookSecretPlan({
        stagingNames: withSecret,
        stagingAuth: ready,
        supabaseUrl: STAGING_SUPABASE_URL,
        rotate,
        generateHook: () => "v1,whsec_ROTADO",
    });
    assert.deepEqual(plan(false), { needed: false, secret: null });
    assert.deepEqual(plan(true), { needed: true, secret: "v1,whsec_ROTADO" });
});

// ── 3. Funciones ─────────────────────────────────────────────────────────────────────────────────────

test("verify_jwt: a mano, si no producción, si no pruebas; sin ninguno es un problema", () => {
    const plan = functionDeployPlan({
        localSlugs: ["a", "b", "c", "d", "e"],
        productionFunctions: [
            { slug: "a", verify_jwt: true },
            { slug: "b", verify_jwt: false },
            { slug: "c", verify_jwt: false },
            { slug: "vieja", verify_jwt: true },
        ],
        stagingFunctions: [{ slug: "b", verify_jwt: true }, { slug: "d", verify_jwt: false }],
        overrides: { c: true },
    });
    assert.deepEqual(plan.deploys, [
        { slug: "a", verifyJwt: true, from: "producción" },
        { slug: "b", verifyJwt: false, from: "producción" },
        { slug: "c", verifyJwt: true, from: "a mano" },
        { slug: "d", verifyJwt: false, from: "pruebas" },
    ]);
    assert.equal(plan.problems.length, 1);
    assert.match(plan.problems[0], /^e: ni producción ni pruebas/);
    assert.deepEqual(plan.productionOnly, ["vieja"]);
    // Con --funciones=a, b y c siguen en el repo: no se listan como «viven en producción y no en el repo».
    assert.deepEqual(
        functionDeployPlan({
            localSlugs: ["a"],
            repoSlugs: ["a", "b", "c"],
            productionFunctions: [{ slug: "a", verify_jwt: true }, { slug: "b", verify_jwt: false }, { slug: "vieja", verify_jwt: true }],
        }).productionOnly,
        ["vieja"],
    );
    assert.match(
        functionDeployPlan({ localSlugs: ["a"], productionFunctions: [{ slug: "a", verify_jwt: true }], overrides: { z: false } }).problems[0],
        /z: no es una función del repo/,
    );
    // Las que llaman los cron van sin verify_jwt aunque producción aún lo tenga encendido (Fase 4); a mano manda.
    const callers = functionDeployPlan({
        localSlugs: ["a", "b", "c"],
        productionFunctions: [{ slug: "a", verify_jwt: true }, { slug: "b", verify_jwt: true }, { slug: "c", verify_jwt: true }],
        overrides: { b: true },
        serviceCallers: ["a", "b"],
    });
    assert.deepEqual(callers.deploys, [
        { slug: "a", verifyJwt: false, from: "cron con llave nueva" },
        { slug: "b", verifyJwt: true, from: "a mano" },
        { slug: "c", verifyJwt: true, from: "producción" },
    ]);
    assert.deepEqual(parseJwtOverrides(["--verificar-jwt=a,b", "--sin-verificar-jwt=c"]), { a: true, b: true, c: false });
    assert.throws(() => parseJwtOverrides(["--verificar-jwt=a", "--sin-verificar-jwt=a"]), /a la vez: a/);
});

test("despliegue: dos tandas, siempre contra el ref de pruebas escrito explícito", () => {
    const deploys = [
        { slug: "a", verifyJwt: true },
        { slug: "b", verifyJwt: false },
        { slug: "c", verifyJwt: true },
    ];
    const batches = deployBatches(deploys);
    assert.deepEqual(batches, [{ verifyJwt: true, slugs: ["a", "c"] }, { verifyJwt: false, slugs: ["b"] }]);
    const verified = deployArgs(batches[0], STAGING_REF);
    const unverified = deployArgs(batches[1], STAGING_REF);
    assert.deepEqual(verified.slice(0, 5), ["supabase", "functions", "deploy", "a", "c"]);
    for (const args of [verified, unverified]) {
        assert.ok(args.includes(`--remote=${STAGING_REF}`));
        assert.ok(args.includes("--use-api") && args.includes("--yes"));
        assert.ok(!args.includes("--project-ref"), "--project-ref está deprecado en el CLI 3.x");
    }
    assert.ok(!verified.includes("--no-verify-jwt"));
    assert.ok(unverified.includes("--no-verify-jwt"));
    assert.throws(() => deployArgs({ slugs: ["a"], verifyJwt: true }, "NO-VALE"), /Ref de pruebas inválido/);
    assert.throws(() => deployArgs({ slugs: ["a;rm -rf"], verifyJwt: true }, STAGING_REF), /Nombres de función inválidos/);
    assert.throws(() => deployArgs({ slugs: [], verifyJwt: true }, STAGING_REF), /Nombres de función inválidos/);
    assert.deepEqual(
        deployMismatches(deploys, [{ slug: "a", verify_jwt: true }, { slug: "b", verify_jwt: true }]),
        ["b: se pidió verify_jwt=false y quedó true", "c: se pidió verify_jwt=true y quedó sin desplegar"],
    );
});

test("las funciones del repo son las carpetas con index.ts, sin _shared; los pasos van en orden fijo", () => {
    const slugs = localFunctionSlugs();
    assert.ok(slugs.length >= 30);
    assert.ok(slugs.includes("auth-email-hook"));
    assert.ok(!slugs.some((slug) => slug.startsWith("_")));
    assert.deepEqual(parseSteps([]), [...STEPS]);
    assert.deepEqual(parseSteps(["vault", "secretos"]), ["secretos", "vault"], "siempre en el orden fijo");
    assert.throws(() => parseSteps(["todo"]), /Pasos desconocidos: todo/);
});

// ── 4. Management API: a producción solo GET ─────────────────────────────────────────────────────────

test("Management API: a producción solo GET; toda escritura al ref de pruebas", async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
        calls.push({ url, method: init.method, authorization: init.headers.Authorization, body: init.body });
        const body = url.endsWith("/secrets")
            ? [{ name: "OPENAI_API_KEY", value: "resumen-que-nunca-sale" }]
            : url.endsWith("/functions") ? [{ slug: "x", verify_jwt: true }]
                : url.endsWith("/postgrest") ? { db_schema: "public,cw", max_rows: 1000, jwt_secret: "JWT-QUE-NUNCA-SALE" }
                    : url.endsWith("/database/migrations") ? [{ version: "20261216100000", name: "x", statements: ["SQL-QUE-NUNCA-SALE"] }]
                        : url.endsWith("/database/backups")
                            ? { pitr_enabled: false, backups: [{ inserted_at: "2026-12-27T05:11:00Z", status: "COMPLETED", id: 7 }] }
                            : {};
        return new Response(JSON.stringify(body), { status: 200 });
    };
    const client = createManagementClient({ token: "sbp_falso", stagingRef: STAGING_REF, productionRef: PRODUCTION_REF, fetchImpl });
    assert.deepEqual(Object.keys(client.production).sort(), ["auth", "backups", "functions", "migrations", "postgrest", "secretNames"], "producción no sabe escribir");
    await client.production.functions();
    await client.production.auth();
    // scripts/publicar.mjs: las versiones aplicadas y los respaldos, solo con los campos que usa.
    assert.deepEqual(await client.production.migrations(), ["20261216100000"]);
    assert.deepEqual(await client.production.backups(), { pitrEnabled: false, backups: [{ insertedAt: "2026-12-27T05:11:00Z", status: "COMPLETED" }] });
    assert.deepEqual([...await client.production.secretNames()], ["OPENAI_API_KEY"]);
    // /postgrest trae jwt_secret: el cliente devuelve solo la lista blanca, también al escribir.
    assert.deepEqual(await client.production.postgrest(), { db_schema: "public,cw", max_rows: 1000 });
    await client.staging.setSecrets([{ name: "X", value: "v", source: "local" }]);
    await client.staging.patchAuth({ site_url: STAGING_APP_URL });
    assert.equal(await client.staging.patchPostgrest({ db_schema: "public,cw" }), undefined);
    const postgrestWrite = calls.find((call) => call.method === "PATCH" && call.url.endsWith("/postgrest"));
    assert.ok(postgrestWrite.url.includes(`/projects/${STAGING_REF}/`));
    assert.deepEqual(JSON.parse(postgrestWrite.body), { db_schema: "public,cw" });

    for (const call of calls) {
        assert.equal(call.authorization, "Bearer sbp_falso");
        if (call.method !== "GET") assert.ok(call.url.includes(`/projects/${STAGING_REF}/`), `${call.method} ${call.url}`);
    }
    assert.ok(calls.some((call) => call.url.includes(PRODUCTION_REF)));
    assert.ok(calls.filter((call) => call.url.includes(PRODUCTION_REF)).every((call) => call.method === "GET"));
    assert.deepEqual(JSON.parse(calls.find((call) => call.method === "POST").body), [{ name: "X", value: "v" }]);

    assert.throws(() => createManagementClient({ token: "t", stagingRef: PRODUCTION_REF, productionRef: PRODUCTION_REF }), /producción/);
    assert.throws(() => createManagementClient({ token: "", stagingRef: STAGING_REF, productionRef: PRODUCTION_REF }), /Falta el token/);
    const failing = createManagementClient({
        token: "t",
        stagingRef: STAGING_REF,
        productionRef: PRODUCTION_REF,
        fetchImpl: async () => new Response("sin permiso", { status: 403 }),
    });
    await assert.rejects(failing.production.auth(), /GET \/config\/auth en producción: HTTP 403 sin permiso/);
});

// ── 5. Vault ─────────────────────────────────────────────────────────────────────────────────────────

const migrationSources = () => readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .map((name) => readFileSync(join(MIGRATIONS_DIR, name), "utf8"));

test("Vault: cada nombre que leen las migraciones o las funciones está cubierto o descartado con su motivo", () => {
    const read = new Set([...vaultNamesInMigrations(migrationSources()), ...vaultNamesInFunctions(functionSources())]);
    assert.ok(read.has("chatwoot_sync_jwt") && read.has("partner_network_supabase_url"), "se leyeron las dos fuentes");
    const covered = new Set([...STAGING_VAULT_SECRETS.map((secret) => secret.name), ...Object.keys(VAULT_NOT_LOADED)]);
    assert.deepEqual([...read].filter((name) => !covered.has(name)).sort(), [], "nombre de Vault nuevo: cárgalo en pruebas o di por qué no");
    assert.deepEqual([...covered].filter((name) => !read.has(name)).sort(), [], "ya nadie lee estos nombres");
});

test("Vault: el SQL del dueño trae solo lo que falta o no sirve, con la URL de pruebas y lo secreto por pegar", () => {
    const sql = vaultSql({ supabaseRef: STAGING_REF, supabaseUrl: STAGING_SUPABASE_URL });
    assert.match(sql, /v_value text := 'https:\/\/stagingfakeref000000\.supabase\.co';[\s\S]*?'chatwoot_sync_project_url'/);
    // Los cron de pruebas entran con la llave secreta nueva; las antiguas (JWT) no existen allá.
    assert.match(sql, /v_value text := '<PEGA AQUÍ la llave secreta \(sb_secret_…\)[^']*>';[\s\S]*?'cron_service_key'/);
    assert.match(sql, /if left\(v_value, 10\) <> 'sb_secret_' then\s+raise exception/, "lo pegado se comprueba antes de guardar");
    assert.doesNotMatch(sql, /'chatwoot_sync_jwt'|'provider_status_cron_jwt'/);
    assert.ok(!sql.includes(PRODUCTION_REF));
    // El job del monitor de proveedores se agenda después de cargar la llave, y solo entonces.
    assert.ok(sql.trimEnd().endsWith("select public.schedule_provider_status_cron();"));
    const onlyUrlPending = vaultSql({ supabaseRef: STAGING_REF, supabaseUrl: STAGING_SUPABASE_URL, usableNames: new Set(["cron_service_key"]) });
    assert.match(onlyUrlPending, /'chatwoot_sync_project_url'/);
    assert.doesNotMatch(onlyUrlPending, /schedule_provider_status_cron|'cron_service_key'/);
    assert.equal(vaultSql({
        supabaseRef: STAGING_REF,
        supabaseUrl: STAGING_SUPABASE_URL,
        usableNames: new Set(STAGING_VAULT_SECRETS.map((secret) => secret.name)),
    }), null);
});

// La Vault de Supabase, reducida a lo que usa el SQL del dueño: las mismas firmas de create/update_secret.
const VAULT_STUB = `
create schema vault;
create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text, description text);
create view vault.decrypted_secrets as select id, name, secret as decrypted_secret, description from vault.secrets;
create function vault.create_secret(new_secret text, new_name text default null, new_description text default '')
    returns uuid language sql as $$ insert into vault.secrets (name, secret, description) values (new_name, new_secret, new_description) returning id $$;
create function vault.update_secret(secret_id uuid, new_secret text default null)
    returns void language sql as $$ update vault.secrets set secret = coalesce(new_secret, secret) where id = secret_id $$;`;

test("Vault: el SQL del dueño no guarda el texto de ejemplo y reemplaza un valor mal pegado (incidente del 2026-12-11)", async () => {
    const db = new PGlite();
    try {
        await db.exec(`${VAULT_STUB}
            create function public.schedule_provider_status_cron() returns bigint language sql as $$ select 34::bigint $$;`);
        const status = async () => Object.fromEntries((await db.query(vaultStatusSql({ supabaseUrl: STAGING_SUPABASE_URL }))).rows
            .map((row) => [row.name, row.usable]));
        const stored = async (name) => (await db.query(`select secret from vault.secrets where name = '${name}'`)).rows[0]?.secret;
        const pasted = (sql, key) => sql.replace(/<PEGA AQUÍ[^>]*>/, key);

        // 1. Tal cual se imprime, con el texto de ejemplo: falla y no guarda la llave.
        const first = vaultSql({ supabaseRef: STAGING_REF, supabaseUrl: STAGING_SUPABASE_URL });
        await assert.rejects(db.exec(first), /cron_service_key: pega la llave que empieza con sb_secret_/);
        assert.equal(await stored("cron_service_key"), undefined);

        // 2. Lo que pasó en pruebas: el texto de ejemplo quedó guardado. La consulta lo ve y el SQL lo reemplaza.
        await db.exec(`select vault.create_secret('${STAGING_SUPABASE_URL}', 'chatwoot_sync_project_url', 'x');
            select vault.create_secret('<PEGA AQUÍ la llave secreta (sb_secret_…) del proyecto de PRUEBAS>', 'cron_service_key', 'x');`);
        assert.deepEqual(await status(), { chatwoot_sync_project_url: true, cron_service_key: false });
        const usableNames = new Set(Object.entries(await status()).filter(([, usable]) => usable).map(([name]) => name));
        const repair = vaultSql({ supabaseRef: STAGING_REF, supabaseUrl: STAGING_SUPABASE_URL, usableNames });
        assert.doesNotMatch(repair, /'chatwoot_sync_project_url'/, "lo que ya sirve no se vuelve a pedir");
        await db.exec(pasted(repair, "sb_secret_FALSA_DE_PRUEBA"));
        assert.equal(await stored("cron_service_key"), "sb_secret_FALSA_DE_PRUEBA");
        assert.equal((await db.query("select count(*)::int as n from vault.secrets where name = 'cron_service_key'")).rows[0].n, 1);
        assert.deepEqual(await status(), { chatwoot_sync_project_url: true, cron_service_key: true });

        // 3. Todo sirve: no hay nada que correr.
        assert.equal(vaultSql({ supabaseRef: STAGING_REF, supabaseUrl: STAGING_SUPABASE_URL, usableNames: new Set(["chatwoot_sync_project_url", "cron_service_key"]) }), null);

        // 4. Una URL de otro proyecto tampoco sirve: se reemplaza por la de pruebas.
        await db.exec("update vault.secrets set secret = 'https://otro.supabase.co' where name = 'chatwoot_sync_project_url'");
        assert.equal((await status()).chatwoot_sync_project_url, false);
        await db.exec(vaultSql({ supabaseRef: STAGING_REF, supabaseUrl: STAGING_SUPABASE_URL, usableNames: new Set(["cron_service_key"]) }));
        assert.equal(await stored("chatwoot_sync_project_url"), STAGING_SUPABASE_URL);
    } finally {
        await db.close();
    }
});

// ── 6. Datos propios de pruebas, en PGlite ───────────────────────────────────────────────────────────

const migration = (file) => readFileSync(join(MIGRATIONS_DIR, file), "utf8");
/** El `create table` de `table` tal como lo escribe su migración. */
const createTableFrom = (file, table) => {
    const text = migration(file);
    const start = text.indexOf(`create table if not exists ${table} (`);
    assert.ok(start >= 0, `${file} crea ${table}`);
    return text.slice(start, text.indexOf("\n);", start) + 3);
};
const between = (file, from, to) => {
    const text = migration(file);
    const start = text.indexOf(from);
    const end = text.indexOf(to, start);
    assert.ok(start >= 0 && end > start, `${file}: «${from}» … «${to}»`);
    return text.slice(start, end);
};

const CRON_STUB = `
create schema cron;
create table cron.job (jobid bigserial primary key, jobname text not null, active boolean not null default true);
-- La misma firma que pg_cron.
create function cron.alter_job(job_id bigint, schedule text default null, command text default null,
    database text default null, username text default null, active boolean default null)
returns void language sql as $$
    update cron.job set active = coalesce(alter_job.active, cron.job.active) where jobid = alter_job.job_id
$$;
insert into cron.job (jobname) values
    ('partner-rewards-second-period-scan'), ('partner-rewards-third-period-scan'), ('reconcile-chatwoot-inventory');`;

const SEED = `
insert into public.billing_settings (key, value, is_public) values
    ('billing_collection_features', '{"dry_run": false, "notifications_enabled": true}', false),
    ('log_retention', '{"database_limit_mb": 500, "windows": {"n8n_error_logs": 30}}', false),
    ('invoice_seller', '{"legal_name": "EMISOR REAL S.A.S.", "tax_id": "1790000000001"}', false),
    ('payment_bank_account_public', '{"bank": "Banco Real", "account_number": "123"}', true);
insert into public.payment_bank_accounts (bank_name, account_type, account_number, holder_name)
    values ('Banco Real', 'Corriente', '123', 'EMPRESA REAL');
insert into public.n8n_alert_recipients (channel, destination) values ('email', 'dueno@example.com'), ('whatsapp', '+593900000000');
insert into public.provider_status_sources default values;
insert into public.provider_status_notification_recipients (source_id, email) select id, 'dueno@example.com' from public.provider_status_sources;`;

/** Las tablas que toca STAGING_DATA_SQL, como las crean las migraciones, con datos como los de producción. */
const dataSchema = ({ withCron }) => [
    "create schema auth; create table auth.users (id uuid primary key);",
    createTableFrom("20260706122000_subscription_billing_model.sql", "public.billing_settings"),
    between("20261209160000_app_environment.sql", "alter table public.billing_settings drop constraint", "revoke all on function public.app_environment()"),
    createTableFrom("20260710120000_payments_onboarding_gate.sql", "public.payment_bank_accounts"),
    "alter table public.payment_bank_accounts add column if not exists phone text;",
    createTableFrom("20260806030000_n8n_alert_recipients.sql", "public.n8n_alert_recipients"),
    "create table public.provider_status_sources (id uuid primary key default gen_random_uuid());",
    createTableFrom("20260729120000_provider_status_monitoring.sql", "public.provider_status_notification_recipients"),
    VAULT_STUB,
    withCron ? CRON_STUB : "",
    SEED,
].join("\n");

test("datos de pruebas: dos veces dan lo mismo, con y sin pg_cron, sobre las tablas de las migraciones", async () => {
    for (const withCron of [true, false]) {
        const db = new PGlite();
        try {
            await db.exec(dataSchema({ withCron }));
            await db.exec(STAGING_DATA_SQL);
            const first = (await db.query(STAGING_DATA_CHECK_SQL)).rows[0];
            await db.exec(STAGING_DATA_SQL);
            const second = (await db.query(STAGING_DATA_CHECK_SQL)).rows[0];
            assert.deepEqual(second, first, "idempotente");

            assert.equal(first.environment, "staging");
            assert.equal(first.collection_dry_run, "true");
            assert.equal(first.invoice_seller, FICTITIOUS_BANK.holder);
            assert.equal(Number(first.active_bank_accounts), 1);
            assert.equal(Number(first.enabled_alert_recipients), 0);
            assert.equal(Number(first.active_provider_recipients), 0);

            const active = (await db.query("select bank_name, account_number from public.payment_bank_accounts where is_active")).rows;
            assert.deepEqual(active, [{ bank_name: FICTITIOUS_BANK.bank, account_number: FICTITIOUS_BANK.accountNumber }]);
            const value = async (key) => (await db.query("select value from public.billing_settings where key = $1", [key])).rows[0].value;
            const bank = await value("payment_bank_account_public");
            assert.equal(bank.bank, FICTITIOUS_BANK.bank);
            assert.equal(bank.account_holder, FICTITIOUS_BANK.holder, "lo que leen los correos de cobro y la pantalla");
            assert.equal(bank.tax_id, "9999999999999");
            assert.equal((await value("billing_collection_features")).notifications_enabled, true, "se conserva lo demás");
            assert.deepEqual(
                await value("log_retention"),
                { database_limit_mb: 500, windows: { n8n_error_logs: 30 } },
                "el límite de Pro lo pone su migración en los dos proyectos, no esta herramienta",
            );

            if (withCron) {
                const jobs = (await db.query("select jobname, active from cron.job order by jobname")).rows;
                assert.deepEqual(jobs, [
                    { jobname: "partner-rewards-second-period-scan", active: false },
                    { jobname: "partner-rewards-third-period-scan", active: false },
                    { jobname: "reconcile-chatwoot-inventory", active: true },
                ]);
            }
            // La restricción de la migración: un valor mal escrito no puede cambiar de entorno.
            await assert.rejects(db.exec(`update public.billing_settings set value = '"stagin"' where key = 'environment'`));
        } finally {
            await db.close();
        }
    }
});

test("límite de capacidad de Pro: la migración lo sube a 8 GB, nunca lo baja, y repetirla no cambia nada", async () => {
    const proLimit = migration("20261210120000_log_retention_pro_disk_limit.sql");
    const db = new PGlite();
    try {
        await db.exec(createTableFrom("20260706122000_subscription_billing_model.sql", "public.billing_settings"));
        const limit = async () =>
            (await db.query("select value from public.billing_settings where key = 'log_retention'")).rows[0]?.value;
        const seed = async (value) => {
            await db.exec("delete from public.billing_settings where key = 'log_retention'");
            await db.query(
                "insert into public.billing_settings (key, value, is_public) values ('log_retention', $1::jsonb, false)",
                [JSON.stringify(value)],
            );
        };

        // Base vacía: sin la fila, no hace nada (y no falla).
        await db.exec(proLimit);
        assert.equal(await limit(), undefined);

        // El valor sembrado del plan gratuito sube, lo demás se conserva, y dos veces da lo mismo.
        await seed({ database_limit_mb: 500, capacity_warning_pct: 70 });
        await db.exec(proLimit);
        await db.exec(proLimit);
        assert.deepEqual(await limit(), { database_limit_mb: 8192, capacity_warning_pct: 70 });

        // Sin la clave también, porque database_capacity_status() la lee como 500.
        await seed({ enabled: true });
        await db.exec(proLimit);
        assert.deepEqual(await limit(), { enabled: true, database_limit_mb: 8192 });

        // Un valor fijado más alto a mano se respeta.
        await seed({ database_limit_mb: 16384 });
        await db.exec(proLimit);
        assert.deepEqual(await limit(), { database_limit_mb: 16384 });
    } finally {
        await db.close();
    }
});

// ── 7. La herramienta entera, con dobles ─────────────────────────────────────────────────────────────

const fakeStagingEnvironment = (local) => Object.freeze({
    name: "pruebas",
    label: "pruebas",
    isProduction: false,
    appBaseUrl: STAGING_APP_URL,
    n8nBaseUrl: CONTEXT.n8nBaseUrl,
    supabaseUrl: STAGING_SUPABASE_URL,
    supabaseRef: STAGING_REF,
    requireSupabaseUrl: () => STAGING_SUPABASE_URL,
    stagingLocalValue: (key) => local[key] ?? "",
    managementToken: () => "sbp_falso",
    describe: () => "pruebas (doble de prueba)",
});

/** PGlite con la forma de node-postgres que usa la herramienta (query de varias sentencias). */
const pgliteClient = (db) => ({
    query: async (sql) => {
        const results = await db.exec(sql);
        return results[results.length - 1] ?? { rows: [] };
    },
    end: async () => {},
});

const PRODUCTION_API = Object.freeze({
    db_schema: "public,cw,bre,graphql_public",
    db_extra_search_path: "public, extensions",
    max_rows: 1000,
    jwt_secret: "JWT-SECRETO-DE-PRODUCCION",
});

const runTool = async ({
    local = REQUIRED_LOCAL,
    apply = false,
    argv = ["--sin-verificar-jwt=funcion-nueva"],
    authLagReads = 0,
    authNeverApplies = false,
} = {}) => {
    const db = new PGlite();
    await db.exec(dataSchema({ withCron: true }));
    const events = [];
    const secretWrites = [];
    const authWrites = [];
    const apiWrites = [];
    const deploys = [];
    const sleeps = [];
    let stagingFunctions = [{ slug: "chatwoot-sync", verify_jwt: true }];
    let stagingAuth = { site_url: "http://localhost:3000", hook_send_email_enabled: false };
    // Auth real: acepta el PATCH y lo aplica unas lecturas después.
    let pendingAuth = null;
    let lagLeft = 0;
    let stagingApi = { db_schema: "public,graphql_public", db_extra_search_path: "public,extensions", max_rows: 1000, jwt_secret: "JWT-SECRETO-DE-PRUEBAS" };
    const stagingSecretNames = new Set(["BRE_WORKER_SECRET"]);
    const management = {
        production: {
            functions: async () => [
                { slug: "auth-email-hook", verify_jwt: false },
                { slug: "chatwoot-proxy", verify_jwt: true },
                { slug: "chatwoot-sync", verify_jwt: true },
                { slug: "cleanup-expired-trials", verify_jwt: false },
            ],
            auth: async () => ({ password_min_length: 12, mfa_totp_enroll_enabled: true, smtp_pass: "NUNCA-SE-COPIA", external_google_enabled: true }),
            secretNames: async () => new Set(["HEALTHCHECKS_PING_URL", "SUPABASE_URL", "OPENAI_API_KEY"]),
            // Sin filtrar, a propósito: la herramienta tampoco debe imprimir jwt_secret si el cliente fallara.
            postgrest: async () => ({ ...PRODUCTION_API }),
        },
        staging: {
            functions: async () => stagingFunctions,
            auth: async () => {
                if (pendingAuth && !authNeverApplies) {
                    if (lagLeft > 0) lagLeft -= 1;
                    else {
                        stagingAuth = { ...stagingAuth, ...pendingAuth };
                        pendingAuth = null;
                    }
                }
                return stagingAuth;
            },
            postgrest: async () => ({ ...stagingApi }),
            patchPostgrest: async (patch) => {
                events.push("api");
                apiWrites.push(patch);
                stagingApi = { ...stagingApi, ...patch };
            },
            secretNames: async () => new Set(stagingSecretNames),
            setSecrets: async (list) => {
                events.push("secretos");
                secretWrites.push(list);
                for (const secret of list) stagingSecretNames.add(secret.name);
            },
            patchAuth: async (patch) => {
                events.push("auth");
                authWrites.push(patch);
                const { hook_send_email_secrets: _secret, ...visible } = patch;
                pendingAuth = visible;
                lagLeft = authLagReads;
            },
        },
    };
    const runDeploy = (args) => {
        events.push("funciones");
        deploys.push(args);
        const verify = !args.includes("--no-verify-jwt");
        const slugs = args.slice(3).filter((arg) => !arg.startsWith("--"));
        stagingFunctions = [...stagingFunctions.filter((fn) => !slugs.includes(fn.slug)), ...slugs.map((slug) => ({ slug, verify_jwt: verify }))];
        return 0;
    };
    const lines = [];
    try {
        const code = await main(["--env=pruebas", ...(apply ? ["--apply"] : []), ...argv], {
            log: (message) => lines.push(message),
            resolveEnvironment: () => fakeStagingEnvironment(local),
            productionEnvironment: { supabaseRef: PRODUCTION_REF },
            management,
            runDeploy,
            connectDatabase: async () => pgliteClient(db),
            localSlugs: ["auth-email-hook", "chatwoot-proxy", "chatwoot-sync", "cleanup-expired-trials", "funcion-nueva"],
            chatwootBaseUrl: CONTEXT.chatwootBaseUrl,
            productionPattern: PRODUCTION_PATTERN,
            sleep: async (ms) => {
                sleeps.push(ms);
            },
        });
        const state = (await db.query(STAGING_DATA_CHECK_SQL)).rows[0];
        return { code, output: lines.join("\n"), events, secretWrites, authWrites, apiWrites, deploys, sleeps, state };
    } finally {
        await db.close();
    }
};

const assertNoSecretPrinted = (output, values) => {
    for (const value of values) assert.ok(!output.includes(value), "un secreto apareció en la salida");
};

test("ensayo: lee y explica, pero no escribe nada (ni secretos, ni funciones, ni Auth, ni datos)", async () => {
    const run = await runTool();
    assert.equal(run.code, 0, run.output);
    assert.deepEqual(run.events, []);
    assert.equal(run.state.environment, "production", "los datos se ensayaron y se deshicieron");
    assert.match(run.output, /\[ENSAYO\]/);
    assert.match(run.output, /funcion-nueva — verify_jwt=false \(de a mano\)/);
    assert.match(run.output, /auth-email-hook — verify_jwt=false \(de producción\)/);
    assert.match(run.output, /chatwoot-sync — verify_jwt=false \(de cron con llave nueva\)/);
    assert.match(run.output, /chatwoot-proxy — verify_jwt=true \(de producción\)/);
    assert.match(run.output, /HEALTHCHECKS_PING_URL — healthchecks\.io vigila solo producción/);
    assert.doesNotMatch(run.output, /^\s+(SUPABASE_URL|OPENAI_API_KEY) — .*(código|apagado|no la leen)/m);
    assert.match(run.output, /no copiado .*external_google_enabled/);
    assert.match(run.output, /\[api\] 1 ajustes cambian \(como en producción\):\n  db_schema = "public,cw,bre,graphql_public"/);
    assert.doesNotMatch(run.output, /db_extra_search_path =/, "\"public, extensions\" y \"public,extensions\" son lo mismo");
    assert.match(run.output, /environment: production → staging/);
    assert.match(run.output, /v_value text := 'https:\/\/stagingfakeref000000\.supabase\.co';[\s\S]*?'chatwoot_sync_project_url'/);
    assert.doesNotMatch(run.output, /<!doctype/i, "las plantillas no se imprimen");
    assertNoSecretPrinted(run.output, [...Object.values(REQUIRED_LOCAL).filter((value) => value.includes("SECRETO")), "NUNCA-SE-COPIA", "JWT-SECRETO"]);
});

test("--apply: secretos → funciones → gancho y Auth → datos, todo en pruebas, sin imprimir un secreto", async () => {
    const run = await runTool({ apply: true });
    assert.equal(run.code, 0, run.output);
    assert.deepEqual(run.events, ["secretos", "funciones", "funciones", "secretos", "auth", "api"]);
    assert.deepEqual(run.apiWrites, [{ db_schema: "public,cw,bre,graphql_public" }], "solo lo que difiere, nunca jwt_secret");

    const [functionSecrets, hookSecrets] = run.secretWrites;
    const names = functionSecrets.map((secret) => secret.name);
    assert.ok(names.includes("APP_ENV") && names.includes("OPENAI_API_KEY") && names.includes("TRIAL_IDENTITY_PEPPER"));
    assert.ok(!names.some((name) => name.startsWith("SUPABASE_")));
    assert.ok(!names.includes("BRE_WORKER_SECRET"), "lo generado que ya existía no se reescribe");
    assert.ok(!names.includes(AUTH_HOOK_SECRET_NAME));

    assert.equal(hookSecrets.length, 1);
    assert.equal(hookSecrets[0].name, AUTH_HOOK_SECRET_NAME);
    assert.match(hookSecrets[0].value, /^v1,whsec_/);
    const [patch] = run.authWrites;
    assert.equal(patch.hook_send_email_secrets, hookSecrets[0].value, "el mismo secreto en la función y en Auth");
    assert.equal(patch.hook_send_email_uri, `${STAGING_SUPABASE_URL}/functions/v1/auth-email-hook`);
    assert.equal(patch.site_url, STAGING_APP_URL);
    assert.equal(patch.password_min_length, 12);
    assert.ok(!("smtp_pass" in patch));

    assert.equal(run.deploys.length, 2);
    for (const args of run.deploys) {
        assert.ok(args.includes(`--remote=${STAGING_REF}`));
        assert.ok(!args.join(" ").includes(PRODUCTION_REF));
    }
    assert.ok(run.deploys[1].includes("--no-verify-jwt") && run.deploys[1].includes("auth-email-hook"));
    assert.ok(run.deploys[1].includes("chatwoot-sync"), "la llama un cron: va sin verify_jwt");
    assert.ok(!run.deploys[0].includes("--no-verify-jwt") && run.deploys[0].includes("chatwoot-proxy"));

    assert.equal(run.state.environment, "staging");
    assert.equal(run.state.collection_dry_run, "true");
    assert.match(run.output, /\[funciones\] comprobado en pruebas: 5 de 5/);
    assert.match(run.output, /\[auth\] aplicado y comprobado/);
    assert.match(run.output, /\[api\] aplicado y comprobado/);
    const generated = functionSecrets.filter((secret) => secret.source === "generated").map((secret) => secret.value);
    assertNoSecretPrinted(run.output, [
        ...Object.values(REQUIRED_LOCAL).filter((value) => value.includes("SECRETO")),
        hookSecrets[0].value,
        ...generated,
        "JWT-SECRETO",
    ]);
});

test("Auth aplica el cambio segundos después: se relee antes de darlo por no aplicado (2026-12-11)", async () => {
    // El caso real: el PATCH respondió bien y la lectura inmediata devolvió lo de antes en los 33 ajustes.
    const lagging = await runTool({ apply: true, authLagReads: 3 });
    assert.equal(lagging.code, 0, lagging.output);
    assert.match(lagging.output, /\[auth\] aplicado y comprobado/);
    assert.equal(lagging.sleeps.length, 3, "esperó solo lo necesario");

    const never = await runTool({ apply: true, authNeverApplies: true });
    assert.equal(never.code, 1);
    assert.match(never.output, /Auth no quedó como se pidió en: .*site_url/);
    assert.equal(never.sleeps.length, 11, "doce lecturas como máximo, no un ciclo sin fin");

    const reads = [];
    const left = await waitForSettings({
        read: async () => reads.push(1),
        pending: () => (reads.length < 2 ? ["x"] : []),
        sleep: async () => {},
    });
    assert.deepEqual(left, []);
    assert.equal(reads.length, 2);
});

test("API de datos: los esquemas expuestos de producción, sin jwt_secret y sin cambios de formato", () => {
    assert.deepEqual([...POSTGREST_COPIED_KEYS], ["db_schema", "db_extra_search_path", "max_rows"]);
    assert.deepEqual(pickPostgrestSettings({ db_schema: "public", jwt_secret: "x", db_pool: 5 }), { db_schema: "public" });
    assert.deepEqual(pickPostgrestSettings(null), {});
    const productionApi = { db_schema: "public,cw,bre,graphql_public", db_extra_search_path: "public, extensions", max_rows: 1000, jwt_secret: "a" };
    // Un proyecto nuevo expone solo public y graphql_public: así estaba pruebas el 2026-12-11.
    const patch = postgrestPatch({ productionApi, stagingApi: { db_schema: "public,graphql_public", db_extra_search_path: "public,extensions", max_rows: 1000, jwt_secret: "b" } });
    assert.deepEqual(patch, { db_schema: "public,cw,bre,graphql_public" });
    assert.deepEqual(postgrestPending(patch, { db_schema: "public, cw, bre, graphql_public" }), []);
    assert.deepEqual(postgrestPending(patch, { db_schema: "public,graphql_public" }), ["db_schema"]);
    assert.deepEqual(postgrestPatch({ productionApi, stagingApi: productionApi }), {});
});

test("--apply con algo que falta: no escribe nada", async () => {
    const { OPENAI_API_KEY: _missing, ...withoutOpenAi } = REQUIRED_LOCAL;
    for (const options of [{ local: withoutOpenAi }, { argv: [] }]) {
        const run = await runTool({ ...options, apply: true });
        assert.equal(run.code, 1);
        assert.deepEqual(run.events, [], "ni un secreto, ni un despliegue, ni Auth");
        assert.equal(run.state.environment, "production", "ni los datos");
        assert.match(run.output, /No se escribió nada/);
    }
    assert.match((await runTool({ local: withoutOpenAi, apply: true })).output, /Falta OPENAI_API_KEY en \.env\.pruebas\.local/);
    assert.match((await runTool({ argv: [], apply: true })).output, /funcion-nueva: ni producción ni pruebas la tienen/);
});

test("la herramienta es solo para pruebas, y escribir exige --env", async () => {
    await assert.rejects(main(["--env=produccion"], { log: quiet }), /solo para pruebas/);
    await assert.rejects(main(["--apply"], { log: quiet }), (error) => error instanceof ScriptEnvironmentError && /indica --env/.test(error.message));
    await assert.rejects(
        main(["--env=produccion", "--apply"], { log: quiet }),
        (error) => error instanceof ScriptEnvironmentError && /--confirmar-produccion/.test(error.message),
    );
    assert.throws(
        () => assertStagingProject({ environment: { name: "pruebas", isProduction: false, supabaseRef: null }, productionRef: PRODUCTION_REF }),
        /Falta VITE_SUPABASE_URL/,
    );
    assert.throws(
        () => assertStagingProject({ environment: { name: "pruebas", isProduction: false, supabaseRef: PRODUCTION_REF }, productionRef: PRODUCTION_REF }),
        /es el de producción/,
    );
    assert.equal(
        assertStagingProject({ environment: { name: "pruebas", isProduction: false, supabaseRef: STAGING_REF }, productionRef: PRODUCTION_REF }),
        STAGING_REF,
    );
});
