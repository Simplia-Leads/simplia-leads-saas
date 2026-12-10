// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-14). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Local source-of-truth patch for citas + reuniones (n8n/workflows/*.json).
// 2026-10-14 — second round, now for EVERY business (not only the ones with the
// qualification engine in `enforce`):
//   1. The first reply of a conversation is the business's own PLANTILLA_BIENVENIDA
//      (the one built in onboarding / edited in Ajustes), read from the published
//      prompt and sent verbatim — never improvised by the model.
//   2. Labels are coherent: "cita_agendada" is set ONLY by the nodes that run after
//      a real booking (also for free-trial meetings, which create the calendar
//      event but are not persisted); stages never go backwards; labels a human
//      set are kept; cancelling in citas goes back to solicita_informacion (as
//      reuniones already did); an image/link no longer labels "desinteesado".
// Run after fix-identity-welcome-labels-2026-10-13.mjs. Deploy with
// scripts/qualification/deploy-welcome-labels-all-businesses.mjs.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const replaceOnce = (code, from, to, label) => {
  const count = code.split(from).length - 1;
  assert.equal(count, 1, `${label}: expected exactly one match`);
  return code.replace(from, () => to);
};

const HUMAN_LABELS_JS = "['seguimiento_humano', 'cita_agendada_humano', 'venta_exitosa']";
// jsonBody expression: the given bot labels plus any label a human set.
const labelsKeepingHuman = (labels) => "={{ JSON.stringify({ labels: " + JSON.stringify(labels)
  + ".concat((((($('Webhook').first().json.body || {}).conversation || {}).labels) || []).filter(function (label) { return "
  + HUMAN_LABELS_JS + ".indexOf(label) !== -1; })) }) }}";
const KEEP_CURRENT_LABELS = "={{ JSON.stringify({ labels: (((($('Webhook').first().json.body || {}).conversation || {}).labels) || []).length ? $('Webhook').first().json.body.conversation.labels : ['solicita_informacion'] }) }}";

// Shared by QUALIFICATION_DIRECT_REPLY and BOT_PARSE_RESPONSE.
const WELCOME_PARTS = String.raw`// Plantilla de bienvenida DEL NEGOCIO (onboarding / Ajustes), leída del prompt
// publicado y enviada tal cual (2026-10-14). intro = saludo; request = el bloque
// que pide datos (solo si la plantilla los pide).
function welcomeParts() {
  let prompt = '';
  try { prompt = String($('RENDER_PROMPT_FROM_DB').first().json.compiled_prompt || ''); } catch (e) { prompt = ''; }
  const match = prompt.match(/Plantilla:\nPLANTILLA_BIENVENIDA\n([\s\S]*?)(?=\n\n\n|\n\d+\. PLANTILLA_|$)/);
  const text = (match ? match[1] : '').replace(/\\n/g, '\n').replace(/\n{3,}/g, '\n\n')
    .replace(/\b(asistentes?)\s+virtual(?:es)?\b/gi, '$1').trim();
  const paras = text.split(/\n\s*\n/).map(function (p) { return p.trim(); }).filter(Boolean);
  const isBullets = function (p) { return /(^|\n)\s*[•\-]\s/.test(p); };
  let introEnd = paras.findIndex(function (p) { return /:\s*$/.test(p) || isBullets(p) || /\?[\s\p{Extended_Pictographic}️]*$/u.test(p); });
  if (introEnd === -1) introEnd = paras.length;
  const rest = paras.slice(introEnd);
  return { full: text, intro: paras.slice(0, introEnd).join('\n\n'), request: rest.some(isBullets) ? rest.join('\n\n') : '' };
}
`;

const DIRECT_REPLY = String.raw`// QUALIFICATION_DIRECT_REPLY — deterministic replies (qualification runtime, and
// the first-contact welcome of EVERY business since 2026-10-14).
// Always "usted", never "asistente virtual"/"bot"/"agente" (identity rule).
const r = $input.first().json;
const q = r.question || {};
const v = $('Variables').first().json;
const business = String(v.organization_name || 'nuestro equipo').trim();
` + WELCOME_PARTS + String.raw`
const parts = welcomeParts();
const defaultWelcome = '👋 ¡Hola! Bienvenido a ' + business + '. Soy el asistente de ' + business + ' y con gusto le ayudo.';
const welcomeLine = parts.intro || defaultWelcome;
const firstName = String(r.greetName || '').trim().split(/\s+/)[0] || '';
const greet = firstName ? 'Mucho gusto, ' + firstName.charAt(0).toUpperCase() + firstName.slice(1).toLowerCase() + '.' : '';
const handoffText = 'Gracias por contarnos. Ya le avisé a nuestro equipo para que una persona revise su caso y continúe con usted por este mismo chat. Mientras tanto, si tiene cualquier duda sobre nuestros productos, con gusto le ayudo.';
let output = '';
if (r.action === 'welcome') {
  output = parts.full || (defaultWelcome + '\n\n¿En qué puedo ayudarle hoy?');
} else if (r.action === 'welcome_field') {
  output = welcomeLine + '\n\n' + (r.field?.question || 'Para atenderle mejor, ¿me comparte su nombre y apellido?');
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

const MATCHER_TAIL_V2 = String.raw`// n8n necesita que siempre se retorne un array de objetos
const matched = Array.isArray(result) ? result : [{ json: result }];

// ---- Etiquetas coherentes para TODOS los negocios (2026-10-13/14) ----------
// - pipeline_stage = la etapa de ESTE turno: la del motor de calificación si
//   está en enforce, si no la del matcher. Nunca "cita_agendada": "¿coordinamos
//   una reunión?" la activaba sin reserva. Esa etiqueta solo la ponen los nodos
//   que corren DESPUÉS de una reserva real (su rama corre después de esta en
//   executionOrder v1, así que siempre ganan el turno).
// - labels_override = lo que escribe "label lead": la etapa nunca retrocede
//   (bienvenida < solicita_informacion < interesado < tiene_dudas < cita_agendada;
//   desinteresado reemplaza hasta interesado y cede ante interesado o más) y se
//   conservan las etiquetas que puso un humano.
let runtime = {};
try { runtime = $('QUALIFICATION_RUNTIME_ADVANCE').first().json || {}; } catch (e) { runtime = {}; }
const enforce = runtime.stage === 'enforce';

const RANK = { bienvenida: 1, solicita_informacion: 2, desinteresado: 2, interesado: 3, tiene_dudas: 4, cita_agendada: 5 };
const HUMAN_LABELS = ['seguimiento_humano', 'cita_agendada_humano', 'venta_exitosa'];
let current = [];
try {
  const labels = $('Webhook').first().json.body?.conversation?.labels;
  current = Array.isArray(labels) ? labels.map(String) : [];
} catch (e) { current = []; }

const action = String(runtime.action || '');
const status = String(runtime.status || '');
let runtimeStage = 'solicita_informacion';
if (status === 'handoff' || ['handoff', 'handoff_pending', 'handoff_configuration'].includes(action)) runtimeStage = 'tiene_dudas';
else if (status === 'disqualified' || action === 'disqualified') runtimeStage = 'desinteresado';
else if (['welcome', 'welcome_field', 'welcome_repeat', 'welcome_answer'].includes(action)) runtimeStage = 'bienvenida';
else if (action === 'ready_to_book' || status === 'qualified' || status === 'bypass') runtimeStage = 'interesado';

const resolveStage = (top, next) => {
  if (!top) return next;
  if (next === 'desinteresado') return RANK[top] >= 4 ? top : 'desinteresado';
  if (top === 'desinteresado') return RANK[next] >= 3 ? next : top;
  return RANK[next] >= RANK[top] ? next : top;
};

return matched.map((item) => {
  const matcherStage = item.json && item.json.pipeline_stage;
  let turnStage = enforce ? runtimeStage
    : (!enforce && ['welcome', 'welcome_answer'].includes(action)) ? 'bienvenida'
    : RANK[matcherStage] ? matcherStage : 'solicita_informacion';
  if (turnStage === 'cita_agendada') turnStage = 'interesado';
  const currentTop = current.filter((label) => RANK[label]).sort((a, b) => RANK[b] - RANK[a])[0] || null;
  const labelStage = resolveStage(currentTop, turnStage);
  const labels = [labelStage];
  // HANDOFF_SQL_2026_10_19: a handoff (tiene_dudas) is SQL — "interesado", which bills —
  // only if the visitor asked for a person or had already qualified. Handoffs after
  // senseless or confused answers are not (DEFINICION_OPERATIVA_SQL_v2.0.md;
  // live QA 2026-10-16, conversation 71 got "interesado" after two random answers).
  const qualifiedBefore = current.includes('interesado') || current.includes('cita_agendada');
  const askedForPerson = runtime.handoffReason === 'human_request' || action === 'handoff_pending';
  if (labelStage === 'cita_agendada'
    || (labelStage === 'tiene_dudas' && (!enforce || qualifiedBefore || askedForPerson || turnStage === 'interesado'))) {
    labels.push('interesado');
  }
  for (const label of current) if (HUMAN_LABELS.includes(label) && !labels.includes(label)) labels.push(label);
  return { ...item, json: { ...item.json, pipeline_stage: turnStage, matcher_stage: matcherStage || null,
    runtime_override: enforce, labels_override: labels } };
});`;

const OFF_ADVANCE_OLD = `if (String(v.qualification_stage || 'off') === 'off') {
  return [{ json: { stage: 'off', action: 'disabled', bookingAllowed: null, direct: false } }];
}`;
const OFF_ADVANCE_NEW = String.raw`if (String(v.qualification_stage || 'off') === 'off') {
  // Sin motor de calificación la primera respuesta también es la plantilla de
  // bienvenida del negocio, nunca redactada por el modelo (2026-10-14). Si el
  // primer mensaje trae una pregunta concreta, el modelo la responde y
  // BOT_PARSE_RESPONSE la envuelve con la bienvenida.
  let hasPriorAssistant = true;
  try {
    hasPriorAssistant = $('BOT_LOAD_MEMORY').all().some((item) => (item.json?.message || {}).type === 'ai');
  } catch (_) { hasPriorAssistant = true; }
  if (!hasPriorAssistant) {
    const raw = String($('Message & Date').first().json.message || '');
    const folded = raw.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    const question = /[?¿]/.test(raw)
      || /^(que|cual|cuales|cuanto|cuanta|cuantos|como|donde|cuando|tienen|hay|ofrecen|venden|a cuanto|cuesta|incluye|cubre)\b/.test(folded)
      || /\b(precio|precios|cuesta|costo|cubre|cobertura|requisitos?|horario|horarios|direccion|ubicacion)\b/.test(folded);
    return [{ json: { stage: 'off', action: question ? 'welcome_answer' : 'welcome', firstContact: true,
      bookingAllowed: null, direct: !question } }];
  }
  return [{ json: { stage: 'off', action: 'disabled', bookingAllowed: null, direct: false } }];
}`;

// ---- Emojis (2026-10-14) ----------------------------------------------------
const EMOJI_FUNCTION = String.raw`// 2026-10-14: los emojis que el negocio escribió (productos y servicios,
// preguntas filtro, plantillas) se conservan salvo con "Sin emojis"; el
// asistente solo AÑADE. Con "Solo comercial", fuera de la bienvenida y de los
// mensajes comerciales sobreviven solo los emojis del propio negocio.
const EMOJI_RE = /\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*/gu;
const EMOJI_ONE = /\p{Extended_Pictographic}/u;
let businessEmojis = new Set();
try {
  const promptText = String($('RENDER_PROMPT_FROM_DB').first().json.compiled_prompt || '');
  let runtimeQuestion = {};
  try { runtimeQuestion = $('QUALIFICATION_RUNTIME_ADVANCE').first().json.question || {}; } catch (_) { runtimeQuestion = {}; }
  const source = promptText + ' ' + String(runtimeQuestion.text || '') + ' ' + (runtimeQuestion.options || []).join(' ');
  businessEmojis = new Set([...source.matchAll(EMOJI_RE)].map((match) => match[0]));
} catch (_) { businessEmojis = new Set(); }
const bulletPool = [
  [/veh[ií]cul|auto(?:m[oó]vil)?\b|carro|moto/i, '🚗'], [/m[eé]dic|salud|cl[ií]nica|odonto|dental/i, '🩺'],
  [/\bvida\b/i, '💙'], [/hogar|casa|vivienda|departamento/i, '🏠'], [/accidente/i, '🩹'],
  [/viaje/i, '✈️'], [/empresa|negocio|pyme|corporativ/i, '🏢'], [/mascota/i, '🐾'], [/educaci[oó]n|estudi/i, '🎓'],
];
function tidy(text) { return text.replace(/[ \t]{2,}/g, ' ').replace(/^[ \t]+|[ \t]+$/gm, '').trim(); }
function applyEmojiMode(part, index) {
  if (!part) return part;
  const commercial = /(?:^|\n)\s*(?:hola|bienvenid)|promoci[oó]n|descuento|oferta especial/i.test(String(raw));
  // Sin emojis: se quitan todos, también los que el negocio puso en sus datos.
  if (emojiMode === 'none') return tidy(part.replace(emojiPattern, ''));
  if (emojiMode === 'commercial_only' && !commercial) {
    return tidy(part.replace(EMOJI_RE, (match) => (businessEmojis.has(match) ? match : '')));
  }
  let text = part;
  if (emojiMode === 'moderate') {
    // Opciones en viñetas sin emoji: se añade uno solo si el tema es claro.
    // El troceador separa líneas con salto real o con "\n" escrito: se respetan ambos.
    text = text.split(/(\\n|\n)/).map((segment) => {
      if (segment === '\n' || segment === '\\n') return segment;
      const bullet = segment.match(/^(\s*[•\-]\s+)(.*)$/);
      if (!bullet || EMOJI_ONE.test(bullet[2])) return segment;
      const hit = bulletPool.find(([pattern]) => pattern.test(bullet[2]));
      return hit ? bullet[1] + hit[1] + ' ' + bullet[2] : segment;
    }).join('');
  }
  const existing = text.match(EMOJI_RE)?.[0] || '';
  if (existing) { previousEmoji = existing; return text; }
  const pool = emojiPool.find(([pattern]) => pattern.test(text))?.[1]
    || (commercial ? ['👋','✨','🤝'] : ['✨','💡','🤝']);
  const chosen = pool.find((icon) => icon !== previousEmoji) || pool[0];
  previousEmoji = chosen;
  return index % 2 === 0 ? chosen + ' ' + text : text + ' ' + chosen;
}`;

const RUNTIME_OFF_WELCOME = String.raw`// 2026-10-14: sin versión publicada el runtime responde stage 'off' (asistente
// normal). Su primer mensaje también es la plantilla de bienvenida del negocio.
if (result.stage === 'off' && !priorAssistant) {
  const firstText = String($('Message & Date').first().json.message || '');
  const firstFolded = firstText.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const firstQuestion = /[?¿]/.test(firstText)
    || /^(que|cual|cuales|cuanto|cuanta|cuantos|como|donde|cuando|tienen|hay|ofrecen|venden|a cuanto|cuesta|incluye|cubre)\b/.test(firstFolded)
    || /\b(precio|precios|cuesta|costo|cubre|cobertura|requisitos?|horario|horarios|direccion|ubicacion)\b/.test(firstFolded);
  return [{ json: { stage: 'off', action: firstQuestion ? 'welcome_answer' : 'welcome', firstContact: true,
    bookingAllowed: null, direct: !firstQuestion } }];
}
`;

const CALENDAR_RENDER = String.raw`// 2026-10-14: CALENDARIO_OFICIAL. El $now simulado de este nodo solo entiende
// setZone().toFormat(); no .plus() ni setLocale(), así que la tabla de 45 días
// quedaba SIN renderizar y el modelo deducía el día de la semana por su cuenta
// (gpt-4.1-mini dijo que el jueves 15/10/2026 era miércoles). Se calcula aquí,
// desde la fecha local del negocio y a mediodía UTC para no saltar días con DST.
finalPrompt = finalPrompt.replace(/{{([\s\S]*?)}}/g, (fullMatch, inner) => {
  if (!/plus\(\{\s*days:\s*i\s*\}\)/.test(inner) || !/cccc/.test(inner)) return fullMatch;
  const zoneMatch = inner.match(/const\s+zona\s*=\s*'([^']+)'/);
  const zone = zoneMatch && isValidTimeZone(zoneMatch[1]) ? zoneMatch[1] : defaultRuntimeZone;
  const totalMatch = inner.match(/i\s*<\s*(\d+)/);
  const total = Math.min(Number(totalMatch ? totalMatch[1] : 45) || 45, 90);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date()).split('-').map(Number);
  const rows = [];
  for (let i = 0; i < total; i += 1) {
    const day = new Date(Date.UTC(today[0], today[1] - 1, today[2] + i, 12));
    rows.push(day.toISOString().slice(0, 10) + ' = '
      + new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'long' }).format(day));
  }
  renderDebug.rendered_count++;
  return rows.join('\n');
});

`;

// Catalogue turn context: full list (name + price) and the ficha asked about.
// catalogPrice mirrors formatCatalogPrice (_shared/catalog-summary.ts) so the
// list shows exactly the prices of the prompt index.
const CATALOG_TURN_JS = String.raw`// CATALOG_TURN_2026_10_14: lista (nombre + precio) y ficha del producto, armadas en código.
const catalogFold = (value) => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
let catalogItems = [];
try {
  const rawItems = $('Bring BRE bot version').first().json.catalog_items;
  catalogItems = Array.isArray(rawItems) ? rawItems : (typeof rawItems === 'string' ? JSON.parse(rawItems) : []);
} catch (e) { catalogItems = []; }
const catalogAmount = (amount) => {
  const rounded = Math.round(amount * 100) / 100;
  const hasDecimals = Math.abs(rounded % 1) > 0.0001;
  const [whole, decimals] = rounded.toFixed(hasDecimals ? 2 : 0).split('.');
  const withThousands = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decimals ? withThousands + ',' + decimals : withThousands;
};
const catalogNumber = (value) => (value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value));
const catalogPrice = (item) => {
  const currency = String(item.currency || '').trim().toUpperCase();
  const rawNote = String(item.note || '').trim().replace(/\s+/g, ' ');
  const note = rawNote.length <= 40 ? rawNote : rawNote.slice(0, 39).trimEnd() + '…';
  const amount = catalogNumber(item.price);
  const amountMax = catalogNumber(item.priceMax);
  if (amount === null) return note;
  const money = (value) => (currency ? currency + ' ' + catalogAmount(value) : catalogAmount(value));
  const rendered = amountMax !== null ? money(amount) + ' a ' + money(amountMax) : money(amount);
  return note ? note + ' ' + rendered : rendered;
};
const CATALOG_STOP = new Set(['seguro', 'seguros', 'de', 'del', 'la', 'el', 'los', 'las', 'para', 'y', 'plan', 'planes',
  'servicio', 'servicios', 'producto', 'productos', 'un', 'una', 'en', 'con', 'por', 'a', 'mi', 'su', 'sobre', 'e', 'o']);
const catalogEdit = (a, b) => {
  if (Math.abs(a.length - b.length) > 1) return 2;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j += 1) d[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
};
const catalogNear = (token, word) => token === word
  || (token.length >= 5 && word.length >= 4 && (catalogEdit(token, word) <= 1 || word.startsWith(token.slice(0, 5))));
const matchCatalogItems = (text) => {
  const words = catalogFold(text).split(' ').filter(Boolean);
  if (!words.length) return [];
  const scored = catalogItems.map((item) => {
    const all = catalogFold(item.name).split(' ').filter(Boolean);
    const tokens = all.filter((token) => token.length >= 3 && !CATALOG_STOP.has(token));
    const keys = tokens.length ? tokens : all;
    const hits = keys.filter((token) => words.some((word) => catalogNear(token, word))).length;
    return { item, score: keys.length ? hits / keys.length : 0 };
  }).filter((entry) => entry.score >= 0.5);
  const best = Math.max(0, ...scored.map((entry) => entry.score));
  return scored.filter((entry) => entry.score === best).slice(0, 3).map((entry) => entry.item);
};
const currentFolded = catalogFold(currentMessage);
const wantsCatalogList = catalogItems.length > 0
  && /\b(?:que|cuales)\s+(?:productos|servicios|seguros|planes|opciones|tratamientos|paquetes|cursos)\b|\bque (?:venden|vende|ofrecen|ofrece|tienen|manejan|maneja)\b|\b(?:catalogo|lista de (?:productos|servicios|precios)|sus productos|sus servicios|todos los (?:productos|servicios))\b/.test(currentFolded);
let catalogListBody = '';
let catalogListLine = '';
if (wantsCatalogList) {
  const groups = new Map();
  for (const item of catalogItems) {
    const key = String(item.category || '').trim() || (item.kind === 'servicio' ? 'Servicios' : 'Productos');
    if (!groups.has(key)) groups.set(key, []);
    const price = catalogPrice(item);
    groups.get(key).push('• ' + String(item.name || '').trim() + (price ? ' — ' + price : ''));
  }
  catalogListBody = groups.size === 1 ? [...groups.values()][0].join('\n')
    : [...groups.entries()].map(([title, lines]) => title + ':\n' + lines.join('\n')).join('\n\n');
  catalogListLine = 'LISTA DEL CATÁLOGO (el cliente pidió ver qué venden u ofrecen). El sistema la envía tal cual después de tu respuesta: no la repitas ni describas productos; responde en una frase breve o nada más que eso.\n' + catalogListBody;
}
let catalogMatches = wantsCatalogList ? [] : matchCatalogItems(currentMessage);
if (!wantsCatalogList && !catalogMatches.length
  && /\b(?:cuanto|precio|cuesta|costo|incluye|cubre|que es|requisit\w*|detalle\w*|beneficio\w*|caracteristica\w*)\b/.test(currentFolded)) {
  const lastHuman = [...history].reverse().find((row) => (row.message || {}).type === 'human');
  const lastText = lastHuman ? ((lastHuman.message.data && lastHuman.message.data.content) || lastHuman.message.content || '') : '';
  catalogMatches = matchCatalogItems(lastText);
}
const catalogDetailLine = catalogMatches.length
  ? 'FICHA DEL PRODUCTO POR EL QUE PREGUNTA EL CLIENTE (datos del negocio). Responde solo con esta información; si algo no está aquí, di que no lo tienes confirmado y no lo inventes.\n'
    + catalogMatches.map((item) => {
      const lines = ['Nombre: ' + String(item.name || '').trim(), 'Tipo: ' + (item.kind === 'servicio' ? 'Servicio' : 'Producto')];
      if (item.category) lines.push('Categoría: ' + String(item.category).trim());
      const price = catalogPrice(item);
      lines.push('Precio: ' + (price || 'sin precio publicado'));
      if (String(item.description || '').trim()) lines.push('Descripción: ' + String(item.description).trim());
      if (item.attributes && typeof item.attributes === 'object' && !Array.isArray(item.attributes)) {
        for (const [key, value] of Object.entries(item.attributes)) {
          if (value !== null && value !== undefined && String(value).trim()) lines.push(key + ': ' + String(value).trim());
        }
      }
      return lines.join('\n');
    }).join('\n\n')
  : '';
`;

// Mirror of classifyFirstMessage (supabase/functions/_shared/qualification-intent.ts).
// Keep both identical; the parity test compares them case by case.
const FIRST_KIND_JS = String.raw`// FIRST_KIND_2026_10_14 start — copia de classifyFirstMessage (_shared/qualification-intent.ts).
function classifyFirstMessage(message) {
  const OPENER_WORDS = new Set([
    'hola', 'ola', 'holi', 'buenas', 'buenos', 'buen', 'dia', 'dias', 'tardes', 'noches', 'hey', 'saludos',
    'que', 'tal', 'como', 'esta', 'estan', 'estas', 'info', 'informacion', 'infomacion', 'ifnoracion',
    'informes', 'mas', 'quiero', 'quisiera', 'deseo', 'necesito', 'solicito', 'me', 'puede', 'pueden',
    'podria', 'podrian', 'dar', 'brindar', 'gustaria', 'tener', 'una', 'un', 'consulta', 'ayuda', 'por',
    'favor', 'porfa', 'gracias', 'ok', 'okay', 'si', 'hello', 'hi', 'bueno', 'alguien', 'hay', 'a', 'y',
  ]);
  const ABOUT_CORE = /^(?:que (?:hacen|ofrecen|venden|tienen|es esto|hacen ustedes|ofrecen ustedes|venden ustedes|me ofrecen|me pueden ofrecer|servicios (?:tienen|ofrecen|brindan|dan)|productos (?:tienen|ofrecen|venden))|a que se dedican|quienes son|quienes son ustedes|de que se trata|como funciona|en que (?:me )?(?:pueden|puede|puedes|podrian) ayudar|como me pueden ayudar)$/;
  const BOOKING_VERB = /\b(?:agend\w*|reserv\w*|separ\w*|apart\w*|coordin\w*)\b/;
  const BOOKING_WANT = /\b(?:quiero|quisiera|necesito|deseo|gustaria|puedo|podria|se puede|busco|solicito)\b.{0,25}\b(?:cita|reunion|turno|videollamada)\b/;
  const value = String(message || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/\bh?o+l+a+s?\b/g, 'hola').replace(/\s+/g, ' ').trim();
  if (!value) return 'greeting';
  if (BOOKING_VERB.test(value) || BOOKING_WANT.test(value)) return 'booking';
  const tokens = value.split(' ');
  if (tokens.length <= 12 && tokens.every((token) => OPENER_WORDS.has(token))) return 'greeting';
  const core = value
    .replace(/^(?:(?:hola|buenas|buenos dias|buenas tardes|buenas noches|buen dia|saludos|hey|que tal)\s+)+/, '')
    .replace(/\s+(?:por favor|porfa|gracias)$/, '').trim();
  if (ABOUT_CORE.test(core)) return 'about';
  return 'intent';
}
// FIRST_KIND_2026_10_14 end
`;

const patchWorkflow = (flow) => {
  const file = `n8n/workflows/${flow}.json`;
  const workflow = JSON.parse(readFileSync(file, 'utf8'));
  const node = (name) => {
    const found = workflow.nodes.find((item) => item.name === name);
    assert(found, `${file}: missing ${name}`);
    return found;
  };
  const connect = (from, outputIndex, to) => {
    const main = (workflow.connections[from] ||= { main: [] }).main;
    while (main.length <= outputIndex) main.push([]);
    if (!main[outputIndex].some((edge) => edge.node === to)) main[outputIndex].push({ index: 0, node: to, type: 'main' });
  };
  const cloneNode = (sourceName, name, dx, dy, jsonBody) => {
    if (workflow.nodes.some((item) => item.name === name)) return;
    const source = node(sourceName);
    workflow.nodes.push({ ...structuredClone(source), id: randomUUID(), name,
      position: [source.position[0] + dx, source.position[1] + dy],
      parameters: { ...structuredClone(source.parameters), jsonBody } });
  };

  // 1) Welcome for every business.
  const advance = node('QUALIFICATION_RUNTIME_ADVANCE');
  if (advance.parameters.jsCode.includes(OFF_ADVANCE_OLD)) {
    advance.parameters.jsCode = replaceOnce(advance.parameters.jsCode, OFF_ADVANCE_OLD, OFF_ADVANCE_NEW, 'advance off');
  }
  node('QUALIFICATION_DIRECT_REPLY').parameters.jsCode = DIRECT_REPLY;

  const parse = node('BOT_PARSE_RESPONSE');
  let code = parse.parameters.jsCode;
  if (!code.includes('function welcomeParts()')) {
    code = replaceOnce(code, "const runtime = nodeJson('QUALIFICATION_RUNTIME_ADVANCE');\n",
      "const runtime = nodeJson('QUALIFICATION_RUNTIME_ADVANCE');\n" + WELCOME_PARTS + String.raw`
const welcomePartsNow = welcomeParts();
// Primer mensaje con pregunta (cualquier negocio): saludo de la plantilla +
// respuesta del modelo + (sin motor) el bloque de datos de la plantilla.
if (runtime.action === 'welcome_answer') {
  if (welcomePartsNow.intro) output = output.replace(welcomePartsNow.intro, '').trim();
  if (welcomePartsNow.request) output = output.replace(welcomePartsNow.request, '').trim();
  if (runtime.stage !== 'enforce' && welcomePartsNow.request) output = stripTrailingOffer(output);
  if (!/[\p{L}\d]/u.test(output)) output = 'Con gusto le ayudo.';
}
`, 'parse welcome helpers');
    code = replaceOnce(code,
      "    output = '👋 ¡Hola! Bienvenido a ' + business + '. Soy el asistente de ' + business + ' y con gusto le ayudo.\\n\\n' + output;",
      "    output = (welcomePartsNow.intro || ('👋 ¡Hola! Bienvenido a ' + business + '. Soy el asistente de ' + business + ' y con gusto le ayudo.')) + '\\n\\n' + output;",
      'parse enforce welcome');
    code = replaceOnce(code, 'return [{ json: { output } }];',
      "if (runtime.stage !== 'enforce' && runtime.action === 'welcome_answer') {\n  output = (welcomePartsNow.intro || ('👋 ¡Hola! Bienvenido a ' + business + '. Soy el asistente de ' + business + ' y con gusto le ayudo.'))\n    + '\\n\\n' + output + (welcomePartsNow.request ? '\\n\\n' + welcomePartsNow.request : '');\n}\nreturn [{ json: { output } }];",
      'parse off welcome');
  }
  parse.parameters.jsCode = code;

  const build = node('BOT_BUILD_REQUEST');
  code = build.parameters.jsCode;
  const welcomeGate = "const welcomeInstruction = runtime.stage === 'enforce' && runtime.action === 'welcome_answer'";
  if (code.includes(welcomeGate)) {
    code = replaceOnce(code, welcomeGate, "const welcomeInstruction = runtime.action === 'welcome_answer'", 'build welcome any stage');
    code = replaceOnce(code,
      "'\\n\\nEl sistema ya envía el saludo de bienvenida justo antes de tu respuesta: no saludes, no te presentes y responde directamente la consulta.'",
      "'\\n\\nEl sistema ya envía la plantilla de bienvenida del negocio justo antes de tu respuesta y, si corresponde, la solicitud de datos después: no saludes, no te presentes, no uses PLANTILLA_BIENVENIDA ni pidas datos personales; responde directamente la consulta en uno o dos párrafos breves y no termines con una pregunta.'",
      'build welcome text');
  }
  build.parameters.jsCode = code;

  // 2) Labels for every business.
  const matcher = node('PIPELINE_STAGE_MATCHER');
  const tailStart = matcher.parameters.jsCode.indexOf('// n8n necesita que siempre se retorne un array de objetos');
  assert(tailStart > 0, `${file}: matcher tail not found`);
  matcher.parameters.jsCode = matcher.parameters.jsCode.slice(0, tailStart) + MATCHER_TAIL_V2;

  node('label "CITA AGENDADA"').parameters.jsonBody = labelsKeepingHuman(['cita_agendada', 'interesado']);
  node('label "Cita Agendada"1').parameters.jsonBody = labelsKeepingHuman(['cita_agendada', 'interesado']);
  // Free-trial booking: the meeting/appointment is created and confirmed but not
  // persisted (TRIAL_PERSIST_GATE false branch) — it is still an agenda.
  cloneNode('label "CITA AGENDADA"', 'label "CITA AGENDADA" prueba', 0, 220, labelsKeepingHuman(['cita_agendada', 'interesado']));
  connect('TRIAL_PERSIST_GATE', 1, 'label "CITA AGENDADA" prueba');
  // Sending an image/link is not disinterest (and "desinteesado" was a typo label).
  node('Label "desinteesado"').parameters.jsonBody = KEEP_CURRENT_LABELS;
  node('Label "desinteesado"1').parameters.jsonBody = KEEP_CURRENT_LABELS;
  // Cancelling an appointment/meeting leaves the agenda stage.
  if (flow === 'reuniones') {
    node("label 'solicita_informacion'").parameters.jsonBody = labelsKeepingHuman(['solicita_informacion']);
  } else {
    cloneNode('label "CITA AGENDADA"', "label 'solicita_informacion'", 0, 440, labelsKeepingHuman(['solicita_informacion']));
    connect('delete scheduled appointment fields', 0, "label 'solicita_informacion'");
  }

  // 3) Engine on for every business: a missing rollout row means enforce.
  const resolve = node('Resolve Business');
  const stageSql = "(select stage from public.qualification_runtime_rollouts qrr\n   where qrr.organization_id = oca.organization_id) as qualification_stage";
  if (resolve.parameters.query.includes(stageSql)) {
    resolve.parameters.query = replaceOnce(resolve.parameters.query, stageSql,
      "coalesce((select stage from public.qualification_runtime_rollouts qrr\n   where qrr.organization_id = oca.organization_id), 'enforce') as qualification_stage", 'resolve stage');
  }
  const advanceCode = node('QUALIFICATION_RUNTIME_ADVANCE').parameters.jsCode;
  if (!advanceCode.includes("result.stage === 'off' && !priorAssistant")) {
    node('QUALIFICATION_RUNTIME_ADVANCE').parameters.jsCode = replaceOnce(advanceCode,
      "if (result.duplicate === true && result.stage === 'enforce') return [];",
      RUNTIME_OFF_WELCOME + "if (result.duplicate === true && result.stage === 'enforce') return [];", 'advance runtime off');
  }

  // 4) Prompt caching: the fixed business prompt + identity rule first (OpenAI
  //    caches prefixes > 1024 tokens at a fraction of the price); everything that
  //    changes per turn goes in a final system message after the history.
  const buildNode = node('BOT_BUILD_REQUEST');
  code = buildNode.parameters.jsCode;
  if (!code.includes('TURN_CONTEXT_2026_10_14')) {
    code = replaceOnce(code,
      "const messages = [{ role: 'system', content: finalSystemContent + runtimeReminder + noSlots + directFactInstruction + fieldReminder + welcomeInstruction + identityRule }];",
      "// TURN_CONTEXT_2026_10_14: prompt fijo del negocio + identidad al inicio (OpenAI lo cachea);\n// lo variable del turno (RAG, refuerzos, instrucciones) va al final, después del historial.\nconst stableSystem = String(compiledPrompt) + identityRule;\nconst turnContext = [\n  systemContent.slice(String(compiledPrompt).length).trim(),\n  finalSystemContent.slice(systemContent.length).trim(),\n  (runtimeReminder + noSlots + directFactInstruction + fieldReminder + welcomeInstruction).trim(),\n].filter(Boolean).join('\\n\\n');\nconst messages = [{ role: 'system', content: stableSystem }];",
      'build stable system');
    code = replaceOnce(code, "messages.push({ role: 'user', content: String(currentMessage) });",
      "if (turnContext) messages.push({ role: 'system', content: 'INSTRUCCIONES PARA ESTE TURNO (prevalecen sobre las reglas generales):\\n\\n' + turnContext });\nmessages.push({ role: 'user', content: String(currentMessage) });",
      'build turn context');
  }
  buildNode.parameters.jsCode = code;

  // 4b) Official calendar table + already-captured lead data for the model.
  const render = node('RENDER_PROMPT_FROM_DB');
  if (!render.parameters.jsCode.includes('2026-10-14: CALENDARIO_OFICIAL')) {
    render.parameters.jsCode = replaceOnce(render.parameters.jsCode,
      '// Busca todos los bloques {{ ... }} dentro del texto que vino de DB\n',
      CALENDAR_RENDER + '// Busca todos los bloques {{ ... }} dentro del texto que vino de DB\n', 'render calendar');
  }
  const buildCode = node('BOT_BUILD_REQUEST').parameters.jsCode;
  if (!buildCode.includes('knownFieldsLine')) {
    node('BOT_BUILD_REQUEST').parameters.jsCode = replaceOnce(buildCode,
      "  (runtimeReminder + noSlots + directFactInstruction + fieldReminder + welcomeInstruction).trim(),\n",
      "  (runtimeReminder + noSlots + directFactInstruction + fieldReminder + welcomeInstruction).trim(),\n  knownFieldsLine,\n", 'build known fields use');
    node('BOT_BUILD_REQUEST').parameters.jsCode = replaceOnce(node('BOT_BUILD_REQUEST').parameters.jsCode,
      "// TURN_CONTEXT_2026_10_14:",
      "// Datos que el cliente ya dio (motor de calificación): no se vuelven a pedir.\nconst knownFieldsLine = runtime.knownFields && typeof runtime.knownFields === 'object' && Object.keys(runtime.knownFields).length\n  ? 'Datos que el cliente YA dio (no los vuelvas a pedir; si tienes su ciudad, úsala para su zona horaria y no preguntes de nuevo ciudad ni país salvo que sea ambigua): '\n    + Object.entries(runtime.knownFields).map(([key, value]) => key + ': ' + value).join('; ')\n  : '';\n// TURN_CONTEXT_2026_10_14:", 'build known fields');
  }

  // 4c) A catalogue question while a qualifying question is pending: the model
  //     only answers; the pending question (with its options) is appended by code.
  const buildPending = node('BOT_BUILD_REQUEST').parameters.jsCode;
  const oldReminder = "  ? '\\n\\nResponde la consulta factual y luego recuerda que sigue pendiente esta pregunta: ' + runtime.question.text\n";
  if (buildPending.includes(oldReminder)) {
    node('BOT_BUILD_REQUEST').parameters.jsCode = replaceOnce(buildPending, oldReminder,
      "  ? '\\n\\nResponde solo la consulta del cliente, en uno o dos párrafos breves. No repitas la pregunta pendiente, no ofrezcas agendar ni termines con una pregunta: el sistema añade automáticamente, justo después de tu respuesta, la pregunta pendiente con sus opciones.'\n",
      'build pending question');
  }
  const parsePending = node('BOT_PARSE_RESPONSE').parameters.jsCode;
  if (!parsePending.includes('PENDING_QUESTION_2026_10_14')) {
    node('BOT_PARSE_RESPONSE').parameters.jsCode = replaceOnce(parsePending, 'return [{ json: { output } }];',
      "// PENDING_QUESTION_2026_10_14: duda de catálogo con una pregunta filtro pendiente.\nif (runtime.stage === 'enforce' && runtime.action === 'answer_catalog' && runtime.question && runtime.question.text && !runtime.field) {\n  output = stripTrailingOffer(output.replace(/(?:\\\\n|\\s)*Por cierto[\\s\\S]*$/i, '')).trim();\n  output += '\\n\\nPara continuar: ' + runtime.question.text\n    + (runtime.question.options || []).map(function (label) { return '\\n• ' + label; }).join('');\n}\nreturn [{ json: { output } }];",
      'parse pending question');
  }

  // 4d) Live QA 2026-10-14 (round 2):
  //   - the model restated the pending question although the code appends it
  //     → the model's copy is cut before appending (one question, always ours);
  //   - with every lead field captured (ready_to_book) the model sent the business's
  //     PLANTILLA_BIENVENIDA_CON_DATOS («Ahora puedo hacerle unas preguntas
  //     rápidas…») although the filter questions were already answered.
  const buildQualified = node('BOT_BUILD_REQUEST').parameters.jsCode;
  if (!buildQualified.includes('QUALIFIED_LINE_2026_10_14')) {
    let next = replaceOnce(buildQualified, '// TURN_CONTEXT_2026_10_14:', String.raw`// QUALIFIED_LINE_2026_10_14: preguntas filtro ya respondidas; toca coordinar la agenda.
const qualifiedLine = runtime.stage === 'enforce' && runtime.action === 'ready_to_book'
  ? 'Las preguntas filtro de este cliente YA están respondidas y sus datos completos. No uses PLANTILLA_BIENVENIDA_CON_DATOS ni anuncies preguntas: pasa directo a coordinar la fecha y la hora.'
  : '';
// TURN_CONTEXT_2026_10_14:`, 'build qualified line');
    next = replaceOnce(next, '  knownFieldsLine,\n].filter(Boolean)', '  knownFieldsLine,\n  qualifiedLine,\n].filter(Boolean)', 'build qualified use');
    node('BOT_BUILD_REQUEST').parameters.jsCode = next;
  }
  const parseDedupe = node('BOT_PARSE_RESPONSE').parameters.jsCode;
  if (!parseDedupe.includes('PENDING_DEDUPE_2026_10_14')) {
    const pendingAnchor = "\n  output += '\\n\\nPara continuar: ' + runtime.question.text\n";
    let next = replaceOnce(parseDedupe, pendingAnchor, '\n' + String.raw`  // PENDING_DEDUPE_2026_10_14: si el modelo repitió la pregunta pendiente, se corta su copia.
  const foldPending = (value) => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const pendingKey = foldPending(runtime.question.text).slice(0, 40);
  const outputLines = output.split(/\\n|\n/);
  const repeatedAt = pendingKey ? outputLines.findIndex((line) => foldPending(line).includes(pendingKey)) : -1;
  if (repeatedAt >= 0) output = outputLines.slice(0, repeatedAt).join('\n').trim();
  if (!/[\p{L}\d]/u.test(output)) output = 'Con gusto le ayudo con eso.';` + pendingAnchor, 'parse pending dedupe');
    const lastReturn = 'return [{ json: { output } }];';
    const at = next.lastIndexOf(lastReturn);
    assert(at > 0, `${file}: parse final return not found`);
    next = next.slice(0, at) + String.raw`// QUALIFIED_ANNOUNCE_2026_10_14: con las preguntas filtro respondidas no se anuncian preguntas.
if (runtime.stage === 'enforce' && runtime.action === 'ready_to_book') {
  output = output.split(/\\n|\n/)
    .filter((line) => !/\b(?:hacerle|hacerte|unas|algunas|pocas)\s+(?:\w+\s+)?preguntas\b|\bpreguntas\s+(?:r[aá]pidas|breves|cortas)\b/i.test(line))
    .join('\n').trim();
}
` + next.slice(at);
    node('BOT_PARSE_RESPONSE').parameters.jsCode = next;
  }

  // 4e) Live QA 2026-10-14: cancelling a MEETING never deleted anything. The
  //     reuniones template says «Estas son sus reuniones agendadas … ¿Cuál desea
  //     cancelar o reprogramar?» but the detector (same code in both workflows)
  //     only knew the citas phrases, so If7 never took the delete branch and the
  //     model then claimed «cancelada correctamente» with the row still scheduled.
  const cancelNode = node('EXTRACT_TEMPLATE_LIST_OF_MEETINGS_TO_CANCEL');
  if (!cancelNode.parameters.jsCode.includes('MEETING_ANCHORS_2026_10_14')) {
    let next = replaceOnce(cancelNode.parameters.jsCode,
      '  "estas son sus citas agendadas"\n];',
      '  "estas son sus citas agendadas",\n  // MEETING_ANCHORS_2026_10_14: PLANTILLA_LISTADO_REUNIONES_PARA_CANCELAR\n  "estas son tus reuniones agendadas",\n  "estas son sus reuniones agendadas"\n];',
      'cancel meeting anchors');
    next = replaceOnce(next,
      '    normalizedBlockContent.includes("cual desea eliminar o cancelar");',
      '    normalizedBlockContent.includes("cual desea eliminar o cancelar") ||\n    normalizedBlockContent.includes("cual deseas cancelar o reprogramar") ||\n    normalizedBlockContent.includes("cual desea cancelar o reprogramar");',
      'cancel meeting question');
    next = replaceOnce(next,
      '    normalizedBlockContent.includes("no tiene citas agendadas");',
      '    normalizedBlockContent.includes("no tiene citas agendadas") ||\n    normalizedBlockContent.includes("no tiene reuniones agendadas") ||\n    normalizedBlockContent.includes("no veo reuniones agendadas");',
      'cancel meeting none');
    cancelNode.parameters.jsCode = next;
  }

  // 4f) Live QA 2026-10-14 (conversation 41):
  //   - the model said «12:00 no está disponible» with nothing booked at 12:00 and
  //     then booked 09:00 on a bare «sí, confirmo» → the runtime now returns the
  //     real free slots (freeSlots, computed in code) and the model may only offer
  //     and accept those, and never books without an explicit day and time;
  //   - the model paraphrased the listing's closing line («indique el número de la
  //     reunión que desea cancelar») and the detector missed it again → any line
  //     asking for the number / what to cancel counts, always next to the anchor.
  const buildSlots = node('BOT_BUILD_REQUEST').parameters.jsCode;
  if (!buildSlots.includes('FREE_SLOTS_2026_10_14')) {
    let next = replaceOnce(buildSlots, '// TURN_CONTEXT_2026_10_14:', String.raw`// FREE_SLOTS_2026_10_14: horarios libres reales calculados por el runtime.
const freeSlotDays = runtime.stage === 'enforce' && runtime.action === 'ready_to_book' && runtime.freeSlots
  && Array.isArray(runtime.freeSlots.days) ? runtime.freeSlots.days : [];
const freeSlotsLine = freeSlotDays.length
  ? 'HORARIOS LIBRES REALES (calculados por el sistema, hora del negocio ' + (runtime.freeSlots.timezone || '') + '). '
    + 'Solo puedes ofrecer y aceptar estas horas. Si el cliente pide una hora que está en la lista, está libre: nunca digas que está ocupada. '
    + 'Si pide una que no está, dile que no está disponible y ofrece las más cercanas de la lista. '
    + 'No des la reunión por agendada hasta que el cliente elija explícitamente un día y una hora; un «sí» sin hora no basta: pregúntale cuál prefiere.\n'
    + freeSlotDays.map((day) => '- ' + day.label + ': ' + (day.slots || []).join(', ')).join('\n')
  : '';
// TURN_CONTEXT_2026_10_14:`, 'build free slots');
    next = replaceOnce(next, '  qualifiedLine,\n].filter(Boolean)', '  qualifiedLine,\n  freeSlotsLine,\n].filter(Boolean)', 'build free slots use');
    node('BOT_BUILD_REQUEST').parameters.jsCode = next;
  }
  const cancelCode = node('EXTRACT_TEMPLATE_LIST_OF_MEETINGS_TO_CANCEL').parameters.jsCode;
  if (!cancelCode.includes('CANCEL_INTENT_REGEX_2026_10_14')) {
    node('EXTRACT_TEMPLATE_LIST_OF_MEETINGS_TO_CANCEL').parameters.jsCode = replaceOnce(cancelCode,
      '    normalizedBlockContent.includes("cual desea cancelar o reprogramar");',
      '    normalizedBlockContent.includes("cual desea cancelar o reprogramar") ||\n' + String.raw`    // CANCEL_INTENT_REGEX_2026_10_14: paráfrasis del cierre («indique el número de la reunión que desea cancelar»).
    /\b(?:numero|desea|deseas|quiere|quieres|cual)\b.{0,60}\b(?:cancelar|eliminar|anular|reprogramar)\b/.test(normalizedBlockContent);`,
      'cancel intent regex');
  }

  // 4g) The welcome template is NOT mandatory on a new conversation. Only an
  //     opener with no topic ("hola", "info", "una consulta") gets it; "qué hacen"
  //     gets the welcome plus a short answer; a concrete question is answered
  //     directly and a booking request goes straight into the flow. The
  //     classifier mirrors classifyFirstMessage (_shared/qualification-intent.ts),
  //     parity-tested in tests/features/conversationIdentityLabels.test.mjs.
  const advanceNode = node('QUALIFICATION_RUNTIME_ADVANCE');
  if (!advanceNode.parameters.jsCode.includes('FIRST_KIND_2026_10_14')) {
    let next = FIRST_KIND_JS + advanceNode.parameters.jsCode;
    const swap = (text, startMarker, endMarker, replacement, label) => {
      const start = text.indexOf(startMarker);
      const end = text.indexOf(endMarker, start);
      assert(start > 0 && end > start, `${file}: ${label} not found`);
      return text.slice(0, start) + replacement + text.slice(end + endMarker.length);
    };
    next = swap(next, '    const question = /[?¿]/.test(raw)', 'bookingAllowed: null, direct: !question } }];', String.raw`    const kind = classifyFirstMessage(raw);
    if (kind === 'greeting' || kind === 'about') return [{ json: { stage: 'off', action: kind === 'about' ? 'welcome_answer' : 'welcome',
      firstContact: true, firstKind: kind, bookingAllowed: null, direct: kind === 'greeting' } }];
    return [{ json: { stage: 'off', action: 'disabled', firstContact: true, firstKind: kind, bookingAllowed: null, direct: false } }];`, 'advance off branch');
    next = swap(next, '  const firstQuestion = /[?¿]/.test(firstText)', 'bookingAllowed: null, direct: !firstQuestion } }];', String.raw`  const firstKindOff = classifyFirstMessage(firstText);
  if (firstKindOff === 'greeting' || firstKindOff === 'about') return [{ json: { stage: 'off',
    action: firstKindOff === 'about' ? 'welcome_answer' : 'welcome', firstContact: true, firstKind: firstKindOff,
    bookingAllowed: null, direct: firstKindOff === 'greeting' } }];
  return [{ json: { stage: 'off', action: 'disabled', firstContact: true, firstKind: firstKindOff, bookingAllowed: null, direct: false } }];`, 'advance runtime-off branch');
    next = replaceOnce(next, 'return [{ json: { ...result, firstContact: !priorAssistant, ',
      "return [{ json: { ...result, firstContact: !priorAssistant, firstKind: !priorAssistant ? classifyFirstMessage(String($('Message & Date').first().json.message || '')) : null, ",
      'advance first kind');
    advanceNode.parameters.jsCode = next;
  }
  const replyNode = node('QUALIFICATION_DIRECT_REPLY');
  if (!replyNode.parameters.jsCode.includes('FIRST_OPENING_2026_10_14')) {
    let next = replaceOnce(replyNode.parameters.jsCode, "let output = '';\n", String.raw`// FIRST_OPENING_2026_10_14: la bienvenida solo encabeza una apertura sin tema.
const firstOpening = r.firstKind === 'booking' ? 'Con gusto le ayudo a agendar.'
  : r.firstKind === 'intent' ? 'Con gusto le ayudo.' : welcomeLine;
let output = '';
`, 'reply first opening');
    next = replaceOnce(next, "r.firstContact === true && !greet ? welcomeLine : ''", "r.firstContact === true && !greet ? firstOpening : ''", 'reply ask opening');
    next = replaceOnce(next, String.raw`  output = [greet, r.error || '', r.field?.question || 'Para continuar necesito un dato más.']`,
      String.raw`  output = [r.firstContact === true && !greet && (r.firstKind === 'booking' || r.firstKind === 'intent') ? firstOpening : '',
    greet, r.error || '', r.field?.question || 'Para continuar necesito un dato más.']`, 'reply ask_field opening');
    replyNode.parameters.jsCode = next;
  }
  const buildFirst = node('BOT_BUILD_REQUEST').parameters.jsCode;
  if (!buildFirst.includes('FIRST_DIRECT_2026_10_14')) {
    let next = replaceOnce(buildFirst, '// TURN_CONTEXT_2026_10_14:', String.raw`// FIRST_DIRECT_2026_10_14: primer mensaje con intención concreta → sin bienvenida.
const firstDirectLine = runtime.firstContact === true && (runtime.firstKind === 'intent' || runtime.firstKind === 'booking')
  ? 'Es el primer mensaje del cliente y ya trae una consulta o intención concreta: no uses ninguna plantilla de bienvenida ni te presentes con la presentación del negocio; responde directamente a lo que pide.'
  : '';
// TURN_CONTEXT_2026_10_14:`, 'build first direct');
    next = replaceOnce(next, '  freeSlotsLine,\n].filter(Boolean)', '  freeSlotsLine,\n  firstDirectLine,\n].filter(Boolean)', 'build first direct use');
    node('BOT_BUILD_REQUEST').parameters.jsCode = next;
  }
  const parseFirst = node('BOT_PARSE_RESPONSE').parameters.jsCode;
  if (!parseFirst.includes('FIRST_DIRECT_2026_10_14')) {
    const lastReturn = 'return [{ json: { output } }];';
    const at = parseFirst.lastIndexOf(lastReturn);
    assert(at > 0, `${file}: parse final return not found`);
    node('BOT_PARSE_RESPONSE').parameters.jsCode = parseFirst.slice(0, at) + String.raw`// FIRST_DIRECT_2026_10_14: si el primer mensaje ya traía intención, se retira la bienvenida que copie el modelo.
if (runtime.firstContact === true && (runtime.firstKind === 'intent' || runtime.firstKind === 'booking') && welcomePartsNow.intro) {
  const withoutWelcome = output.replace(welcomePartsNow.intro, '').trim();
  if (/[\p{L}\d]/u.test(withoutWelcome)) output = withoutWelcome;
}
` + parseFirst.slice(at);
  }

  // 4h) Catalogue (2026-10-14). The prompt only carried an index (name + price)
  //     and the description written in each ficha never reached the model. Now
  //     "Bring BRE bot version" also loads the active fichas and BOT_BUILD_REQUEST
  //     builds, in code: the full list (name + price, by category) when the
  //     visitor asks what they sell, and the full ficha of the product asked about
  //     (matched by name, typo-tolerant). The model answers only from those.
  const bring = node('Bring BRE bot version');
  if (!bring.parameters.query.includes('catalog_items')) {
    bring.parameters.query = replaceOnce(bring.parameters.query, '  mv.labels\nfrom bre.prompt_versions pv',
      "  mv.labels,\n  (select coalesce(json_agg(json_build_object('name', ci.name, 'kind', ci.kind, 'category', ci.category,\n      'description', ci.description, 'price', ci.price_amount, 'priceMax', ci.price_amount_max,\n      'currency', ci.price_currency, 'note', ci.price_note, 'attributes', ci.attributes)\n      order by ci.display_order, ci.name), '[]'::json)\n     from bre.catalog_items ci where ci.project_id = p.id and ci.is_active) as catalog_items\nfrom bre.prompt_versions pv",
      'bring catalog items');
  }
  const buildCatalog = node('BOT_BUILD_REQUEST').parameters.jsCode;
  if (!buildCatalog.includes('CATALOG_TURN_2026_10_14')) {
    let next = replaceOnce(buildCatalog, '// TURN_CONTEXT_2026_10_14:', CATALOG_TURN_JS + '// TURN_CONTEXT_2026_10_14:', 'build catalog turn');
    next = replaceOnce(next, '  firstDirectLine,\n].filter(Boolean)', '  firstDirectLine,\n  catalogListLine,\n  catalogDetailLine,\n].filter(Boolean)', 'build catalog use');
    node('BOT_BUILD_REQUEST').parameters.jsCode = next;
  } else {
    // Re-applicable: refresh the block inserted by a previous version of this step.
    const start = buildCatalog.indexOf('// CATALOG_TURN_2026_10_14');
    // The catalogue block ends where the 2026-10-15 scheduling block (step 4j) begins, if present.
    const schedulingAt = buildCatalog.indexOf('// SCHEDULING_RULES_2026_10_15', start);
    const end = schedulingAt > -1 ? schedulingAt : buildCatalog.indexOf('// TURN_CONTEXT_2026_10_14:', start);
    assert(start > 0 && end > start, `${file}: catalog block not found`);
    node('BOT_BUILD_REQUEST').parameters.jsCode = buildCatalog.slice(0, start) + CATALOG_TURN_JS + buildCatalog.slice(end);
  }
  // The list is sent by code, not written by the model: in live QA the model
  // ignored the list and summarised the business instead (conversation 46).
  const parseCatalog = node('BOT_PARSE_RESPONSE').parameters.jsCode;
  const parseBlock = String.raw`// CATALOG_LIST_2026_10_14 start: la lista del catálogo la arma el código, no el modelo.
const catalogTurnParse = (() => {
  const currentMessage = String(nodeJson('Message & Date').message || '');
  const history = [];
` + CATALOG_TURN_JS + String.raw`  return { wantsCatalogList, catalogListBody };
})();
if (catalogTurnParse.wantsCatalogList && catalogTurnParse.catalogListBody) {
  output = 'Estos son nuestros productos y servicios:\n\n' + catalogTurnParse.catalogListBody
    + '\n\nSi desea el detalle de alguno, pregúnteme por su nombre.';
}
// CATALOG_LIST_2026_10_14 end
`;
  if (!parseCatalog.includes('CATALOG_LIST_2026_10_14 start')) {
    node('BOT_PARSE_RESPONSE').parameters.jsCode = replaceOnce(parseCatalog,
      "const runtime = nodeJson('QUALIFICATION_RUNTIME_ADVANCE');\n",
      "const runtime = nodeJson('QUALIFICATION_RUNTIME_ADVANCE');\n" + parseBlock, 'parse catalog list');
  } else {
    const start = parseCatalog.indexOf('// CATALOG_LIST_2026_10_14 start');
    const endMarker = '// CATALOG_LIST_2026_10_14 end\n';
    const end = parseCatalog.indexOf(endMarker, start);
    assert(start > 0 && end > start, `${file}: parse catalog block not found`);
    node('BOT_PARSE_RESPONSE').parameters.jsCode = parseCatalog.slice(0, start) + parseBlock + parseCatalog.slice(end + endMarker.length);
  }

  // 4i) Live QA 2026-10-14 (conversation 55): answering a catalogue question with a
  //     filter question pending, the model also asked the NEXT question of the tree
  //     by itself, so two questions went out. With a pending question, any question
  //     the model appends (and its options) is cut; only the pending one is sent.
  const parseTrim = node('BOT_PARSE_RESPONSE').parameters.jsCode;
  if (!parseTrim.includes('PENDING_TRIM_QUESTIONS_2026_10_14')) {
    const anchor = String.raw`  if (repeatedAt >= 0) output = outputLines.slice(0, repeatedAt).join('\n').trim();
`;
    node('BOT_PARSE_RESPONSE').parameters.jsCode = replaceOnce(parseTrim, anchor, anchor + String.raw`  // PENDING_TRIM_QUESTIONS_2026_10_14: el modelo no adelanta otra pregunta del árbol.
  const answerLines = output.split(/\\n|\n/);
  const askedAt = answerLines.findIndex((line, index) => index > 0 && /\?[\s\p{Extended_Pictographic}️]*$/u.test(line.trim()));
  if (askedAt > 0) output = answerLines.slice(0, askedAt).join('\n').trim();
`, 'parse trim model questions');
  }

  // 4j) Audit of the 2026-10-15 live tests (docs/qualification/CONVERSACIONES_Y_DERIVACIONES_2026-10-13.md).
  const reply4j = node('QUALIFICATION_DIRECT_REPLY');
  if (!reply4j.parameters.jsCode.includes('LOPD_2026_10_15')) {
    let next = reply4j.parameters.jsCode;
    const greetAnchor = next.match(/const greet = [^\n]*\n/);
    assert(greetAnchor, `${file}: greet line not found`);
    next = next.replace(greetAnchor[0], greetAnchor[0] + String.raw`// LOPD_2026_10_15: aviso de protección de datos, una sola vez (lo decide el runtime).
function lopdText(name) {
  let prompt = '';
  try { prompt = String($('RENDER_PROMPT_FROM_DB').first().json.compiled_prompt || ''); } catch (e) { prompt = ''; }
  const match = prompt.match(/Plantilla:\nPLANTILLA_LOPDP\n([\s\S]*?)(?=\n\s*\n)/);
  const raw = (match ? match[1] : '').replace(/\\n/g, '\n').trim();
  const fallback = '🔒 Al compartir sus datos, acepta que sean tratados conforme a la ley de protección de datos personales. Puede solicitar su acceso, corrección o eliminación en cualquier momento.';
  return (raw || fallback).replace(/\[nombre\]/gi, name || '').replace(/\s+!/g, '!').replace(/[ \t]{2,}/g, ' ').trim();
}
const lopdLine = r.lopd === true ? lopdText(firstName ? firstName.charAt(0).toUpperCase() + firstName.slice(1).toLowerCase() : '') : '';
const transitionLine = r.transition === true
  ? 'Perfecto. Para coordinar su ' + (r.objective === 'appointments' ? 'cita' : 'reunión') + ' con un asesor' + (r.product ? ' sobre ' + r.product : '') + ', necesito algunos datos.'
  : '';
`);
    next = replaceOnce(next, "} else if (r.action === 'ask' || r.action === 'clarify' || r.action === 'ask_priority') {",
      String.raw`} else if (r.action === 'explain_question') {
  output = ['Claro, le explico 😊 Con esta pregunta conocemos qué le interesa para orientarle mejor y preparar ' + (r.objective === 'appointments' ? 'su cita' : 'su reunión') + ' con la opción adecuada. Puede responder con el número o con sus propias palabras.',
    String(q.text || ''), (q.options || []).map((label) => '• ' + label).join('\n')].filter(Boolean).join('\n\n');
} else if (r.action === 'ask' || r.action === 'clarify' || r.action === 'ask_priority') {`, 'reply explain question');
    next = replaceOnce(next, "    greet, r.error || '', r.field?.question || 'Para continuar necesito un dato más.']",
      "    greet, lopdLine, r.notice || '', transitionLine, r.error || '', r.prompt || r.field?.question || 'Para continuar necesito un dato más.']",
      'reply ask_field parts');
    next = replaceOnce(next, "? firstOpening : '', greet, prefix,", "? firstOpening : '', greet, lopdLine, prefix,", 'reply ask lopd');
    reply4j.parameters.jsCode = next;
  }
  const build4j = node('BOT_BUILD_REQUEST').parameters.jsCode;
  if (!build4j.includes('SCHEDULING_RULES_2026_10_15')) {
    const isMeetings = flow === 'reuniones';
    let next = replaceOnce(build4j, '// TURN_CONTEXT_2026_10_14:', String.raw`// SCHEDULING_RULES_2026_10_15: resumen y confirmación, horarios legibles, fechas y horas,
// invitación a agendar y datos que no se piden dos veces (auditoría del 15-oct).
const lastAssistantText = (() => {
  const row = [...history].reverse().find((item) => (item.message || {}).type === 'ai');
  const m = row ? row.message : {};
  return String((m.data && m.data.content) || m.content || '');
})();
const currentPlain = String(currentMessage).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const confirmsBooking = /^(?:si|sip|claro|dale|ok|okay|de acuerdo|confirmo|confirmado|perfecto|correcto|esta bien|listo|asi es|por favor|si,? confirmo|si,? por favor)\b/.test(currentPlain);
const summaryAsked = /(?:confirmo|confirmamos|agendamos|desea que (?:la|lo) agend)[^?]*\?/i.test(lastAssistantText);
const slotsPreview = freeSlotDays.slice(0, 2).map((day) => '📅 ' + day.label.charAt(0).toUpperCase() + day.label.slice(1)
  + '\n' + (day.slots || []).slice(0, 6).map((slot) => '• ' + slot).join('\n')).join('\n\n');
const bookingNoun = runtime.objective === 'appointments' ? 'cita' : 'reunión';
const schedulingLine = runtime.stage === 'enforce' && runtime.action === 'ready_to_book'
  ? ['PASOS PARA AGENDAR (obligatorios):',
    '1) Al ofrecer horarios usa este formato: cada hora en su propia línea, máximo 6 horas por día y 2 días, y termina con «Si prefiere otro día u hora, dígamelo y lo reviso.». Nunca pongas muchas horas en una sola línea ni escribas rangos como «de 09:00 a 16:30». Con los horarios reales:\n' + slotsPreview,
    '2) Si el cliente dice «la próxima semana» y luego un día de la semana, es el día de esa semana; si la fecha es ambigua, pregunta cuál. Si pide una hora que no está en la lista (por ejemplo 9:45), ofrece las dos horas libres más cercanas de ese mismo día. Vale la última elección válida del cliente.',
    '3) Cuando el cliente elija un día y una hora libres, responde con un resumen breve (fecha, hora, nombre y correo) y pregunta «¿Confirmo su ' + bookingNoun + '?». No preguntes por la plataforma ni pidas otras confirmaciones.',
    '4) Cuando el cliente confirme, responde de inmediato con la plantilla de confirmación completa.'].join('\n')
  : '';
const confirmedLine = runtime.stage === 'enforce' && runtime.action === 'ready_to_book' && summaryAsked && confirmsBooking
  ? 'EL CLIENTE YA CONFIRMÓ el día y la hora del resumen anterior: responde AHORA con la plantilla de confirmación completa con esos datos. No hagas más preguntas.'
  : '';
const noDataAskLine = runtime.stage === 'enforce' && runtime.field && ['answer_catalog', 'welcome_answer'].includes(runtime.action)
  ? 'No pidas ningún dato personal en tu respuesta: el sistema añade la pregunta del dato pendiente.' : '';
const ctaLine = runtime.reason !== 'booked' && runtime.status !== 'handoff' && !runtime.question && !runtime.field
  && (runtime.action === 'disabled' || (runtime.stage === 'enforce' && runtime.action === 'answer_catalog'))
  && !/(agend|reuni|cita)/i.test(lastAssistantText)
  ? 'Después de responder, si el cliente todavía no ha agendado, invítale en una sola frase a ${isMeetings ? 'agendar una reunión con un asesor' : 'agendar una cita'} para ver su caso (sin insistir si ya lo rechazó).' : '';
const virtualLine = ${isMeetings ? "'Las reuniones son virtuales (videollamada): si preguntan por ubicación, sede, parqueadero o atención presencial, explícalo así, salvo que el FAQ o la información del negocio digan otra cosa. Nunca inventes direcciones, sedes ni horarios.'" : "''"};
// TURN_CONTEXT_2026_10_14:`, 'build scheduling rules');
    next = replaceOnce(next, '  catalogDetailLine,\n].filter(Boolean)',
      '  catalogDetailLine,\n  schedulingLine,\n  confirmedLine,\n  noDataAskLine,\n  ctaLine,\n  virtualLine,\n].filter(Boolean)', 'build scheduling use');
    node('BOT_BUILD_REQUEST').parameters.jsCode = next;
  }
  const parse4j = node('BOT_PARSE_RESPONSE').parameters.jsCode;
  if (!parse4j.includes('BOOKING_CONFIRMATION_2026_10_15')) {
    let next = parse4j.replace("if (runtime.stage === 'enforce' && runtime.action === 'ready_to_book') {\n  output = output.split(",
      "if (runtime.stage === 'enforce' && (runtime.action === 'ready_to_book' || (runtime.field && !runtime.fieldPrompt))) {\n  output = output.split(");
    const lastReturn = 'return [{ json: { output } }];';
    const at = next.lastIndexOf(lastReturn);
    assert(at > 0, `${file}: parse final return not found`);
    next = next.slice(0, at) + String.raw`// BOOKING_CONFIRMATION_2026_10_15: la LOPD (si no se envió al inicio) va una sola vez antes de la
// confirmación, y la confirmación avisa de revisar spam.
if (/(?:ha sido registrad[ao]|ha sido agendad[ao]|qued[oó] (?:agendad|registrad|confirmad))/i.test(output)) {
  let memoryText = '';
  try {
    memoryText = $('BOT_LOAD_MEMORY').all().map((item) => {
      const m = (item.json && item.json.message) || {};
      return String((m.data && m.data.content) || m.content || '');
    }).join('\n');
  } catch (e) { memoryText = ''; }
  const plainMemory = memoryText.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (runtime.lopdPending === true && !/proteccion de datos/.test(plainMemory)) {
    let promptText = '';
    try { promptText = String($('RENDER_PROMPT_FROM_DB').first().json.compiled_prompt || ''); } catch (e) { promptText = ''; }
    const lopdMatch = promptText.match(/Plantilla:\nPLANTILLA_LOPDP\n([\s\S]*?)(?=\n\s*\n)/);
    const lopdRaw = (lopdMatch ? lopdMatch[1] : '').replace(/\\n/g, '\n').replace(/\[nombre\]/gi, '').replace(/\s+!/g, '!').trim();
    if (lopdRaw) output = lopdRaw + '\n\n' + output;
  }
  if (/@|correo|invitaci/i.test(output) && !/spam/i.test(output)) {
    output += '\n\n📬 Le enviamos la información por correo. Si no la ve en su bandeja de entrada, revise Spam o Correo no deseado y márquela como «No es spam».';
  }
}
` + next.slice(at);
    node('BOT_PARSE_RESPONSE').parameters.jsCode = next;
  }
  // explain_question is answered by QUALIFICATION_DIRECT_REPLY, never by the model
  // (live QA 2026-10-16: it reached the model because it was not a direct action).
  const advance4j = node('QUALIFICATION_RUNTIME_ADVANCE');
  if (!advance4j.parameters.jsCode.includes("'explain_question'")) {
    advance4j.parameters.jsCode = replaceOnce(advance4j.parameters.jsCode, "const directActions = ['ask', 'clarify',",
      "const directActions = ['explain_question', 'ask', 'clarify',", 'advance explain direct');
  }
  // 4k) 2026-10-19: deterministic cancellation listing, SQL audit aligned with labels.
  // The cancel listing used to be written by the model: in live QA (conversation 72) it
  // asked for name/e-mail first and then "sí o no" instead of the number, so the existing
  // number→delete path never ran. Now code builds it from the business's real bookings.
  const parseCancel = node('BOT_PARSE_RESPONSE');
  if (!parseCancel.parameters.jsCode.includes('CANCEL_LIST_2026_10_19')) {
    const isMeetingsFlow = flow === 'reuniones';
    const finalReturn = 'return [{ json: { output } }];';
    assert(parseCancel.parameters.jsCode.trimEnd().endsWith(finalReturn), `${file}: BOT_PARSE_RESPONSE final return not found`);
    const idx = parseCancel.parameters.jsCode.lastIndexOf(finalReturn);
    parseCancel.parameters.jsCode = parseCancel.parameters.jsCode.slice(0, idx) + String.raw`// CANCEL_LIST_2026_10_19: el listado para cancelar lo arma el código con las reservas reales
// de esta conversación (antes lo redactaba el modelo y a veces pedía nombre o «sí o no» en vez
// del número, así que la cancelación nunca se ejecutaba).
try {
  const cancelPlain = String($('Message & Date').first().json.message || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const wantsCancel = /\b(?:cancel\w*|anul\w*|elimin\w*|borr\w*|dar de baja)\b/.test(cancelPlain)
    && !/\bno\s+(?:quiero|deseo|voy a)\s+(?:cancel|anul|elimin)/.test(cancelPlain)
    && !/\b(?:reprogram\w*|cambiar|mover)\b/.test(cancelPlain);
  if (wantsCancel) {
    const cancelConv = String($('Variables').first().json.conversation_id ?? '');
    let cancelRows = [];
    try {
      cancelRows = $('Bring records of all appointments already scheduled from the current date onwards').all()
        .map((item) => item.json || {})
        .filter((row) => String(row.conversation_id ?? '') === cancelConv && row.appointment_date);
    } catch (e) { cancelRows = []; }
    if (cancelRows.length) {
      const fmtDate = (value) => {
        const raw = String(value ?? '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
        const [y, m, d] = raw.split('-').map(Number);
        return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('es-EC',
          { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
      };
      const fmtTime = (value) => {
        const match = String(value ?? '').match(/(\d{1,2}):(\d{2})/);
        return match ? match[1].padStart(2, '0') + ':' + match[2] : String(value ?? '');
      };
      const listed = cancelRows.map((row, index) => [
        (index + 1) + '. ` + (isMeetingsFlow ? 'Reunión' : 'Cita') + String.raw`' + (row.product ? ' — ' + row.product : ''),
        '📅 Fecha: ' + fmtDate(row.appointment_date),
        '🕒 Hora: ' + fmtTime(row.appointment_time),
        ` + (isMeetingsFlow ? "''" : "row.agency ? '📍 Sede: ' + row.agency : ''") + String.raw`,
      ].filter(Boolean).join('\n'));
      output = '📅 Estas son sus ` + (isMeetingsFlow ? 'reuniones' : 'citas') + String.raw` agendadas:\n\n' + listed.join('\n\n')
        + '\n\n¿Cuál desea eliminar o cancelar? Responda únicamente con el número (por ejemplo, 1).';
    }
  }
} catch (e) { /* sin listado determinista: se queda la respuesta del modelo */ }
` + parseCancel.parameters.jsCode.slice(idx);
  }
  // With a single booking listed, "sí" is taken as "1" (the model used to ask "sí o no").
  const onlyNumber = node('Does it contain only one number?').parameters.conditions.conditions[0];
  onlyNumber.rightValue = '^(?:\\d{1,2}|[Ss][IiÍí]|[Ss][IiÍí],? (?:confirmo|por favor|canc[eé]lela)|[Cc]onfirmo)\\.?$';
  const whichDelete = node('Which appointment do you want to delete?');
  if (!whichDelete.parameters.jsCode.includes('CANCEL_YES_2026_10_19')) {
    whichDelete.parameters.jsCode = replaceOnce(whichDelete.parameters.jsCode, 'const number = parseInt(msg, 10);',
      "// CANCEL_YES_2026_10_19: con una sola reserva listada, «sí» equivale a «1».\n"
      + "const number = parseInt(msg, 10) || (/^(?:s[ií]|confirmo)\\b/i.test(msg) && $input.all().length === 1 ? 1 : NaN);",
      'delete number yes');
  }
  // The SQL audit row follows the labels: tiene_dudas without "interesado" is not SQL.
  const logSql = node('log sql classification');
  const sqlStatusOld = "$json.pipeline_stage === 'interesado' || $json.pipeline_stage === 'tiene_dudas' || $json.pipeline_stage === 'cita_agendada',";
  if (logSql.parameters.options.queryReplacement.includes(sqlStatusOld)) {
    logSql.parameters.options.queryReplacement = logSql.parameters.options.queryReplacement.replace(sqlStatusOld,
      "/* SQL_AUDIT_FOLLOWS_LABELS_2026_10_19 */ (Array.isArray($json.labels_override) ? $json.labels_override.includes('interesado') : ($json.pipeline_stage === 'interesado' || $json.pipeline_stage === 'tiene_dudas' || $json.pipeline_stage === 'cita_agendada')),");
  }
  // The meeting confirmation keeps only a whitelist of lines in the chunker; the spam
  // notice and the LOPD were dropped (live QA 2026-10-16, conversation 67). citas has
  // no such trimming, so the anchor only exists in reuniones.
  const chunker4j = node('RESPONSE_CHUNKER_FINAL');
  const whitelistAnchor = '    // -------------------------\n    // Plataforma de la reunion';
  if (chunker4j.parameters.jsCode.includes(whitelistAnchor) && !chunker4j.parameters.jsCode.includes('CONFIRMATION_NOTICES_2026_10_16')) {
    chunker4j.parameters.jsCode = replaceOnce(chunker4j.parameters.jsCode, whitelistAnchor,
      '    // CONFIRMATION_NOTICES_2026_10_16: aviso de spam y LOPD también en la confirmación.\n'
      + '    if (normalized.includes("spam") || normalized.includes("proteccion de datos") || normalized.includes("datos personales") || normalized.includes("lopd")) {\n'
      + '      publicLines.push(line);\n      continue;\n    }\n\n' + whitelistAnchor, 'chunker confirmation notices');
  }
  // With a lead field pending, the model must not ask for data itself: the system adds
  // the one pending question (live QA 2026-10-16: "¿parqueadero?" got two name requests).
  const parseAsk = node('BOT_PARSE_RESPONSE').parameters.jsCode;
  if (!parseAsk.includes('FIELD_ASK_DEDUPE_2026_10_16')) {
    const anchorAsk = "  const field = runtime.field || null;\n";
    node('BOT_PARSE_RESPONSE').parameters.jsCode = replaceOnce(parseAsk, anchorAsk, anchorAsk + String.raw`  // FIELD_ASK_DEDUPE_2026_10_16: se retira la frase del modelo que pide el mismo dato.
  if (field && field.question && (runtime.action === 'answer_catalog' || runtime.action === 'welcome_answer')) {
    const stripped = output
      .replace(/[^.!?\n]*\b(?:compart\w*|indic\w*|proporcion\w*|facilit\w*|brind\w*|dej\w*|dar\w*|cu[aá]l\s+es)\b[^.!?\n]*\b(?:nombre|apellido|correo|e-?mail|tel[eé]fono|n[uú]mero|celular|ciudad|identificaci[oó]n|c[eé]dula)\b[^.!?\n]*\?[\s\p{Extended_Pictographic}️]*/giu, '')
      .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    output = stripped; // empty: the fallback below answers "Con gusto le ayudo con eso."
  }
`, 'parse field ask dedupe');
  }
  const cancelLabel = workflow.nodes.find((item) => item.name === "label 'solicita_informacion'");
  if (cancelLabel && !String(cancelLabel.parameters.jsonBody || '').includes('CANCEL_KEEPS_INTERESADO')) {
    cancelLabel.parameters.jsonBody = "={{ /* CANCEL_KEEPS_INTERESADO */ JSON.stringify({ labels: [ ((((($('Webhook').first().json.body || {}).conversation || {}).labels) || []).some(function (label) { return ['interesado', 'cita_agendada', 'tiene_dudas'].indexOf(label) !== -1; }) ? 'interesado' : 'solicita_informacion') ].concat((((($('Webhook').first().json.body || {}).conversation || {}).labels) || []).filter(function (label) { return ['seguimiento_humano', 'cita_agendada_humano', 'venta_exitosa'].indexOf(label) !== -1; })) }) }}";
  }

  // 5) Emoji policy in the chunker.
  const chunkerNode = node('RESPONSE_CHUNKER_FINAL');
  code = chunkerNode.parameters.jsCode;
  {
    // Re-applicable: replaces the original function or a previous version of this one.
    const patched = code.includes('businessEmojis');
    const start = patched ? code.indexOf('// 2026-10-14: los emojis que el negocio escribió')
      : code.indexOf('function applyEmojiMode(part, index) {');
    const endMarker = patched ? "  return index % 2 === 0 ? chosen + ' ' + text : text + ' ' + chosen;\n}"
      : "  return index % 2 === 0 ? chosen + ' ' + plain : plain + ' ' + chosen;\n}";
    const end = code.indexOf(endMarker, start);
    assert(start > 0 && end > start, `${file}: applyEmojiMode not found`);
    code = code.slice(0, start) + EMOJI_FUNCTION + code.slice(end + endMarker.length);
  }
  // citas chunker: a question that INTRODUCES a list ("¿Qué le gustaría
  // proteger?" + options) must stay before the list; only questions that come
  // after the list (the sedes CTA) are moved to the end.
  const citasQuestions = 'const questionBlocks = usefulBlocks.filter(b => b.type === "question").map(b => b.text);';
  if (code.includes(citasQuestions)) {
    code = replaceOnce(code, citasQuestions,
      'const firstItemPosition = usefulBlocks.findIndex(b => b.type === "item");\nconst questionBlocks = usefulBlocks\n  .filter((b, i) => b.type === "question" && (firstItemPosition === -1 || i > firstItemPosition))\n  .map(b => b.text);',
      'citas question order');
    code = replaceOnce(code, '    .slice(0, firstItemIndex)\n    .filter(b => b.type !== "question")\n    .map(b => b.text);',
      '    .slice(0, firstItemIndex)\n    .map(b => b.text);', 'citas intro keeps leading question');
  }
  chunkerNode.parameters.jsCode = code;

  writeFileSync(file, `${JSON.stringify(workflow, null, 2)}\n`);
  console.log(`patched ${file}`);
};

for (const flow of ['citas', 'reuniones']) patchWorkflow(flow);
