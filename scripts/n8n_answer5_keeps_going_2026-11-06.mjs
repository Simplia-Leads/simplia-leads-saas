// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-11-06). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Answer 5 (citas y reuniones): quien manda solo un enlace o menciona en una historia recibía «¡Hola! Muchas gracias por compartir
// su contenido… ¡Hasta pronto!», aunque estuviera a mitad de una conversación. Ahora dice qué pasa y deja la puerta abierta:
// su siguiente mensaje retoma donde iba, porque esta rama no toca el motor de calificación.
// Uso: node scripts/n8n_answer5_keeps_going_2026-11-06.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_answer5_keeps_going_2026-11-06.mjs --apply
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

const OLD_TEXT = String.raw`¡Hola!\nMuchas gracias por compartir su contenido con nosotros y por tenernos en cuenta.\nEstamos listos para apoyarle en todo lo que pueda necesitar.\n¡Hasta pronto!`;
const NEW_TEXT = String.raw`Gracias por compartirlo. Por aquí no puedo abrir enlaces ni historias.\nCuénteme en un mensaje qué necesita y con gusto le ayudo.`;

export const patchWorkflow = (workflow) => {
    const node = workflow.nodes.find((item) => item.name === "Answer 5");
    assert(node, "Answer 5 no encontrado");
    if (node.parameters.jsonBody.includes(NEW_TEXT)) return workflow;
    assert.equal(node.parameters.jsonBody.split(OLD_TEXT).length, 2, "Answer 5: texto inesperado");
    node.parameters.jsonBody = node.parameters.jsonBody.replace(OLD_TEXT, () => NEW_TEXT);
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_answer5_keeps_going_2026-11-06.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
