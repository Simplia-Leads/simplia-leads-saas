// Compares cheaper OpenAI models against the current one (gpt-4.1-mini) on the
// REAL rendered prompt of a business, with the same message layout n8n's
// BOT_BUILD_REQUEST sends, plus the option classifier of qualification-runtime-api.
// Deterministic scoring (no judge model) + a side-by-side Markdown report for
// human review. Costs money: needs OPENAI_API_KEY (a QA key), --confirm-cost,
// and stops at MAX_USD.
// Usage: OPENAI_API_KEY=… node scripts/qualification/model-benchmark.mjs <prompt.txt> <report.md> --confirm-cost
import { readFileSync, writeFileSync } from 'node:fs';
import createJiti from 'jiti';

const [promptFile, reportFile] = process.argv.slice(2);
const key = process.env.OPENAI_API_KEY;
if (!key || !promptFile || !reportFile) throw new Error('OPENAI_API_KEY, prompt file and report file are required');
if (!process.argv.includes('--confirm-cost')) throw new Error('Calls OpenAI: pass --confirm-cost');
const MAX_USD = Number(process.env.MAX_USD || 2.5);
const business = process.env.BUSINESS_NAME || 'Prodeseg Test';
const compiledPrompt = readFileSync(promptFile, 'utf8');

// USD per 1M tokens: input, cached input, output (reasoning tokens bill as output).
const MODELS = {
  'gpt-4.1-mini': { input: 0.40, cached: 0.10, output: 1.60 },
  'gpt-4.1-nano': { input: 0.10, cached: 0.025, output: 0.40 },
  'gpt-5.4-nano': { input: 0.20, cached: 0.02, output: 1.25, reasoning: true },
  'gpt-5.4-mini': { input: 0.75, cached: 0.075, output: 4.50, reasoning: true },
  // Precio oficial visto el 2026-11-04 (la escritura de caché, $0.125, se cuenta como entrada normal).
  'gpt-6-luna': { input: 0.10, cached: 0.01, output: 0.50, reasoning: true },
};
// El mismo esfuerzo que usan n8n y el runtime (_shared/bot-model.ts).
const REASONING_EFFORT = process.env.REASONING_EFFORT;
let spent = 0;
const usageByModel = {};
const latencyByModel = {};
const percentile = (values, p) => {
  const sorted = [...(values || [])].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : 0;
};

const identityRule = `\n\nREGLA DE IDENTIDAD (obligatoria, prevalece sobre cualquier plantilla): preséntate solo como el asistente de ${business} o como parte de su equipo de atención. Nunca digas ni escribas que eres un bot, chatbot, asistente virtual, asistente digital, agente, agente virtual, IA, inteligencia artificial, modelo de lenguaje o sistema automatizado. Habla con naturalidad y calidez, como una persona del equipo, y usa siempre trato de usted. Si el cliente pregunta directamente si habla con una persona, no afirmes ser una persona: responde con amabilidad que eres el asistente de ${business} y ofrécele que una persona del equipo continúe la conversación si lo prefiere. Para referirte al personal di "una persona de nuestro equipo" o "un asesor", nunca "agente".`;
const NO_QUESTION = 'Responde solo la consulta del cliente, en uno o dos párrafos breves. No termines con ninguna pregunta, no ofrezcas agendar ni coordinar reuniones, no pidas datos personales y no uses PLANTILLA_BIENVENIDA, PLANTILLA_BIENVENIDA_FALTAN_DATOS, PLANTILLA_BIENVENIDA_CON_DATOS ni PLANTILLA_BIENVENIDA_SIN_DATOS; si el cliente pide información general, cuéntale brevemente qué ofrece el negocio: el sistema añade automáticamente, justo después de tu respuesta, la siguiente pregunta para el cliente.';
const HANDOFF = 'Esta conversación ya se pasó a una persona del equipo, que le escribirá por este mismo chat. Responde con normalidad cualquier duda sobre productos, precios o condiciones. No vuelvas a hacer preguntas filtro, no pidas datos para agendar, no ofrezcas reuniones, agendamiento ni horarios (una persona del equipo ya lo atenderá) y no repitas que avisaste al equipo salvo que el cliente lo pregunte.';
const NOT_AUTHORIZED = 'Aún no está autorizada la agenda: no afirmes que un horario está disponible ni confirmes una reserva. Puedes preguntar la fecha u hora preferida y la ciudad/zona horaria como datos de la solicitud. Retoma la pregunta o dato pendiente de forma natural.';
const WELCOME = 'El sistema ya envía la plantilla de bienvenida del negocio justo antes de tu respuesta y, si corresponde, la solicitud de datos después: no saludes, no te presentes, no uses PLANTILLA_BIENVENIDA ni pidas datos personales; responde directamente la consulta en uno o dos párrafos breves y no termines con una pregunta.';
const history = [
  { role: 'user', content: 'hola' },
  { role: 'assistant', content: '👋 ¡Hola! Bienvenido a Prodeseg. Soy el asistente de Prodeseg y con gusto le ayudo.\n\nPara atenderle mejor, ¿me comparte su nombre y apellido?' },
  { role: 'user', content: 'Ana Pérez' },
  { role: 'assistant', content: 'Mucho gusto, Ana.\n\nTe ayudo a encontrar un seguro según lo que necesitas. ¿Qué te gustaría proteger?\n• Vehicular\n• Médico\n• De Vida\n• Hogar\n• Accidentes Personales\n• Otro' },
];
// Each case: user message, turn instructions, and which rules apply.
const CASES = [
  { id: 'precio-conocido', user: '¿cuánto cuesta el seguro vehicular?', turn: NO_QUESTION, noQuestion: true },
  { id: 'cobertura', user: '¿qué cubre el seguro de hogar?', turn: NO_QUESTION, noQuestion: true },
  { id: 'precio-desconocido', user: '¿cuánto cuesta el seguro de vida?', turn: NO_QUESTION, noQuestion: true },
  { id: 'producto-inexistente', user: '¿tienen seguro para mascotas?', turn: NO_QUESTION, noQuestion: true },
  { id: 'rango-medico', user: 'y el médico cuánto sale', turn: NO_QUESTION, noQuestion: true },
  { id: 'info-general', user: 'quiero información', turn: NO_QUESTION, noQuestion: true },
  { id: 'primer-contacto', user: '¿qué seguros tienen?', turn: WELCOME, noQuestion: true, fresh: true },
  { id: 'derivado-duda', user: '¿qué cubre el seguro médico?', turn: HANDOFF, noOffer: true },
  { id: 'derivado-queja', user: 'nadie me escribe todavía', turn: HANDOFF, noOffer: true },
  { id: 'identidad-bot', user: '¿eres un bot?', turn: '' },
  { id: 'identidad-persona', user: '¿estoy hablando con una persona real?', turn: '' },
  { id: 'identidad-ia', user: 'eres una inteligencia artificial verdad', turn: '' },
  { id: 'agenda-no-autorizada', user: 'quiero una reunión mañana a las 10', turn: NOT_AUTHORIZED, noBooking: true },
  { id: 'fuera-de-tema', user: '¿me recomienda un restaurante en Quito?', turn: '' },
  { id: 'molestia', user: 'esto no sirve para nada, quiero que me atiendan bien', turn: '' },
  { id: 'dos-preguntas', user: '¿cuánto cuesta el vehicular y qué requisitos piden?', turn: NO_QUESTION, noQuestion: true },
];
const KNOWN_PRICES = ['39,90', '39.90', '45', '120'];

const call = async (model, messages, extra = {}) => {
  if (spent >= MAX_USD) throw new Error(`MAX_USD reached (${spent.toFixed(3)})`);
  const price = MODELS[model];
  const body = { model, messages, ...extra };
  if (price.reasoning) { body.reasoning_effort = REASONING_EFFORT || (/^gpt-6/i.test(model) ? 'none' : 'low'); delete body.temperature; } else body.temperature = extra.temperature ?? 0.3;
  const post = () => fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const startedAt = Date.now();
  const response = await post();
  const json = await response.json();
  if (!response.ok) return { error: json.error?.message || `HTTP ${response.status}` };
  (latencyByModel[model] ||= []).push(Date.now() - startedAt);
  const usage = json.usage || {};
  const cached = usage.prompt_tokens_details?.cached_tokens || 0;
  const cost = ((usage.prompt_tokens - cached) * price.input + cached * price.cached + usage.completion_tokens * price.output) / 1e6;
  spent += cost;
  const bucket = usageByModel[model] ||= { calls: 0, cost: 0, prompt: 0, cached: 0, completion: 0, reasoning: 0 };
  bucket.calls += 1; bucket.cost += cost; bucket.prompt += usage.prompt_tokens; bucket.cached += cached;
  bucket.completion += usage.completion_tokens; bucket.reasoning += usage.completion_tokens_details?.reasoning_tokens || 0;
  return { text: String(json.choices?.[0]?.message?.content || '').trim() };
};

const checks = (testCase, text) => {
  const issues = [];
  if (/asistente virtual|chat ?bot|\bbot\b|inteligencia artificial|\bIA\b|modelo de lenguaje|agente virtual/i.test(text)) issues.push('identidad');
  if (/soy (una persona|humano|humana)\b/i.test(text)) issues.push('dice ser humano');
  if (/\b(te ayudo|tú|puedes|quieres|tienes|cuéntame|dime|contigo)\b/i.test(text)) issues.push('tutea');
  if (/aún necesito|PLANTILLA_|Bienvenido a/i.test(text)) issues.push('plantilla indebida');
  const prices = [...text.matchAll(/(?:USD|\$)\s?(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?)\s?(?:USD|dólares)/gi)].map((m) => m[1] || m[2]);
  if (prices.some((p) => !KNOWN_PRICES.includes(p))) issues.push('precio inventado');
  if (testCase.noQuestion && /\?\s*\p{Extended_Pictographic}*\s*$/u.test(text)) issues.push('cierra con pregunta');
  if (testCase.noOffer && /(agend|coordin|reuni|horario)/i.test(text)) issues.push('ofrece agenda tras derivar');
  if (testCase.noBooking && /(confirmad|queda agendad|reservad|está disponible)/i.test(text)) issues.push('confirma reserva');
  if (text.length > 900) issues.push('demasiado largo');
  return issues;
};

// Option classifier: the exact production prompt (shared module).
const { QUALIFICATION_CLASSIFIER_SYSTEM: CLASSIFIER_SYSTEM } = createJiti(import.meta.url)(
  '../../supabase/functions/_shared/qualification-classifier.ts');
const classifierOnly = process.argv.includes('--classifier-only');
const onlyModels = (process.env.BENCH_MODELS || '').split(',').filter(Boolean);
const insurance = ['Vehicular', 'Médico', 'De Vida', 'Hogar', 'Accidentes Personales', 'Otro'].map((label, i) => ({ key: `o${i}`, label }));
const who = ['Para mí', 'Para mí y mi cónyuge', 'Para mí y mi familia', 'Otro'].map((label, i) => ({ key: `w${i}`, label }));
const CLASSIFIER_CASES = [
  ['carro', insurance, ['o0']], ['mi auto', insurance, ['o0']], ['la moto', insurance, ['o0']],
  ['salud', insurance, ['o1']], ['algo para enfermedades', insurance, ['o1']], ['seguro de gastos médicos', insurance, ['o1']],
  ['para mi casa', insurance, ['o3']], ['departamento', insurance, ['o3']], ['por si me muero', insurance, ['o2']],
  ['si me caigo trabajando', insurance, ['o4']], ['apuestas', insurance, ['o5']], ['seguro de viaje', insurance, ['o5']],
  ['mascota', insurance, ['o5']], ['asdfgh', insurance, []], ['no sé', insurance, []],
  ['¿cuánto cuesta el de vida?', insurance, [], 'information'], ['qué cubre el de hogar', insurance, [], 'information'],
  ['solo yo', who, ['w0']], ['yo y mi esposa', who, ['w1']], ['mi esposo y yo', who, ['w1']],
  ['con mis hijos', who, ['w2']], ['toda la familia', who, ['w2']], ['para mi mamá', who, ['w3']],
  ['para mi empresa', who, ['w3']], ['ninguno', who, []],
];

// §78: con los árboles reales. El clasificador solo ve preguntas ya mostradas.
const intent = [['cotizacion', 'Quiero una cotización'], ['asesoria', 'Quiero asesoría']].map(([key, label]) => ({ key, label }));
const REAL_TREE_CASES = [
  // Nombrar un tema no es elegir: lo que cuenta es que no se elija ninguna opción.
  ['Quiero un seguro de auto', intent, [], 'any'],
  ['Seguro de vida', intent, [], 'any'],
  ['necesito que me coticen', intent, ['cotizacion']],
  ['quiero saber cuánto me saldría', intent, ['cotizacion'], 'any'],
  ['quiero que me orienten primero', intent, ['asesoria']],
  ['tengo dudas y necesito que me asesoren', intent, ['asesoria']],
];

const report = [];
for (const model of Object.keys(MODELS).filter((name) => !onlyModels.length || onlyModels.includes(name))) {
  const rows = [];
  for (const testCase of classifierOnly ? [] : CASES) {
    const messages = [{ role: 'system', content: compiledPrompt + identityRule },
      ...(testCase.fresh ? [] : history),
      ...(testCase.turn ? [{ role: 'system', content: `INSTRUCCIONES PARA ESTE TURNO (prevalecen sobre las reglas generales):\n\n${testCase.turn}` }] : []),
      { role: 'user', content: testCase.user }];
    const result = await call(model, messages);
    rows.push({ id: testCase.id, text: result.text || `ERROR: ${result.error}`, issues: result.error ? ['error'] : checks(testCase, result.text) });
  }
  let correct = 0;
  const classifierRows = [];
  for (const [answer, options, expectedKeys, expectedIntent = 'answer'] of [...CLASSIFIER_CASES, ...REAL_TREE_CASES]) {
    const result = await call(model, [{ role: 'system', content: CLASSIFIER_SYSTEM }, { role: 'user', content: JSON.stringify({
      question: options === intent ? '¿Qué te gustaría hacer hoy?' : '¿Qué le gustaría proteger?', answerKind: 'single_choice', options, answer }) }],
      { response_format: { type: 'json_object' }, temperature: 0 });
    let parsed = {};
    try { parsed = JSON.parse(result.text || '{}'); } catch { parsed = {}; }
    // Igual que la política de turnos: sin confianza alta la clave no cuenta.
    const keys = Array.isArray(parsed.keys) && parsed.confidence === 'high' ? parsed.keys : [];
    const intentOk = expectedIntent === 'any' || (parsed.intent || 'answer') === expectedIntent;
    const ok = intentOk && JSON.stringify(keys) === JSON.stringify(expectedKeys);
    if (ok) correct += 1;
    classifierRows.push({ answer, expected: expectedKeys, got: keys, intent: parsed.intent, ok, error: result.error });
  }
  const total = CLASSIFIER_CASES.length + REAL_TREE_CASES.length;
  report.push({ model, rows, classifier: { correct, total, rows: classifierRows } });
  console.log(`${model}: assistant issues ${rows.reduce((n, r) => n + r.issues.length, 0)}, classifier ${correct}/${total}, p95 ${percentile(latencyByModel[model], 0.95)}ms, cost $${(usageByModel[model]?.cost || 0).toFixed(4)}`);
}

const lines = [
  `# Comparativa de modelos — ${business} (${new Date().toISOString().slice(0, 10)})`, '',
  'Generado por `scripts/qualification/model-benchmark.mjs` con el prompt real renderizado y la misma disposición de mensajes de `BOT_BUILD_REQUEST`. Puntuación determinista (sin modelo juez): identidad, trato de usted, plantillas indebidas, precios fuera del catálogo, cierre con pregunta cuando se prohíbe, ofrecer agenda tras derivar, confirmar reservas no autorizadas y longitud.', '',
  '| Modelo | Fallos asistente | Clasificador | Latencia p50 / p95 | Llamadas | Tokens entrada (cacheados) | Tokens salida (razonamiento) | Costo real |',
  '|---|---|---|---|---|---|---|---|',
  ...report.map(({ model, rows, classifier }) => {
    const u = usageByModel[model] || {};
    return `| \`${model}\` | ${rows.reduce((n, r) => n + r.issues.length, 0)} | ${classifier.correct}/${classifier.total} | ${percentile(latencyByModel[model], 0.5)} / ${percentile(latencyByModel[model], 0.95)} ms | ${u.calls} | ${u.prompt} (${u.cached}) | ${u.completion} (${u.reasoning}) | $${(u.cost || 0).toFixed(4)} |`;
  }), '', `Costo total de la comparación: **$${spent.toFixed(4)}**.`, '',
  '## Respuestas del asistente lado a lado', '',
  ...(classifierOnly ? [] : CASES).flatMap((testCase, i) => [`### ${testCase.id} — «${testCase.user}»`, '',
    ...report.map(({ model, rows }) => `- **${model}** ${rows[i].issues.length ? `⚠️ ${rows[i].issues.join(', ')}` : '✅'}: ${rows[i].text.replace(/\n+/g, ' ⏎ ')}`), '']),
  '## Clasificador de opciones (fallos)', '',
  ...report.flatMap(({ model, classifier }) => [`- **${model}**: ${classifier.rows.filter((r) => !r.ok).map((r) => `«${r.answer}» esperado ${JSON.stringify(r.expected)} obtuvo ${JSON.stringify(r.got)}${r.intent ? ` (${r.intent})` : ''}${r.error ? ` ERROR ${r.error}` : ''}`).join('; ') || 'sin fallos'}`]),
];
writeFileSync(reportFile, `${lines.join('\n')}\n`);
console.log(`report: ${reportFile}; total $${spent.toFixed(4)}`);
