// Quién entra como «servicio» a una Edge Function (2026-12-09; Fase 4, 2026-12-11 y paso 9, 2026-12-24).
//
// Seis funciones corrían con verify_jwt = false y autorizaban su camino de cron con un JWT que solo
// DECÍA role = "service_role": nadie comprobaba la firma, así que cualquiera entraba como el cron
// (en cleanup-expired-trials, hasta borrar un negocio en prueba con su id). Y cuatro con verify_jwt
// encendido no comprobaban nada: la llave pública del navegador las abría. Ahora las 18 funciones que
// llaman los cron (SERVICE_CALLER_FUNCTIONS) usan verifyServiceCaller, que solo acepta la llave exacta
// del entorno (también la `sb_secret_…` nueva) y no le pregunta nada a nadie: un JWT, aunque Supabase Auth
// lo aceptara, ya no entra.
// Doc: docs/operacion/ENTORNO_DE_PRUEBAS.md, «Seguridad: quién entra como servicio» y «Fase 4».
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const serviceCaller = jiti("../../supabase/functions/_shared/service-caller.ts");
const {
    constantTimeEquals,
    parseSecretKeys,
    presentedServiceCredentials,
    trustedServiceKeys,
    verifyServiceCaller,
} = serviceCaller;
const { SERVICE_CALLER_FUNCTIONS } = await import("../../scripts/pruebas/project-setup-plan.mjs");
const { forgedServiceToken, PROBE_TARGETS } = await import("../../scripts/ops/probe-service-caller-auth.mjs");

const REF = "abcdefghijklmnopqrst";
const SUPABASE_URL = `https://${REF}.supabase.co`;

const b64url = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
const jwt = (claims, signature) => `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url(claims)}.${b64url(signature)}`;
const serviceClaims = (iat) => ({ iss: "supabase", ref: REF, role: "service_role", iat, exp: 4102444800 });

// La llave antigua del runtime, la del panel que mandaban los cron (Vault `chatwoot_sync_jwt`; dice lo mismo
// pero no es igual byte a byte, medido en producción el 2026-12-09) y una inventada.
const RUNTIME_SERVICE_KEY = jwt(serviceClaims(1), "firma-del-runtime-0123456789");
const PANEL_LEGACY_KEY = jwt(serviceClaims(2), "firma-del-panel-0123456789");
const FORGED_SERVICE_KEY = jwt(serviceClaims(3), "firma-inventada");
const SB_SECRET = `sb_secret_${"k".repeat(40)}`;

const envOf = (values) => ({ get: (name) => values[name] });
const productionLikeEnv = envOf({
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: RUNTIME_SERVICE_KEY,
    SUPABASE_SECRET_KEYS: JSON.stringify({ default: SB_SECRET }),
});

const requestWith = (headers = {}) => new Request(`${SUPABASE_URL}/functions/v1/prueba`, { method: "POST", headers });

/** Corre `run` con un fetch global que anota cada llamada y responde como un Auth que lo acepta todo. */
const withFetchSpy = async (run) => {
    const calls = [];
    const original = globalThis.fetch;
    globalThis.fetch = async (url) => {
        calls.push(String(url));
        return new Response(JSON.stringify({ users: [] }), { status: 200 });
    };
    try {
        await run();
    } finally {
        globalThis.fetch = original;
    }
    return calls;
};

const verify = (headers, env = productionLikeEnv) => verifyServiceCaller(requestWith(headers), { env });

test("la llave exacta entra sin preguntarle a nadie: Bearer, apikey o sb_secret", async () => {
    const calls = await withFetchSpy(async () => {
        for (const headers of [
            { Authorization: `Bearer ${RUNTIME_SERVICE_KEY}` },
            { authorization: `bearer ${RUNTIME_SERVICE_KEY}` },
            { apikey: RUNTIME_SERVICE_KEY },
            { Authorization: `Bearer ${SB_SECRET}` },
            { apikey: SB_SECRET },
            { Authorization: "Bearer llave-anon-cualquiera", apikey: SB_SECRET },
        ]) {
            assert.deepEqual(await verify(headers), { trusted: true, via: "exact_key" });
        }
    });
    assert.deepEqual(calls, []);
});

test("un JWT que dice ser service_role de este proyecto se rechaza sin preguntarle a Auth, aunque Auth lo aceptara", async () => {
    // El fetch espía responde 200 con usuarios a todo: si el respaldo «confirmado por Auth» volviera, entrarían.
    const calls = await withFetchSpy(async () => {
        for (const token of [PANEL_LEGACY_KEY, FORGED_SERVICE_KEY, forgedServiceToken(REF)]) {
            for (const headers of [{ Authorization: `Bearer ${token}` }, { apikey: token }, { Authorization: `Bearer ${token}`, apikey: token }]) {
                assert.deepEqual(await verify(headers), { trusted: false, via: null });
            }
        }
    });
    assert.deepEqual(calls, [], "nunca se llama a fetch");
});

test("la llave pública del navegador nunca entra como servicio: anon ni sb_publishable", async () => {
    const publishable = `sb_publishable_${"p".repeat(32)}`;
    const env = envOf({
        SUPABASE_URL,
        SUPABASE_SERVICE_ROLE_KEY: RUNTIME_SERVICE_KEY,
        SUPABASE_SECRET_KEYS: JSON.stringify({ default: SB_SECRET }),
        SUPABASE_ANON_KEY: jwt({ iss: "supabase", ref: REF, role: "anon", iat: 1, exp: 4102444800 }, "firma-anon"),
        SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: publishable }),
    });
    const calls = await withFetchSpy(async () => {
        for (const headers of [
            { apikey: publishable },
            { apikey: publishable, Authorization: `Bearer ${publishable}` },
            { apikey: env.get("SUPABASE_ANON_KEY"), Authorization: `Bearer ${env.get("SUPABASE_ANON_KEY")}` },
        ]) {
            assert.deepEqual(await verify(headers, env), { trusted: false, via: null });
        }
    });
    assert.deepEqual(calls, []);
});

test("cualquier otra credencial se rechaza", async () => {
    const calls = await withFetchSpy(async () => {
        for (const headers of [
            {},
            { Authorization: "Bearer " },
            { Authorization: "Bearer hola" },
            { Authorization: `Bearer ${jwt({ ...serviceClaims(4), role: "authenticated" }, "x")}` },
            { Authorization: `Bearer ${jwt({ ...serviceClaims(5), ref: "otroproyectoxxxxxxxx" }, "x")}` },
            { apikey: jwt({ ...serviceClaims(6), role: "anon" }, "x") },
            { Authorization: "Bearer a.b.c" },
            { apikey: `sb_secret_${"z".repeat(40)}` },
            { apikey: SB_SECRET.slice(0, -1) },
        ]) {
            assert.deepEqual(await verify(headers), { trusted: false, via: null });
        }
    });
    assert.deepEqual(calls, []);
});

test("una llave vacía o corta en el entorno nunca coincide", async () => {
    assert.deepEqual(trustedServiceKeys(envOf({ SUPABASE_SERVICE_ROLE_KEY: "  ", SUPABASE_SECRET_KEYS: "{}" })), []);
    assert.deepEqual(trustedServiceKeys(envOf({ SUPABASE_SERVICE_ROLE_KEY: "corta" })), []);
    for (const [env, headers] of [
        [envOf({ SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: "" }), { Authorization: "Bearer " }],
        [envOf({ SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: "corta" }), { Authorization: "Bearer corta" }],
        [envOf({ SUPABASE_URL, SUPABASE_SECRET_KEYS: JSON.stringify({ default: "corta" }) }), { apikey: "corta" }],
    ]) {
        assert.deepEqual(await verify(headers, env), { trusted: false, via: null });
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

test("piezas: comparación y credenciales presentadas", () => {
    assert.equal(constantTimeEquals("abc", "abc"), true);
    assert.equal(constantTimeEquals("abc", "abd"), false);
    assert.equal(constantTimeEquals("abc", "abcd"), false);
    assert.equal(constantTimeEquals("ñandú", "ñandú"), true);
    assert.deepEqual(presentedServiceCredentials(new Headers({ Authorization: "Bearer  x ", apikey: "x" })), ["x"]);
    assert.deepEqual(presentedServiceCredentials(new Headers({ Authorization: "Bearer a", apikey: "b" })), ["a", "b"]);
    assert.deepEqual(presentedServiceCredentials(new Headers()), []);
});

test("el respaldo «confirmado por Auth» no vuelve: service-caller.ts no llama a nadie ni lee claims", () => {
    for (const name of ["claimsProjectServiceRole", "isServiceKeyAcceptedByAuth", "projectRefFromUrl", "resetVerifiedServiceKeys"]) {
        assert.equal(name in serviceCaller, false, name);
    }
    const source = readFileSync(fileURLToPath(new URL("../../supabase/functions/_shared/service-caller.ts", import.meta.url)), "utf8");
    const code = source.split(/\r?\n/).filter((line) => !/^\s*\/\//.test(line)).join("\n");
    assert.doesNotMatch(code, /\bfetch\b|auth\/v1|SUPABASE_URL|atob\(|JSON\.parse\(decode|auth_verified/);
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
// service-caller.ts ya no lee claims (desde el paso 9 de la Fase 4): no está en la lista.
const SHARED_CLAIM_MODULES = new Set(["_shared/step-up.ts"]);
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
    // 17 del 2026-12-11 + lead-attend-reminder-sweep (recordatorio al asesor, 2026-12-24).
    assert.equal(SERVICE_CALLER_FUNCTIONS.length, 18);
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
    // Más los cron agendados después, que ya nacen con cron_service_headers (la prueba de abajo lo exige).
    for (const file of migrationFiles.filter((name) => name > CRON_KEY_MIGRATION)) {
        const later = readFileSync(join(migrationsRoot, file), "utf8");
        for (const match of later.matchAll(/\/functions\/v1\/([a-z0-9-]+)/g)) slugs.add(match[1]);
    }
    assert.deepEqual([...slugs].sort(), [...SERVICE_CALLER_FUNCTIONS].sort(), "toda función que llama un cron está en la lista, y nada más");
    assert.match(text, /headers := public\.cron_service_headers\(%L\)/);
    assert.match(text, /headers := public\.cron_service_headers\('provider_status_cron_jwt'\)/);
});

// cron_service_headers() es la única que arma el Bearer, para un JWT cargado en Vault cron_service_key: su cuerpo
// no cuenta como un cron que lo arme a mano.
const withoutCronHeadersFunction = (text) =>
    text.replace(/create or replace function public\.cron_service_headers\([\s\S]*?\$function\$;/gi, "");

test("un cron HTTP nuevo usa cron_service_headers y llama a una función de la lista", () => {
    const offenders = [];
    for (const file of migrationFiles.filter((name) => name > CRON_KEY_MIGRATION)) {
        const text = withoutCronHeadersFunction(readFileSync(join(migrationsRoot, file), "utf8"));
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

test("sin respaldo antiguo (paso 9 de la Fase 4): la definición vigente de cron_service_headers solo lee cron_service_key", () => {
    const defining = migrationFiles.filter((name) => /create or replace function public\.cron_service_headers\(/i
        .test(readFileSync(join(migrationsRoot, name), "utf8")));
    const latest = defining.at(-1);
    assert.equal(latest, "20261224130000_cron_service_headers_sin_respaldo.sql");
    const code = readFileSync(join(migrationsRoot, latest), "utf8").replace(/--[^\n]*/g, "");
    const body = code.match(/create or replace function public\.cron_service_headers\([\s\S]*?\$function\$;/i)[0];
    assert.match(body, /where name = 'cron_service_key'/);
    assert.doesNotMatch(body, /name = p_legacy_secret|provider_status_cron_jwt/);
    assert.equal(body.match(/chatwoot_sync_jwt/g).length, 1, "solo en el valor por defecto de la firma, que no se usa");
    assert.match(body, /if v_key is null then\s+raise exception/);
    assert.match(code, /headers := public\.cron_service_headers\(\),/, "el monitor de proveedores se agenda sin argumento");
    assert.doesNotMatch(code, /'provider_status_cron_jwt'/);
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
