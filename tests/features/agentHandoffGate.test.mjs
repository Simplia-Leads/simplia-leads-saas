/**
 * «Seguimiento manual» calla al asistente (incidente del 2026-12-23, Metrovalores; N8N_WORKFLOW.md §18).
 *
 * La app marca el atributo de contacto `agente` y el IF `Agent?` de citas y reuniones debe cortar. Desde el
 * 2026-11-05 lo leía de `Incoming Message?`, que corre después de `BOT_DELIVERY_CLAIM` (Postgres, salida
 * `{ first_time }`): la lectura daba `undefined`, n8n lo trataba como «falso» y el asistente respondía igual. Con la
 * casilla marcada en la conversación 90 respondió tres mensajes seguidos.
 *
 * La prueba evalúa la condición viva con el ítem real que tiene cada nodo, no un texto: así falla con el código
 * anterior y con cualquier otro nodo que se meta entre el Webhook y el IF.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { bodyReadsAfterDeliveryClaim, nodesAfterDeliveryClaim } from "../../scripts/n8n/agent-gate.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const workflow = (name) => JSON.parse(readFileSync(path.join(root, "n8n", "workflows", `${name}.json`), "utf8"));
const node = (w, name) => {
    const found = w.nodes.find((item) => item.name === name);
    assert.ok(found, `falta el nodo ${name}`);
    return found;
};

/** El cuerpo que guarda `bot_event_deliveries` y reenvía `bot-delivery-worker` (sintético). */
const chatwootBody = (agente) => {
    const customAttributes = agente === undefined ? {} : { agente };
    return {
        event: "message_created",
        message_type: "incoming",
        content: "Vender",
        sender: { id: 1, type: "contact", custom_attributes: customAttributes },
        conversation: { id: 90, meta: { sender: { id: 1, custom_attributes: customAttributes } }, messages: [{ conversation_id: 90 }] },
    };
};

/**
 * `$('Nodo')` como lo ve n8n en ese punto: el Webhook trae `{ body }`; todo lo que corre después de
 * `BOT_DELIVERY_CLAIM` trae la fila de esa consulta (y lo que `Variables` le agrega), nunca `body`.
 */
const nodeAccessor = (w, body) => {
    const after = nodesAfterDeliveryClaim(w);
    return (name) => {
        const json = name === "Webhook"
            ? { headers: {}, body }
            : after.has(name) ? { first_time: true, url_chatwoot: "https://chatwoot.example.test" } : {};
        return { first: () => ({ json }), last: () => ({ json }), item: { json }, all: () => [{ json }] };
    };
};

/** Condición del IF de n8n (filtro v2, tipo booleano): `true`/`false` sobre el valor; la validación estricta exige booleano. */
const agentGateContinues = (w, body) => {
    const condition = node(w, "Agent?").parameters.conditions.conditions[0];
    assert.equal(condition.operator.type, "boolean");
    assert.equal(condition.operator.operation, "false", "Agent? sigue (salida 0) solo si NO hay seguimiento manual");
    const expression = String(condition.leftValue).replace(/^=\{\{\s*/, "").replace(/\s*\}\}$/, "");
    const value = new Function("$", `return (${expression});`)(nodeAccessor(w, body));
    assert.equal(typeof value, "boolean", `Agent? debe evaluar un booleano y evaluó ${JSON.stringify(value)}: vacío se lee como «falso» y el asistente nunca calla`);
    return value === false;
};

for (const name of ["citas", "reuniones"]) {
    const w = workflow(name);

    test(`${name}: con «Seguimiento manual» marcado, Agent? corta; sin marcar o sin el atributo, sigue`, () => {
        assert.equal(agentGateContinues(w, chatwootBody(true)), false, "agente = true → el asistente calla");
        assert.equal(agentGateContinues(w, chatwootBody("true")), false, "agente = 'true' (texto) → calla");
        assert.equal(agentGateContinues(w, chatwootBody(false)), true, "agente = false → responde");
        assert.equal(agentGateContinues(w, chatwootBody(undefined)), true, "contacto nuevo sin el atributo → responde");
    });

    test(`${name}: Agent? sigue a la salida 0 hacia CHANNEL y corta en la 1`, () => {
        const outputs = w.connections["Agent?"].main.map((branch) => branch.map((link) => link.node));
        assert.deepEqual(outputs[0], ["CHANNEL"]);
        assert.ok(!outputs[1].includes("CHANNEL"));
    });

    test(`${name}: ningún nodo lee .json.body de un nodo que corre después de BOT_DELIVERY_CLAIM`, () => {
        assert.deepEqual(bodyReadsAfterDeliveryClaim(w), []);
    });

    test(`${name}: el aviso fuera de horario respeta el seguimiento manual leyendo el Webhook`, () => {
        const code = node(w, "OUT_OF_HOURS_NOTICE").parameters.jsCode;
        const line = code.split("\n").find((item) => /^\s*try \{.*personAttending =/.test(item));
        assert.ok(line, "OUT_OF_HOURS_NOTICE decide personAttending");
        assert.match(line, /\$\('Webhook'\)\.first\(\)\.json\.body/);
        assert.doesNotMatch(line, /Incoming Message\?/);
    });
}

test("la regla genérica detecta la lectura vieja (para que no vuelva)", () => {
    const w = workflow("reuniones");
    const broken = JSON.parse(JSON.stringify(w));
    node(broken, "Agent?").parameters.conditions.conditions[0].leftValue =
        "={{ $('Incoming Message?').first().json.body.sender.custom_attributes.agente }}";
    assert.deepEqual(bodyReadsAfterDeliveryClaim(broken).filter((item) => item.startsWith("Agent?")), ["Agent? ← Incoming Message?"]);
});
