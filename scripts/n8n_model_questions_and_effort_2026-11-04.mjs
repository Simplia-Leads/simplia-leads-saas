// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-11-04). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Segundo parche del 2026-11-04 (citas y reuniones), tras la primera conversación en vivo.
//
//   BOT_PARSE_RESPONSE  con una pregunta pendiente, el modelo no puede escribir preguntas propias: en
//                       PRODESEG salió «¿podría indicarme qué tipo de seguro…? ¿Cuál opción prefiere?»
//                       encima de la pregunta real. El filtro anterior solo miraba líneas enteras.
//   BOT_BUILD_REQUEST   gpt-6 con reasoning_effort "none": acierta igual que "low", responde antes y
//                       cuesta menos, y no admite "minimal". Con gpt-4.1-mini no cambia nada.
//
// Uso: node scripts/n8n_model_questions_and_effort_2026-11-04.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_model_questions_and_effort_2026-11-04.mjs --apply
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

const MARKER = "MODEL_QUESTIONS_2026_11_04";
const OLD_EFFORT = "...(isReasoningModel ? { reasoning_effort: 'low' } : { temperature: TEMPERATURE })";
const NEW_EFFORT = "...(isReasoningModel ? { reasoning_effort: /^gpt-6/i.test(MODEL) ? 'none' : 'low' } : { temperature: TEMPERATURE })";
const OLD_TRIM = "  if (askedAt > 0) output = answerLines.slice(0, askedAt).join('\\n').trim();\n";
const NEW_TRIM = OLD_TRIM + "  // " + MARKER + ": tampoco en la misma línea; el sistema agrega la pregunta real justo después.\n"
    + "  output = output.replace(/[^.!?\\n]*¿[^¿?]*\\?[\\s\\p{Extended_Pictographic}️]*/gu, ' ').replace(/[ \\t]{2,}/g, ' ').trim();\n";

export const patchWorkflow = (workflow) => {
    const node = (name) => {
        const found = workflow.nodes.find((item) => item.name === name);
        assert(found?.parameters?.jsCode, name + " no encontrado");
        return found;
    };
    const parse = node("BOT_PARSE_RESPONSE");
    if (!parse.parameters.jsCode.includes(MARKER)) {
        assert.equal(parse.parameters.jsCode.split(OLD_TRIM).length, 2, "BOT_PARSE_RESPONSE: el ancla no aparece exactamente una vez");
        parse.parameters.jsCode = parse.parameters.jsCode.replace(OLD_TRIM, () => NEW_TRIM);
    }
    const build = node("BOT_BUILD_REQUEST");
    if (!build.parameters.jsCode.includes(NEW_EFFORT)) {
        assert.equal(build.parameters.jsCode.split(OLD_EFFORT).length, 2, "BOT_BUILD_REQUEST: el ancla no aparece exactamente una vez");
        build.parameters.jsCode = build.parameters.jsCode.replace(OLD_EFFORT, () => NEW_EFFORT);
    }
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_model_questions_and_effort_2026-11-04.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = "n8n/workflows/" + name + ".json";
        await writeFile(file, JSON.stringify(patchWorkflow(JSON.parse(await readFile(file, "utf8"))), null, 2) + "\n");
        console.log(name + ": inventario local actualizado");
    }
}
