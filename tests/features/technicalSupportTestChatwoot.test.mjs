// El flujo de errores de n8n (Technical Support Simplia Leads) no avisa cuando el pedido que falló iba a
// uno de los 5 Chatwoot de prueba y ese Chatwoot no responde. Todo lo demás avisa igual que antes, y cada
// paso nuevo falla hacia avisar. Doc: docs/operacion/ENTORNO_DE_PRUEBAS.md §10.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import createJiti from "jiti";

import {
    BUILD_REPORT_CODE,
    TEST_CHATWOOT_NODES,
    TEST_CHATWOOT_PROBE_TIMEOUT_MS,
    VERSIONED_FILE,
    buildWorkflow,
    desiredFrom,
    matchingVersion,
    planChanges,
    stableNodeId,
    stickies,
    versionedHistory,
} from "../../scripts/n8n_technical_support_workflow.mjs";

const jiti = createJiti(import.meta.url);
const { TEST_INSTANCE_PROBE_TIMEOUT_MS } = jiti("../../supabase/functions/_shared/chatwoot-test-instances.ts");

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8").replace(/\r\n/g, "\n");
const MIGRATION = "supabase/migrations/20261209150000_chatwoot_test_instances.sql";
const TARGETS_NODE = "Load Alert Recipients";

const workflow = buildWorkflow();
const node = (name) => {
    const found = workflow.nodes.find((item) => item.name === name);
    assert.ok(found, `existe el nodo ${name}`);
    return found;
};
const targetsOf = (name, output = 0) => (workflow.connections[name]?.main?.[output] ?? []).map((link) => link.node);

// Evalúa una expresión de n8n («={{ ... }}») con un $json y un $() de mentira.
const evaluate = (expression, $json, nodes = {}) => {
    const body = expression.replace(/^=\{\{/, "").replace(/\}\}$/, "");
    const $ = (name) => ({ first: () => ({ json: nodes[name] ?? {} }), item: { json: nodes[name] ?? {} } });
    return new Function("$json", "$", `return (${body});`)($json, $);
};
const ifLeft = (name) => node(name).parameters.conditions.conditions[0];

// Ejecuta el código del nodo Build Error Report como lo haría n8n.
const runReport = (payload) => {
    const items = new Function("$input", BUILD_REPORT_CODE)({ first: () => ({ json: payload }) });
    assert.equal(items.length, 1);
    return items[0].json;
};

test("Build Error Report saca la URL del pedido que falló (forma real del 2026-10-28)", () => {
    const uri = "https://chatwoot-test1.simpliaconsulting.com/api/v1/accounts/1/conversations/57/messages";
    const payload = {
        execution: {
            id: "9001",
            lastNodeExecuted: "Answer cita duplicada",
            error: {
                message: "The service was not able to process your request",
                context: { itemIndex: 0, request: { uri, method: "POST", headers: { api_access_token: "token-de-mentira" } } },
                node: { name: "Answer cita duplicada", type: "n8n-nodes-base.httpRequest" },
            },
        },
        workflow: { id: "AxLLw9gXslVlv4Mn", name: "citas" },
    };
    const report = runReport(payload);
    assert.equal(report.request_url, uri);
    assert.equal(report.node_name, "Answer cita duplicada");
    assert.equal(report.failure_kind, "execution");
    assert.equal(report.error_message, "The service was not able to process your request");

    const withUrl = runReport({ execution: { error: { message: "x", context: { request: { url: "https://app.chatwoot.com/api/v1/accounts/9/" } } } } });
    assert.equal(withUrl.request_url, "https://app.chatwoot.com/api/v1/accounts/9/");
});

test("sin request, la URL sale del mensaje; sin URL, queda vacía y se avisa como siempre", () => {
    const fromMessage = runReport({ execution: { error: { message: 'POST "https://chatwoot-test3.simpliaconsulting.com/api" falló' } } });
    assert.equal(fromMessage.request_url, "https://chatwoot-test3.simpliaconsulting.com/api");

    const trigger = runReport({ trigger: { error: { message: "cron no arrancó" } }, workflow: { name: "campañas" } });
    assert.equal(trigger.request_url, null);
    assert.equal(trigger.failure_kind, "trigger");
});

test("el registro va antes de decidir, y solo un Chatwoot de prueba que no responde calla el aviso", () => {
    assert.deepEqual(targetsOf("Build Error Report"), ["Log Error"]);
    assert.deepEqual(targetsOf("Log Error"), [TEST_CHATWOOT_NODES.find]);
    assert.deepEqual(targetsOf(TEST_CHATWOOT_NODES.find), [TEST_CHATWOOT_NODES.route]);
    assert.deepEqual(targetsOf(TEST_CHATWOOT_NODES.route, 0), [TEST_CHATWOOT_NODES.probe]);
    assert.deepEqual(targetsOf(TEST_CHATWOOT_NODES.route, 1), [TARGETS_NODE], "cualquier otro destino avisa directo");
    assert.deepEqual(targetsOf(TEST_CHATWOOT_NODES.probe), [TEST_CHATWOOT_NODES.record]);
    assert.deepEqual(targetsOf(TEST_CHATWOOT_NODES.record), [TEST_CHATWOOT_NODES.gate]);
    assert.deepEqual(targetsOf(TEST_CHATWOOT_NODES.gate, 0), [TARGETS_NODE]);
    assert.equal(workflow.connections[TEST_CHATWOOT_NODES.gate].main.length, 1, "la salida «silenciar» no va a ningún lado");
    assert.deepEqual(targetsOf(TARGETS_NODE), ["Notify by Email"]);
});

test("cada paso nuevo falla hacia avisar", () => {
    for (const name of [TEST_CHATWOOT_NODES.find, TEST_CHATWOOT_NODES.probe, TEST_CHATWOOT_NODES.record]) {
        assert.equal(node(name).onError, "continueRegularOutput", `${name} no corta el flujo`);
        assert.equal(node(name).alwaysOutputData, true, `${name} siempre deja un item`);
    }

    const route = ifLeft(TEST_CHATWOOT_NODES.route);
    assert.equal(route.rightValue, "probar");
    assert.deepEqual(route.operator, { type: "string", operation: "equals" });
    assert.equal(evaluate(route.leftValue, {}), "avisar");
    assert.equal(evaluate(route.leftValue, { test_host: null }), "avisar");
    assert.equal(evaluate(route.leftValue, { error: "la base no respondió" }), "avisar");
    assert.equal(evaluate(route.leftValue, { test_host: "chatwoot-test2.simpliaconsulting.com" }), "probar");

    const gate = ifLeft(TEST_CHATWOOT_NODES.gate);
    assert.equal(gate.rightValue, "avisar");
    assert.deepEqual(gate.operator, { type: "string", operation: "equals" });
    for (const json of [{}, { suppress_alert: false }, { suppress_alert: "true" }, { suppress_alert: null }, { error: "timeout" }]) {
        assert.equal(evaluate(gate.leftValue, json), "avisar", `avisa con ${JSON.stringify(json)}`);
    }
    assert.equal(evaluate(gate.leftValue, { suppress_alert: true }), "silenciar");
});

test("la sonda va solo al host que devolvió la base, con el mismo límite que chatwoot-sync", () => {
    const probe = node(TEST_CHATWOOT_NODES.probe);
    assert.equal(probe.parameters.url, "=https://{{ $json.test_host }}/api");
    assert.equal(probe.parameters.method ?? "GET", "GET");
    assert.equal(probe.parameters.options.timeout, TEST_CHATWOOT_PROBE_TIMEOUT_MS);
    assert.equal(TEST_CHATWOOT_PROBE_TIMEOUT_MS, TEST_INSTANCE_PROBE_TIMEOUT_MS);
    assert.deepEqual(probe.parameters.options.response.response, { fullResponse: true, neverError: true, responseFormat: "autodetect" });
    assert.equal(probe.retryOnFail, undefined, "sin reintentos: es una sonda de 5 s");

    const find = node(TEST_CHATWOOT_NODES.find);
    assert.match(find.parameters.query, /public\.n8n_error_test_chatwoot_host\(\$1::text\)/);
    assert.deepEqual(
        evaluate(find.parameters.options.queryReplacement, {}, { "Build Error Report": { request_url: "https://x/api" } }),
        ["https://x/api"],
    );
    assert.deepEqual(find.credentials, node("Log Error").credentials);
    assert.deepEqual(node(TEST_CHATWOOT_NODES.record).credentials, node("Log Error").credentials);
});

test("la decisión recibe estado, cuerpo y error de la sonda tal como los deja n8n", () => {
    const record = node(TEST_CHATWOOT_NODES.record);
    assert.match(record.parameters.query, /public\.n8n_error_record_test_chatwoot_probe\(\$1::text, \$2::integer, \$3::text, \$4::text\) as suppress_alert/);
    const nodes = { [TEST_CHATWOOT_NODES.find]: { test_host: "chatwoot-test1.simpliaconsulting.com" } };
    const args = (json) => evaluate(record.parameters.options.queryReplacement, json, nodes);

    const alive = args({ statusCode: 200, body: { version: "4.19.1", data_services: "ok" } });
    assert.deepEqual(alive, ["chatwoot-test1.simpliaconsulting.com", 200, '{"version":"4.19.1","data_services":"ok"}', null]);

    assert.deepEqual(args({ statusCode: 404, body: "404 page not found" }),
        ["chatwoot-test1.simpliaconsulting.com", 404, "404 page not found", null]);
    assert.deepEqual(args({ error: { message: "connect ECONNREFUSED 149.28.111.219:443" } }),
        ["chatwoot-test1.simpliaconsulting.com", null, null, "connect ECONNREFUSED 149.28.111.219:443"]);
    assert.equal(args({ statusCode: 200, body: "x".repeat(9000) })[2].length, 4000);
});

test("la regla vive en la base: solo los 5 hosts, y solo el dueño de la función la llama", () => {
    const sql = read(MIGRATION);
    const host = sql.slice(sql.indexOf("create or replace function public.n8n_error_test_chatwoot_host"));
    assert.match(host, /from public\.chatwoot_test_instances t\s+where t\.host = public\.chatwoot_url_host\(p_request_url\)/);

    const decide = sql.slice(
        sql.indexOf("create or replace function public.n8n_error_record_test_chatwoot_probe"),
        sql.indexOf("revoke all on function public.n8n_error_record_test_chatwoot_probe"),
    );
    assert.match(decide, /if v_host is null then\s+return false;/, "otro host nunca calla un aviso");
    assert.match(decide, /p_status between 200 and 299/);
    assert.match(decide, /jsonb_typeof\(v_body -> 'version'\) = 'string'/);
    assert.match(decide, /v_body ->> 'data_services' = 'ok'/);
    assert.match(decide, /perform public\.record_chatwoot_test_instance_probe\(v_host, v_reachable, v_error\);/);
    assert.match(decide, /return not v_reachable;/);

    for (const signature of ["n8n_error_test_chatwoot_host(text)", "n8n_error_record_test_chatwoot_probe(text, integer, text, text)"]) {
        assert.ok(sql.includes(`revoke all on function public.${signature} from public, anon, authenticated;`), signature);
        assert.ok(sql.includes(`grant execute on function public.${signature} to service_role;`), signature);
    }
});

// Desplegado en producción el 2026-12-13 (ENTORNO_DE_PRUEBAS.md §10.6): lo versionado ya es lo vivo, así que
// el generador no debe cambiar nada. Si un cambio nuevo del generador hace fallar esto, es lo esperado: se
// despliega con --apply, se exporta, y esta prueba vuelve a pasar.
test("el flujo versionado ya está desplegado: el generador lo deja igual y conserva sticky notes e ids", () => {
    const versioned = JSON.parse(read(VERSIONED_FILE));
    let next = 0;
    const desired = desiredFrom(versioned, () => `nuevo-${++next}`);
    assert.equal(stickies(desired), stickies(versioned), "las sticky notes vivas quedan tal cual");
    for (const current of versioned.nodes) {
        assert.equal(desired.nodes.find((item) => item.name === current.name)?.id, current.id, `${current.name} conserva su id`);
    }
    for (const name of Object.values(TEST_CHATWOOT_NODES)) {
        assert.ok(versioned.nodes.some((node) => node.name === name), `${name} está desplegado`);
    }
    assert.equal(next, 0, "no crea nodos nuevos");
    assert.deepEqual(
        planChanges(versioned, desired),
        { added: [], removed: [], changed: [], connectionsChanged: false, identityChanged: [] },
    );
});

// La copia de pruebas se quedó en la versión del 2026-10-26 (sin los nodos de los Chatwoot de prueba) y la
// guarda se negaba a actualizarla. Ahora lo vivo se actualiza si es exactamente una versión que estuvo
// versionada; un cambio a mano no coincide con ninguna y detiene el despliegue, como siempre (2026-12-27).
test("lo vivo se actualiza solo si es exactamente una versión que estuvo versionada", () => {
    const current = JSON.parse(read(VERSIONED_FILE));
    const testNodes = new Set(Object.values(TEST_CHATWOOT_NODES));
    const old = { ...current, nodes: current.nodes.filter((item) => !testNodes.has(item.name)) };
    const history = [
        { commit: "nueva", date: "2026-12-13", workflow: current },
        { commit: "vieja", date: "2026-10-26", workflow: old },
    ];
    // Ids y posiciones distintos no cuentan: es la versión vieja.
    const live = { ...old, nodes: old.nodes.map((item) => ({ ...item, id: `vivo-${item.name}`, position: [0, 0] })) };
    assert.equal(matchingVersion(live, history)?.commit, "vieja");
    assert.equal(matchingVersion(current, history)?.commit, "nueva");

    // Un parámetro cambiado a mano: no es ninguna versión.
    const touched = structuredClone(live);
    const edited = touched.nodes.find((item) => item.type !== "n8n-nodes-base.stickyNote");
    edited.parameters = { ...edited.parameters, cambiadoAMano: true };
    assert.equal(matchingVersion(touched, history), null);

    // Una versión que no se puede armar para el entorno se salta: no rompe ni coincide.
    const toLive = (workflow) => {
        if (workflow === old) throw new Error("no se arma para pruebas");
        return workflow;
    };
    assert.equal(matchingVersion(live, history, toLive), null);
});

test("la historia sale de git, de la versión más nueva a la más vieja", () => {
    const calls = [];
    const saved = { nueva: { nodes: [], connections: {} }, vieja: { nodes: [], connections: { a: {} } } };
    const git = (args) => {
        calls.push(args);
        if (args[0] === "log") return "nueva 2026-12-13\nvieja 2026-10-26\n";
        if (args[0] === "show") return JSON.stringify(saved[args[1].split(":")[0]]);
        throw new Error(`git inesperado: ${args.join(" ")}`);
    };
    const history = versionedHistory(git);
    assert.deepEqual(history.map(({ commit, date }) => [commit, date]), [["nueva", "2026-12-13"], ["vieja", "2026-10-26"]]);
    assert.deepEqual(history[1].workflow, saved.vieja);
    assert.deepEqual(calls[0], ["log", "--format=%H %ad", "--date=short", "--", VERSIONED_FILE]);
    assert.deepEqual(calls[1], ["show", `nueva:${VERSIONED_FILE}`]);
});

// Pruebas terminaba con otros `id` y `webhookId` que producción aunque se comportara igual: los nodos nuevos
// recibían un id al azar y n8n pone el `webhookId` del correo y de WhatsApp al guardar. `export --check` de
// pruebas daba DRIFT por eso (2026-12-27). Ahora la identidad sale de lo versionado, después de lo vivo y, si el
// nodo es nuevo, de su nombre.
test("la identidad de cada nodo sale de lo versionado, después de lo vivo y después de su nombre", () => {
    const versioned = JSON.parse(read(VERSIONED_FILE));
    const testNodes = new Set(Object.values(TEST_CHATWOOT_NODES));
    const email = versioned.nodes.find((node) => node.type === "n8n-nodes-base.gmail");
    assert.ok(email?.webhookId, "el nodo de correo versionado trae su webhookId");

    // Una copia vieja: sin los nodos de los Chatwoot de prueba y con otra identidad en el nodo de correo.
    const live = {
        ...versioned,
        nodes: versioned.nodes
            .filter((node) => !testNodes.has(node.name))
            .map((node) => (node.name === email.name ? { ...node, id: "vivo-correo", webhookId: "vivo-webhook" } : node)),
    };
    const desired = desiredFrom(live, stableNodeId, versioned);
    for (const node of versioned.nodes.filter((item) => item.type !== "n8n-nodes-base.stickyNote")) {
        const built = desired.nodes.find((item) => item.name === node.name);
        assert.equal(built.id, node.id, `${node.name}: el id de lo versionado`);
        assert.equal(built.webhookId, node.webhookId, `${node.name}: el webhookId de lo versionado`);
    }
    const plan = planChanges(live, desired);
    assert.deepEqual(plan.identityChanged, [email.name]);
    assert.deepEqual(plan.added.sort(), [...testNodes].sort());

    // Sin referencia: la identidad viva se conserva y un nodo nuevo recibe el id de su nombre, igual en cada entorno.
    const alone = desiredFrom(live);
    assert.equal(alone.nodes.find((node) => node.name === email.name).webhookId, "vivo-webhook");
    for (const name of testNodes) {
        assert.equal(alone.nodes.find((node) => node.name === name).id, stableNodeId(name));
    }
    assert.match(stableNodeId("Probe Test Chatwoot"), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.notEqual(stableNodeId("Probe Test Chatwoot"), stableNodeId("Alert Needed?"));
    assert.equal(stableNodeId("Alert Needed?"), stableNodeId("Alert Needed?"));
});
