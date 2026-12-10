// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-11-04). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Conversación 8 de PRODESEG (2026-11-04): la parte de n8n de la corrección, en citas y reuniones.
// El motor y la política de turnos viven en Edge Functions; aquí solo cambia lo que n8n redacta.
//
//   QUALIFICATION_RUNTIME_ADVANCE  «/start» + texto ya no es un saludo (copia de classifyFirstMessage)
//                                  y `booking_unreachable` se responde sin modelo.
//   QUALIFICATION_DIRECT_REPLY     texto cuando se anotó algo que el cliente dijo, cuando reabre y
//                                  cuando ninguna respuesta del árbol lleva a agendar.
//   BOT_BUILD_REQUEST              en derivación no inventa requisitos ni plazos; el modelo lo decide
//                                  el runtime (billing_settings.bot_model), con gpt-4.1-mini de respaldo.
//
// Nunca toca sticky notes. Uso: node scripts/n8n_conversation_reentry_2026-11-04.mjs [--write-local]
// El despliegue va por scripts/n8n_guarded_deploy.mjs, que compara con lo vivo y guarda respaldo.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

export const MARKER = "CONVERSATION_REENTRY_2026_11_04";

const replaceOnce = (code, from, to, label) => {
    assert.equal(code.split(from).length, 2, `${label}: el ancla no aparece exactamente una vez`);
    return code.replace(from, () => to);
};

const patchAdvance = (code) => {
    let next = replaceOnce(code,
        `  // QUESTION_POLISH_2026_10_27: Telegram abre todo chat nuevo con «/start», una apertura sin tema.
  if (/^\\/start\\b/i.test(String(message || '').trim())) return 'greeting';
`,
        `  // ${MARKER}: solo «/start» es una apertura; lo que venga detrás es el mensaje del cliente.
  const withoutCommand = String(message || '').trim().replace(/^\\/start\\b\\s*/i, '');
`, 'advance/start');
    next = replaceOnce(next,
        `  const value = String(message || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()`,
        `  const value = withoutCommand.normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()`, 'advance/value');
    next = replaceOnce(next, `'welcome_repeat', 'handoff_pending'];`, `'welcome_repeat', 'handoff_pending', 'booking_unreachable'];`, 'advance/direct');
    return next;
};

const patchDirectReply = (code) => {
    let next = replaceOnce(code,
        `  || /^\\/start\\b/.test(incomingFolded);`,
        `  || /^\\/start\\s*$/.test(incomingFolded);`, 'reply/start');
    next = replaceOnce(next,
        `  // FRIENDLY_FLOW_2026_10_27: pedir agendar deshizo la derivación.
  output = r.reason === 'booking_requested' ? 'Con gusto le ayudo a agendar.' : 'De acuerdo, seguimos por aquí.';`,
        `  // FRIENDLY_FLOW_2026_10_27: pedir agendar deshizo la derivación.
  // ${MARKER}: también la deshace nombrar una opción de la ruta.
  output = r.reason === 'booking_requested' ? 'Con gusto le ayudo a agendar.'
    : r.reason === 'route_reopened' ? 'Perfecto, con gusto seguimos con eso.' : 'De acuerdo, seguimos por aquí.';`, 'reply/declined');
    next = replaceOnce(next,
        `} else if (r.action === 'ask_field' && r.fieldPrompt === 'pending') {`,
        `} else if (r.action === 'booking_unreachable') {
  // ${MARKER}: ninguna respuesta de las preguntas filtro lleva a agendar: sin volver a preguntar.
  output = 'Para su caso, una persona de nuestro equipo coordinará la ' + (r.objective === 'appointments' ? 'cita' : 'reunión') + ' con usted por este mismo chat. Mientras tanto, si tiene cualquier pregunta sobre nuestros productos, con gusto le respondo.';
} else if (r.action === 'ask_field' && r.fieldPrompt === 'pending') {`, 'reply/unreachable');
    next = replaceOnce(next,
        `  const prefix = r.action === 'ask_priority'
    ? 'Para continuar, ¿cuál de estas opciones atendemos primero?'
    : r.action === 'clarify' && incomingIsGreeting ? '¡Hola! 😊 Con gusto seguimos.'`,
        `  // ${MARKER}: lo que el cliente dijo se guardó para más adelante; no es una respuesta equivocada.
  const notedPrefix = r.noted === true && r.firstContact !== true ? 'Perfecto, lo tengo presente. Primero, para orientarle mejor:' : '';
  const prefix = r.action === 'ask_priority'
    ? 'Para continuar, ¿cuál de estas opciones atendemos primero?'
    : notedPrefix ? notedPrefix
    : r.action === 'clarify' && incomingIsGreeting ? '¡Hola! 😊 Con gusto seguimos.'`, 'reply/noted');
    return next;
};

const patchBuildRequest = (code) => {
    let next = replaceOnce(code,
        `const MODEL = 'gpt-4.1-mini';
const TEMPERATURE = 0.3;`,
        `// ${MARKER}: el modelo lo decide el runtime (billing_settings.bot_model); este es solo el respaldo.
const DEFAULT_MODEL = 'gpt-4.1-mini';
const TEMPERATURE = 0.3;
const MODEL = String(nodeJson('QUALIFICATION_RUNTIME_ADVANCE').botModel || DEFAULT_MODEL);
const isReasoningModel = /^(?:o\\d|gpt-5|gpt-6)/i.test(MODEL);`, 'build/model');
    next = replaceOnce(next,
        `y no repitas que avisaste al equipo salvo que el cliente lo pregunte.'`,
        `y no repitas que avisaste al equipo salvo que el cliente lo pregunte. Si el cliente da datos o pide una cotización o una cita, agradécelo y dile que la persona del equipo lo revisará por este chat: no pidas requisitos ni documentos que no estén en la información del negocio, no inventes qué se necesita y no prometas plazos.'`, 'build/handoff');
    next = replaceOnce(next,
        `return [{ json: { model: MODEL, temperature: TEMPERATURE, messages } }];`,
        `return [{ json: { model: MODEL, ...(isReasoningModel ? { reasoning_effort: 'low' } : { temperature: TEMPERATURE }), messages } }];`, 'build/return');
    return next;
};

export const patchWorkflow = (workflow) => {
    const node = (name) => {
        const found = workflow.nodes.find((item) => item.name === name);
        assert(found?.parameters?.jsCode, `${name} no encontrado`);
        return found;
    };
    const advance = node("QUALIFICATION_RUNTIME_ADVANCE");
    if (advance.parameters.jsCode.includes(MARKER)) return workflow;
    advance.parameters.jsCode = patchAdvance(advance.parameters.jsCode);
    const reply = node("QUALIFICATION_DIRECT_REPLY");
    reply.parameters.jsCode = patchDirectReply(reply.parameters.jsCode);
    const build = node("BOT_BUILD_REQUEST");
    build.parameters.jsCode = patchBuildRequest(build.parameters.jsCode);
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_conversation_reentry_2026-11-04.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        await writeFile(file, `${JSON.stringify(patchWorkflow(JSON.parse(await readFile(file, "utf8"))), null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
