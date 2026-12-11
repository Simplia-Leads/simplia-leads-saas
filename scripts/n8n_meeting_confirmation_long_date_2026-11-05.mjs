// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-11-05). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Una reunión confirmada al cliente no se guardaba si el modelo escribía su fecha en palabras.
//
// Visto en vivo (testpayhone/VISIT360, sin correo conectado, conversación 25): «jueves, 5 de noviembre
// de 2026 a las 10:30». Sin correo se quitan «Plataforma» e «Invitación enviada a» (§66), así que la
// única segunda marca del extractor era la línea «Reunión agendada» con fecha ISO (§75). No coincidió:
// el cliente recibió «registrada» y no se creó ninguna fila, sin ningún error.
//
// La fecha del negocio («Para el equipo: 2026-11-05 a las 10:30») sigue en ISO y es la que se guarda,
// así que también vale como marca. Citas no tiene el problema: reconoce la fecha en cualquier formato.
//
// Uso: node scripts/n8n_meeting_confirmation_long_date_2026-11-05.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_meeting_confirmation_long_date_2026-11-05.mjs --apply
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

export const MARKER = "CONFIRMATION_LONG_DATE_2026_11_05";
const NODE = "EXTRACT_CONFIRMATION_TEMPLATE";
export const OLD = String.raw`const hasMeetingDateLine = /reunion agendada\s+\d{4}-\d{2}-\d{2} a las \d{1,2}\s\d{2}/.test(normalizedLatestMessage);`;
export const NEW = String.raw`// ${MARKER}: el modelo puede escribir la fecha del cliente en palabras; la del negocio sigue en ISO y es la que se guarda.
const hasMeetingDateLine = /(?:reunion agendada|para el equipo)\s+\d{4}-\d{2}-\d{2} a las \d{1,2}\s\d{2}/.test(normalizedLatestMessage);`;

// Solo reuniones lleva ese detector: en citas no hay nada que cambiar.
export const patchWorkflow = (workflow) => {
    const extractor = workflow.nodes.find((node) => node.name === NODE);
    assert(extractor?.parameters?.jsCode, `${NODE} no encontrado`);
    if (!extractor.parameters.jsCode.includes(OLD)) return workflow;
    extractor.parameters.jsCode = extractor.parameters.jsCode.replace(OLD, () => NEW);
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_meeting_confirmation_long_date_2026-11-05.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        const before = JSON.stringify(workflow);
        patchWorkflow(workflow);
        if (JSON.stringify(workflow) !== before) {
            await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
            console.log(`${name}: inventario local actualizado`);
        } else {
            console.log(`${name}: sin cambios`);
        }
    }
}
