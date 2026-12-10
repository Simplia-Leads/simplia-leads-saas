// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-11-18). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// «Pedir datos antes de pasar al equipo» (citas y reuniones, 2026-11-18). Una opción que deriva puede pedir
// datos antes; el runtime marca esa etapa de datos con `handoffAfterData`. Decisión del dueño: no se cobra
// como SQL salvo que el cliente pida una persona. n8n:
//   - PIPELINE_STAGE_MATCHER: con la marca, la etapa es `tiene_dudas` y no `interesado` (que se cobra).
//     Sin esto, la etapa de datos ponía `interesado` y la derivación final lo conservaba (`qualifiedBefore`).
//   - QUALIFICATION_DIRECT_REPLY: la transición no habla de coordinar una cita o reunión.
// Uso: node scripts/n8n_handoff_after_data_2026-11-18.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_handoff_after_data_2026-11-18.mjs --apply
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

export const MARK = "HANDOFF_AFTER_DATA_2026_11_18";

const STAGE_OLD = "else if (action === 'ready_to_book' || status === 'qualified' || status === 'bypass') runtimeStage = 'interesado';";
const STAGE_NEW = `// ${MARK}: datos antes de pasar al equipo por una opción configurada; no es SQL salvo que pida una persona.
else if (runtime.handoffAfterData === true) runtimeStage = 'tiene_dudas';
${STAGE_OLD}`;

const TRANSITION_OLD = "const transitionLine = r.transition === true\n  ? 'Perfecto. Para coordinar su ' + (r.objective === 'appointments' ? 'cita' : 'reunión') + ' con un asesor' + (r.product ? ' sobre ' + r.product : '') + ', necesito algunos datos.'\n  : '';";
const TRANSITION_NEW = `const transitionLine = r.transition === true
  // ${MARK}: sin cita ni reunión que coordinar, los datos son para que el equipo lo contacte.
  ? (r.handoffAfterData === true
    ? 'Perfecto. Para que un asesor de nuestro equipo le contacte' + (r.product ? ' sobre ' + r.product : '') + ', necesito algunos datos.'
    : 'Perfecto. Para coordinar su ' + (r.objective === 'appointments' ? 'cita' : 'reunión') + ' con un asesor' + (r.product ? ' sobre ' + r.product : '') + ', necesito algunos datos.')
  : '';`;

const replaceOnce = (code, oldText, newText, label) => {
    assert.equal(code.split(oldText).length, 2, `${label}: texto inesperado`);
    return code.replace(oldText, () => newText);
};

export const patchWorkflow = (workflow) => {
    const matcher = workflow.nodes.find((item) => item.name === "PIPELINE_STAGE_MATCHER");
    const reply = workflow.nodes.find((item) => item.name === "QUALIFICATION_DIRECT_REPLY");
    assert(matcher && reply, "PIPELINE_STAGE_MATCHER o QUALIFICATION_DIRECT_REPLY no encontrados");
    if (matcher.parameters.jsCode.includes(MARK) && reply.parameters.jsCode.includes(MARK)) return workflow;
    matcher.parameters.jsCode = replaceOnce(matcher.parameters.jsCode, STAGE_OLD, STAGE_NEW, "etapa");
    reply.parameters.jsCode = replaceOnce(reply.parameters.jsCode, TRANSITION_OLD, TRANSITION_NEW, "transición");
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_handoff_after_data_2026-11-18.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
