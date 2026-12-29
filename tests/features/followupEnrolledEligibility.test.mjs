/**
 * Seguimiento automático desde el Historial, lado n8n (`scripts/n8n_followup_campaigns_workflow.mjs`, SIN APLICAR en
 * ningún entorno): el IF «Lead Still Eligible?» deja pasar `en_historial` solo cuando el reclamo trae `enrolled = true`
 * (`claim_due_followups` v2, migración 20261221180000). Se evalúa la expresión real del flujo generado, no una copia.
 *   1. Un lead normal sigue pasando; uno con `en_historial` y sin inscripción NO pasa (como hasta ahora).
 *   2. Con `enrolled = true`, un lead del Historial pasa.
 *   3. La inscripción NO levanta lo demás: una etiqueta de otra bandeja, una venta o `agente` marcado (lo lleva una
 *      persona) siguen cortando el envío.
 *   4. Con el reclamo anterior (sin la columna) la expresión se comporta como antes: aplicar el flujo ANTES que la
 *      migración no envía nada de más.
 *   5. La expresión sigue leyendo de `$json.body.*` (con `fullResponse`) y toma `enrolled` del item emparejado.
 * Datos sintéticos: ningún correo, teléfono ni id real.
 */
import assert from "node:assert/strict";
import { buildWorkflow, TERMINAL_LABELS } from "../../scripts/n8n_followup_campaigns_workflow.mjs";

const test = async (name, fn) => {
    try {
        await fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

const node = buildWorkflow().nodes.find((item) => item.name === "Lead Still Eligible?");
assert.ok(node, "falta el nodo «Lead Still Eligible?»");
const expression = node.parameters.conditions.conditions[0].leftValue;
const source = expression.replace(/^=\{\{\s*/, "").replace(/\s*\}\}$/, "");

/** Evalúa la expresión del flujo con la conversación de Chatwoot y la fila del reclamo que le llegan. */
const eligible = ({ labels = [], customAttributes = {}, agente = false, claimRow = { enrolled: false } } = {}) => {
    const json = { body: { labels, custom_attributes: customAttributes, meta: { sender: { custom_attributes: { agente } } } } };
    const dollar = (name) => {
        assert.equal(name, "Claim Due Follow-ups", "el reclamo es el nodo de donde sale `enrolled`");
        return { item: { json: claimRow } };
    };
    return new Function("$json", "$", `return ${source};`)(json, dollar);
};

await test("un lead normal pasa y uno cerrado por una persona (en_historial) no, como hasta ahora", () => {
    assert.equal(eligible({ labels: ["interesado"] }), true);
    assert.equal(eligible({ labels: ["interesado"], customAttributes: { en_historial: true } }), false);
    assert.equal(eligible({ labels: ["interesado"], customAttributes: { en_historial: "true" } }), false);
});

await test("un lead del Historial inscrito (enrolled = true) pasa", () => {
    assert.equal(eligible({ labels: ["interesado"], customAttributes: { en_historial: true }, claimRow: { enrolled: true } }), true);
    assert.equal(eligible({ labels: ["solicita_informacion"], customAttributes: { en_historial: "true" }, claimRow: { enrolled: true } }), true);
});

await test("la inscripción no levanta lo demás: etiquetas de otra bandeja, ventas y un humano que lo lleva", () => {
    const enrolled = { enrolled: true };
    for (const label of TERMINAL_LABELS) {
        assert.equal(
            eligible({ labels: [label], customAttributes: { en_historial: true }, claimRow: enrolled }),
            false,
            `${label} no puede recibir seguimiento aunque esté inscrito`,
        );
    }
    assert.equal(eligible({ labels: ["interesado"], customAttributes: { en_historial: true }, agente: true, claimRow: enrolled }), false);
});

await test("con el reclamo anterior (sin la columna enrolled) se comporta como antes", () => {
    assert.equal(eligible({ labels: ["interesado"], customAttributes: { en_historial: true }, claimRow: {} }), false);
    assert.equal(eligible({ labels: ["interesado"], claimRow: {} }), true);
});

await test("lee de $json.body (fullResponse) y el valor de enrolled sale del item emparejado del reclamo", () => {
    assert.match(expression, /\$json\.body\.meta/);
    assert.match(expression, /\$json\.body\.labels/);
    assert.doesNotMatch(expression, /\$json\.meta|\$json\.labels/);
    assert.match(expression, /\$\('Claim Due Follow-ups'\)\.item\.json\.enrolled === true/);
    assert.ok(expression.startsWith("={{") && expression.endsWith("}}"), "una expresión sin {{ }} se guardaría como texto literal");
});

if (process.exitCode) process.exit(process.exitCode);
