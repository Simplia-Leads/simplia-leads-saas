// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-11-05). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Mapa de la conversación, fase 1 (citas y reuniones). Lo decide el motor
// (_shared/visitor-message.ts, planVisitorTurn); aquí solo se redacta y se etiqueta:
//
//   QUALIFICATION_RUNTIME_ADVANCE  las tres acciones nuevas se responden sin modelo, y «cancelar mi cita»
//                                  deja de leerse como pedir una cita en la copia de classifyFirstMessage.
//   QUALIFICATION_DIRECT_REPLY     «no me interesa» usa PLANTILLA_NO_INTERES del negocio; «lo voy a pensar»
//                                  no insiste; lo que no es una respuesta abre con su propia frase.
//   PIPELINE_STAGE_MATCHER         quien dice que no le interesa queda `desinteresado`. Hasta hoy el motor
//                                  no lo reconocía y nunca llegaba a esa etiqueta.
//   BOT_BUILD_REQUEST              con una reserva por cancelar o cambiar, igual que `booked`: sin invitar
//   BOT_PARSE_RESPONSE             a agendar otra al final de la respuesta.
//
// Uso: node scripts/n8n_conversation_map_2026-11-05.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_conversation_map_2026-11-05.mjs --apply
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

export const MARKER = "CONVERSATION_MAP_2026_11_05";

const BOOKING_WANT_LINE = String.raw`  const BOOKING_WANT = /\b(?:quiero|quisiera|necesito|deseo|gustaria|puedo|podria|se puede|busco|solicito)\b.{0,25}\b(?:cita|reunion|turno|videollamada)\b/;`;
const BOOKING_CHANGE_LINES = String.raw`
  // ${MARKER}: cancelar o mover una reserva no es pedir una.
  const BOOKING_CHANGE = /\b(?:reagend\w*|reprogram\w*)\b|\b(?:cancel\w*|anul\w*|pospon\w*|cambi\w*|mover|modific\w*)\b.{0,25}\b(?:hora|fecha|dia|cita|reunion|reserva|turno)\b|^(?:(?:quiero|quisiera|necesito|deseo|me gustaria|voy a|puedo)\s+)?(?:cancel\w*|anul\w*)(?:\s+(?:eso|esto|todo|por favor|porfa|gracias))?$/;
  const KEEPS_BOOKING = /\bno\s+(?:quiero|deseo|voy a)\s+(?:cancel|anul|reagend|reprogram|pospon|cambi|mover|modific)/;`;
const OLD_BOOKING_RETURN = "  if (BOOKING_VERB.test(value) || BOOKING_WANT.test(value)) return 'booking';";
const NEW_BOOKING_RETURN = "  if ((BOOKING_VERB.test(value) || BOOKING_WANT.test(value)) && !(BOOKING_CHANGE.test(value) && !KEEPS_BOOKING.test(value))) return 'booking';";
const OLD_DIRECT = "'handoff_pending', 'booking_unreachable'];";
const NEW_DIRECT = "'handoff_pending', 'booking_unreachable', 'declined_interest', 'postponed', 'no_booking_to_manage'];";

const OLD_HANDOFF_TEXT = "const handoffText = 'Gracias por contarnos.";
const NEW_HELPERS = String.raw`// ${MARKER}: lo que no es una respuesta no se reprocha: se agradece y se vuelve al paso pendiente.
const KIND_PREFIX = { greeting: '¡Hola! 😊 Con gusto seguimos.', acknowledgement: 'Con gusto. Para continuar:',
  data_ahead: 'Gracias. Primero, para orientarle mejor:', declines_person: 'De acuerdo, seguimos por aquí.',
  booking: 'Con gusto le ayudo a agendar. Primero:' };
const kindPrefix = KIND_PREFIX[r.messageKind] || '';
// Plantilla del negocio para quien no está interesado (onboarding / Ajustes), leída del prompt publicado.
function noInterestText() {
  let prompt = '';
  try { prompt = String($('RENDER_PROMPT_FROM_DB').first().json.compiled_prompt || ''); } catch (e) { prompt = ''; }
  const match = prompt.match(/Plantilla:\nPLANTILLA_NO_INTERES\n([\s\S]*?)(?=\n\n\n|\n\d+\. PLANTILLA_|$)/);
  const fallback = 'Apreciamos mucho su tiempo [nombre]. Si en otra ocasión desea conocer más sobre nuestros servicios, será un placer atenderle.';
  const raw = (match ? match[1] : '').replace(/\\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() || fallback;
  const name = String(r.leadName || '').trim();
  return raw.replace(/^⚠️\s*/u, '')
    .replace(/\[nombre\]/gi, name ? name.charAt(0).toUpperCase() + name.slice(1).toLowerCase() : '')
    .replace(/[ \t]+([.,!?])/g, '$1').replace(/[ \t]{2,}/g, ' ').trim();
}
` + OLD_HANDOFF_TEXT;
const OLD_PENDING_BRANCH = "} else if (r.action === 'handoff_pending') {";
const NEW_BRANCHES = String.raw`} else if (r.action === 'declined_interest') {
  output = noInterestText();
} else if (r.action === 'postponed') {
  output = 'Sin problema. Cuando guste, aquí estaré para seguir con usted.';
} else if (r.action === 'no_booking_to_manage') {
  const pendingStep = r.question?.text ? qText + qOptions.map((label) => '\n• ' + label).join('')
    : r.prompt || r.field?.question || '¿Desea agendar una o tiene alguna consulta?';
  output = 'No veo ninguna reserva registrada en esta conversación.\n\n' + pendingStep;
} else if (r.action === 'handoff_pending') {`;
const OLD_OFFER = "output = 'Con gusto le ayudo a aclararlo. Si prefiere que una persona de nuestro equipo continúe con usted, ¿desea que le avise?';";
const NEW_OFFER = "output = (r.reason === 'complaint' ? 'Disculpe las molestias.' : 'Con gusto le ayudo a aclararlo.') + ' Si prefiere que una persona de nuestro equipo continúe con usted, ¿desea que le avise?';";
const OLD_FIELD = "greet, lopdLine, r.notice || '', routeChangedLine, transitionLine,";
const NEW_FIELD = "greet, lopdLine, r.notice || '', routeChangedLine, kindPrefix, transitionLine,";
const OLD_CLARIFY = ": r.action === 'clarify' && incomingIsGreeting ? '¡Hola! 😊 Con gusto seguimos.'";
const NEW_CLARIFY = `: r.action === 'clarify' && kindPrefix ? kindPrefix
    ${OLD_CLARIFY}
    : r.action === 'clarify' && r.question?.answerKind === 'free_text' ? 'Disculpe, no logré entender su respuesta. ¿Me lo puede contar con otras palabras?'`;

const OLD_STAGE = "else if (status === 'disqualified' || action === 'disqualified') runtimeStage = 'desinteresado';";
const NEW_STAGE = `// ${MARKER}: el cliente dijo que no le interesa. Si vuelve y califica, la etiqueta avanza como siempre.
else if (status === 'disqualified' || action === 'disqualified' || action === 'declined_interest') runtimeStage = 'desinteresado';`;

const OLD_CTA = "const ctaLine = runtime.reason !== 'booked' && runtime.status !== 'handoff'";
const NEW_CTA = "const ctaLine = runtime.reason !== 'booked' && runtime.reason !== 'manage_booking' && runtime.status !== 'handoff'";
const OLD_TERMINAL = "    || runtime.reason === 'booked'\n";
const NEW_TERMINAL = "    || runtime.reason === 'booked' || runtime.reason === 'manage_booking'\n";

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
    const advance = node("QUALIFICATION_RUNTIME_ADVANCE");
    if (!advance.parameters.jsCode.includes(MARKER)) {
        replaceOnce(advance, BOOKING_WANT_LINE, BOOKING_WANT_LINE + BOOKING_CHANGE_LINES);
        replaceOnce(advance, OLD_BOOKING_RETURN, NEW_BOOKING_RETURN);
        replaceOnce(advance, OLD_DIRECT, NEW_DIRECT);
    }
    const reply = node("QUALIFICATION_DIRECT_REPLY");
    if (!reply.parameters.jsCode.includes(MARKER)) {
        replaceOnce(reply, OLD_HANDOFF_TEXT, NEW_HELPERS);
        replaceOnce(reply, OLD_PENDING_BRANCH, NEW_BRANCHES);
        replaceOnce(reply, OLD_FIELD, NEW_FIELD);
        replaceOnce(reply, OLD_CLARIFY, NEW_CLARIFY);
    }
    if (!reply.parameters.jsCode.includes("r.reason === 'complaint'")) replaceOnce(reply, OLD_OFFER, NEW_OFFER);
    const stage = node("PIPELINE_STAGE_MATCHER");
    if (!stage.parameters.jsCode.includes(MARKER)) replaceOnce(stage, OLD_STAGE, NEW_STAGE);
    const build = node("BOT_BUILD_REQUEST");
    if (!build.parameters.jsCode.includes("'manage_booking'")) replaceOnce(build, OLD_CTA, NEW_CTA);
    const parse = node("BOT_PARSE_RESPONSE");
    if (!parse.parameters.jsCode.includes("'manage_booking'")) replaceOnce(parse, OLD_TERMINAL, NEW_TERMINAL);
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_conversation_map_2026-11-05.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
