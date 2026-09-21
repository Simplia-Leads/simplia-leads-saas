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

function setCode(wf, name, jsCode) {
  node(wf, name).parameters.jsCode = jsCode.trim();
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

function addEdge(wf, from, outputIndex, target) {
  const branches = wf.connections[from]?.main;
  if (!branches) throw new Error(`No hay conexiones desde ${from}`);
  if (!branches[outputIndex]) branches[outputIndex] = [];
  if (!branches[outputIndex].some((edge) => edge.node === target)) {
    branches[outputIndex].push({ node: target, type: "main", index: 0 });
  }
}

function putBody(wf) {
  return {
    name: wf.name,
    nodes: wf.nodes,
    connections: wf.connections,
    settings: wf.settings || { executionOrder: "v1" },
  };
}

function normalWelcomeLiteral() {
  return [
    "Hola, soy el asistente de Simplia Consulting.",
    "",
    "Puedo ayudarle con informacion sobre nuestras soluciones para automatizar captacion, seguimiento, cobranza y procesos comerciales con IA.",
    "",
    "Sobre que le gustaria conversar?",
    "1. SimpliaLeads: captacion y seguimiento de leads por WhatsApp.",
    "2. SimpliaCollect: cobranza y recuperacion de cartera.",
    "3. Consultoria o automatizaciones personalizadas.",
  ].join("\\n");
}

function patchNormalizeIdentity(wf) {
  const current = node(wf, "Normalize Waitlist Identity").parameters.jsCode;
  if (current.includes("waitlist_offer_pending")) return;
  setCode(wf, "Normalize Waitlist Identity", `
const vars = $('Variables').first().json || {};
const webhook = $('Webhook').first().json.body || {};
const message = webhook.conversation?.messages?.[0] || webhook.messages?.[0] || {};
const sender = webhook.sender || message.sender || webhook.conversation?.messages?.[0]?.sender || {};
const custom = sender.custom_attributes || {};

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

const text = String(vars.message || message.content || message.text || webhook.content || '');
const formFullName = readFormField(text, ['Full name', 'Nombre completo']);
const formPhone = readFormField(text, ['Phone number', 'Telefono', 'Teléfono', 'WhatsApp']);
const formEmailRaw = readFormField(text, ['Email', 'Correo']);
const hasInboxUrl = /(?:^|\\n)\\s*Inbox URL\\s*:/i.test(text);
const isFormLead = Boolean(formFullName && formPhone && formEmailRaw && hasInboxUrl);

const rawEmail = String(formEmailRaw || sender.email || custom.correo || custom.email || webhook.conversation?.contact_inbox?.contact?.email || '')
  .trim().toLowerCase();
const email = /^[a-z0-9._+-]+@[a-z0-9.-]+\\.[a-z]{2,63}$/.test(rawEmail) ? rawEmail : '';
const phone = normalizePhone(formPhone || vars.telephone || vars.cellphone || sender.phone_number || custom.cellphone || custom.celular || custom.whatsapp);
const rawChannel = String(webhook.conversation?.channel || custom.canal || '');
const channel = rawChannel.replace('Channel::', '').toLowerCase();
const priorCount = Number($json.prior_message_count || 0);

return [{ json: {
  normalized_phone: phone,
  normalized_email: email,
  channel,
  is_whatsapp: channel.includes('whatsapp'),
  is_new_conversation: priorCount === 0,
  prior_message_count: priorCount,
  meeting_flow_active: $json.meeting_flow_active === true,
  is_form_lead: isFormLead,
  form_full_name: formFullName,
  form_email: email,
  form_phone: phone,
  form_company: 'Pendiente',
  form_job_title: 'No indicado',
  giveaway_offer_pending: boolAttr(custom.waitlist_giveaway_offered),
  giveaway_registered: boolAttr(custom.waitlist_giveaway_registered),
  waitlist_offer_pending: boolAttr(custom.waitlist_offer_pending),
  waitlist_interest_pending: boolAttr(custom.waitlist_interest_pending),
} }];
`);
}

function configureContactAttrsNode(target, jsonBody) {
  target.parameters.method = "PUT";
  target.parameters.url = "={{ $('Variables').first().json.url_chatwoot }}contacts/{{ $('Variables').first().json.contact_id }}";
  target.parameters.sendBody = true;
  target.parameters.specifyBody = "json";
  target.parameters.jsonBody = jsonBody;
}

function patch(wf) {
  patchNormalizeIdentity(wf);

  const persistOffer = cloneNode(wf, "Persist Waitlist Contact Attributes", "Persist Waitlist Offer Pending", {
    position: [31000, 7800],
  });
  configureContactAttrsNode(persistOffer, `={
  "custom_attributes": {
    "waitlist_offer_pending": "true",
    "waitlist_interest_pending": "false"
  }
}`);
  addEdge(wf, "Waitlist W1 Tracking?", 0, "Persist Waitlist Offer Pending");

  const detectWaitlistReply = cloneNode(wf, "Parse Waitlist Action", "Detect Waitlist Reply Intent", {
    position: [27600, 8000],
  });
  setCode(wf, "Detect Waitlist Reply Intent", `
const context = $('Build Waitlist Context').first().json || {};
const text = String($('Message & Date').first().json.message || '').trim();
const plain = text.toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');
const affirmative = /\\b(si|ok|okay|oki|bueno|claro|dale|listo|perfecto|acepto|quiero|me interesa|de una|va|porfa|por favor)\\b/i.test(plain);
const negative = /\\b(no|nop|no gracias|no deseo|ahora no|despues|luego|mas tarde|prefiero que no)\\b/i.test(plain);
const pending = context.waitlist_offer_pending === true;
let output = '';
let outcome = '';

if (pending && affirmative && !negative) {
  outcome = 'accepted';
  output = [
    'Perfecto. Antes de registrar su cupo en Simplia Waitlist, necesitamos su autorizacion para tratar la informacion que nos comparta.',
    '',
    'Usaremos sus datos unicamente para contactarle, registrar su cupo, dar seguimiento comercial y enviarle informacion relacionada con Simplia Consulting.',
    '',
    'Acepta el tratamiento de sus datos personales para estos fines?'
  ].join('\\n');
} else if (pending && negative) {
  outcome = 'declined';
  output = '${normalWelcomeLiteral()}';
}

return [{
  json: {
    ...$json,
    output,
    waitlist_reply_intent: Boolean(outcome),
    waitlist_reply_outcome: outcome,
    waitlist_offer_pending_next: outcome ? 'false' : '',
    waitlist_interest_pending_next: outcome === 'accepted' ? 'true' : 'false'
  }
}];
`);

  const waitlistReplyGate = cloneNode(wf, "New Waitlist Invitation?", "Waitlist Reply Intent?", {
    position: [28224, 8000],
  });
  waitlistReplyGate.parameters.conditions.conditions = [{
    id: "waitlist-reply-intent",
    leftValue: "={{ String($json.waitlist_reply_intent === true) }}",
    rightValue: "true",
    operator: { type: "string", operation: "equals" },
  }];

  const persistReply = cloneNode(wf, "Persist Waitlist Contact Attributes", "Persist Waitlist Reply State", {
    position: [28624, 8200],
  });
  configureContactAttrsNode(persistReply, `={
  "custom_attributes": {
    "waitlist_offer_pending": "{{ $('Detect Waitlist Reply Intent').first().json.waitlist_offer_pending_next }}",
    "waitlist_interest_pending": "{{ $('Detect Waitlist Reply Intent').first().json.waitlist_interest_pending_next }}"
  }
}`);

  replaceEdge(wf, "New Waitlist Invitation?", "Detect Giveaway Quick Intent", "Detect Waitlist Reply Intent");
  connect(wf, "Detect Waitlist Reply Intent", [[{ node: "Waitlist Reply Intent?", type: "main", index: 0 }]]);
  connect(wf, "Waitlist Reply Intent?", [
    [
      { node: "Parse Waitlist Action", type: "main", index: 0 },
      { node: "Persist Waitlist Reply State", type: "main", index: 0 },
    ],
    [{ node: "Detect Giveaway Quick Intent", type: "main", index: 0 }],
  ]);

  setCode(wf, "Detect Giveaway Quick Intent", `
const context = $('Build Waitlist Context').first().json || {};
const message = String($('Message & Date').first().json.message || '').trim().toLowerCase()
  .normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');
const affirmative = /\\b(si|claro|dale|ok|okay|bueno|listo|quiero|acepto|participar|me interesa|de una|va|perfecto)\\b/i.test(message);
const negative = /\\b(no|nop|no gracias|no deseo|ahora no|despues|luego|mas tarde|prefiero que no)\\b/i.test(message);
const pending = context.giveaway_offer_pending === true && context.giveaway_registered !== true;
const shouldRegister = pending && affirmative && !negative;
const shouldDecline = pending && negative && !affirmative;
const declinedOutput = [
  'Entendido. Su cupo en la waitlist de SimpliaLeads queda reservado.',
  '',
  '${normalWelcomeLiteral()}'
].join('\\n');
return [{
  json: {
    ...$json,
    output: shouldRegister ? '[[GIVEAWAY_REGISTER]]\\n[[/GIVEAWAY_REGISTER]]' : (shouldDecline ? declinedOutput : ''),
    giveaway_quick_intent: shouldRegister || shouldDecline,
    giveaway_declined: shouldDecline
  }
}];
`);

  setCode(wf, "Compose Giveaway Confirmation", `
const created = $input.first().json || {};
const resolved = $('Resolve Giveaway Save').first().json || {};
const ok = Boolean(created.id || resolved.giveaway_signup_id);
const confirmation = ok
  ? 'Listo. Ya quedo registrada tu participacion en el giveaway de Simplia. Participas por una consultoria gratuita y un curso de IA.'
  : 'Gracias por confirmarlo. En este momento no pude registrar el giveaway, pero tu cupo de waitlist se mantiene reservado.';
return [{
  json: {
    part_1: confirmation,
    part_2: '${normalWelcomeLiteral()}',
    part_3: '',
    part_4: '',
    part_5: ''
  }
}];
`);

  const persistGiveaway = cloneNode(wf, "Persist Waitlist Contact Attributes", "Persist Giveaway Contact Attributes", {
    position: [35480, 7800],
  });
  configureContactAttrsNode(persistGiveaway, `={
  "custom_attributes": {
    "waitlist_giveaway_registered": "true",
    "waitlist_giveaway_offered": "false"
  }
}`);
  addEdge(wf, "Compose Giveaway Confirmation", 0, "Persist Giveaway Contact Attributes");

  const promptNode = node(wf, "AI Agent Conversational");
  const prompt = promptNode.parameters.options.systemMessage;
  if (!prompt.includes("waitlist_offer_pending")) {
    promptNode.parameters.options.systemMessage = prompt.replace(
      "ESTADO VERIFICADO EN BASE DE DATOS\n{{ JSON.stringify($('Build Waitlist Context').first().json) }}",
      "ESTADO VERIFICADO EN BASE DE DATOS\n{{ JSON.stringify($('Build Waitlist Context').first().json) }}\n\nREGLA RESPUESTA WAITLIST\n- Si waitlist_offer_pending es true y el usuario responde con intencion afirmativa corta como ok, okay, bueno, claro, dale, listo o si, debe avanzar a pedir consentimiento/datos para waitlist, no a la bienvenida general.\n- Si waitlist_offer_pending es true y el usuario responde que no desea, no insistas en waitlist y continua con la bienvenida comercial normal."
    );
  }
}

const wf = await api(`/workflows/${WORKFLOW_ID}`);
await mkdir(path.resolve("scripts", ".n8n_backups"), { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const backupPath = path.resolve("scripts", ".n8n_backups", `simplia_chatwoot_pre_waitlist_reply_hotfix_${stamp}.json`);
await writeFile(backupPath, JSON.stringify(wf, null, 2), "utf8");

patch(wf);

const checks = [
  "Persist Waitlist Offer Pending",
  "Detect Waitlist Reply Intent",
  "Waitlist Reply Intent?",
  "Persist Waitlist Reply State",
  "Detect Giveaway Quick Intent",
  "Compose Giveaway Confirmation",
  "Persist Giveaway Contact Attributes",
].map((name) => node(wf, name).name);

console.log(`Backup escrito: ${backupPath}`);
console.log(`Nodos verificados: ${checks.join(", ")}`);
console.log(`Modo: ${APPLY ? "APPLY" : "DRY-RUN"}`);

if (APPLY) {
  const updated = await api(`/workflows/${WORKFLOW_ID}`, { method: "PUT", body: JSON.stringify(putBody(wf)) });
  console.log(`Workflow actualizado: ${updated.id} - ${updated.name}`);
} else {
  console.log("Dry-run OK. Ejecuta con --apply para actualizar n8n.");
}
