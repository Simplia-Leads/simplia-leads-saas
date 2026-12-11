// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-13). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Local source-of-truth patch for citas + reuniones (n8n/workflows/*.json).
// 2026-10-13 — identity rule, deterministic welcome/name reminder, handoff
// without muting, runtime-driven labels and gpt-4.1-mini. See
// docs/qualification/CONVERSACIONES_Y_DERIVACIONES_2026-10-13.md §"Corrección 2".
// Usage: node scripts/qualification/fix-identity-welcome-labels-2026-10-13.mjs
// Then deploy with scripts/qualification/deploy-identity-welcome-labels.mjs.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const replaceOnce = (code, from, to, label) => {
  const count = code.split(from).length - 1;
  assert.equal(count, 1, `${label}: expected exactly one match`);
  return code.replace(from, () => to);
};

// ---------------------------------------------------------------- DIRECT_REPLY
const DIRECT_REPLY = String.raw`// QUALIFICATION_DIRECT_REPLY — deterministic replies of the qualification runtime.
// Always "usted", never "asistente virtual"/"bot"/"agente" (identity rule, 2026-10-13).
const r = $input.first().json;
const q = r.question || {};
const v = $('Variables').first().json;
const business = String(v.organization_name || 'nuestro equipo').trim();
const welcomeLine = '👋 ¡Hola! Bienvenido a ' + business + '. Soy el asistente de ' + business + ' y con gusto le ayudo.';
const firstName = String(r.greetName || '').trim().split(/\s+/)[0] || '';
const greet = firstName ? 'Mucho gusto, ' + firstName.charAt(0).toUpperCase() + firstName.slice(1).toLowerCase() + '.' : '';
const handoffText = 'Gracias por contarnos. Ya le avisé a nuestro equipo para que una persona revise su caso y continúe con usted por este mismo chat. Mientras tanto, si tiene cualquier duda sobre nuestros productos, con gusto le ayudo.';
let output = '';
if (r.action === 'welcome' || r.action === 'welcome_field') {
  output = welcomeLine + '\n\n' + (r.action === 'welcome_field'
    ? (r.field?.question || 'Para atenderle mejor, ¿me comparte su nombre y apellido?')
    : '¿En qué puedo ayudarle hoy?');
} else if (r.action === 'welcome_repeat') {
  output = '¡Hola de nuevo! Cuénteme, ¿en qué puedo ayudarle?';
} else if (r.action === 'offer_handoff') {
  output = 'Con gusto le ayudo a aclararlo. Si prefiere que una persona de nuestro equipo continúe con usted, ¿desea que le avise?';
} else if (r.action === 'offer_declined') {
  output = 'De acuerdo, seguimos por aquí.';
  if (r.question?.text) output += '\n\n' + r.question.text
    + (r.question.options || []).map((label) => '\n• ' + label).join('');
} else if (r.action === 'handoff_pending') {
  output = 'Ya le avisé a nuestro equipo y una persona le escribirá por este mismo chat. Mientras tanto, si tiene cualquier pregunta sobre nuestros productos, con gusto le respondo.';
} else if (r.action === 'ask_field' && r.fieldPrompt === 'pending') {
  const pendingLabel = r.field?.key === 'full_name' ? 'Su nombre y apellido' : 'Su ' + String(r.field?.label || 'dato pendiente');
  output = 'Con gusto le ayudo con eso.\n\n🔒 Para continuar, aún necesito:\n• ' + pendingLabel;
} else if (r.action === 'ask_field') {
  output = [greet, r.error || '', r.field?.question || 'Para continuar necesito un dato más.'].filter(Boolean).join('\n\n');
} else if (r.action === 'ask' || r.action === 'clarify' || r.action === 'ask_priority') {
  const options = (q.options || []).map((label) => '• ' + label);
  const prefix = r.action === 'ask_priority'
    ? 'Para continuar, ¿cuál de estas opciones atendemos primero?'
    : r.action === 'clarify' ? 'Disculpe, no logré identificar su respuesta. ¿Cuál de estas opciones se acerca más a lo que busca? Puede escribirla con sus palabras o indicar el número.' : '';
  output = [r.firstContact === true && !greet ? welcomeLine : '', greet, prefix, String(q.text || ''), options.join('\n')]
    .filter(Boolean).join('\n\n');
} else if (r.action === 'disqualified') {
  output = 'Gracias por contarnos. Por ahora no tenemos una opción que se ajuste a lo que busca. Si desea explorar otra alternativa, con gusto le ayudo.';
} else {
  output = handoffText;
}
if (!output.trim()) throw new Error('Qualification runtime did not provide a response.');
return [{ json: { output, qualification_request_id: r.requestId || null,
  notifyHuman: r.notifyHuman === true, duplicate: r.duplicate === true } }];
`;

// ------------------------------------------------------------ PARSE_RESPONSE
const PARSE_RESPONSE = String.raw`// =====================================================
// BOT_PARSE_RESPONSE
// Extrae el texto de la respuesta de OpenAI y lo emite como
// { output }, que es EXACTAMENTE lo que espera
// RESPONSE_CHUNKER_FINAL (lee item.output ?? item.text ?? item.message).
// 2026-10-13: (1) saneador de identidad — el asistente nunca se presenta
// como bot/asistente virtual aunque el modelo lo escriba; (2) con el motor de
// calificación en enforce, la bienvenida y el recordatorio del dato pendiente
// son texto determinista, no redacción del modelo.
// Mode: Run Once for All Items
// =====================================================

function nodeJson(name) {
  try { return $(name).first().json ?? {}; } catch (e) { return {}; }
}

const resp = $input.first().json ?? {};

if (resp.error) {
  const msg = resp.error.message || JSON.stringify(resp.error);
  throw new Error('OpenAI rechazó la petición: ' + msg);
}

const choice = (resp.choices && resp.choices[0]) || {};
const content = (choice.message && choice.message.content) || '';

if (!content || !String(content).trim()) {
  throw new Error('OpenAI devolvió una respuesta vacía (finish_reason: ' + (choice.finish_reason || 'desconocido') + ').');
}

const v = nodeJson('Variables');
const business = String(v.organization_name || 'nuestro equipo').trim();

// Red de seguridad determinista de la regla de identidad. Deliberadamente NO
// reemplaza "agente" a secas: "agente de seguros" es vocabulario legítimo.
const sanitizeIdentity = (text) => text
  .replace(/\b(asistentes?)\s+(?:virtual(?:es)?|digital(?:es)?|automatizad[oa]s?|inteligentes?)\b/gi, '$1')
  .replace(/\bagentes?\s+virtual(?:es)?\b/gi, 'asistente')
  .replace(/\bchat\s?bots?\b/gi, 'asistente')
  .replace(/\bsoy\s+(?:un|una)\s+(?:bot|robot|programa|inteligencia artificial|ia|modelo de lenguaje|sistema automatizado)\b/gi, 'soy el asistente de ' + business)
  .replace(/\bun[oa]?\s+de\s+nuestros\s+agentes\b/gi, 'una persona de nuestro equipo')
  .replace(/\bnuestros\s+agentes\s+(se|le|lo|la|van|podr)/gi, 'nuestro equipo $1');

// The booking nodes enforce authorization. Do not replace a request for a preferred
// date or city: those are lead details, not an offer of available slots.
let output = sanitizeIdentity(String(content).trim());

// Cuando el sistema agrega la siguiente pregunta (o la conversación ya se pasó a
// una persona), una oferta final del modelo ("¿Le gustaría coordinar una
// reunión?") compite con ella o contradice la derivación: se quita.
// El modelo imita los "\n" literales de las plantillas, así que el final puede
// traer "\\n" escrito además de espacios y emojis.
const stripTrailingOffer = (text) => text
  .replace(/(?:\\n|\s)*¿[^¿?]*(?:agend|reuni|avanz|asesor|coordin|interes|ayude|desea que|gustar[ií]a que)[^¿?]*\?(?:\\n|[\s\p{Extended_Pictographic}️])*$/u, '')
  .replace(/(?:\\n|\s)+$/, '')
  .trim() || text;

const runtime = nodeJson('QUALIFICATION_RUNTIME_ADVANCE');
if (runtime.stage === 'enforce' && (runtime.status === 'handoff'
  || ((runtime.action === 'answer_catalog' || runtime.action === 'welcome_answer') && runtime.field))) {
  output = stripTrailingOffer(output);
}
if (runtime.stage === 'enforce') {
  if (runtime.action === 'welcome_answer') {
    output = '👋 ¡Hola! Bienvenido a ' + business + '. Soy el asistente de ' + business + ' y con gusto le ayudo.\n\n' + output;
  }
  const field = runtime.field || null;
  if ((runtime.action === 'answer_catalog' || runtime.action === 'welcome_answer') && field && field.question) {
    // El recordatorio lo pone el sistema: se retira cualquier copia que el modelo
    // haya tomado de PLANTILLA_BIENVENIDA_FALTAN_DATOS (llegaba duplicado).
    output = output
      .replace(/(?:🔒\s*)?¡?Gracias por compartir su información!?/gi, '')
      .replace(/(?:🔒\s*)?Para (?:continuar|dejar todo listo),? aún necesito:?(?:(?:\\n|\s)*[•\-][^\n\\]*)*/gi, '')
      .replace(/Cuando tenga esa información,? compártala por aquí\.?/gi, '')
      .replace(/^(?:\\n|\s)+|(?:\\n|\s)+$/gu, '')
      .trim();
    if (!/[\p{L}\d]/u.test(output)) output = 'Con gusto le ayudo con eso.';
    const label = field.key === 'full_name' ? 'Su nombre y apellido'
      : 'Su ' + String(field.label || 'dato pendiente').trim();
    output += runtime.fieldPrompt === 'pending'
      ? '\n\n🔒 Para continuar, aún necesito:\n• ' + label
      : '\n\n' + field.question;
  }
}
return [{ json: { output } }];
`;

// ------------------------------------------------- PIPELINE_STAGE_MATCHER tail
const MATCHER_OLD_TAIL = `// n8n necesita que siempre se retorne un array de objetos
if (Array.isArray(result)) {
  return result;
}

return [
  {
    json: result
  }
];`;
const MATCHER_NEW_TAIL = String.raw`// n8n necesita que siempre se retorne un array de objetos
const matched = Array.isArray(result) ? result : [{ json: result }];

// ---- Etapa por el motor de calificación (2026-10-13) -----------------------
// Con el motor en enforce, la etapa sale del ESTADO de la solicitud, no del
// texto del bot: el matcher por frases clasificaba mensajes deterministas (que
// no son plantillas) como "cita_agendada" y, como "label lead" REEMPLAZA todo
// el conjunto, borraba lo que el despachador de derivaciones acababa de poner.
// Reglas: (1) nunca retroceder de etapa; (2) nunca tocar etiquetas que un
// humano puso desde el dashboard. Otros negocios: matcher sin cambios.
let runtime = {};
try { runtime = $('QUALIFICATION_RUNTIME_ADVANCE').first().json || {}; } catch (e) { runtime = {}; }
if (runtime.stage !== 'enforce') return matched;

const RANK = { bienvenida: 1, solicita_informacion: 2, desinteresado: 2, interesado: 3, tiene_dudas: 4, cita_agendada: 5 };
const HUMAN_LABELS = ['seguimiento_humano', 'cita_agendada_humano', 'venta_exitosa'];
let current = [];
try {
  const labels = $('Webhook').first().json.body?.conversation?.labels;
  current = Array.isArray(labels) ? labels.map(String) : [];
} catch (e) { current = []; }

const action = String(runtime.action || '');
const status = String(runtime.status || '');
let stage = 'solicita_informacion';
if (status === 'handoff' || ['handoff', 'handoff_pending', 'handoff_configuration'].includes(action)) stage = 'tiene_dudas';
else if (status === 'disqualified' || action === 'disqualified') stage = 'desinteresado';
else if (['welcome', 'welcome_field', 'welcome_repeat', 'welcome_answer'].includes(action)) stage = 'bienvenida';
else if (action === 'ready_to_book' || status === 'qualified' || status === 'bypass') stage = 'interesado';

return matched.map((item) => {
  const matcherStage = item.json && item.json.pipeline_stage;
  let next = stage;
  // The matcher's "cita_agendada" is never trusted here: "¿coordinamos una
  // reunión?" matched the confirmation template in live QA. Only the booking
  // nodes (label "CITA AGENDADA", after a persisted booking) set that label; in
  // n8n v1 their branch runs after this one, so they always win the turn, and
  // the next turn keeps it through the no-downgrade rule below.
  const currentTop = current.filter((label) => RANK[label]).sort((a, b) => RANK[b] - RANK[a])[0];
  if (currentTop && RANK[currentTop] > RANK[next]) next = currentTop;
  const labels = [next];
  if (next === 'tiene_dudas' || next === 'cita_agendada') labels.push('interesado');
  for (const label of current) if (HUMAN_LABELS.includes(label) && !labels.includes(label)) labels.push(label);
  return { ...item, json: { ...item.json, pipeline_stage: next, matcher_stage: matcherStage || null,
    runtime_override: true, labels_override: labels } };
});`;

const IDENTITY_RULE = "'\\n\\nREGLA DE IDENTIDAD (obligatoria, prevalece sobre cualquier plantilla): preséntate solo como el asistente de ' + businessName + ' o como parte de su equipo de atención. Nunca digas ni escribas que eres un bot, chatbot, asistente virtual, asistente digital, agente, agente virtual, IA, inteligencia artificial, modelo de lenguaje o sistema automatizado. Habla con naturalidad y calidez, como una persona del equipo, y usa siempre trato de usted. Si el cliente pregunta directamente si habla con una persona, no afirmes ser una persona: responde con amabilidad que eres el asistente de ' + businessName + ' y ofrécele que una persona del equipo continúe la conversación si lo prefiere. Para referirte al personal di \"una persona de nuestro equipo\" o \"un asesor\", nunca \"agente\".'";

const patchWorkflow = (file) => {
  const workflow = JSON.parse(readFileSync(file, 'utf8'));
  const node = (name) => {
    const found = workflow.nodes.find((item) => item.name === name);
    assert(found, `${file}: missing ${name}`);
    return found;
  };

  // 1) Runtime call: tell the runtime whether this is the first contact.
  const advance = node('QUALIFICATION_RUNTIME_ADVANCE');
  let code = advance.parameters.jsCode;
  if (!code.includes('firstContact')) {
    code = replaceOnce(code, "welcomeSent: /(?:hola, soy el asistente virtual)/.test(priorText) }),",
      "welcomeSent: /(?:hola, soy el asistente virtual|soy el asistente de)/.test(priorText),\n    firstContact: !priorAssistant }),", 'advance body');
    code = replaceOnce(code, "return [{ json: { ...result, direct:",
      "return [{ json: { ...result, firstContact: !priorAssistant, direct:", 'advance return');
  }
  advance.parameters.jsCode = code;

  // 2) Deterministic replies.
  node('QUALIFICATION_DIRECT_REPLY').parameters.jsCode = DIRECT_REPLY;

  // 3) Model, identity rule and welcome/field instructions.
  const build = node('BOT_BUILD_REQUEST');
  code = build.parameters.jsCode;
  if (!code.includes("const MODEL = 'gpt-4.1-mini';")) {
    code = replaceOnce(code, "const MODEL = 'o3-mini';", "const MODEL = 'gpt-4.1-mini';\nconst TEMPERATURE = 0.3;", 'model');
    code = replaceOnce(code,
      "const noSlots = runtime.status === 'handoff' ? '\\n\\nLa solicitud se derivó al equipo. Responde solo dudas informativas; no reinicies filtros ni ofrezcas agenda.'",
      "const noSlots = runtime.status === 'handoff' ? '\\n\\nEsta conversación ya se pasó a una persona del equipo, que le escribirá por este mismo chat. Responde con normalidad cualquier duda sobre productos, precios o condiciones. No vuelvas a hacer preguntas filtro, no pidas datos para agendar, no ofrezcas horarios y no repitas que avisaste al equipo salvo que el cliente lo pregunte.'",
      'handoff instruction');
    code = replaceOnce(code,
      "const directFactInstruction = runtime.stage === 'enforce' && runtime.action === 'answer_catalog' && !runtime.question && !runtime.field",
      "const directFactInstruction = runtime.stage === 'enforce' && (runtime.action === 'answer_catalog' || runtime.action === 'welcome_answer') && !runtime.question && !runtime.field",
      'fact instruction');
    code = replaceOnce(code,
      "const fieldReminder = runtime.stage === 'enforce' && runtime.action === 'answer_catalog' && runtime.field\n  ? '\\n\\nDespués de responder la duda, retoma únicamente este dato pendiente: ' + runtime.field.question : '';",
      "const fieldReminder = runtime.stage === 'enforce' && (runtime.action === 'answer_catalog' || runtime.action === 'welcome_answer') && runtime.field\n  ? '\\n\\nResponde solo la consulta del cliente. No pidas datos personales ni uses plantillas de bienvenida o de datos faltantes: el sistema añade automáticamente, después de tu respuesta, la solicitud del dato pendiente.' : '';\nconst welcomeInstruction = runtime.stage === 'enforce' && runtime.action === 'welcome_answer'\n  ? '\\n\\nEl sistema ya envía el saludo de bienvenida justo antes de tu respuesta: no saludes, no te presentes y responde directamente la consulta.' : '';\nconst businessName = String(nodeJson('Variables').organization_name || 'este negocio').trim();\nconst identityRule = " + IDENTITY_RULE + ";",
      'field reminder');
    code = replaceOnce(code,
      "content: finalSystemContent + runtimeReminder + noSlots + directFactInstruction + fieldReminder }];",
      "content: finalSystemContent + runtimeReminder + noSlots + directFactInstruction + fieldReminder + welcomeInstruction + identityRule }];",
      'system content');
    code = replaceOnce(code, "return [{ json: { model: MODEL, messages } }];",
      "return [{ json: { model: MODEL, temperature: TEMPERATURE, messages } }];", 'request body');
  }
  // Second pass (live QA): the model still closed with its own question ("¿Desea
  // avanzar con el agendamiento?") right before the deterministic one.
  const softFieldRule = 'Responde solo la consulta del cliente. No pidas datos personales ni uses plantillas de bienvenida o de datos faltantes: el sistema añade automáticamente, después de tu respuesta, la solicitud del dato pendiente.';
  if (code.includes(softFieldRule)) {
    code = replaceOnce(code, softFieldRule,
      'Responde solo la consulta del cliente, en uno o dos párrafos breves. No termines con ninguna pregunta, no ofrezcas agendar ni coordinar reuniones, no pidas datos personales y no uses plantillas de bienvenida o de datos faltantes: el sistema añade automáticamente, justo después de tu respuesta, la siguiente pregunta para el cliente.',
      'field rule pass 2');
  }
  const softHandoffRule = 'No vuelvas a hacer preguntas filtro, no pidas datos para agendar, no ofrezcas horarios y no repitas que avisaste al equipo salvo que el cliente lo pregunte.';
  if (code.includes(softHandoffRule)) {
    code = replaceOnce(code, softHandoffRule,
      'No vuelvas a hacer preguntas filtro, no pidas datos para agendar, no ofrezcas reuniones, agendamiento ni horarios (una persona del equipo ya lo atenderá) y no repitas que avisaste al equipo salvo que el cliente lo pregunte.',
      'handoff rule pass 2');
  }
  const fieldRuleV2 = 'no pidas datos personales y no uses plantillas de bienvenida o de datos faltantes:';
  if (code.includes(fieldRuleV2)) {
    code = replaceOnce(code, fieldRuleV2,
      'no pidas datos personales y no uses PLANTILLA_BIENVENIDA, PLANTILLA_BIENVENIDA_FALTAN_DATOS, PLANTILLA_BIENVENIDA_CON_DATOS ni PLANTILLA_BIENVENIDA_SIN_DATOS; si el cliente pide información general, cuéntale brevemente qué ofrece el negocio:',
      'field rule pass 3');
  }
  build.parameters.jsCode = code;

  // 4) Identity sanitizer + deterministic welcome / pending-field reminder.
  node('BOT_PARSE_RESPONSE').parameters.jsCode = PARSE_RESPONSE;

  // 5) Runtime-driven, monotonic labels.
  const matcher = node('PIPELINE_STAGE_MATCHER');
  if (!matcher.parameters.jsCode.includes('runtime_override')) {
    matcher.parameters.jsCode = replaceOnce(matcher.parameters.jsCode, MATCHER_OLD_TAIL, MATCHER_NEW_TAIL, 'matcher tail');
  }
  // Second pass (live QA): drop the matcher-trusting line if a previous version applied it.
  const trustLine = "  // A confirmation template is only trusted once booking is actually allowed.\n  if (matcherStage === 'cita_agendada' && (status === 'qualified' || status === 'bypass')) next = 'cita_agendada';\n";
  if (matcher.parameters.jsCode.includes(trustLine)) {
    matcher.parameters.jsCode = replaceOnce(matcher.parameters.jsCode, trustLine,
      MATCHER_NEW_TAIL.slice(MATCHER_NEW_TAIL.indexOf("  // The matcher's"), MATCHER_NEW_TAIL.indexOf('  const currentTop')), 'matcher trust');
  }
  const label = node('label lead');
  if (!label.parameters.jsonBody.includes('labels_override')) {
    label.parameters.jsonBody = replaceOnce(label.parameters.jsonBody, '={{ (function () {\n',
      '={{ (function () {\n  if (Array.isArray($json.labels_override) && $json.labels_override.length) {\n    return JSON.stringify({ labels: $json.labels_override });\n  }\n', 'label lead');
  }
  // 6) With the runtime enforcing, qualification-handoff-dispatcher already emails
  //    the business once per handoff; the legacy per-turn doubts email must not fire.
  const doubts = node('have doubts?');
  const condition = doubts.parameters.conditions.conditions[0];
  if (!condition.leftValue.includes('runtime_override')) {
    condition.leftValue = "={{ $('PIPELINE_STAGE_MATCHER').first().json.runtime_override === true ? 'runtime_handoff' : $('PIPELINE_STAGE_MATCHER').first().json.pipeline_stage }}";
  }
  // 8) Legacy "Is there a stored poduct?" gate marked EVERY turn as cita_agendada
  //    once the contact had a `producto` attribute. Since §40 that attribute is
  //    detected early (before any booking), so a lead who just named a product
  //    was labelled "cita agendada" for the rest of the conversation — in every
  //    business, with or without the qualification engine. Real bookings are
  //    labelled by the booking path (appointment scheduled1 → label "CITA
  //    AGENDADA"); this gate now only re-marks a conversation already booked.
  const storedProduct = node('Is there a stored poduct?');
  const storedConditions = storedProduct.parameters.conditions.conditions;
  if (!storedConditions.some((item) => item.id === 'already-booked-2026-10-13')) {
    storedConditions.push({
      id: 'already-booked-2026-10-13',
      leftValue: "={{ (($('Webhook').first().json.body?.conversation?.labels) || []).includes('cita_agendada') }}",
      operator: { operation: 'true', singleValue: true, type: 'boolean' },
      rightValue: '',
    });
    assert.equal(storedProduct.parameters.conditions.combinator, 'and', 'stored product gate must be AND');
  }

  // 7) Chunker: a line like "Para atenderle mejor, ¿me comparte su nombre?" is a
  //    question as a whole (it used to be cut in two at the "¿"), and the
  //    deterministic "🔒 Para continuar, aún necesito:" reminder gets its own bubble.
  const chunker = node('RESPONSE_CHUNKER_FINAL');
  code = chunker.parameters.jsCode;
  // The two workflows carry different chunkers (citas groups "items"/sedes).
  const citasChunker = code.includes('// Final question / CTA');
  if (citasChunker && !code.includes('isReminderLine')) {
    code = replaceOnce(code, '\nfunction isFieldLine(line) {',
      '\n// 2026-10-13: el recordatorio determinista del dato pendiente va en su propia burbuja.\nfunction isReminderLine(line) {\n  return /^🔒/.test(line.trim());\n}\n\nfunction isFieldLine(line) {', 'citas chunker helper');
    code = replaceOnce(code, '  // -------------------------\n  // Final question / CTA\n  // -------------------------\n  if (isQuestionLine(line)) {',
      '  // Pending-field reminder: the line plus its bullets, alone.\n  if (isReminderLine(line)) {\n    const reminderLines = [line];\n    i++;\n    while (i < lines.length && /^\\s*[•\\-]\\s+/.test(lines[i])) {\n      reminderLines.push(lines[i]);\n      i++;\n    }\n    blocks.push({ type: "question", text: cleanBlock(reminderLines.join("\\n")) });\n    continue;\n  }\n\n  // -------------------------\n  // Final question / CTA\n  // -------------------------\n  if (isQuestionLine(line)) {', 'citas chunker reminder block');
    code = replaceOnce(code, '    !isItemStart(lines[i]) &&\n    !isQuestionLine(lines[i])\n  ) {\n    introLines.push(lines[i]);',
      '    !isItemStart(lines[i]) &&\n    !isQuestionLine(lines[i]) &&\n    !isReminderLine(lines[i])\n  ) {\n    introLines.push(lines[i]);', 'citas chunker intro');
    code = replaceOnce(code, '    while (i < lines.length && !isItemStart(lines[i])) {\n      questionLines.push(lines[i]);',
      '    while (i < lines.length && !isItemStart(lines[i]) && !isReminderLine(lines[i])) {\n      questionLines.push(lines[i]);', 'citas chunker question');
  }
  // citas only: an inline "¿…?" is moved to its own line only after the end of a
  // sentence, never after a comma ("Para atenderle mejor, ¿me comparte…?").
  const inlineQuestion = '.replace(/([^\\n])\\s+(?=¿[^?]{3,}\\?)/g, "$1\\n");';
  if (citasChunker && code.includes(inlineQuestion)) {
    code = replaceOnce(code, inlineQuestion, '.replace(/([.!:;)])\\s+(?=¿[^?]{3,}\\?)/g, "$1\\n");', 'citas inline question');
  }
  if (!citasChunker && !code.includes('isReminderLine')) {
    code = replaceOnce(code,
      'function isQuestionLine(line) {\n  const l = line.trim();\n  return /^¿.*\\?$/.test(l) || /le gustaría/i.test(l) || /le gustaria/i.test(l);\n}',
      'function isQuestionLine(line) {\n  const l = line.trim();\n  return /^¿.*\\?$/.test(l) || /¿[^?]*\\?$/.test(l) || /le gustaría/i.test(l) || /le gustaria/i.test(l);\n}\n\n// 2026-10-13: el recordatorio determinista del dato pendiente va en su propia burbuja.\nfunction isReminderLine(line) {\n  return /^🔒/.test(line.trim());\n}',
      'chunker question line');
    code = replaceOnce(code, '  if (isQuestionLine(l)) return false;\n  if (isBulletLine(l)) return false;',
      '  if (isQuestionLine(l)) return false;\n  if (isReminderLine(l)) return false;\n  if (isBulletLine(l)) return false;', 'chunker intro');
    code = replaceOnce(code, '  // Question block\n  if (isQuestionLine(line)) {',
      '  // Reminder block (deterministic pending-field reminder + its bullets)\n  if (isReminderLine(line)) {\n    const reminderLines = [line];\n    i++;\n    while (i < lines.length && isBulletLine(lines[i])) {\n      reminderLines.push(lines[i]);\n      i++;\n    }\n    blocks.push(cleanBlock(reminderLines.join("\\n")));\n    continue;\n  }\n\n  // Question block\n  if (isQuestionLine(line)) {', 'chunker reminder block');
    code = replaceOnce(code, '    !isQuestionLine(lines[i]) &&\n    !isBulletLine(lines[i])\n  ) {\n    miscLines.push(lines[i]);',
      '    !isQuestionLine(lines[i]) &&\n    !isReminderLine(lines[i]) &&\n    !isBulletLine(lines[i])\n  ) {\n    miscLines.push(lines[i]);', 'chunker generic block');
    code = replaceOnce(code, '      !isAgencyStart(lines[i]) &&\n      !isBulletLine(lines[i])\n    ) {\n      questionLines.push(lines[i]);',
      '      !isAgencyStart(lines[i]) &&\n      !isReminderLine(lines[i]) &&\n      !isBulletLine(lines[i])\n    ) {\n      questionLines.push(lines[i]);', 'chunker question block');
    code = replaceOnce(code, '.split(/(?=📍\\s*Sede)|(?=¿.*\\?$)|(?=^\\s*[•\\-]\\s+)/m)',
      '.split(/(?=📍\\s*Sede)|(?=^\\s*¿.*\\?$)|(?=^\\s*[•\\-]\\s+)/m)', 'chunker extra split');
  }
  chunker.parameters.jsCode = code;
  writeFileSync(file, `${JSON.stringify(workflow, null, 2)}\n`);
  console.log(`patched ${file}`);
};

for (const flow of ['citas', 'reuniones']) patchWorkflow(`n8n/workflows/${flow}.json`);
