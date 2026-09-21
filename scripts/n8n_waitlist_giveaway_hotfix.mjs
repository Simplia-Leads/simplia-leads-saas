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
  if (!response.ok) throw new Error(`${options.method || "GET"} ${route} -> HTTP ${response.status}: ${typeof body === "string" ? body : JSON.stringify(body)}`);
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
    throw new Error(`No se encontró conexión ${from} -> ${oldTarget}`);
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
  giveaway_offer_pending: String(custom.waitlist_giveaway_offered || '').toLowerCase() === 'true',
  giveaway_registered: String(custom.waitlist_giveaway_registered || '').toLowerCase() === 'true',
} }];
`);

  setCode(wf, "Build Waitlist Context", `
const identity = $('Normalize Waitlist Identity').first().json;
const waitlistRows = $('Lookup Waitlist Signups').all().map(item => item.json || {});
const giveawayRows = $('Lookup Giveaway Signups').all().map(item => item.json || {});
const allRows = [...waitlistRows, ...giveawayRows];
const errorRow = allRows.find(row => row.error);

function normalizePhone(value) {
  let digits = String(value || '').replace(/\\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('5930') && digits.length >= 13) digits = '593' + digits.slice(4);
  if (digits.length === 10 && digits.startsWith('0')) digits = '593' + digits.slice(1);
  if (digits.length === 9 && digits.startsWith('9')) digits = '593' + digits;
  return digits;
}
function sameEmail(row) {
  return identity.normalized_email && String(row.email || '').trim().toLowerCase() === identity.normalized_email;
}
function samePhone(row) {
  return identity.normalized_phone && normalizePhone(row.whatsapp) === identity.normalized_phone;
}
function maskEmail(value) {
  const [local, domain] = String(value || '').split('@');
  if (!local || !domain) return '';
  return local.slice(0, 1) + '***@' + domain;
}
function maskName(value) {
  return String(value || '').trim().split(/\\s+/).map(part => part ? part[0] + '*'.repeat(Math.min(Math.max(part.length - 1, 1), 4)) : '').join(' ');
}

if (errorRow) {
  return [{ json: { ...identity, waitlist_state: 'unavailable', error_node: 'Lookup Waitlist/Giveaway Signups', error_message: String(errorRow.error) } }];
}

const waitlistValid = waitlistRows.filter(row => row.id);
const giveawayValid = giveawayRows.filter(row => row.id);
const waitlistPhoneMatch = waitlistValid.find(samePhone);
const waitlistEmailMatch = waitlistValid.find(sameEmail);
const giveawayPhoneMatch = giveawayValid.find(samePhone);
const giveawayEmailMatch = giveawayValid.find(sameEmail);
const selected = waitlistPhoneMatch || waitlistEmailMatch || null;
const selectedGiveaway = giveawayPhoneMatch || giveawayEmailMatch || null;

if (selectedGiveaway) {
  return [{ json: {
    ...identity,
    waitlist_state: 'duplicate_registered',
    signup_id: selected?.id || selectedGiveaway.waitlist_signup_id || null,
    giveaway_signup_id: selectedGiveaway.id,
    full_name: selected?.full_name || selectedGiveaway.full_name || '',
    company: selected?.company || selectedGiveaway.company || 'Pendiente',
    job_title: selectedGiveaway.job_title || 'No indicado',
    email: selected?.email || selectedGiveaway.email || '',
    whatsapp: normalizePhone(selected?.whatsapp || selectedGiveaway.whatsapp || ''),
    giveaway_registered: true,
    giveaway_offer_pending: false,
  } }];
}

if (waitlistPhoneMatch && waitlistEmailMatch && waitlistPhoneMatch.id !== waitlistEmailMatch.id) {
  return [{ json: { ...identity, waitlist_state: 'conflict', phone_signup_id: waitlistPhoneMatch.id, email_signup_id: waitlistEmailMatch.id, masked_name: maskName(waitlistPhoneMatch.full_name), masked_email: maskEmail(waitlistPhoneMatch.email) } }];
}

if (!selected) {
  return [{ json: { ...identity, waitlist_state: 'not_found' } }];
}

return [{ json: {
  ...identity,
  waitlist_state: 'duplicate_registered',
  signup_id: selected.id,
  full_name: selected.full_name || '',
  company: selected.company || 'Pendiente',
  job_title: 'No indicado',
  email: selected.email || '',
  whatsapp: normalizePhone(selected.whatsapp || ''),
  accepted_privacy: selected.accepted_privacy === true,
  wants_webinar: selected.wants_webinar === true,
  giveaway_registered: false,
  masked_name: maskName(selected.full_name),
  masked_email: maskEmail(selected.email),
} }];
`);

  setCode(wf, "Normalize Waitlist Registration", `
const action = $json.waitlist_registration || {};
const context = $('Build Waitlist Context').first().json || {};

function normalizePhone(value) {
  let digits = String(value || '').replace(/\\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('5930') && digits.length >= 13) digits = '593' + digits.slice(4);
  if (digits.length === 10 && digits.startsWith('0')) digits = '593' + digits.slice(1);
  if (digits.length === 9 && digits.startsWith('9')) digits = '593' + digits;
  return digits;
}

const fullName = String(action.full_name || context.form_full_name || '').replace(/\\s+/g, ' ').trim();
const companyRaw = String(action.company || '').trim();
const company = /^(no proporcionado|omitir|omitido|null|)$/i.test(companyRaw) ? 'Pendiente' : companyRaw;
const email = String(action.email || context.form_email || '').trim().toLowerCase();
const whatsapp = normalizePhone(action.whatsapp || context.form_phone || context.normalized_phone);
const accepted = String(action.accepted_privacy || '').toLowerCase() === 'true';
const identityConfirmed = String(action.identity_confirmed || '').toLowerCase() === 'true';
const source = String(action.source || '').trim().toLowerCase();
const errors = [];
if (fullName.split(/\\s+/).filter(Boolean).length < 2) errors.push('nombre y apellido');
if (!/^[a-z0-9._+-]+@[a-z0-9.-]+\\.[a-z]{2,63}$/.test(email)) errors.push('correo valido');
if (whatsapp.length < 9 || whatsapp.length > 15) errors.push('telefono valido');
if (!accepted) errors.push('consentimiento');

return [{ json: { full_name: fullName, company, job_title: 'No indicado', email, whatsapp, accepted_privacy: accepted, identity_confirmed: identityConfirmed, registration_source: source, main_channel: context.channel || '', validation_error: errors.join(', ') } }];
`);

  setCode(wf, "Resolve Waitlist Save", node(wf, "Resolve Waitlist Save").parameters.jsCode.replace(
    "if (digits.startsWith('00')) digits = digits.slice(2);",
    "if (digits.startsWith('00')) digits = digits.slice(2);\n  if (digits.startsWith('5930') && digits.length >= 13) digits = '593' + digits.slice(4);"
  ));

  const persist = cloneNode(wf, "Apply Waitlist Confirmed Label", "Persist Waitlist Contact Attributes", {
    position: [39480, 7360],
  });
  persist.parameters.method = "PUT";
  persist.parameters.url = "={{ $('Variables').first().json.url_chatwoot }}contacts/{{ $('Variables').first().json.contact_id }}";
  persist.parameters.jsonBody = `={
  "name": "{{ $('Evaluate Waitlist Save').first().json.full_name }}",
  "custom_attributes": {
    "canal": "{{ $('Webhook').first().json.body.conversation.channel.replace('Channel::', '') }}",
    "score_interes": "{{ $('Webhook').first().json.body.sender.custom_attributes.score_interes || '' }}",
    "full_name": "{{ $('Evaluate Waitlist Save').first().json.full_name }}",
    "cellphone": "{{ $('Evaluate Waitlist Save').first().json.whatsapp }}",
    "celular": "{{ $('Evaluate Waitlist Save').first().json.whatsapp }}",
    "whatsapp": "{{ $('Evaluate Waitlist Save').first().json.whatsapp }}",
    "correo": "{{ $('Evaluate Waitlist Save').first().json.email }}",
    "waitlist_signup_id": "{{ $('Evaluate Waitlist Save').first().json.signup_id }}",
    "waitlist_giveaway_offered": "{{ $('Evaluate Waitlist Save').first().json.registration_source === 'form' ? 'true' : 'false' }}",
    "waitlist_giveaway_registered": "false"
  }
}`;
  replaceEdge(wf, "Link Successful Signup to Reminder State", "Apply Waitlist Confirmed Label", "Persist Waitlist Contact Attributes");
  connect(wf, "Persist Waitlist Contact Attributes", [[{ node: "Apply Waitlist Confirmed Label", type: "main", index: 0 }]]);

  const detect = cloneNode(wf, "Parse Waitlist Action", "Detect Giveaway Quick Intent", {
    position: [27984, 8000],
  });
  setCode(wf, "Detect Giveaway Quick Intent", `
const context = $('Build Waitlist Context').first().json || {};
const message = String($('Message & Date').first().json.message || '').trim().toLowerCase()
  .normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');
const affirmative = /\\b(si|sí|claro|dale|ok|okay|bueno|listo|quiero|acepto|participar|me interesa|de una|va|perfecto)\\b/i.test(message);
const negative = /\\b(no|nop|no gracias|no deseo|ahora no|despues|después)\\b/i.test(message);
const shouldRegister = context.giveaway_offer_pending === true && context.giveaway_registered !== true && affirmative && !negative;
return [{ json: { ...$json, output: shouldRegister ? '[[GIVEAWAY_REGISTER]]\\n[[/GIVEAWAY_REGISTER]]' : '', giveaway_quick_intent: shouldRegister } }];
`);
  const gate = cloneNode(wf, "New Waitlist Invitation?", "Giveaway Quick Intent?", {
    position: [28624, 8000],
  });
  gate.parameters.conditions.conditions = [{
    id: "giveaway-quick-intent",
    leftValue: "={{ String($json.giveaway_quick_intent === true) }}",
    rightValue: "true",
    operator: { type: "string", operation: "equals" },
  }];
  replaceEdge(wf, "New Waitlist Invitation?", "AI Agent Conversational", "Detect Giveaway Quick Intent");
  connect(wf, "Detect Giveaway Quick Intent", [[{ node: "Giveaway Quick Intent?", type: "main", index: 0 }]]);
  connect(wf, "Giveaway Quick Intent?", [
    [{ node: "Parse Waitlist Action", type: "main", index: 0 }],
    [{ node: "AI Agent Conversational", type: "main", index: 0 }],
  ]);

  const createGiveaway = node(wf, "Create Giveaway Signup");
  const statusField = createGiveaway.parameters.fieldsUi.fieldValues.find((f) => f.fieldId === "waitlist_status");
  if (statusField) statusField.fieldValue = "={{ $json.waitlist_signup_id ? 'created' : 'pending' }}";

  const prompt = node(wf, "AI Agent Conversational").parameters.options.systemMessage;
  if (!prompt.includes("giveaway_offer_pending")) {
    node(wf, "AI Agent Conversational").parameters.options.systemMessage = prompt.replace(
      "ESTADO VERIFICADO EN BASE DE DATOS\n{{ JSON.stringify($('Build Waitlist Context').first().json) }}",
      "ESTADO VERIFICADO EN BASE DE DATOS\n{{ JSON.stringify($('Build Waitlist Context').first().json) }}\n\nREGLA GIVEAWAY\n- Si giveaway_offer_pending es true y el usuario responde con intencion afirmativa como bueno, claro, si, ok, listo o quiero participar, devuelve unicamente la accion interna [[GIVEAWAY_REGISTER]].\n- Si giveaway_offer_pending es true y el usuario responde que no desea, no vuelvas a invitarlo al waitlist ni al giveaway; continua el flujo comercial normal."
    );
  }
}

const wf = await api(`/workflows/${WORKFLOW_ID}`);
await mkdir(path.resolve("scripts", ".n8n_backups"), { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const backupPath = path.resolve("scripts", ".n8n_backups", `simplia_chatwoot_pre_giveaway_hotfix_${stamp}.json`);
await writeFile(backupPath, JSON.stringify(wf, null, 2), "utf8");
patch(wf);

console.log(`Backup escrito: ${backupPath}`);
console.log(`Modo: ${APPLY ? "APPLY" : "DRY-RUN"}`);
if (APPLY) {
  const updated = await api(`/workflows/${WORKFLOW_ID}`, { method: "PUT", body: JSON.stringify(putBody(wf)) });
  console.log(`Workflow actualizado: ${updated.id} - ${updated.name}`);
} else {
  console.log("Dry-run OK. Ejecuta con --apply para actualizar n8n.");
}
