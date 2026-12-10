// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-28). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Elegir la cita a cancelar también con «la 1», «cita número 1», «quiero cancelar la cita 1» (2026-10-28).
//
// Visto en vivo (Coriesgos, escenario C16): tras «¿Cuál desea cancelar? Responda únicamente con el
// número», el cliente escribió «Quiero cancelar la cita número 1» y el asistente volvió a mostrar
// la lista, una y otra vez. El filtro `Does it contain only one number?` solo dejaba pasar un mensaje
// que fuera EXACTAMENTE un número (o un «sí»).
//
// Solo se amplía lo que cuenta como respuesta: unas pocas palabras de relleno y un número de 1-2
// dígitos al final («cita 2026» o «el 30 de octubre» siguen sin contar). Este filtro solo recibe
// mensajes cuando el turno anterior fue la lista de citas, así que no afecta a otras respuestas.
//
// Uso: node scripts/n8n_cancel_number_lenient_2026-10-28.mjs [--write-local] [--apply]
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const apply = process.argv.includes("--apply");
const writeLocal = process.argv.includes("--write-local");
const token = process.env.N8N_API_KEY || process.env.N8N_API_TOKEN;
if (apply) assert(token, "N8N_API_KEY or N8N_API_TOKEN is required");

const targets = [{ name: "citas", id: "AxLLw9gXslVlv4Mn" }];
export const MARKER = "CANCEL_NUMBER_LENIENT_2026_10_28";
const GATE = "Does it contain only one number?";
const PICKER = "Which appointment do you want to delete?";
export const OLD_REGEX = "^(?:\\d{1,2}|[Ss][IiÍí]|[Ss][IiÍí],? (?:confirmo|por favor|canc[eé]lela)|[Cc]onfirmo)\\.?$";
export const NEW_REGEX = "^(?:\\d{1,2}|(?:(?:quiero|deseo|elijo|cancelar|cancela|la|el|opci[oó]n|cita|reuni[oó]n|n[uú]mero|n[oº°]\\.?|#|por favor)[\\s,]*){1,6}\\d{1,2}(?:[\\s,]*por favor)?|[Ss][IiÍí]|[Ss][IiÍí],? (?:confirmo|por favor|canc[eé]lela)|[Cc]onfirmo)\\.?$";
const OLD_LEFT = "={{ String($('Message & Date').first().json.message || '').trim() }}";
const NEW_LEFT = "={{ String($('Message & Date').first().json.message || '').trim().toLowerCase() }}";
const OLD_PARSE = "const number = parseInt(msg, 10) ||";
const NEW_PARSE = `// ${MARKER}: «cita número 1» / «la 1» también eligen la cita 1.\nconst number = parseInt((msg.match(/(?:^|\\D)(\\d{1,2})(?:\\D|$)/) || [])[1], 10) ||`;

const api = async (method, id, payload) => {
    const response = await fetch(`https://n8n-padre.simpliaconsulting.com/api/v1/workflows/${id}`, {
        method,
        headers: { "X-N8N-API-KEY": token, ...(payload ? { "Content-Type": "application/json" } : {}) },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    const body = await response.text();
    if (!response.ok) throw new Error(`${method} ${id}: HTTP ${response.status} ${body.slice(0, 200)}`);
    return JSON.parse(body);
};

export const patchWorkflow = (workflow) => {
    const gate = workflow.nodes.find((n) => n.name === GATE);
    const picker = workflow.nodes.find((n) => n.name === PICKER);
    assert(gate && picker?.parameters?.jsCode, "nodos de cancelación no encontrados");
    if (picker.parameters.jsCode.includes(MARKER)) return workflow;
    const condition = gate.parameters.conditions.conditions[0];
    assert.equal(condition.rightValue, OLD_REGEX, "regex del filtro cambió: revisar antes de parchear");
    assert.equal(condition.leftValue, OLD_LEFT, "expresión del filtro cambió: revisar antes de parchear");
    assert.equal(picker.parameters.jsCode.split(OLD_PARSE).length, 2, "ancla de parseo no encontrada exactamente una vez");
    condition.rightValue = NEW_REGEX;
    condition.leftValue = NEW_LEFT;
    picker.parameters.jsCode = picker.parameters.jsCode.replace(OLD_PARSE, () => NEW_PARSE);
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_cancel_number_lenient_2026-10-28.mjs")) {
    for (const target of targets) {
        const file = `n8n/workflows/${target.name}.json`;
        if (writeLocal) {
            await writeFile(file, `${JSON.stringify(patchWorkflow(JSON.parse(await readFile(file, "utf8"))), null, 2)}\n`);
            console.log(`${target.name}: inventario local actualizado`);
        }
        if (apply) {
            const remote = await api("GET", target.id);
            assert(remote.active, `${target.name}: workflow inactive`);
            await mkdir("scripts/.n8n_backups", { recursive: true });
            await writeFile(join("scripts/.n8n_backups", `${target.name}_pre_cancel_number_lenient_${Date.now()}.json`), JSON.stringify(remote, null, 2));
            patchWorkflow(remote);
            const settings = { ...remote.settings };
            delete settings.binaryMode;
            delete settings.availableInMCP;
            await api("PUT", target.id, { name: remote.name, nodes: remote.nodes, connections: remote.connections, settings });
            const verified = await api("GET", target.id);
            assert(verified.active && verified.nodes.find((n) => n.name === PICKER)?.parameters?.jsCode?.includes(MARKER));
            console.log(`${target.name}: cancelación por número tolerante, desplegada y activa`);
        }
    }
}
