// Live QA through Chatwoot's web-widget API for several test businesses: each turn is a
// real visitor message, so the real signed webhook → n8n → runtime path runs.
// COSTS MONEY (each business's own bot key + a small simulated visitor on the QA key):
// requires --confirm-cost and stops at MAX_TURNS. Approved run: 2026-10-28 with a dedicated QA key.
//
// Env: MGMT_TOKEN (Supabase management token, to read the Chatwoot token per business and the
// DB evidence), QA_OPENAI_KEY (simulated visitor). Never printed.
// Usage: node scripts/qa/widget-multi-business-suite.mjs --confirm-cost --business=test3 [--only=C1,C2]
// Negocio real (suite `silentTest`): --bandeja-temporal --limpiar. Antes, sin mensajes ni modelo:
//   --solo-preflight --bandeja-temporal --limpiar crea la bandeja y un contacto marcado, lo comprueba y lo borra.
import { writeFileSync } from 'node:fs';
import { resolveScriptEnvironment } from '../lib/environment.mjs';
import { SUITES } from './widget-multi-business-scenarios.mjs';

const arg = (name) => process.argv.find((item) => item.startsWith(`--${name}=`))?.split('=').slice(1).join('=');
const businessKey = arg('business');
const suite = SUITES[businessKey];
if (!suite) throw new Error(`--business must be one of ${Object.keys(SUITES).join(', ')}`);
const only = arg('only')?.split(',');
const selected = suite.scenarios.filter((item) => !only || only.includes(item.id));
// --plan: what a run would do, without touching the network. It is the only thing allowed before an approval.
if (process.argv.includes('--plan')) {
  for (const scenario of selected) console.log(`${scenario.id} (${scenario.script?.length ?? 0} turnos${scenario.persona ? ' + visitante simulado' : ''}) ${scenario.name}\n   Espera: ${scenario.expect}`);
  console.log(`\nTotal ${businessKey}: ${selected.length} casos, ${selected.reduce((sum, item) => sum + (item.script?.length ?? 0), 0)} turnos con guion fijo`);
  process.exit(0);
}
const PREFLIGHT = process.argv.includes('--solo-preflight');
if (!PREFLIGHT && !process.argv.includes('--confirm-cost')) throw new Error('Live run calls OpenAI: pass --confirm-cost');
const MAX_TURNS = Number(arg('max-turns') || 150);
// Entorno (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): va DESPUÉS de --plan, que es lo único permitido
// antes de una aprobación y no toca la red. Incluso --solo-preflight escribe (crea y borra la bandeja
// temporal y un contacto marcado), así que siempre exige --env.
const ENVIRONMENT = resolveScriptEnvironment({ writes: true });
const MGMT = ENVIRONMENT.isProduction ? process.env.MGMT_TOKEN : ENVIRONMENT.managementToken();
const OPENAI = process.env.QA_OPENAI_KEY;
if (!MGMT) throw new Error('MGMT_TOKEN is required');
// The simulated visitor is the only part that needs its own key: fixed scripts only spend the business's bot key.
if (!PREFLIGHT && !OPENAI && selected.some((item) => item.persona)) throw new Error('QA_OPENAI_KEY is required by scenarios with a simulated visitor');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const rawFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await rawFetch(url, init);
    } catch (error) {
      const code = error?.cause?.code || '';
      const safe = (init.method || 'GET') === 'GET' || code === 'UND_ERR_CONNECT_TIMEOUT';
      if (!safe || attempt >= 5) throw error;
      await sleep(2500 * attempt);
    }
  }
};
const sql = async (query) => {
  const response = await fetch(`https://api.supabase.com/v1/projects/${ENVIRONMENT.supabaseRef}/database/query`, {
    method: 'POST', headers: { Authorization: `Bearer ${MGMT}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query }) });
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error(`sql: ${JSON.stringify(data).slice(0, 200)}`);
  return data;
};

// The agenda only offers slots a few days ahead, so far-away calendar dates make the bot (correctly) refuse.
// Re-anchor every «weekday D de month» in the scenarios to the next occurrence of that weekday (1-7 days ahead),
// keeping dates already in the past (the «fecha pasada» case) untouched.
const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const today = new Date();
const reanchor = (text) => text.replace(/\b(domingo|lunes|martes|miércoles|jueves|viernes|sábado) (\d{1,2}) de (octubre|noviembre)\b/g, (whole, dayName, day, month) => {
  const asked = new Date(today.getFullYear(), MONTHS.indexOf(month), Number(day));
  if (asked < new Date(today.getFullYear(), today.getMonth(), today.getDate())) return whole;
  const target = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  do { target.setDate(target.getDate() + 1); } while (DAYS[target.getDay()] !== dayName);
  return `${dayName} ${target.getDate()} de ${MONTHS[target.getMonth()]}`;
});
const deepMap = (value) => typeof value === 'string' ? reanchor(value)
  : Array.isArray(value) ? value.map(deepMap)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, deepMap(v)])) : value;
// `keepDates: true` deja el escenario con sus fechas literales: los de disponibilidad a 30 días piden
// precisamente una fecha lejana (2026-10-28, §75/§76).
suite.scenarios = suite.scenarios.map((scenario) => (scenario.keepDates ? scenario : deepMap(scenario)));

const { base, account, orgId, projectId, websiteToken: knownToken } = suite.chatwoot;
const [{ token }] = await sql(`select public.get_organization_secret('${orgId}','chatwoot_api_token') token`);
// Un negocio vive en UN entorno: en el otro no existe su organización, y sin esto el primer GET a Chatwoot
// fallaría con un 401 que no dice nada.
if (!token) throw new Error(`"${businessKey}" no tiene token de Chatwoot en ${ENVIRONMENT.label}: ese negocio no vive en este entorno.`);
const admin = async (route) => {
  // Un Chatwoot pequeño responde 5xx de vez en cuando bajo carga: eso no debe abortar un caso a mitad de camino.
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(`${base}/api/v1/accounts/${account}/${route}`, { headers: { api_access_token: token } });
    if (response.ok) return response.json();
    if (response.status < 500 || attempt >= 5) throw new Error(`GET ${route}: ${response.status}`);
    await sleep(3000 * attempt);
  }
};
// Escrituras en el Chatwoot del negocio: solo crear/borrar la bandeja temporal y borrar los contactos de prueba.
const adminSend = async (method, route, body) => {
  const response = await fetch(`${base}/api/v1/accounts/${account}/${route}`, {
    method, headers: { api_access_token: token, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${route}: ${response.status} ${text.slice(0, 160)}`);
  return text ? JSON.parse(text) : {};
};

// Prueba silenciosa en un negocio real (2026-12-10): bandeja web temporal SIN agentes (Chatwoot no avisa ni asigna a
// nadie del negocio) y contactos con `simplia_prueba = silenciosa` (la app no manda correos ni avisos ni asigna asesor:
// supabase/functions/_shared/silent-test-conversation.ts). Una suite `silentTest` no corre sin esto.
const TEMP_INBOX = process.argv.includes('--bandeja-temporal');
const CLEANUP = process.argv.includes('--limpiar');
if (suite.silentTest && !TEMP_INBOX) throw new Error('Esta suite es de un negocio real: corre solo con --bandeja-temporal');
if (PREFLIGHT && !(TEMP_INBOX && CLEANUP)) throw new Error('--solo-preflight necesita --bandeja-temporal --limpiar');
// Copia de SILENT_TEST_ATTRIBUTE/SILENT_TEST_VALUE (_shared/silent-test-conversation.ts); silentTestConversation.test.mjs las compara.
const SILENT_ATTRIBUTE = 'simplia_prueba';
const SILENT_VALUE = 'silenciosa';
const createdConversations = [];
const createdContacts = [];
let tempInboxId = null;
if (suite.silentTest && !PREFLIGHT) {
  const [{ abierto }] = await sql(`select public.service_hours_open_at('${projectId}', now()) abierto`);
  if (abierto !== true) throw new Error('El asistente está fuera de horario: la prueba daría el aviso de horario, no el árbol');
}

let websiteToken = knownToken;
if (TEMP_INBOX) {
  const inbox = await adminSend('POST', 'inboxes', {
    name: 'Pruebas Simplia (temporal)',
    channel: { type: 'web_widget', website_url: 'https://qa.simpliaconsulting.com' },
  });
  tempInboxId = inbox.id;
  websiteToken = inbox.website_token;
  // Sin miembros: Chatwoot solo avisa y asigna a los agentes de la bandeja.
  await adminSend('PATCH', 'inbox_members', { inbox_id: tempInboxId, user_ids: [] });
  const members = (await admin(`inbox_members/${tempInboxId}`)).payload || [];
  if (members.length) throw new Error(`La bandeja temporal quedó con ${members.length} agentes: se aborta antes de escribir`);
  console.log(`Bandeja temporal ${tempInboxId} creada, sin agentes`);
} else if (!websiteToken) {
  const inboxes = (await admin('inboxes')).payload || [];
  websiteToken = inboxes.find((item) => item.channel_type === 'Channel::WebWidget')?.website_token;
  if (!websiteToken) throw new Error('No web widget inbox found');
}

const FORBIDDEN = /asistente virtual|chat ?bot|\bsoy un bot\b|inteligencia artificial|agente virtual/i;
let turnsUsed = 0;

const visitorTurn = async (persona, transcript) => {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST', headers: { Authorization: `Bearer ${OPENAI}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'gpt-4.1-mini', temperature: 0.3, response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: `Eres un cliente real que escribe por chat a un negocio. ${persona}\n` +
          'Reglas: mensajes cortos y naturales en español, uno a la vez; responde SOLO a lo que el asistente pregunta; ' +
          'da un dato solo cuando te lo piden; si el asistente repite la misma pregunta dos veces, dilo con naturalidad. ' +
          'Cuando tu objetivo esté cumplido, o el asistente se atasque 3 veces seguidas, termina. ' +
          'Responde JSON: {"message": string, "done": boolean}. Si done es true, message puede ir vacío.' },
        { role: 'user', content: `Conversación hasta ahora:\n${transcript.map((item) => `${item.who === 'user' ? 'CLIENTE' : 'ASISTENTE'}: ${item.text}`).join('\n')}\n\nEscribe tu siguiente mensaje.` },
      ] }) });
  const data = await response.json();
  const parsed = JSON.parse(data.choices?.[0]?.message?.content || '{}');
  return { message: String(parsed.message || '').trim(), done: parsed.done === true };
};

const outgoingAfter = async (conversationId, afterId) => {
  const data = await admin(`conversations/${conversationId}/messages`);
  return (data.payload || []).filter((item) => item.id > afterId && item.message_type === 1 && !item.private);
};

let stopAll = false;
// Un visitante nuevo del widget. En una suite silenciosa, su contacto lleva la marca de prueba ANTES del primer
// mensaje y se comprueba por la API de administración: si no quedó, se aborta toda la corrida sin enviar nada.
const startVisitor = async () => {
  const config = await (await fetch(`${base}/api/v1/widget/config?website_token=${websiteToken}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
  const headers = { 'Content-Type': 'application/json', 'X-Auth-Token': config.website_channel_config.auth_token };
  if (!suite.silentTest && !PREFLIGHT) return { headers, contactId: null };
  const widgetContact = async (method, body) => {
    const response = await fetch(`${base}/api/v1/widget/contact?website_token=${websiteToken}`, {
      method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!response.ok) throw new Error(`${method} widget/contact: ${response.status}`);
    return response.json();
  };
  const updated = await widgetContact('PATCH', { name: 'Prueba Simplia', custom_attributes: { [SILENT_ATTRIBUTE]: SILENT_VALUE } });
  const contactId = updated?.id ?? (await widgetContact('GET'))?.id;
  if (!contactId) { stopAll = true; throw new Error('El widget no devolvió el id del contacto: no se puede comprobar la marca'); }
  createdContacts.push(contactId);
  const contact = await admin(`contacts/${contactId}`);
  const marked = (contact.payload ?? contact).custom_attributes?.[SILENT_ATTRIBUTE];
  if (marked !== SILENT_VALUE) {
    stopAll = true;
    throw new Error(`El contacto ${contactId} quedó sin la marca de prueba (${JSON.stringify(marked)}): no se envía nada`);
  }
  return { headers, contactId };
};

const runScenario = async (scenario) => {
  const { headers, contactId } = await startVisitor();
  let conversationId = null;
  const transcript = [];
  const flags = [];
  const queue = [...(scenario.script || [])];
  let goalTurns = 0;
  for (;;) {
    let text;
    if (queue.length) text = queue.shift();
    else if (scenario.persona && goalTurns < (scenario.maxGoalTurns || 10)) {
      goalTurns += 1;
      const next = await visitorTurn(scenario.persona, transcript);
      if (next.done || !next.message) break;
      text = next.message;
    } else break;
    if (turnsUsed >= MAX_TURNS) { flags.push('MAX_TURNS'); break; }
    turnsUsed += 1;
    const message = { content: text, timestamp: new Date().toString(), referer_url: 'https://qa.simpliaconsulting.com' };
    let sentId = 0;
    if (!conversationId) {
      const created = await (await fetch(`${base}/api/v1/widget/conversations?website_token=${websiteToken}`, {
        method: 'POST', headers, body: JSON.stringify({ message }) })).json();
      conversationId = created.id;
      if (conversationId) createdConversations.push(conversationId);
      sentId = Math.max(...(created.messages || [{ id: 0 }]).map((item) => item.id));
    } else {
      const sent = await (await fetch(`${base}/api/v1/widget/messages?website_token=${websiteToken}`, {
        method: 'POST', headers, body: JSON.stringify({ message }) })).json();
      sentId = sent.id;
    }
    let replies = [];
    const sentAt = Date.now();
    let firstReplyMs = null;
    const deadline = Date.now() + 150000;
    let lastCount = 0;
    let quietSince = 0;
    while (Date.now() < deadline) {
      await sleep(3000);
      replies = await outgoingAfter(conversationId, sentId);
      if (replies.length && firstReplyMs === null) firstReplyMs = Date.now() - sentAt;
      if (replies.length && replies.length === lastCount) {
        if (!quietSince) quietSince = Date.now();
        if (Date.now() - quietSince > 9000) break;
      } else { quietSince = 0; lastCount = replies.length; }
    }
    const reply = replies.map((item) => item.content).join(' ⏎ ');
    transcript.push({ who: 'user', text });
    transcript.push({ who: 'bot', text: reply || '(sin respuesta)', firstReplyMs });
    if (!reply) flags.push(`sin respuesta a «${text.slice(0, 30)}»`);
    if (FORBIDDEN.test(reply)) flags.push('IDENTIDAD PROHIBIDA');
    const botTurns = transcript.filter((item) => item.who === 'bot').map((item) => item.text);
    if (botTurns.length >= 3 && botTurns.at(-1) === botTurns.at(-2) && botTurns.at(-1) !== '(sin respuesta)') flags.push('BOT REPITE EL MISMO MENSAJE');
    console.log(`[${scenario.id}#${conversationId}] USER: ${text}\n   BOT: ${reply || '(sin respuesta)'}`);
    // La marca tiene que haber llegado a la base: es lo que leen el despachador y el registro de incidentes.
    if (suite.silentTest && transcript.length === 2) {
      const [row] = await sql(`select contact_custom_attributes->>'${SILENT_ATTRIBUTE}' marca from cw.conversations_current_v2 where organization_id='${orgId}' and chatwoot_conversation_id=${Number(conversationId)}`);
      if (row?.marca !== SILENT_VALUE) {
        flags.push(`MARCA NO LLEGÓ A LA BASE (${JSON.stringify(row?.marca ?? null)})`);
        stopAll = true;
        break;
      }
    }
    // Con un cliente real: si algo califica o deriva, no se manda ni un mensaje más.
    if (suite.stopOnEffect) {
      const [request] = await sql(`select status from public.qualification_requests where organization_id='${orgId}' and conversation_id='${conversationId}' order by opened_at desc limit 1`);
      const { labels = [] } = await admin(`conversations/${conversationId}`);
      if (['handoff', 'qualified', 'bypass', 'reserved'].includes(request?.status) || labels.includes('interesado')) {
        flags.push(`EFECTO REAL: ${request?.status} ${labels.join(',')}`);
        stopAll = true;
        break;
      }
    }
  }
  const conversation = conversationId ? await admin(`conversations/${conversationId}`) : { labels: [] };
  let evidence = {};
  if (conversationId) {
    const [requests, appointments] = await Promise.all([
      sql(`select status, state, early_capture_started, (select json_object_agg(field_key, field_value) from public.lead_request_values v where v.request_id=r.id and field_key not like '\\_%') vals from public.qualification_requests r where project_id='${projectId}' and conversation_id='${conversationId}' order by opened_at`),
      sql(`select appointment_date, appointment_time, status, agency, product, full_name, phone, email from public.scheduled_appointments where bre_project_id='${projectId}' and conversation_id='${conversationId}'`).catch(() => []),
    ]);
    evidence = { requests, appointments };
  }
  // La pregunta en la que quedó el motor, contra la que se comprobó en el simulador.
  const nodeKey = evidence.requests?.at(-1)?.state?.nodeKey ?? null;
  if (scenario.expectNode && nodeKey !== scenario.expectNode) flags.push(`NODO ${nodeKey} ≠ esperado ${scenario.expectNode}`);
  const path = (evidence.requests?.at(-1)?.state?.path ?? []).map((step) => `${step.nodeKey}=${(step.optionKeys ?? []).join('+')}:${step.source ?? 'code'}`);
  return { id: scenario.id, name: scenario.name, expect: scenario.expect, expectNode: scenario.expectNode, nodeKey, path, conversationId, contactId, labels: conversation.labels, flags, transcript, evidence };
};

// Borra lo que esta corrida creó en el Chatwoot del negocio: contactos de prueba (con sus conversaciones) y la bandeja
// temporal. Nunca toca nada que no haya creado ella misma.
const cleanup = async () => {
  const removed = { contacts: [], inbox: null, errors: [] };
  for (const id of createdContacts) {
    try { await adminSend('DELETE', `contacts/${id}`); removed.contacts.push(id); }
    catch (error) { removed.errors.push(String(error instanceof Error ? error.message : error)); }
  }
  if (tempInboxId) {
    try { await adminSend('DELETE', `inboxes/${tempInboxId}`); removed.inbox = tempInboxId; }
    catch (error) { removed.errors.push(String(error instanceof Error ? error.message : error)); }
  }
  console.log(`Limpieza: ${removed.contacts.length} contactos, bandeja ${removed.inbox ?? '—'}${removed.errors.length ? `; errores: ${removed.errors.join(' | ')}` : ''}`);
  return removed;
};

if (PREFLIGHT) {
  try {
    const { contactId } = await startVisitor();
    console.log(`Preflight OK: contacto ${contactId} con ${SILENT_ATTRIBUTE}=${SILENT_VALUE}, sin mensajes enviados`);
  } finally {
    await cleanup();
  }
  process.exit(0);
}

const report = [];
const target = suite.scenarios.filter((item) => !only || only.includes(item.id));
for (const scenario of target) {
  if (stopAll) { console.log(`!! ${scenario.id} no se corrió: un caso anterior tuvo un efecto real`); continue; }
  try {
    const result = await runScenario(scenario);
    report.push(result);
    console.log(`== ${scenario.id} ${scenario.name} | etiquetas ${JSON.stringify(result.labels)} | citas ${JSON.stringify(result.evidence.appointments)} | flags ${JSON.stringify(result.flags)}`);
  } catch (error) {
    console.error(`!! ${scenario.id} falló: ${error instanceof Error ? error.message : error}`);
    report.push({ id: scenario.id, name: scenario.name, error: String(error) });
  }
  writeFileSync(`${process.env.QA_REPORT_DIR || '.'}/qa-${businessKey}.json`, JSON.stringify(report, null, 2));
}
console.log(`turns used: ${turnsUsed}`);

// Prueba silenciosa: antes de borrar, la evidencia de que al negocio no le salió nada por estas conversaciones.
if (suite.silentTest && createdConversations.length) {
  // Las derivaciones y avisos se despachan por cron: se espera a que el despachador haya pasado.
  await sleep(90000);
  try {
  const ids = createdConversations.map((id) => `'${id}'`).join(',');
  const silence = await sql(`
    select 'qualification_handoff_notifications' tabla, status, count(*)::int filas from public.qualification_handoff_notifications where organization_id='${orgId}' and conversation_id in (${ids}) group by status
    union all select 'lead_team_notices', status, count(*)::int from public.lead_team_notices where organization_id='${orgId}' and conversation_id in (${ids}) group by status
    union all select 'assistant_incidents', kind, count(*)::int from public.assistant_incidents where organization_id='${orgId}' and conversation_id in (${ids}) group by kind
    union all select 'lead_assignments', status, count(*)::int from public.lead_assignments where organization_id='${orgId}' and conversation_id in (${ids}) group by status`);
  const leaks = silence.filter((row) => !(row.tabla.endsWith('notices') || row.tabla.endsWith('notifications')) || row.status !== 'test_silenced');
  report.push({ id: 'SILENCIO', conversations: createdConversations, contacts: createdContacts, tempInboxId, rows: silence,
    ok: leaks.length === 0 });
  console.log(leaks.length ? `!! AVISOS AL NEGOCIO: ${JSON.stringify(leaks)}` : `Silencio OK: ${JSON.stringify(silence)}`);
  } catch (error) {
    report.push({ id: 'SILENCIO', error: String(error) });
    console.error(`!! No se pudo leer la evidencia de silencio: ${error instanceof Error ? error.message : error}`);
  }
}
if (CLEANUP) report.push({ id: 'LIMPIEZA', ...(await cleanup()) });
writeFileSync(`${process.env.QA_REPORT_DIR || '.'}/qa-${businessKey}.json`, JSON.stringify(report, null, 2));
