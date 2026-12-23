// «Seguimiento manual» vuelve a callar al asistente (citas y reuniones). Incidente del 2026-12-23 en Metrovalores:
// con la casilla marcada el asistente seguía respondiendo, en todos los contactos. Causa y regla en
// scripts/n8n/agent-gate.mjs; historia en N8N_WORKFLOW.md §18.
//
//   - `Agent?` lee `agente` del Webhook (el contacto del mensaje, o `conversation.meta.sender` si faltara) y evalúa
//     siempre un booleano.
//   - `OUT_OF_HOURS_NOTICE` lee lo mismo del Webhook: fuera de horario, a un lead en seguimiento manual no se le
//     manda el aviso.
//
// Reutilizable en los dos entornos: el despliegue guardado resuelve cuál (docs/operacion/ENTORNO_DE_PRUEBAS.md §14).
//
// Uso: node scripts/n8n_agent_gate_from_webhook.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_agent_gate_from_webhook.mjs --env=produccion --confirmar-produccion --apply
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_agent_gate_from_webhook.mjs --env=pruebas --apply
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { AGENT_GATE_LEFT_VALUE, OUT_OF_HOURS_PERSON_ATTENDING } from "./n8n/agent-gate.mjs";

const OLD_GATE = "={{ $('Incoming Message?').first().json.body.sender.custom_attributes.agente }}";
const OLD_OUT_OF_HOURS = "try { personAttending = $('Incoming Message?').first().json.body?.sender?.custom_attributes?.agente === true; } catch (e) { personAttending = false; }";

export const patchWorkflow = (workflow) => {
    const node = (name) => workflow.nodes.find((item) => item.name === name);
    const gate = node("Agent?");
    const outOfHours = node("OUT_OF_HOURS_NOTICE");
    assert(gate && outOfHours, "Agent? u OUT_OF_HOURS_NOTICE no encontrados");

    const condition = gate.parameters.conditions.conditions[0];
    if (condition.leftValue !== AGENT_GATE_LEFT_VALUE) {
        assert.equal(condition.leftValue, OLD_GATE, "Agent?: condición inesperada");
        assert.equal(condition.operator.operation, "false", "Agent?: operación inesperada");
        condition.leftValue = AGENT_GATE_LEFT_VALUE;
    }

    const code = outOfHours.parameters.jsCode;
    if (!code.includes(OUT_OF_HOURS_PERSON_ATTENDING)) {
        assert.equal(code.split(OLD_OUT_OF_HOURS).length, 2, "OUT_OF_HOURS_NOTICE: texto inesperado");
        outOfHours.parameters.jsCode = code.replace(OLD_OUT_OF_HOURS, () => OUT_OF_HOURS_PERSON_ATTENDING);
    }
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_agent_gate_from_webhook.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
