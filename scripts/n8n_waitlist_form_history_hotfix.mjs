import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = (process.env.N8N_BASE_URL || "https://primary-production-407f7.up.railway.app").replace(/\/$/, "");
const TOKEN = process.env.N8N_API_TOKEN || "";
const WORKFLOW_ID = "iyNiZMuWGmkmiRaY";
const APPLY = process.argv.includes("--apply");

if (!TOKEN) {
  console.error("Falta N8N_API_TOKEN.");
  process.exit(2);
}

async function api(route, options = {}) {
  const response = await fetch(`${BASE}/api/v1${route}`, {
    ...options,
    headers: {
      "X-N8N-API-KEY": TOKEN,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const text = await response.text();
  let body;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!response.ok) {
    throw new Error(`${options.method || "GET"} ${route} -> HTTP ${response.status}: ${typeof body === "string" ? body : JSON.stringify(body)}`);
  }
  return body;
}

function node(wf, name) {
  const found = wf.nodes.find((n) => n.name === name);
  if (!found) throw new Error(`No existe el nodo: ${name}`);
  return found;
}

function cloneNode(wf, sourceName, name, overrides = {}) {
  const existing = wf.nodes.find((n) => n.name === name);
  if (existing) return existing;
  const source = node(wf, sourceName);
  const copy = JSON.parse(JSON.stringify(source));
  copy.id = crypto.randomUUID();
  copy.name = name;
  Object.assign(copy, overrides);
  wf.nodes.push(copy);
  return copy;
}

function connect(wf, from, outputs) {
  wf.connections[from] = { main: outputs };
}

function replaceEdge(wf, from, oldTarget, newTarget) {
  const branches = wf.connections[from]?.main;
  if (!branches) throw new Error(`No hay conexiones desde ${from}`);
  let changed = false;
  for (const branch of branches) {
    for (const edge of branch) {
      if (edge.node === oldTarget) {
        edge.node = newTarget;
        changed = true;
      }
    }
  }
  if (!changed && !JSON.stringify(branches).includes(newTarget)) {
    throw new Error(`No se encontro conexion ${from} -> ${oldTarget}`);
  }
}

function setCode(wf, name, jsCode) {
  node(wf, name).parameters.jsCode = jsCode.trim();
}

function putBody(wf) {
  return {
    name: wf.name,
    nodes: wf.nodes,
    connections: wf.connections,
    settings: wf.settings || { executionOrder: "v1" },
  };
}

function patch(wf) {
  const fetchMessages = cloneNode(wf, "user data", "Fetch Waitlist Conversation Messages", {
    position: [22128, 8000],
  });
  fetchMessages.parameters.url = "={{ $('Variables').first().json.url_chatwoot }}conversations/{{ $('Variables').first().json.conversation_id }}/messages";
  fetchMessages.parameters.method = "GET";
  fetchMessages.parameters.sendBody = false;
  delete fetchMessages.parameters.jsonBody;
  delete fetchMessages.parameters.bodyParameters;

  replaceEdge(wf, "Check New Waitlist Conversation", "Normalize Waitlist Identity", "Fetch Waitlist Conversation Messages");
  connect(wf, "Fetch Waitlist Conversation Messages", [[{ node: "Normalize Waitlist Identity", type: "main", index: 0 }]]);

  setCode(wf, "Normalize Waitlist Identity", `
const vars = $('Variables').first().json || {};
const webhook = $('Webhook').first().json.body || {};
const message = webhook.conversation?.messages?.[0] || webhook.messages?.[0] || {};
const sender = webhook.sender || message.sender || webhook.conversation?.messages?.[0]?.sender || {};
const custom = sender.custom_attributes || {};
const lookupMeta = $('Check New Waitlist Conversation').first().json || {};
const fetchedMessages = $('Fetch Waitlist Conversation Messages').first().json || {};

function normalizePhone(value) {
  let digits = String(value || '').replace(/\\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('5930') && digits.length >= 13) digits = '593' + digits.slice(4);
  if (digits.length === 10 && digits.startsWith('0')) digits = '593' + digits.slice(1);
  if (digits.length === 9 && digits.startsWith('9')) digits = '593' + digits;
  return digits;
}
function readFormField(text, labels) {
  const escaped = labels.map(label => String(label).replace(/[^a-zA-Z0-9 ]/g, '\\\\$&')).join('|');
  const re = new RegExp('(?:^|\\\\n)\\\\s*(?:' + escaped + ')\\\\s*:\\\\s*([^\\\\n]*)', 'i');
  return String(text || '').match(re)?.[1]?.trim() || '';
}
function boolAttr(value) {
  return String(value || '').toLowerCase() === 'true';
}
function extractForm(text) {
  const formFullName = readFormField(text, ['Full name', 'Nombre completo']);
  const formPhone = readFormField(text, ['Phone number', 'Telefono', 'Teléfono', 'WhatsApp']);
  const formEmailRaw = readFormField(text, ['Email', 'Correo']);
  const hasInboxUrl = /(?:^|\\n)\\s*Inbox URL\\s*:/i.test(String(text || ''));
  const rawEmail = String(formEmailRaw || '').trim().toLowerCase();
  const email = /^[a-z0-9._+-]+@[a-z0-9.-]+\\.[a-z]{2,63}$/.test(rawEmail) ? rawEmail : '';
  const phone = normalizePhone(formPhone);
  return {
    is_form_lead: Boolean(formFullName && phone && email && hasInboxUrl),
    form_full_name: formFullName,
    form_email: email,
    form_phone: phone,
  };
}

const currentText = String(vars.message || message.content || message.text || webhook.content || '');
const payload = Array.isArray(fetchedMessages.payload) ? fetchedMessages.payload : [];
const recentIncomingTexts = payload
  .filter(item => Number(item.message_type) === 0 && item.private !== true)
  .map(item => String(item.content || ''))
  .filter(Boolean)
  .reverse();
const form = [currentText, ...recentIncomingTexts].map(extractForm).find(candidate => candidate.is_form_lead) || extractForm(currentText);

const rawEmail = String(form.form_email || sender.email || custom.correo || custom.email || webhook.conversation?.contact_inbox?.contact?.email || '')
  .trim().toLowerCase();
const email = /^[a-z0-9._+-]+@[a-z0-9.-]+\\.[a-z]{2,63}$/.test(rawEmail) ? rawEmail : '';
const phone = normalizePhone(form.form_phone || vars.telephone || vars.cellphone || sender.phone_number || custom.cellphone || custom.celular || custom.whatsapp);
const rawChannel = String(webhook.conversation?.channel || custom.canal || '');
const channel = rawChannel.replace('Channel::', '').toLowerCase();
const priorCount = Number(lookupMeta.prior_message_count || $json.prior_message_count || 0);

return [{ json: {
  normalized_phone: phone,
  normalized_email: email,
  channel,
  is_whatsapp: channel.includes('whatsapp'),
  is_new_conversation: priorCount === 0,
  prior_message_count: priorCount,
  meeting_flow_active: lookupMeta.meeting_flow_active === true || $json.meeting_flow_active === true,
  is_form_lead: form.is_form_lead,
  form_full_name: form.form_full_name,
  form_email: form.form_email,
  form_phone: form.form_phone,
  form_company: 'Pendiente',
  form_job_title: 'No indicado',
  giveaway_offer_pending: boolAttr(custom.waitlist_giveaway_offered),
  giveaway_registered: boolAttr(custom.waitlist_giveaway_registered),
  waitlist_offer_pending: boolAttr(custom.waitlist_offer_pending),
  waitlist_interest_pending: boolAttr(custom.waitlist_interest_pending),
} }];
`);
}

const wf = await api(`/workflows/${WORKFLOW_ID}`);
await mkdir(path.resolve("scripts", ".n8n_backups"), { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const backupPath = path.resolve("scripts", ".n8n_backups", `simplia_chatwoot_pre_form_history_hotfix_${stamp}.json`);
await writeFile(backupPath, JSON.stringify(wf, null, 2), "utf8");

patch(wf);

const checks = [
  node(wf, "Fetch Waitlist Conversation Messages"),
  node(wf, "Normalize Waitlist Identity"),
];

console.log(`Backup escrito: ${backupPath}`);
console.log(`Nodos verificados: ${checks.map((n) => n.name).join(", ")}`);
console.log(`Modo: ${APPLY ? "APPLY" : "DRY-RUN"}`);

if (APPLY) {
  const updated = await api(`/workflows/${WORKFLOW_ID}`, { method: "PUT", body: JSON.stringify(putBody(wf)) });
  console.log(`Workflow actualizado: ${updated.id} - ${updated.name}`);
} else {
  console.log("Dry-run OK. Ejecuta con --apply para actualizar n8n.");
}
