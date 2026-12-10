// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-11-05). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Mapa de la conversación, fase 2 (citas y reuniones). Quien pidió una persona puede seguir agendando, y
// hay que decírselo. El motor informa si de verdad puede (`bookingAvailable`, canResumeBooking):
//
//   QUALIFICATION_DIRECT_REPLY  el aviso de derivación agrega «Si prefiere agendar ahora mismo, dígamelo…»
//   BOT_BUILD_REQUEST           el modelo tenía prohibido ofrecer agendamiento a un derivado; si el cliente
//                               pregunta si puede, ahora puede decir que sí.
//
// Uso: node scripts/n8n_conversation_map_fase2_2026-11-05.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_conversation_map_fase2_2026-11-05.mjs --apply
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

export const MARKER = "CONVERSATION_MAP_FASE2_2026_11_05";

const OLD_HANDOFF_TEXT = "const handoffText = 'Gracias por contarnos.";
const NEW_HANDOFF_TEXT = `// ${MARKER}: la derivación no le cierra la puerta: si puede agendar, se le dice.
const resumeLine = r.bookingAvailable === true ? '\\n\\nSi prefiere agendar ahora mismo, dígamelo y seguimos por aquí.' : '';
` + OLD_HANDOFF_TEXT;
const OLD_PENDING = "output = 'Ya le avisé a nuestro equipo y una persona le escribirá por este mismo chat. Mientras tanto, si tiene cualquier pregunta sobre nuestros productos, con gusto le respondo.';";
const NEW_PENDING = "output = 'Ya le avisé a nuestro equipo y una persona le escribirá por este mismo chat. Mientras tanto, si tiene cualquier pregunta sobre nuestros productos, con gusto le respondo.' + resumeLine;";
const OLD_ELSE = "  output = handoffText;\n}";
const NEW_ELSE = "  output = handoffText + resumeLine;\n}";

const OLD_NO_SLOTS = "no inventes qué se necesita y no prometas plazos.'";
const NEW_NO_SLOTS = "no inventes qué se necesita y no prometas plazos.' + (runtime.bookingAvailable === true ? ' Si pregunta si puede agendar ahora mismo, dile que sí: basta con que lo diga y siguen por este chat.' : '')";

const replaceOnce = (node, oldText, newText) => {
    assert.equal(node.parameters.jsCode.split(oldText).length, 2, `${node.name}: el ancla no aparece exactamente una vez: ${oldText}`);
    node.parameters.jsCode = node.parameters.jsCode.replace(oldText, () => newText);
};

export const patchWorkflow = (workflow) => {
    const node = (name) => {
        const found = workflow.nodes.find((item) => item.name === name);
        assert(found?.parameters?.jsCode, `${name} no encontrado`);
        return found;
    };
    const reply = node("QUALIFICATION_DIRECT_REPLY");
    if (!reply.parameters.jsCode.includes(MARKER)) {
        replaceOnce(reply, OLD_HANDOFF_TEXT, NEW_HANDOFF_TEXT);
        replaceOnce(reply, OLD_PENDING, NEW_PENDING);
        replaceOnce(reply, OLD_ELSE, NEW_ELSE);
    }
    const build = node("BOT_BUILD_REQUEST");
    if (!build.parameters.jsCode.includes("runtime.bookingAvailable")) replaceOnce(build, OLD_NO_SLOTS, NEW_NO_SLOTS);
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_conversation_map_fase2_2026-11-05.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
