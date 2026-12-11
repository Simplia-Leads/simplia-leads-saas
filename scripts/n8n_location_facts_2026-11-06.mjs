// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-11-06). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Lo que el asistente afirma del negocio, y dónde queda el emoji (citas y reuniones).
//
// Encontrado en la prueba con PRODESEG real del 2026-11-06:
//
//   BOT_BUILD_REQUEST (reuniones)
//       «Prodeseg no cuenta con sedes físicas para atención presencial». Salía de dos sitios: la regla de turno decía «Las
//       reuniones son virtuales (videollamada)» y el prompt publicado «Para reuniones no existen sedes físicas», que es una
//       regla de agenda y el modelo la leía como un dato de la empresa. Ahora manda lo que el negocio configuró; si no lo
//       configuró, no afirma nada sobre oficinas. La plataforma sale de su calendario, y sin calendario no se menciona.
//       El reemplazo en el prompt alcanza a las versiones ya publicadas sin regenerarlas.
//
//   BOT_BUILD_REQUEST (citas y reuniones)
//       «…pueden incluir coberturas relacionadas con maternidad» con la palabra ausente de todo el prompt. Las reglas no
//       prohibían deducir coberturas ni explicar cómo funciona un producto en general.
//
//   RESPONSE_CHUNKER_FINAL (citas y reuniones)
//       «• Quiero asesoría 💡». El emoji alternaba entre el inicio y el final de cada burbuja, sin mirar si esta termina en una
//       lista. Ahora nunca queda pegado a una opción.
//
//   BOT_PARSE_RESPONSE (citas y reuniones)
//       «…durante la reunión. 1. Protección para mí y mi familia 2. Otro motivo» y «Ejemplos: Quito, Ecuador». El modelo
//       escribía una pregunta con su lista; MODEL_QUESTIONS_2026_11_04 borraba la pregunta y dejaba la lista suelta. Ahora,
//       si tras la pregunta vienen opciones o ejemplos, se van con ella. Una respuesta real después de la pregunta se conserva.
//
//   Detalles de los mismos casos
//       «¡Hasta pronto!» seguido de «Para continuar», y el ⚠️ de PLANTILLA_NO_APLICA ante una duda ajena al negocio (NO_FAREWELL).
//       En citas, opciones separadas por líneas en blanco y «Para continuar:» partido de su pregunta (OPTIONS_TOGETHER).
//
// Uso: node scripts/n8n_location_facts_2026-11-06.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_location_facts_2026-11-06.mjs --apply
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

export const MARKER = "EMOJI_NOT_ON_OPTION_2026_11_06";

const replaceOnce = (node, oldText, newText) => {
    assert.equal(node.parameters.jsCode.split(oldText).length, 2, `${node.name}: el ancla no aparece exactamente una vez: ${oldText.slice(0, 70)}`);
    node.parameters.jsCode = node.parameters.jsCode.replace(oldText, () => newText);
};

const EMOJI_OLD = String.raw`  const pool = emojiPool.find(([pattern]) => pattern.test(text))?.[1]
    || (commercial ? ['👋','✨','🤝'] : ['✨','💡','🤝']);
  const chosen = pool.find((icon) => icon !== previousEmoji) || pool[0];
  previousEmoji = chosen;
  return index % 2 === 0 ? chosen + ' ' + text : text + ' ' + chosen;`;

const EMOJI_NEW = String.raw`  // EMOJI_NOT_ON_OPTION_2026_11_06: el emoji nunca queda pegado a una opción. El troceador separa líneas con salto real o con "\n" escrito.
  const lines = text.split(/\\n|\n/).map((line) => line.trim()).filter(Boolean);
  const isOption = (line) => /^(?:[•*-]|\d+[.)])\s/.test(line || '');
  const startsWithOption = isOption(lines[0]);
  const endsWithOption = isOption(lines[lines.length - 1]);
  if (startsWithOption && endsWithOption) return text;
  const pool = emojiPool.find(([pattern]) => pattern.test(text))?.[1]
    || (commercial ? ['👋','✨','🤝'] : ['✨','💡','🤝']);
  const chosen = pool.find((icon) => icon !== previousEmoji) || pool[0];
  previousEmoji = chosen;
  return endsWithOption || (index % 2 === 0 && !startsWithOption) ? chosen + ' ' + text : text + ' ' + chosen;`;

const QUESTION_OLD = String.raw`  output = output.replace(/[^.!?\n]*¿[^¿?]*\?[\s\p{Extended_Pictographic}️]*/gu, ' ').replace(/[ \t]{2,}/g, ' ').trim();`;

const QUESTION_NEW = String.raw`  // MODEL_QUESTION_TAIL_2026_11_06: si tras su pregunta vienen opciones o ejemplos, se van con ella: sin la pregunta quedaban sueltos. Una respuesta real después de la pregunta se conserva.
  output = output.replace(/(?:(?!\\n)[^.!?\n])*¿[^¿?]*\?(?:\\n|[\s\p{Extended_Pictographic}️])*(?:\d+[.)]\s|[•*-]\s|(?:por\s+)?ejemplos?\b)[\s\S]*$/iu, '').replace(/(?:\\n|\s)+$/u, '');
  output = output.replace(/[^.!?\n]*¿[^¿?]*\?[\s\p{Extended_Pictographic}️]*/gu, ' ').replace(/[ \t]{2,}/g, ' ').trim();`;

const FAREWELL_OLD = `if (runtime.stage === 'enforce') {
  if (runtime.action === 'welcome_answer') {
    output = (welcomePartsNow.intro`;

const FAREWELL_NEW = String.raw`// NO_FAREWELL_2026_11_06: PLANTILLA_NO_APLICA se despide, pero aquí el sistema sigue con el paso pendiente.
if (runtime.stage === 'enforce' && runtime.action === 'answer_catalog' && (runtime.question || runtime.field)) {
  output = output.replace(/^⚠️?\s*/u, '').replace(/(?:\\n|\s)*¡?Hasta (?:pronto|luego)[.!]*(?:\\n|[\s\p{Extended_Pictographic}️])*$/iu, '').trim();
}
// NO_ADDRESS_FIRST_PERSON_2026_11_06: «Prodeseg no tiene una dirección…» se lee como que no tiene oficina. Lo que falta es el dato aquí, y la regla sola no bastó.
output = output.replace(/(^|[.!?]\s+|\\n|\n|[\p{Extended_Pictographic}️]\s*)(?:\p{Lu}[\p{L}\d]*(?: \p{Lu}[\p{L}\d]*){0,3}|El negocio|La empresa|Nuestra empresa) no (?:tiene|cuenta con) una direcci[oó]n(?: espec[ií]fica| f[ií]sica)?(?= para compartir)/u, (match, start) => start + 'No tengo una dirección');
` + FAREWELL_OLD;

const CITAS_OUTPUT_OLD = 'out[`part_${idx + 1}`] = sanitize(applyEmojiMode(finalParts[idx] || "", idx));';

const CITAS_OUTPUT_NEW = 'out[`part_${idx + 1}`] = sanitize(applyEmojiMode(compactOptions(finalParts[idx] || ""), idx));';

const CITAS_LOOP_NEW = String.raw`// OPTIONS_TOGETHER_2026_11_06: la pregunta y sus opciones de una línea van juntas, sin líneas en blanco de por medio.
function compactOptions(part) {
  let text = String(part || '').replace(/Para continuar:(?:\\n|\s)+/g, 'Para continuar: ');
  let previous;
  do {
    previous = text;
    text = text.replace(/((?:^|\\n|\n)[ \t]*•(?:(?!\\n)[^\n])*)(\\n|\n)(?:\\n|\n)+(?=[ \t]*•\s)/g, (match, line, lineBreak) => line + lineBreak);
  } while (text !== previous);
  return text;
}
` + "for (let idx = 0; idx < MAX_PARTS; idx++) {\n  out[`part_${idx + 1}`]";

const PROMPT_OLD = `const modelPrompt = runtime.stage === 'enforce'
  ? withoutRuntimeOwnedTree(compiledPrompt)
  : String(compiledPrompt);`;

// LOCATION_FACTS_2026_11_06 solo aplica a reuniones: en citas el negocio siempre tiene sedes configuradas.
const PROMPT_NEW = `// LOCATION_FACTS_2026_11_06: esta regla de agenda se leía como un dato de la empresa («no cuenta con sedes físicas»).
const INTERNAL_NO_LOCATIONS = '* Para reuniones no existen sedes físicas: la disponibilidad depende del calendario del negocio.';
const AGENDA_RULE = '* Para agendar una reunión no se elige sede: la disponibilidad depende del calendario del negocio.';
const modelPrompt = (runtime.stage === 'enforce'
  ? withoutRuntimeOwnedTree(compiledPrompt)
  : String(compiledPrompt)).replace(INTERNAL_NO_LOCATIONS, () => AGENDA_RULE);`;

const VIRTUAL_REUNIONES_OLD = `const virtualLine = 'Las reuniones son virtuales (videollamada): si preguntan por ubicación, sede, parqueadero o atención presencial, explícalo así, salvo que el FAQ o la información del negocio digan otra cosa. Nunca inventes direcciones, sedes ni horarios.';`;

const VIRTUAL_REUNIONES_NEW = `const botVars = nodeJson('Variables');
const meetingPlatform = String(botVars.scheduling_mode || 'real') !== 'real' ? '' : (botVars.calendar_provider === 'microsoft' ? 'Microsoft Teams' : 'Google Meet');
const virtualLine = 'Si preguntan por ubicación, dirección, oficinas, sede, parqueadero o atención presencial, responde primero con lo que digan el FAQ o la información del negocio. Si ahí no está, di que no tienes una dirección para compartir por aquí y que el equipo se la confirma en la reunión; dilo en primera persona, nunca como que el negocio no tiene dirección. ' + (meetingPlatform ? 'Las reuniones con el equipo son por ' + meetingPlatform + ', así que puede conectarse desde donde esté. ' : '') + 'Nunca afirmes que el negocio no tiene oficinas o sedes físicas, ni que toda su atención es virtual: eso no lo sabes. Nunca inventes direcciones, sedes ni horarios.' + (runtime.action === 'answer_catalog' ? ' En esta respuesta no uses PLANTILLA_PEDIR_UBICACION_REUNION: no preguntes desde dónde se conecta, no muestres ejemplos de ciudades ni anuncies que necesitas un dato.' : '');`;

const VIRTUAL_CITAS_OLD = "const virtualLine = '';";

// FACTS_LINE_2026_11_06: solo se promete el contacto que de verdad va a ocurrir; sin derivación, nadie recibió aviso.
const factsLine = (noun) => `// FACTS_LINE_2026_11_06: «pueden incluir coberturas relacionadas con maternidad», con la palabra ausente de todo el prompt.
const factsLine = 'Sobre productos, precios, coberturas, requisitos, plazos o condiciones, afirma solo lo que digan este prompt, su FAQ o el CATALOGO_RELEVANTE. Si no está ahí, no lo deduzcas, no des cifras aproximadas, no digas que puede incluirlo y no expliques cómo suele funcionar en general. Esto vale también para «¿qué cubre…?» o «¿cómo funciona…?»: aunque conozcas la respuesta general, no la des. Di que ese detalle no lo tienes aquí y que ' + (runtime.status === 'handoff' ? 'el equipo se lo confirma cuando continúe con usted.' : 'el equipo se lo confirma en la ${noun}. No prometas que alguien lo contactará.') + ' Si preguntan algo que no tiene que ver con el negocio, no lo respondas: dilo con amabilidad en una frase y vuelve a lo que el negocio ofrece.' + (runtime.action === 'answer_catalog' && (runtime.question || runtime.field) ? ' Hay un paso pendiente que el sistema añade después: no saludes, no te despidas y no uses PLANTILLA_NO_APLICA.' : '');`;

const TURN_OLD = `  ctaLine,
  virtualLine,
].filter(Boolean).join('\\n\\n');`;

const TURN_NEW = `  ctaLine,
  virtualLine,
  factsLine,
].filter(Boolean).join('\\n\\n');`;

export const patchWorkflow = (workflow) => {
    const chunker = workflow.nodes.find((item) => item.name === "RESPONSE_CHUNKER_FINAL");
    const builder = workflow.nodes.find((item) => item.name === "BOT_BUILD_REQUEST");
    assert(chunker && builder, "faltan RESPONSE_CHUNKER_FINAL o BOT_BUILD_REQUEST");
    if (chunker.parameters.jsCode.includes(MARKER)) return workflow;

    const isMeetings = builder.parameters.jsCode.includes(VIRTUAL_REUNIONES_OLD);
    replaceOnce(chunker, EMOJI_OLD, EMOJI_NEW);
    const parser = workflow.nodes.find((item) => item.name === "BOT_PARSE_RESPONSE");
    replaceOnce(parser, QUESTION_OLD, QUESTION_NEW);
    replaceOnce(parser, FAREWELL_OLD, FAREWELL_NEW);
    if (!isMeetings) {
        replaceOnce(chunker, CITAS_OUTPUT_OLD, CITAS_OUTPUT_NEW);
        replaceOnce(chunker, "for (let idx = 0; idx < MAX_PARTS; idx++) {\n  out[`part_${idx + 1}`]", CITAS_LOOP_NEW);
    }
    if (isMeetings) {
        replaceOnce(builder, PROMPT_OLD, PROMPT_NEW);
        replaceOnce(builder, VIRTUAL_REUNIONES_OLD, `${VIRTUAL_REUNIONES_NEW}\n${factsLine("reunión")}`);
    } else {
        replaceOnce(builder, VIRTUAL_CITAS_OLD, `${VIRTUAL_CITAS_OLD}\n${factsLine("cita")}`);
    }
    replaceOnce(builder, TURN_OLD, TURN_NEW);
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_location_facts_2026-11-06.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
