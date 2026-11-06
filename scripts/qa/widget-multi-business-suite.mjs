// Live QA through Chatwoot's web-widget API for several test businesses: each turn is a
// real visitor message, so the real signed webhook → n8n → runtime path runs.
// COSTS MONEY (each business's own bot key + a small simulated visitor on the QA key):
// requires --confirm-cost and stops at MAX_TURNS. Approved run: 2026-10-28 with a dedicated QA key.
//
// Env: MGMT_TOKEN (Supabase management token, to read the Chatwoot token per business and the
// DB evidence), QA_OPENAI_KEY (simulated visitor). Never printed.
// Usage: node scripts/qa/widget-multi-business-suite.mjs --confirm-cost --business=test3 [--only=C1,C2]
import { writeFileSync } from 'node:fs';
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
if (!process.argv.includes('--confirm-cost')) throw new Error('Live run calls OpenAI: pass --confirm-cost');
const MAX_TURNS = Number(arg('max-turns') || 150);
const MGMT = process.env.MGMT_TOKEN;
const OPENAI = process.env.QA_OPENAI_KEY;
if (!MGMT) throw new Error('MGMT_TOKEN is required');
// The simulated visitor is the only part that needs its own key: fixed scripts only spend the business's bot key.
if (!OPENAI && selected.some((item) => item.persona)) throw new Error('QA_OPENAI_KEY is required by scenarios with a simulated visitor');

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
  const response = await fetch('https://api.supabase.com/v1/projects/imfgvtcqisknzuyzhsur/database/query', {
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
const admin = async (route) => {
  // Un Chatwoot pequeño responde 5xx de vez en cuando bajo carga: eso no debe abortar un caso a mitad de camino.
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(`${base}/api/v1/accounts/${account}/${route}`, { headers: { api_access_token: token } });
    if (response.ok) return response.json();
    if (response.status < 500 || attempt >= 5) throw new Error(`GET ${route}: ${response.status}`);
    await sleep(3000 * attempt);
  }
};
let websiteToken = knownToken;
if (!websiteToken) {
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
const runScenario = async (scenario) => {
  const config = await (await fetch(`${base}/api/v1/widget/config?website_token=${websiteToken}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
  const headers = { 'Content-Type': 'application/json', 'X-Auth-Token': config.website_channel_config.auth_token };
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
  return { id: scenario.id, name: scenario.name, expect: scenario.expect, conversationId, labels: conversation.labels, flags, transcript, evidence };
};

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
