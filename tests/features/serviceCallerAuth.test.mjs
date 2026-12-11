// Quién entra como «servicio» a una Edge Function (2026-12-09; Fase 4, 2026-12-11).
//
// Seis funciones corrían con verify_jwt = false y autorizaban su camino de cron con un JWT que solo
// DECÍA role = "service_role": nadie comprobaba la firma, así que cualquiera entraba como el cron
// (en cleanup-expired-trials, hasta borrar un negocio en prueba con su id). Y cuatro con verify_jwt
// encendido no comprobaban nada: la llave pública del navegador las abría. Ahora las 17 funciones que
// llaman los cron (SERVICE_CALLER_FUNCTIONS) usan verifyServiceCaller: la llave exacta del entorno
// (también la `sb_secret_…` nueva), o un JWT que Supabase Auth acepta como administrador.
// Doc: docs/operacion/ENTORNO_DE_PRUEBAS.md, «Seguridad: quién entra como servicio» y «Fase 4».
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    claimsProjectServiceRole,
    constantTimeEquals,
    parseSecretKeys,
    presentedServiceCredentials,
    projectRefFromUrl,
    resetVerifiedServiceKeys,
    trustedServiceKeys,
    verifyServiceCaller,
} = jiti("../../supabase/functions/_shared/service-caller.ts");
const { SERVICE_CALLER_FUNCTIONS } = await import("../../scripts/pruebas/project-setup-plan.mjs");
const { forgedServiceToken, PROBE_TARGETS } = await import("../../scripts/ops/probe-service-caller-auth.mjs");

const REF = "abcdefghijklmnopqrst";
const SUPABASE_URL = `https://${REF}.supabase.co`;
const AUTH_ADMIN_URL = `${SUPABASE_URL}/auth/v1/admin/users?page=1&per_page=1`;

const b64url = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
const jwt = (claims, signature) => `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url(claims)}.${b64url(signature)}`;
const serviceClaims = (iat) => ({ iss: "supabase", ref: REF, role: "service_role", iat, exp: 4102444800 });

// Lo medido en producción el 2026-12-09: la llave del runtime y la que mandan los cron (Vault
// `chatwoot_sync_jwt`) dicen lo mismo pero no son iguales byte a byte.
const RUNTIME_SERVICE_KEY = jwt(serviceClaims(1), "firma-del-runtime-0123456789");
const CRON_VAULT_KEY = jwt(serviceClaims(2), "firma-del-panel-0123456789");
const FORGED_SERVICE_KEY = jwt(serviceClaims(3), "firma-inventada");
const SB_SECRET = `sb_secret_${"k".repeat(40)}`;

const envOf = (values) => ({ get: (name) => values[name] });
const productionLikeEnv = envOf({
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: RUNTIME_SERVICE_KEY,
    SUPABASE_SECRET_KEYS: JSON.stringify({ default: SB_SECRET }),
});

const requestWith = (headers = {}) => new Request(`${SUPABASE_URL}/functions/v1/prueba`, { method: "POST", headers });

/** Un Supabase Auth de mentira: 200 con usuarios solo para las llaves que «firmó». */
const fakeAuth = (genuineKeys = [CRON_VAULT_KEY]) => {
    const calls = [];
    const fetchImpl = async (url, init) => {
        const headers = new Headers(init?.headers);
        calls.push({ url, apikey: headers.get("apikey"), authorization: headers.get("authorization") });
        if (genuineKeys.includes(headers.get("apikey"))) {
            return new Response(JSON.stringify({ users: [], aud: "authenticated" }), { status: 200 });
        }
        return new Response(JSON.stringify({ code: 401, msg: "invalid JWT" }), { status: 401 });
    };
    return { calls, fetchImpl };
};

const verify = (headers, deps = {}) => verifyServiceCaller(requestWith(headers), { env: productionLikeEnv, ...deps });

test("la llave exacta entra sin preguntarle a Auth: Bearer, apikey o sb_secret", async () => {
    resetVerifiedServiceKeys();
    const auth = fakeAuth([]);
    for (const headers of [
        { Authorization: `Bearer ${RUNTIME_SERVICE_KEY}` },
        { authorization: `bearer ${RUNTIME_SERVICE_KEY}` },
        { apikey: RUNTIME_SERVICE_KEY },
        { Authorization: `Bearer ${SB_SECRET}` },
        { apikey: SB_SECRET },
        { Authorization: "Bearer llave-anon-cualquiera", apikey: SB_SECRET },
    ]) {
        assert.deepEqual(await verify(headers, { fetchImpl: auth.fetchImpl }), { trusted: true, via: "exact_key" });
    }
    assert.equal(auth.calls.length, 0);
});

test("un JWT inventado con role service_role de este proyecto se rechaza: Auth no lo acepta", async () => {
    resetVerifiedServiceKeys();
    const auth = fakeAuth();
    const result = await verify({ Authorization: `Bearer ${FORGED_SERVICE_KEY}`, apikey: FORGED_SERVICE_KEY }, { fetchImpl: auth.fetchImpl });
    assert.deepEqual(result, { trusted: false, via: null });
    assert.equal(auth.calls.length, 1, "la misma llave en Bearer y apikey se pregunta una vez");
    assert.deepEqual(auth.calls[0], {
        url: AUTH_ADMIN_URL,
        apikey: FORGED_SERVICE_KEY,
        authorization: `Bearer ${FORGED_SERVICE_KEY}`,
    });
});

test("la llave del cron (Vault, distinta de la del runtime) entra porque Auth la confirma, y se recuerda 10 min", async () => {
    resetVerifiedServiceKeys();
    const auth = fakeAuth();
    let clock = 1_000_000;
    const deps = { fetchImpl: auth.fetchImpl, now: () => clock };
    const cron = { Authorization: `Bearer ${CRON_VAULT_KEY}` };

    assert.deepEqual(await verify(cron, deps), { trusted: true, via: "auth_verified" });
    assert.equal(auth.calls.length, 1);
    clock += 9 * 60 * 1000;
    assert.deepEqual(await verify(cron, deps), { trusted: true, via: "auth_verified" });
    assert.equal(auth.calls.length, 1, "dentro de los 10 min no vuelve a preguntar");
    clock += 2 * 60 * 1000;
    assert.deepEqual(await verify(cron, deps), { trusted: true, via: "auth_verified" });
    assert.equal(auth.calls.length, 2, "pasados los 10 min vuelve a preguntar");
});

test("si Auth falla o responde algo raro, se rechaza (falla cerrado)", async () => {
    const cron = { Authorization: `Bearer ${CRON_VAULT_KEY}` };
    const answers = [
        async () => { throw new Error("timeout"); },
        async () => new Response("<html>ok</html>", { status: 200 }),
        async () => new Response(JSON.stringify({ users: "no-es-lista" }), { status: 200 }),
        async () => new Response(JSON.stringify({ users: [] }), { status: 404 }),
        async () => new Response(JSON.stringify({ users: [] }), { status: 403 }),
        async () => new Response(JSON.stringify({ users: [] }), { status: 500 }),
    ];
    for (const fetchImpl of answers) {
        resetVerifiedServiceKeys();
        assert.deepEqual(await verify(cron, { fetchImpl }), { trusted: false, via: null });
    }
});

test("la llave pública del navegador nunca entra como servicio: anon ni sb_publishable", async () => {
    resetVerifiedServiceKeys();
    const auth = fakeAuth([]);
    const publishable = `sb_publishable_${"p".repeat(32)}`;
    const env = envOf({
        SUPABASE_URL,
        SUPABASE_SERVICE_ROLE_KEY: RUNTIME_SERVICE_KEY,
        SUPABASE_SECRET_KEYS: JSON.stringify({ default: SB_SECRET }),
        SUPABASE_ANON_KEY: jwt({ iss: "supabase", ref: REF, role: "anon", iat: 1, exp: 4102444800 }, "firma-anon"),
        SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: publishable }),
    });
    for (const headers of [
        { apikey: publishable },
        { apikey: publishable, Authorization: `Bearer ${publishable}` },
        { apikey: env.get("SUPABASE_ANON_KEY"), Authorization: `Bearer ${env.get("SUPABASE_ANON_KEY")}` },
    ]) {
        assert.deepEqual(await verifyServiceCaller(requestWith(headers), { env, fetchImpl: auth.fetchImpl }), { trusted: false, via: null });
    }
    assert.equal(auth.calls.length, 0, "ni siquiera se le pregunta a Auth");
});

test("el token inventado de la sonda es justo lo que se rechaza: dice ser service_role del proyecto", async () => {
    resetVerifiedServiceKeys();
    const forged = forgedServiceToken(REF);
    assert.equal(claimsProjectServiceRole(forged, REF), true);
    const auth = fakeAuth();
    assert.deepEqual(await verify({ Authorization: `Bearer ${forged}`, apikey: forged }, { fetchImpl: auth.fetchImpl }), { trusted: false, via: null });
    assert.equal(auth.calls.length, 1);
});

test("ni siquiera se le pregunta a Auth si el token no dice ser service_role de ESTE proyecto", async () => {
    resetVerifiedServiceKeys();
    const auth = fakeAuth([
        jwt({ ...serviceClaims(4), role: "authenticated" }, "x"),
        jwt({ ...serviceClaims(5), ref: "otroproyectoxxxxxxxx" }, "x"),
        jwt({ ...serviceClaims(6), role: "anon" }, "x"),
    ]);
    for (const headers of [
        {},
        { Authorization: "Bearer " },
        { Authorization: "Bearer hola" },
        { Authorization: `Bearer ${jwt({ ...serviceClaims(4), role: "authenticated" }, "x")}` },
        { Authorization: `Bearer ${jwt({ ...serviceClaims(5), ref: "otroproyectoxxxxxxxx" }, "x")}` },
        { apikey: jwt({ ...serviceClaims(6), role: "anon" }, "x") },
        { Authorization: "Bearer a.b.c" },
    ]) {
        assert.deepEqual(await verify(headers, { fetchImpl: auth.fetchImpl }), { trusted: false, via: null });
    }
    assert.equal(auth.calls.length, 0);
});

test("fuera de *.supabase.co solo vale la llave exacta", async () => {
    resetVerifiedServiceKeys();
    const auth = fakeAuth();
    const localEnv = envOf({ SUPABASE_URL: "http://kong:8000", SUPABASE_SERVICE_ROLE_KEY: RUNTIME_SERVICE_KEY });
    const result = await verifyServiceCaller(requestWith({ Authorization: `Bearer ${CRON_VAULT_KEY}` }), { env: localEnv, fetchImpl: auth.fetchImpl });
    assert.deepEqual(result, { trusted: false, via: null });
    assert.equal(auth.calls.length, 0);
});

test("una llave vacía o corta en el entorno nunca coincide", async () => {
    resetVerifiedServiceKeys();
    const auth = fakeAuth([]);
    assert.deepEqual(trustedServiceKeys(envOf({ SUPABASE_SERVICE_ROLE_KEY: "  ", SUPABASE_SECRET_KEYS: "{}" })), []);
    assert.deepEqual(trustedServiceKeys(envOf({ SUPABASE_SERVICE_ROLE_KEY: "corta" })), []);
    for (const [env, headers] of [
        [envOf({ SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: "" }), { Authorization: "Bearer " }],
        [envOf({ SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: "corta" }), { Authorization: "Bearer corta" }],
        [envOf({ SUPABASE_URL, SUPABASE_SECRET_KEYS: JSON.stringify({ default: "corta" }) }), { apikey: "corta" }],
    ]) {
        assert.deepEqual(await verifyServiceCaller(requestWith(headers), { env, fetchImpl: auth.fetchImpl }), { trusted: false, via: null });
    }
});

test("SUPABASE_SECRET_KEYS: objeto, lista o llave suelta; lo inválido no da llaves", () => {
    assert.deepEqual(parseSecretKeys(JSON.stringify({ default: "sb_secret_a", cron: "sb_secret_b" })), ["sb_secret_a", "sb_secret_b"]);
    assert.deepEqual(parseSecretKeys(JSON.stringify(["sb_secret_a"])), ["sb_secret_a"]);
    assert.deepEqual(parseSecretKeys(JSON.stringify({ a: 1, b: "sb_secret_b", c: null })), ["sb_secret_b"]);
    assert.deepEqual(parseSecretKeys("sb_secret_suelta"), ["sb_secret_suelta"]);
    assert.deepEqual(parseSecretKeys("{roto"), []);
    assert.deepEqual(parseSecretKeys(""), []);
    assert.deepEqual(parseSecretKeys(undefined), []);
});

test("piezas: comparación, credenciales presentadas, ref y claims", () => {
    assert.equal(constantTimeEquals("abc", "abc"), true);
    assert.equal(constantTimeEquals("abc", "abd"), false);
    assert.equal(constantTimeEquals("abc", "abcd"), false);
    assert.equal(constantTimeEquals("ñandú", "ñandú"), true);
    assert.deepEqual(presentedServiceCredentials(new Headers({ Authorization: "Bearer  x ", apikey: "x" })), ["x"]);
    assert.deepEqual(presentedServiceCredentials(new Headers({ Authorization: "Bearer a", apikey: "b" })), ["a", "b"]);
    assert.deepEqual(presentedServiceCredentials(new Headers()), []);
    assert.equal(projectRefFromUrl(SUPABASE_URL), REF);
    assert.equal(projectRefFromUrl(`${SUPABASE_URL}/`), REF);
    assert.equal(projectRefFromUrl("http://kong:8000"), "");
    assert.equal(projectRefFromUrl("no es una url"), "");
    assert.equal(claimsProjectServiceRole(CRON_VAULT_KEY, REF), true);
    assert.equal(claimsProjectServiceRole(jwt({ iss: `${SUPABASE_URL}/auth/v1`, role: "service_role" }, "x"), REF), true);
    assert.equal(claimsProjectServiceRole(CRON_VAULT_KEY, "otroproyectoxxxxxxxx"), false);
    assert.equal(claimsProjectServiceRole(CRON_VAULT_KEY, ""), false);
    assert.equal(claimsProjectServiceRole(`${b64url({ alg: "HS256" })}.${b64url("null")}.x`, REF), false);
});

// ── Guardas estáticas ────────────────────────────────────────────────────────────────────────

const functionsRoot = fileURLToPath(new URL("../../supabase/functions/", import.meta.url));
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : entry.name.endsWith(".ts") ? [join(dir, entry.name)] : []);
const sources = walk(functionsRoot).map((file) => ({
    rel: relative(functionsRoot, file).split(sep).join("/"),
    code: readFileSync(file, "utf8"),
}));
const codeLines = (code) => code.split(/\r?\n/).filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line));

// Leen claims de un JWT sin verificar la firma: seguro SOLO porque el gateway ya la verificó (verify_jwt = true,
// consultado en vivo el 2026-12-11 con GET /v1/projects/{ref}/functions). Antes de tocar esta lista, vuelve a
// consultarlo: nunca de memoria. Ninguna función que llamen los cron puede estar aquí.
const VERIFY_JWT_ON_CLAIM_READERS = new Set([
    "chatwoot-repair-conversations",
    "internal-admin-api",
]);
const SHARED_CLAIM_MODULES = new Set(["_shared/service-caller.ts", "_shared/step-up.ts"]);
const CLAIM_READING = [
    /service-role-auth\.ts/,
    /\breadJwtRole\(/,
    /\bhasExpectedServiceRoleClaims\(/,
    /\bdecodeJwtPayload\(/,
    /\bdecodeJwtAssurance\(/,
    /\bhasFreshStepUpAssurance\(/,
    /[!=]==?\s*["']service_role["']|["']service_role["']\s*[!=]==?/,
];

test("las funciones que llaman los cron autorizan su camino de servicio con verifyServiceCaller", () => {
    assert.equal(SERVICE_CALLER_FUNCTIONS.length, 17);
    for (const name of SERVICE_CALLER_FUNCTIONS) {
        const source = sources.find((file) => file.rel === `${name}/index.ts`)?.code ?? "";
        assert.match(source, /import \{ verifyServiceCaller \} from "\.\.\/_shared\/service-caller\.ts";/, name);
        assert.match(source, /\(await verifyServiceCaller\(req\)\)\.trusted/, name);
        assert.doesNotMatch(source, /service-role-auth|service-role-jwt|isServiceRoleRequest|hasExpectedServiceRoleClaims|readJwtRole/, name);
        assert.equal(VERIFY_JWT_ON_CLAIM_READERS.has(name), false, `${name} no puede estar en las dos listas`);
    }
});

test("cada llamada espera la promesa y lee .trusted", () => {
    const offenders = [];
    for (const { rel, code } of sources) {
        if (rel === "_shared/service-caller.ts") continue;
        for (const line of codeLines(code)) {
            if (line.includes("verifyServiceCaller(") && !/\(await verifyServiceCaller\(req\)\)\.trusted/.test(line)) {
                offenders.push(`${rel}: ${line.trim()}`);
            }
        }
    }
    assert.deepEqual(offenders, []);
});

test("solo leen claims sin verificar las funciones con verify_jwt = true (lista viva del 2026-12-09)", () => {
    const offenders = new Set();
    for (const { rel, code } of sources) {
        if (!codeLines(code).some((line) => CLAIM_READING.some((pattern) => pattern.test(line)))) continue;
        const allowed = rel.startsWith("_shared/")
            ? SHARED_CLAIM_MODULES.has(rel)
            : VERIFY_JWT_ON_CLAIM_READERS.has(rel.split("/")[0]);
        if (!allowed) offenders.add(rel);
    }
    assert.deepEqual(
        [...offenders],
        [],
        "Estos archivos leen claims de un JWT sin verificar su firma. Solo es seguro si la función corre con "
        + "verify_jwt = true: consúltalo en vivo y agrégala a la lista con la fecha, o usa verifyServiceCaller / auth.getUser.",
    );
});

test("la sonda de después del despliegue cubre exactamente las funciones que llaman los cron", () => {
    assert.deepEqual(PROBE_TARGETS.map(([name]) => name).sort(), [...SERVICE_CALLER_FUNCTIONS].sort());
    for (const [name, body] of PROBE_TARGETS) assert.equal(typeof body, "object", `${name}: decide un cuerpo seguro`);
});

test("los helpers que confiaban en claims ya no existen", () => {
    for (const file of ["service-role-jwt.ts", "service-role-auth.ts"]) {
        assert.equal(existsSync(join(functionsRoot, "_shared", file)), false, file);
        assert.deepEqual(sources.filter(({ code }) => code.includes(file.replace(/\.ts$/, ""))).map(({ rel }) => rel), [], file);
    }
});

// ── Los cron ─────────────────────────────────────────────────────────────────────────────────────────

const migrationsRoot = fileURLToPath(new URL("../../supabase/migrations/", import.meta.url));
const CRON_KEY_MIGRATION = "20261211120000_cron_service_key.sql";
const migrationFiles = readdirSync(migrationsRoot).filter((name) => name.endsWith(".sql")).sort();

test("cada cron HTTP llama a una función de la lista, con los encabezados de cron_service_headers", () => {
    const text = readFileSync(join(migrationsRoot, CRON_KEY_MIGRATION), "utf8");
    const rows = [...text.matchAll(/^\s*\('([a-z0-9-]+)', '([a-z0-9-]+)', '[^']*'::jsonb, \d+, '([a-z_]+)'\)/gm)];
    assert.equal(rows.length, 19, "los 19 jobs HTTP vivos del 2026-12-11");
    const slugs = new Set(rows.map((row) => row[2]));
    assert.deepEqual([...slugs].sort(), [...SERVICE_CALLER_FUNCTIONS].sort(), "toda función que llama un cron está en la lista, y nada más");
    assert.match(text, /headers := public\.cron_service_headers\(%L\)/);
    assert.match(text, /headers := public\.cron_service_headers\('provider_status_cron_jwt'\)/);
});

test("un cron HTTP nuevo usa cron_service_headers y llama a una función de la lista", () => {
    const offenders = [];
    for (const file of migrationFiles.filter((name) => name > CRON_KEY_MIGRATION)) {
        const text = readFileSync(join(migrationsRoot, file), "utf8");
        for (const match of text.matchAll(/\/functions\/v1\/([a-z0-9-]+)/g)) {
            if (!SERVICE_CALLER_FUNCTIONS.includes(match[1])) offenders.push(`${file}: ${match[1]} no está en SERVICE_CALLER_FUNCTIONS`);
        }
        if (/net\.http_post/.test(text) && /\/functions\/v1\//.test(text) && !/cron_service_headers\(/.test(text)) {
            offenders.push(`${file}: llama a una función sin public.cron_service_headers()`);
        }
        if (/'Authorization',\s*'Bearer '\s*\|\|/.test(text)) offenders.push(`${file}: arma un Bearer a mano`);
    }
    assert.deepEqual(offenders, []);
});

// Cuatro funciones de cron con verify_jwt = true no comprobaban nada más (2026-12-11): el portón
// deja pasar la llave pública del navegador (es un JWT válido de rol anon), así que cualquiera
// disparaba el barrido. send-scheduled-reports con {"force": true} reenviaba los reportes de
// todos los negocios. verify_jwt = true, solo, no protege a una función de cron.
const VERIFY_JWT_ON_SERVICE_ONLY = [
    "archive-onboarding-live-data",
    "operational-reminders-sweep",
    "send-billing-reminders",
    "send-scheduled-reports",
];

test("las cuatro funciones de cron sin otra defensa exigen verifyServiceCaller antes de hacer nada", () => {
    for (const name of VERIFY_JWT_ON_SERVICE_ONLY) {
        const source = sources.find((file) => file.rel === `${name}/index.ts`)?.code ?? "";
        assert.match(source, /import \{ verifyServiceCaller \} from "\.\.\/_shared\/service-caller\.ts";/, name);
        const serveAt = source.indexOf("serve(async (req)");
        const checkAt = source.indexOf("(await verifyServiceCaller(req)).trusted", serveAt);
        const workAt = source.indexOf("try {", serveAt);
        assert.ok(serveAt >= 0 && checkAt > serveAt && checkAt < workAt, `${name}: la comprobación va antes de cualquier trabajo`);
    }
});

test("toda función que llama un cron comprueba quién la llama", () => {
    const migrationsRoot = fileURLToPath(new URL("../../supabase/migrations/", import.meta.url));
    const targets = new Set();
    for (const file of readdirSync(migrationsRoot).filter((name) => name.endsWith(".sql"))) {
        for (const match of readFileSync(join(migrationsRoot, file), "utf8").matchAll(/functions\/v1\/([a-z0-9-]+)/g)) {
            targets.add(match[1]);
        }
    }
    const callerCheck = [/\(await verifyServiceCaller\(req\)\)\.trusted/, ...CLAIM_READING];
    const unchecked = [];
    for (const name of [...targets].sort()) {
        const files = sources.filter((file) => file.rel.startsWith(`${name}/`));
        if (!files.length) continue;
        const lines = files.flatMap((file) => codeLines(file.code));
        if (!lines.some((line) => callerCheck.some((pattern) => pattern.test(line)))) unchecked.push(name);
    }
    assert.ok(targets.size >= 17, `se esperaban al menos 17 funciones llamadas por cron, hay ${targets.size}`);
    assert.deepEqual(unchecked, [], "Estas funciones las llama un cron y no comprueban quién las llama: usa verifyServiceCaller.");
});
