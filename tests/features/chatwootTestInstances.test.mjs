// Los 5 Chatwoot de prueba pueden estar apagados sin avisar ni frenar a nadie, y NINGÚN otro Chatwoot
// queda exento (decisión del dueño, 2026-12-08). Doc: docs/operacion/ENTORNO_DE_PRUEBAS.md §10.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    probeChatwootInstance,
    loadTestInstanceAccounts,
    recordTestInstanceProbe,
    startTestInstanceProbes,
    syncHeartbeatOutcome,
    TEST_INSTANCE_PROBE_TIMEOUT_MS,
    TEST_INSTANCE_REQUEST_TIMEOUT_MS,
    TEST_INSTANCE_RUN_DEADLINE_MS,
} = jiti("../../supabase/functions/_shared/chatwoot-test-instances.ts");
const { SYNC_ACCOUNT_START_BUDGET_MS } = jiti("../../supabase/functions/_shared/sync-run-budget.ts");

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8").replace(/\r\n/g, "\n");
const MIGRATION = "supabase/migrations/20261209150000_chatwoot_test_instances.sql";
const TEST_HOSTS = [1, 2, 3, 4, 5].map((n) => `chatwoot-test${n}.simpliaconsulting.com`);

const jsonResponse = (status, body) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });

const definitionIn = (sql, name) => {
    const start = sql.search(new RegExp(String.raw`create\s+or\s+replace\s+function\s+public\.` + name + String.raw`\s*\(`, "i"));
    assert.ok(start >= 0, `${name} está en la migración`);
    const next = sql.slice(start + 1).search(/create\s+or\s+replace\s+function/i);
    return next < 0 ? sql.slice(start) : sql.slice(start, start + 1 + next);
};

test("la lista de la migración son exactamente los 5 hosts de prueba", () => {
    const sql = read(MIGRATION);
    const seed = sql.slice(sql.indexOf("insert into public.chatwoot_test_instances"), sql.indexOf("on conflict (host)"));
    const hosts = [...seed.matchAll(/'([^']+)'/g)].map((match) => match[1]);
    assert.deepEqual(hosts, TEST_HOSTS);
    assert.doesNotMatch(seed, /app\.chatwoot\.com/);
    // Ninguna otra migración toca esa tabla: cambiar la lista exige una migración nueva y actualizar esta prueba.
    const others = readdirSync(new URL("supabase/migrations/", root))
        .filter((file) => file.endsWith(".sql") && !MIGRATION.endsWith(file))
        .filter((file) => /chatwoot_test_instances/.test(read(`supabase/migrations/${file}`)));
    assert.deepEqual(others, []);
});

test("el latido solo cuenta las cuentas reales: una falla en Cloud sigue avisando", () => {
    // Todas las reales fallan (Cloud): avisa, aunque un Chatwoot de prueba haya ido bien.
    assert.deepEqual(syncHeartbeatOutcome([
        { success: false, testInstance: false },
        { success: false, testInstance: false },
        { success: true, testInstance: true },
    ]), { success: false, error: "todas las cuentas reales fallaron" });
    // Una real bien basta, como siempre.
    assert.equal(syncHeartbeatOutcome([
        { success: false, testInstance: false },
        { success: true, testInstance: false },
    ]).success, true);
    // Solo fallan los de prueba (caídos o con 500): no avisa.
    assert.deepEqual(syncHeartbeatOutcome([
        { success: true, testInstance: false },
        { success: false, testInstance: true },
        { success: false, testInstance: true },
    ]), { success: true, error: null });
    // En el entorno de pruebas todos los negocios están en Chatwoot de prueba: apagados, no avisa.
    assert.equal(syncHeartbeatOutcome([{ success: false, testInstance: true }]).success, true);
    assert.equal(syncHeartbeatOutcome([]).success, true);
});

test("la sonda GET /api distingue un Chatwoot vivo de uno apagado", async () => {
    const calls = [];
    const fetchOk = async (url, init) => {
        calls.push({ url, hasSignal: init?.signal instanceof AbortSignal });
        return jsonResponse(200, { version: "4.19.1", queue_services: "ok", data_services: "ok" });
    };
    assert.deepEqual(await probeChatwootInstance("https://chatwoot-test3.simpliaconsulting.com/", fetchOk), { reachable: true, error: null });
    assert.deepEqual(calls, [{ url: "https://chatwoot-test3.simpliaconsulting.com/api", hasSignal: true }]);

    const cases = [
        [async () => jsonResponse(404, "404 page not found"), /HTTP 404/],
        [async () => jsonResponse(503, "no available server"), /HTTP 503/],
        [async () => jsonResponse(200, "<html>proxy</html>"), /no respondió como Chatwoot/],
        [async () => jsonResponse(200, { version: "4.19.1", data_services: "failing" }), /failing/],
        [async () => { throw new TypeError("error sending request: connection refused"); }, /connection refused/],
    ];
    for (const [fetchImpl, expected] of cases) {
        const probe = await probeChatwootInstance("https://chatwoot-test3.simpliaconsulting.com", fetchImpl);
        assert.equal(probe.reachable, false);
        assert.match(probe.error, expected);
    }

    // Un Chatwoot que no contesta se corta a su límite, no a los ~27 s del 500.
    const hanging = (_url, init) => new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(init.signal.reason));
    });
    const started = Date.now();
    const probe = await probeChatwootInstance("https://chatwoot-test3.simpliaconsulting.com", hanging, 50);
    assert.equal(probe.reachable, false);
    assert.ok(Date.now() - started < 2_000, "la sonda respeta su límite");
});

test("una sonda por host de prueba, solo de los negocios de prueba", async () => {
    const hostByOrganization = new Map([["org-test3", "chatwoot-test3.simpliaconsulting.com"]]);
    const probed = [];
    const probes = startTestInstanceProbes(
        [
            { organizationId: "org-test3", chatwootBaseUrl: "https://chatwoot-test3.simpliaconsulting.com" },
            { organizationId: "org-cloud", chatwootBaseUrl: "https://app.chatwoot.com" },
        ],
        hostByOrganization,
        async (baseUrl) => { probed.push(baseUrl); return { reachable: false, error: "HTTP 404" }; },
    );
    assert.deepEqual([...probes.keys()], ["chatwoot-test3.simpliaconsulting.com"]);
    assert.deepEqual(probed, ["https://chatwoot-test3.simpliaconsulting.com"], "Cloud nunca se sondea ni se exime");
    assert.deepEqual(await probes.get("chatwoot-test3.simpliaconsulting.com"), { reachable: false, error: "HTTP 404" });
});

test("si la lista no se puede leer, todos cuentan como reales (como antes)", async () => {
    const failing = { rpc: async () => ({ data: null, error: { message: "function does not exist" } }) };
    const throwing = { rpc: async () => { throw new Error("red caída"); } };
    const original = console.warn;
    console.warn = () => {};
    try {
        assert.equal((await loadTestInstanceAccounts(failing)).size, 0);
        assert.equal((await loadTestInstanceAccounts(throwing)).size, 0);
        await recordTestInstanceProbe(throwing, "chatwoot-test3.simpliaconsulting.com", { reachable: true, error: null });
    } finally {
        console.warn = original;
    }
    const ok = {
        rpc: async (fn) => {
            assert.equal(fn, "chatwoot_test_instance_accounts");
            return { data: [{ organization_id: "org-1", host: "chatwoot-test1.simpliaconsulting.com", unreachable_since: null }], error: null };
        },
    };
    assert.deepEqual([...(await loadTestInstanceAccounts(ok))], [["org-1", "chatwoot-test1.simpliaconsulting.com"]]);
});

test("los límites dejan escribir el latido antes de los 150 s", () => {
    assert.ok(TEST_INSTANCE_PROBE_TIMEOUT_MS <= 5_000);
    assert.ok(TEST_INSTANCE_REQUEST_TIMEOUT_MS < 27_000, "corta antes del 500 de ~27 s");
    assert.ok(SYNC_ACCOUNT_START_BUDGET_MS < TEST_INSTANCE_RUN_DEADLINE_MS);
    assert.ok(TEST_INSTANCE_RUN_DEADLINE_MS + 15_000 <= 150_000, "margen para anotar sondas y latido");
});

test("las tres funciones de reparto saltan un Chatwoot de prueba caído, y nada más cambia", () => {
    const sql = read(MIGRATION);
    assert.match(definitionIn(sql, "claim_due_followups"),
        /can_run_organization_automation\(ocs\.organization_id\)\n\s+and public\.organization_chatwoot_available\(ocs\.organization_id\)/);
    assert.match(definitionIn(sql, "claim_campaign_recipients"),
        /can_run_organization_automation\(cp\.organization_id\)\n\s+and public\.organization_chatwoot_available\(cp\.organization_id\)/);
    assert.match(definitionIn(sql, "claim_bot_event_deliveries"),
        /and \(p_delivery_id is not null or public\.organization_chatwoot_available\(d\.organization_id\)\)/,
        "la entrega inmediata no espera: si llegó el webhook, el Chatwoot está prendido");
    // Las garantías que vigilan otras pruebas siguen en la definición nueva.
    const followups = definitionIn(sql, "claim_due_followups");
    assert.match(followups, /conversation_source_tombstones/, "sigue excluyendo conversaciones borradas");
    assert.match(followups, /organization_channel_bot_settings/, "sigue respetando el asistente apagado por canal");
    // Sin permisos para el navegador.
    assert.match(sql, /revoke all on table public\.chatwoot_test_instances from anon, authenticated;/);
    assert.doesNotMatch(sql, /grant [^;]*to (anon|authenticated)/i);
});

test("chatwoot-sync usa la regla nueva y solo limita a los Chatwoot de prueba", () => {
    const source = read("supabase/functions/chatwoot-sync/index.ts");
    assert.match(source, /const heartbeat = syncHeartbeatOutcome\(results\);/);
    assert.match(source, /requestSignal: testHost \? \(\) => testInstanceRequestSignal\(testRunDeadline\) : undefined/,
        "un negocio real no recibe límites nuevos");
    assert.match(source, /signal: requestSignal\?\.\(\)/);
    assert.match(source, /recordTestInstanceProbe\(rpcClient, host, await probe\)/);
    assert.doesNotMatch(source, /results\.some\(\(result\) => result\.success !== false\)/,
        "la regla vieja contaba a los Chatwoot de prueba");
});
