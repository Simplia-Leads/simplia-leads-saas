// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-11-06). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Dos diferencias de reuniones frente a citas, encontradas al reescribir N8N_WORKFLOW.md (2026-11-06).
//
//   Save, Get_Messages, Delete storage
//       La clave de Redis era solo conversation_id. Chatwoot numera por cuenta, así que dos negocios con el mismo número,
//       dentro de la misma espera de agrupación, compartían buffer: uno podía responder lo que escribió el cliente del otro.
//
//   Answer 5
//       Estaba deshabilitado, sin motivo registrado: quien mandaba solo un enlace o mencionaba en una historia no recibía respuesta.
//
// Citas ya estaba así, y el parche no le cambia nada.
// Uso: node scripts/n8n_reuniones_redis_answer5_2026-11-06.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_reuniones_redis_answer5_2026-11-06.mjs --apply
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

const TENANT_KEY = "={{ $('Variables').first().json.project_id + '::' + $('Variables').first().json.conversation_id.toString() }}";
const BARE_KEY = "={{ $('Variables').first().json.conversation_id }}";
const REDIS_NODES = [["Save", "list"], ["Get_Messages", "key"], ["Delete storage", "key"]];

export const patchWorkflow = (workflow) => {
    for (const [name, field] of REDIS_NODES) {
        const node = workflow.nodes.find((item) => item.name === name);
        assert(node, `${name} no encontrado`);
        if (node.parameters[field] === TENANT_KEY) continue;
        assert.equal(node.parameters[field], BARE_KEY, `${name}: clave inesperada`);
        node.parameters[field] = TENANT_KEY;
    }
    const answer = workflow.nodes.find((item) => item.name === "Answer 5");
    assert(answer, "Answer 5 no encontrado");
    delete answer.disabled;
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_reuniones_redis_answer5_2026-11-06.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
