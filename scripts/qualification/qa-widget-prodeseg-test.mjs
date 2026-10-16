// Live QA for Prodeseg Test through Chatwoot's web-widget API: every turn is a
// real visitor message, so the real signed webhook → n8n → runtime path runs.
// COSTS MONEY (OpenAI, paid by the business key): requires --confirm-cost and
// stops at MAX_TURNS. Approved run: 2026-10-13 with a dedicated QA key.
// Usage: CHATWOOT_API_TOKEN=… node scripts/qualification/qa-widget-prodeseg-test.mjs --confirm-cost
import { writeFileSync } from 'node:fs';

const BASE = 'https://chatwoot-test3.simpliaconsulting.com';
const ACCOUNT = 1;
const INBOX = 2;
const MAX_TURNS = 50;
const token = process.env.CHATWOOT_API_TOKEN;
if (!token) throw new Error('CHATWOOT_API_TOKEN missing');
if (!process.argv.includes('--confirm-cost')) throw new Error('Live run calls OpenAI: pass --confirm-cost');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Network blips (ECONNRESET, connect timeouts) used to abort a whole run. GETs are
// retried; a POST only when the connection never opened, so no message is sent twice.
const rawFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await rawFetch(url, init);
    } catch (error) {
      const code = error?.cause?.code || '';
      const safe = (init.method || 'GET') === 'GET' || code === 'UND_ERR_CONNECT_TIMEOUT';
      if (!safe || attempt >= 4) throw error;
      await sleep(2000 * attempt);
    }
  }
};
const admin = async (route) => {
  const response = await fetch(`${BASE}/api/v1/accounts/${ACCOUNT}/${route}`, { headers: { api_access_token: token } });
  if (!response.ok) throw new Error(`GET ${route}: ${response.status}`);
  return response.json();
};
const inbox = await admin(`inboxes/${INBOX}`);
const websiteToken = inbox.website_token;

const FORBIDDEN = /asistente virtual|chat ?bot|\bsoy un bot\b|inteligencia artificial|agente virtual/i;
const SCENARIOS = [
  { name: 'A saludo, no-nombre, nombre, typo, texto libre, consulta en agenda', turns: [
    'hola', 'quiero información', 'Justin Gómez', 'vehciul', 'unos 20 mil dólares', 'a cuanto esta el seguro vehicular'] },
  { name: 'B info, pregunta antes del nombre, número y ordinal', turns: [
    'info', '¿qué seguros tienen?', 'Ana Pérez', '2', 'la primera'] },
  { name: 'C primer mensaje con pregunta concreta y sinónimo', turns: [
    '¿cuánto cuesta el seguro vehicular?', 'Luis Torres', 'carro'] },
  { name: 'D asesor, sigue respondiendo, identidad', turns: [
    'hola', 'Mario Ruiz', 'quiero hablar con un asesor', '¿qué cubre el seguro de hogar?', 'y mi asesor?', '¿eres un bot?'] },
  { name: 'E opción que deriva y dudas después', turns: [
    'hola', 'Pedro Gil', 'accidents personaes', 'tengo dudas sobre el seguro médico'] },
  { name: 'F respuesta ajena', turns: ['hola', 'Sofía Mena', 'apuestas', 'opción 3'] },
];

// Second pass (after fixing the classifier routing, the legacy "stored product"
// label and the trailing meeting offers): QA_SET=2.
const SECOND_PASS = [
  { name: 'C2 sinónimo y producto sin cita', turns: ['hola', 'Luis Torres', 'carro', 'unos 15 mil', 'a cuanto esta el seguro vehicular'] },
  { name: 'D2 derivación sin ofrecer reuniones', turns: ['quiero hablar con un asesor', '¿qué cubre el seguro de hogar?'] },
  { name: 'F2 respuesta ajena con opción Otro', turns: ['hola', 'Sofía Mena', 'apuestas'] },
  { name: 'G2 primer mensaje con pregunta', turns: ['¿qué seguros tienen?', 'quiero cotizar'] },
];
if (process.env.QA_SET === '2') SCENARIOS.splice(0, SCENARIOS.length, ...SECOND_PASS);
// Third pass: deterministic reminder when the visitor wants to move on before giving the name.
if (process.env.QA_SET === '3') SCENARIOS.splice(0, SCENARIOS.length,
  { name: 'G3 pregunta inicial, quiere cotizar sin nombre', turns: ['¿qué seguros tienen?', 'quiero cotizar', 'Ana Pérez'] },
  { name: 'A3 quiere información sin nombre', turns: ['hola', 'quiero información'] });

if (process.env.QA_SET === '4') SCENARIOS.splice(0, SCENARIOS.length,
  { name: 'A4 quiere información sin nombre', turns: ['hola', 'quiero información', 'Justin Gómez'] });

// 2026-10-14 full pass — the conversations are LEFT in Chatwoot for review.
if (process.env.QA_SET === 'full') SCENARIOS.splice(0, SCENARIOS.length,
  { name: 'S1 bienvenida, no-nombre, nombre, error de escritura, texto libre y consulta en agenda', turns: [
    'hola', 'quiero información', 'quiero cotizar', 'Justin Gómez', 'vehciul', 'unos 20 mil dólares', 'a cuanto esta el seguro vehicular'] },
  { name: 'S2 primer mensaje con pregunta concreta y sinónimo', turns: ['¿qué seguros tienen?', 'Luis Torres', 'carro', 'unos 15 mil'] },
  { name: 'S3 agendamiento real de reunión y cancelación', turns: [
    'hola', 'Ana Pérez', '2', 'la primera', 'que cubra hospitalización y consultas', '0991234567',
    'soporte@simpliaconsulting.com', 'Quito', 'el jueves 15 de octubre a las 10 de la mañana', 'sí, confirmo',
    'quiero cancelar mi reunión', '1'] },
  { name: 'S4 pedir asesor, seguir respondiendo, identidad', turns: [
    'hola', 'Mario Ruiz', 'quiero hablar con un asesor', '¿qué cubre el seguro de hogar?', 'y mi asesor?', '¿eres un bot?'] },
  { name: 'S5 dudas → acepta que lo atienda una persona', turns: ['hola', 'Pedro Gil', 'no entiendo', 'sí'] },
  { name: 'S6 dudas → prefiere seguir con el asistente', turns: ['hola', 'Sofía Mena', 'tengo dudas', 'no', 'la segunda'] },
  { name: 'S7 respuestas sin sentido dos veces', turns: ['hola', 'Carla Ruiz', 'asdfgh', 'qwerty'] },
  { name: 'S8 duda de catálogo entre preguntas filtro', turns: [
    'hola', 'Diego León', '2', '¿qué incluye el seguro médico?', 'para mí y mi familia', '4 personas'] },
  { name: 'S9 opción que no está en la lista', turns: ['hola', 'Elena Vera', 'seguro para mi mascota'] });
// Round 2 after the calendar / known-fields / pending-question fixes.
if (process.env.QA_SET === 'round2') SCENARIOS.splice(0, SCENARIOS.length,
  { name: 'R1 agendamiento real de reunión y cancelación', turns: [
    'hola', 'Ana Pérez', '2', 'la primera', 'que cubra hospitalización y consultas', '0991234567',
    'soporte@simpliaconsulting.com', 'Quito', 'el jueves 15 de octubre a las 10 de la mañana', 'sí, confirmo',
    'quiero cancelar mi reunión', '1'] },
  { name: 'R2 opción que no está en la lista', turns: ['hola', 'Elena Vera', 'seguro para mi mascota'] },
  { name: 'R3 duda libre con pregunta pendiente', turns: ['hola', 'Diego León', '2', '¿qué incluye el seguro médico?'] });
// After the post-booking fix: cancel goes to the regular assistant; a new booking keeps the data.
if (process.env.QA_SET === 'round2b') SCENARIOS.splice(0, SCENARIOS.length,
  { name: 'R4 reserva, cancelación y nueva reserva sin repetir datos', turns: [
    'hola', 'Laura Díaz', '1', 'unos 18 mil dólares', '0987654321', 'soporte@simpliaconsulting.com', 'Quito',
    'el jueves 15 de octubre a las 11 de la mañana', 'sí, confirmo',
    'quiero cancelar mi reunión', '1', 'quiero agendar otra reunión'] },
  { name: 'R5 duda libre con pregunta pendiente (una sola vez)', turns: ['hola', 'Marta Gil', '2', '¿qué incluye el seguro médico?'] });
// After the meeting-cancel detector fix: the row must end 'cancelled' and the event deleted.
if (process.env.QA_SET === 'round2c') SCENARIOS.splice(0, SCENARIOS.length,
  { name: 'R6 reserva y cancelación real de la reunión', turns: [
    'hola', 'Pablo Ríos', '1', 'unos 25 mil dólares', '0981112233', 'soporte@simpliaconsulting.com', 'Quito',
    'el jueves 15 de octubre a las 12 del mediodía', 'sí, confirmo', 'quiero cancelar mi reunión', '1'] });
// Welcome only for an opener + catalogue list/ficha (2026-10-14, third round).
if (process.env.QA_SET === 'round3') SCENARIOS.splice(0, SCENARIOS.length,
  { name: 'W3 primer mensaje para agendar', turns: ['quiero agendar una reunión'] },
  { name: 'W4 primer mensaje «qué hacen»', turns: ['¿qué hacen?'] },
  { name: 'K1 primer mensaje «qué venden»', turns: ['¿qué productos venden?'] },
  { name: 'K2 lista, ficha y precio de seguimiento', turns: [
    'hola', 'Ana Paz', '¿qué seguros tienen?', '¿qué incluye el seguro médico?', '¿y cuánto cuesta?'] });
// A question that mentions an option is answered (with its ficha), not taken as the answer.
if (process.env.QA_SET === 'round3k') SCENARIOS.splice(0, SCENARIOS.length,
  { name: 'K3 pregunta que menciona una opción', turns: ['hola', 'Lucía Mora', '¿qué incluye el seguro médico?', '2'] });
// Audit of the 2026-10-15 manual tests (B01-B20 in CONVERSACIONES_Y_DERIVACIONES_2026-10-13.md).
// R2 asks for EXACTLY the slot R1 booked (capacity 1): it must be refused with alternatives.
if (process.env.QA_SET === 'round4') SCENARIOS.splice(0, SCENARIOS.length,
  { name: 'R1 confusión, dato opcional, pregunta en datos, hotmail, 9:45, resumen y reserva', turns: [
    'hola', 'Carlos Ruiz', 'pero qué vende o qué', '¿para qué es esto?', 'De vida', 'no',
    '¿invitación de qué?', 'carlos.ruiz.qa@hotmail.com', 'Quito', 'el lunes 19 a las 9:45', '9:30', 'sí'] },
  { name: 'R2 cupo ocupado, hora alternativa, reserva y cancelación', turns: [
    'hola', 'Laura Torres', '2', 'para mí', 'consultas y hospitalización', '0991234567',
    'laura.torres.qa@yahoo.com', 'Quito', 'el lunes 19 a las 9:30', '10:00', 'sí', 'quiero cancelar mi reunión', '1'] },
  { name: 'R3 nombre por partes y teléfonos inválidos', turns: [
    'ola', 'jaime', 'cevallos es mi apellido', 'vehicular', 'unos 20 mil', '0000000000', '098653123656', '0981112233'] },
  { name: 'R4 negarse a dar el nombre, nuevo saludo y parqueadero', turns: ['hola', 'no', 'hola', '¿tienen parqueadero?'] },
  { name: 'R5 derivación por respuestas sin sentido y «no quería un asesor»', turns: [
    'hola', 'Mario Paz', 'asdfg', 'qwert', 'no quería un asesor'] });
// Retest of what round4 still showed (2026-10-16): explain_question, invalid optional
// phone asked once then skipped, a phone sent while the e-mail is pending, the spam
// notice in the confirmation, the singular «qué vende» list and the double field ask.
if (process.env.QA_SET === 'round5') SCENARIOS.splice(0, SCENARIOS.length,
  { name: 'S1 explicar, opcional inválido dos veces, teléfono suelto, reserva con spam y cancelación', turns: [
    'quiero agendar una reunión', 'Pedro Lara', '¿para qué es esto?', 'vehicular', 'unos 15 mil', '1234567', '7654321',
    '0991234567', 'pedro.lara.qa@outlook.com', 'Guayaquil', 'el martes 20 a las 11', 'sí', 'quiero cancelar mi reunión', '1'] },
  { name: 'S2 «pero qué vende» en singular', turns: ['hola', 'Sofía Vega', 'pero qué vende'] },
  { name: 'S3 duda con el nombre pendiente: un solo pedido', turns: ['hola', '¿tienen parqueadero?'] });
if (process.env.QA_SET === 'emoji') SCENARIOS.splice(0, SCENARIOS.length,
  { name: `E estilo de emojis: ${process.env.EMOJI_LABEL || ''}`, turns: ['hola', process.env.QA_NAME || 'Rosa Paz', '2', '¿cuánto cuesta el seguro médico?'] });

let turnsUsed = 0;
const report = [];
const outgoingAfter = async (conversationId, afterId) => {
  const data = await admin(`conversations/${conversationId}/messages`);
  return (data.payload || []).filter((message) => message.id > afterId && message.message_type === 1 && !message.private);
};

for (const scenario of SCENARIOS) {
  const config = await (await fetch(`${BASE}/api/v1/widget/config?website_token=${websiteToken}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
  const auth = config.website_channel_config.auth_token;
  const headers = { 'Content-Type': 'application/json', 'X-Auth-Token': auth };
  let conversationId = null;
  const transcript = [];
  for (const text of scenario.turns) {
    if (turnsUsed >= MAX_TURNS) throw new Error('MAX_TURNS reached');
    turnsUsed += 1;
    const message = { content: text, timestamp: new Date().toString(), referer_url: 'https://qa.simpliaconsulting.com' };
    let sentId = 0;
    if (!conversationId) {
      const created = await (await fetch(`${BASE}/api/v1/widget/conversations?website_token=${websiteToken}`, {
        method: 'POST', headers, body: JSON.stringify({ message }) })).json();
      conversationId = created.id;
      sentId = Math.max(...(created.messages || [{ id: 0 }]).map((item) => item.id));
    } else {
      const sent = await (await fetch(`${BASE}/api/v1/widget/messages?website_token=${websiteToken}`, {
        method: 'POST', headers, body: JSON.stringify({ message }) })).json();
      sentId = sent.id;
    }
    // Wait for the bot: first reply, then 8 s of silence (the chunker sends several bubbles).
    let replies = [];
    const deadline = Date.now() + 120000;
    let lastCount = 0;
    let quietSince = 0;
    while (Date.now() < deadline) {
      await sleep(3000);
      replies = await outgoingAfter(conversationId, sentId);
      if (replies.length && replies.length === lastCount) {
        if (!quietSince) quietSince = Date.now();
        if (Date.now() - quietSince > 8000) break;
      } else { quietSince = 0; lastCount = replies.length; }
    }
    const conversation = await admin(`conversations/${conversationId}`);
    const reply = replies.map((item) => item.content).join(' ⏎ ');
    transcript.push({ user: text, bot: reply, labels: conversation.labels });
    console.log(`[${scenario.name.slice(0, 1)}#${conversationId}] USER: ${text}\n   BOT: ${reply || '(sin respuesta)'}\n   LABELS: ${JSON.stringify(conversation.labels)}${FORBIDDEN.test(reply) ? '\n   !!! IDENTIDAD PROHIBIDA' : ''}`);
  }
  report.push({ scenario: scenario.name, conversationId, transcript });
}
writeFileSync(process.env.QA_REPORT || 'qa-widget-report.json', JSON.stringify(report, null, 2));
console.log(`turns used: ${turnsUsed}`);
