import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = (process.env.N8N_BASE_URL || "https://primary-production-407f7.up.railway.app").replace(/\/$/, "");
const TOKEN = process.env.N8N_API_TOKEN || "";
const WORKFLOW_ID = "iyNiZMuWGmkmiRaY";
const APPLY = process.argv.includes("--apply");
if (!TOKEN) throw new Error("Falta N8N_API_TOKEN.");

async function api(route, options = {}) {
  const response = await fetch(`${BASE}/api/v1${route}`, {
    ...options,
    headers: { "X-N8N-API-KEY": TOKEN, "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const text = await response.text();
  let body; try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!response.ok) throw new Error(`${options.method || "GET"} ${route} -> HTTP ${response.status}: ${typeof body === "string" ? body : JSON.stringify(body)}`);
  return body;
}
function node(wf, name) { const n = wf.nodes.find(x => x.name === name); if (!n) throw new Error(`No existe el nodo: ${name}`); return n; }
function setCode(wf, name, code) { node(wf, name).parameters.jsCode = code.trim(); }
function body(wf) { return { name: wf.name, nodes: wf.nodes, connections: wf.connections, settings: wf.settings || { executionOrder: "v1" } }; }
function welcome() { return [
  "Hola, soy el asistente de Simplia Consulting.", "",
  "Puedo ayudarle con informacion sobre nuestras soluciones para automatizar captacion, seguimiento, cobranza y procesos comerciales con IA.", "",
  "Sobre que le gustaria conversar?", "1. SimpliaLeads: captacion y seguimiento de leads por WhatsApp.",
  "2. SimpliaCollect: cobranza y recuperacion de cartera.", "3. Consultoria o automatizaciones personalizadas."
].join("\\n"); }

const wf = await api(`/workflows/${WORKFLOW_ID}`);
await mkdir(path.resolve("scripts", ".n8n_backups"), { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const backup = path.resolve("scripts", ".n8n_backups", `simplia_chatwoot_pre_waitlist_data_isolation_${stamp}.json`);
await writeFile(backup, JSON.stringify(wf, null, 2), "utf8");

setCode(wf, "Detect Waitlist Reply Intent", `
const context = $('Build Waitlist Context').first().json || {};
const current = String($('Message & Date').first().json.message || '').trim();
const plain = current.toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');
const affirmative = /\\b(si|ok|okay|oki|bueno|claro|dale|listo|perfecto|acepto|quiero|me interesa|de una|va|porfa|por favor)\\b/i.test(plain);
const negative = /\\b(no|nop|no gracias|no deseo|ahora no|despues|luego|mas tarde|prefiero que no)\\b/i.test(plain);
const pending = context.waitlist_offer_pending === true;
const interestPending = context.waitlist_interest_pending === true;
const dataPending = context.waitlist_data_pending === true;
const messages = $('Fetch Waitlist Conversation Messages').first().json?.payload || [];
const incoming = messages.filter(m => Number(m.message_type) === 0 && m.private !== true).map(m => String(m.content || '')).concat(current);
const allText = incoming.join('\\n');
function emailOf(s) { return String(s).match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,63}/i)?.[0]?.toLowerCase() || ''; }
function phoneOf(s) {
  const hits = String(s).match(/(?:\\+?\\d[\\d ()-]{7,}\\d)/g) || [];
  let best = ''; for (const hit of hits) { const d = hit.replace(/\\D/g, ''); if (d.length >= 9 && d.length <= 15) best = d; }
  if (best.startsWith('5930')) best = '593' + best.slice(4); else if (best.length === 10 && best.startsWith('0')) best = '593' + best.slice(1); else if (best.length === 9 && best.startsWith('9')) best = '593' + best;
  return best;
}
function nameOf(s) {
  const lines = String(s).split(/\\n|,/).map(x => x.replace(/[*_]/g, '').trim()).filter(Boolean);
  const labeled = lines.find(x => /^(full name|nombre completo|nombre)\\s*:/i.test(x));
  const value = labeled ? labeled.replace(/^(full name|nombre completo|nombre)\\s*:/i, '').trim() : '';
  if (value && value.split(/\\s+/).length >= 2) return value;
  for (const line of lines.reverse()) {
    const p = line.toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');
    if (line.includes('@') || /\\d/.test(line) || /^(si|ok|okay|bueno|claro|dale|listo|hola|informacion|info|quedan?)$/i.test(p)) continue;
    if (/^[A-Za-zÁÉÍÓÚáéíóúÑñ]+(?:\\s+[A-Za-zÁÉÍÓÚáéíóúÑñ]+)+$/.test(line)) return line;
  }
  return '';
}
let output = '', outcome = '', dataPendingNext = dataPending ? 'true' : '';
if (dataPending) {
  const fullName = nameOf(allText), email = emailOf(allText), whatsapp = phoneOf(allText);
  const missing = [!fullName && 'nombre completo', !email && 'correo electronico', !whatsapp && 'numero de WhatsApp'].filter(Boolean);
  outcome = 'data_collection';
  if (!missing.length) {
    output = '[[WAITLIST_REGISTER]]\\nfull_name: ' + fullName + '\\ncompany: Pendiente\\njob_title: No indicado\\nemail: ' + email + '\\nwhatsapp: ' + whatsapp + '\\naccepted_privacy: true\\nidentity_confirmed: true\\nsource: conversational\\n[[/WAITLIST_REGISTER]]';
    dataPendingNext = 'false';
  } else {
    output = 'Para registrar tu cupo en Simplia Waitlist todavía necesito: ' + missing.join(', ') + '. Envíame esos datos en este mismo chat; son únicamente para la waitlist, no para agendar una reunión.';
  }
} else if (pending && affirmative && !negative) {
  outcome = 'accepted';
  output = 'Perfecto. Antes de registrar su cupo en Simplia Waitlist, necesitamos su autorizacion para tratar la informacion que nos comparta.\\n\\nUsaremos sus datos unicamente para contactarle, registrar su cupo, dar seguimiento comercial y enviarle informacion relacionada con Simplia Consulting.\\n\\nAcepta el tratamiento de sus datos personales para estos fines?';
} else if (pending && negative) {
  outcome = 'declined'; output = ${JSON.stringify(welcome())};
} else if (interestPending && affirmative && !negative) {
  outcome = 'consent_accepted'; dataPendingNext = 'true';
  output = 'Gracias. Para registrar tu cupo en Simplia Waitlist, envíame únicamente tu nombre completo, correo electrónico y número de WhatsApp. No es información para agendar una reunión.';
}
return [{ json: { ...$json, output, waitlist_reply_intent: Boolean(outcome), waitlist_reply_outcome: outcome, waitlist_offer_pending_next: outcome ? 'false' : '', waitlist_interest_pending_next: outcome === 'accepted' || outcome === 'consent_accepted' ? 'true' : 'false', waitlist_data_pending_next: dataPendingNext } }];
`);

const persist = node(wf, "Persist Waitlist Reply State");
persist.parameters.jsonBody = `={"custom_attributes":{"waitlist_offer_pending":"{{ $('Detect Waitlist Reply Intent').first().json.waitlist_offer_pending_next }}","waitlist_interest_pending":"{{ $('Detect Waitlist Reply Intent').first().json.waitlist_interest_pending_next }}","waitlist_data_pending":"{{ $('Detect Waitlist Reply Intent').first().json.waitlist_data_pending_next }}"}}`;

const prompt = node(wf, "AI Agent Conversational").parameters.options.systemMessage;
node(wf, "AI Agent Conversational").parameters.options.systemMessage = prompt.replace(/REGLA DATOS WAITLIST[\\s\\S]*?REGLA RESPUESTA WAITLIST/, "REGLA DATOS WAITLIST\\n- waitlist_interest_pending o waitlist_data_pending significa flujo exclusivo de waitlist, nunca agendamiento.\\n- Los únicos datos obligatorios son full_name, email y whatsapp. company debe ser Pendiente y job_title No indicado.\\n- Cuando existan los tres datos, devuelve [[WAITLIST_REGISTER]] con accepted_privacy true. No pidas autorización ni datos de reunión otra vez.\\n\\nREGLA RESPUESTA WAITLIST");

const confirmation = node(wf, "Compose Waitlist Confirmation");
const old = confirmation.parameters.jsCode || '';
if (!old.includes("Evaluate Waitlist Save")) throw new Error("No se pudo validar Compose Waitlist Confirmation");
confirmation.parameters.jsCode = `const data = $('Evaluate Waitlist Save').first().json || $input.first().json || {};
const isForm = data.registration_source === 'form';
return [{ json: {
  part_1: 'Listo. Tu registro en la waitlist de SimpliaLeads ha quedado confirmado para el 28 de octubre de 2026 a las 19:00, hora Ecuador.',
  part_2: isForm ? 'Además, puedes unirte al giveaway de Simplia y participar por una consultoría gratuita y un curso de IA. Respóndeme “sí quiero participar” o “no deseo”.' : ${JSON.stringify(welcome())},
  part_3: '', part_4: '', part_5: ''
} }];`;

console.log(`Backup escrito: ${backup}`);
console.log(`Modo: ${APPLY ? 'APPLY' : 'DRY-RUN'}`);
if (APPLY) console.log(`Workflow actualizado: ${(await api(`/workflows/${WORKFLOW_ID}`, { method: 'PUT', body: JSON.stringify(body(wf)) })).id}`);
else console.log('Dry-run OK. Ejecuta con --apply para actualizar n8n.');
