import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = (process.env.N8N_BASE_URL || "https://primary-production-407f7.up.railway.app").replace(/\/$/, "");
const TOKEN = process.env.N8N_API_TOKEN || "";
const WORKFLOW_ID = process.env.N8N_WORKFLOW_ID || "iyNiZMuWGmkmiRaY";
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
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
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

function replaceConnectionTarget(wf, from, oldTarget, newTarget) {
  const conn = wf.connections[from]?.main;
  if (!conn) throw new Error(`No hay conexiones desde ${from}`);
  for (const branch of conn) {
    for (const edge of branch) {
      if (edge.node === oldTarget) edge.node = newTarget;
    }
  }
}

function setCode(wf, name, jsCode) {
  node(wf, name).parameters.jsCode = jsCode.trim();
}

function patchPrompt(wf) {
  const agent = node(wf, "AI Agent Conversational");
  let prompt = agent.parameters.options.systemMessage;

  // El waitlist requiere nombre, correo y telefono; el apellido es opcional.
  prompt = prompt.replaceAll('nombre y apellido', 'nombre');
  prompt = prompt.replaceAll('nombre completo', 'nombre');
  if (!prompt.includes('Un solo nombre es valido para waitlist')) {
    prompt += '\n\nREGLA DE DATOS DEL WAITLIST\n- Para registrar el waitlist basta con un nombre, correo y numero de WhatsApp validos. Un solo nombre es valido para waitlist; no pidas apellido ni empresa como requisito. Estos datos no son para agendar una reunion.';
  }

  prompt = prompt.replace(
    "Si responde \"Ahora no\" o equivalente, confirma brevemente el rechazo, agrega al final la accion interna [[WAITLIST_REJECTED]] y continua con el flujo comercial sin aplicar desinteresado.",
    "Si responde \"Ahora no\" o equivalente, confirma brevemente el rechazo, agrega al final la accion interna [[WAITLIST_REJECTED]] y continua con el flujo comercial sin aplicar desinteresado.\n- Si el ultimo mensaje del asistente invito al giveaway de Simplia y el usuario responde con intencion afirmativa, no escribas texto al usuario. Devuelve unicamente la accion interna GIVEAWAY_REGISTER indicada abajo.\n- Si el ultimo mensaje del asistente invito al giveaway y el usuario responde que no desea, confirma brevemente y continua con el flujo comercial normal; no uses opciones numeradas."
  );

  prompt = prompt.replace(
    "- unavailable: no mencionar errores tecnicos ni la base de datos. Continuar con el flujo comercial anterior y nunca afirmar que el cupo fue reservado.",
    "- unavailable: no mencionar errores tecnicos ni la base de datos. Continuar con el flujo comercial anterior y nunca afirmar que el cupo fue reservado.\n- duplicate_registered: el numero ya existe en waitlist o giveaway. No vuelvas a mandar invitacion de waitlist ni de giveaway; continua con el flujo comercial normal segun la intencion del usuario."
  );

  prompt = prompt.replace(
    "PLANTILLA_BIENVENIDA_WAITLIST\nHola. Soy el asistente de Simplia Consulting.\\nUn dato antes de comenzar: responder a un lead en los primeros minutos aumenta considerablemente la posibilidad de conversion, y asi se pierden ventas todos los dias.\\nEso es justo lo que resuelve SimpliaLeads: capta, califica y da seguimiento a sus leads por WhatsApp sin que su equipo tenga que perseguirlos.\\nSimplia Waitlist sera el 28 de octubre y mostraremos la solucion en vivo.\\n¿Le reservo su cupo? Los espacios son limitados.\\n1. Si, reserveme mi cupo\\n2. Ahora no",
    "PLANTILLA_BIENVENIDA_WAITLIST\n👋 Una pregunta rapida: cuando un lead escribe y nadie responde a tiempo, muchas oportunidades se pierden.\\n\\n🚀 SimpliaLeads ayuda a captar, responder y dar seguimiento automatico a tus leads por WhatsApp, sin que tu equipo tenga que perseguir cada conversacion.\\n\\nEl 28 de octubre de 2026 a las 19:00, hora Ecuador, mostraremos Simplia Waitlist en vivo 🗓️\\n\\n¿Quieres que reserve tu cupo? Puedes responder con tus propias palabras, por ejemplo: “si, quiero reservarlo” o “por ahora no”."
  );

  prompt = prompt.replace(
    "- Si, reserveme mi cupo, Sí, resérvame mi cupo, quiero mi cupo, reserveme, me interesa, opcion 1 y equivalentes significan interes_waitlist = true.\n- Ahora no, no quiero, opcion 2 y equivalentes significan interes_waitlist = false. Responder con PLANTILLA_RECHAZO_WAITLIST_Y_CONTINUAR y regresar al flujo comercial actual.",
    "- Si, reserveme mi cupo, Sí, resérvame mi cupo, quiero mi cupo, reserveme, me interesa, claro, de acuerdo, quiero participar y equivalentes significan interes_waitlist = true.\n- Ahora no, no quiero, no deseo, no gracias, despues y equivalentes significan interes_waitlist = false. Responder con PLANTILLA_RECHAZO_WAITLIST_Y_CONTINUAR y regresar al flujo comercial actual."
  );

  prompt = prompt.replace(
    "PLANTILLA_CONFLICTO_IDENTIDAD_WAITLIST\nEncontre un registro a nombre de [masked_name] con el correo [masked_email].\\n¿Confirma que corresponde a usted?\\n1. Si, soy yo\\n2. No, no soy yo",
    "PLANTILLA_CONFLICTO_IDENTIDAD_WAITLIST\nEncontre un registro a nombre de [masked_name] con el correo [masked_email].\\n¿Confirma con sus palabras si corresponde a usted?"
  );

  prompt = prompt.replace(
    "PLANTILLA_OFRECER_LLAMADA_ANTICIPADA\nUna cosa mas [nombre]: si prefiere resolver sus dudas antes del evento, con gusto le agendamos una llamada breve con el equipo antes del 28 de octubre.\\n¿Le interesa?\\n1. Si, agendemos una llamada\\n2. No, prefiero esperar al evento",
    "PLANTILLA_OFRECER_LLAMADA_ANTICIPADA\nUna cosa mas [nombre]: si prefiere resolver sus dudas antes del evento, con gusto le agendamos una llamada breve con el equipo antes del 28 de octubre.\\n¿Le interesa? Puede responder con sus palabras."
  );

  const giveawayBlock = `

ACCION INTERNA DE GIVEAWAY
Usa esta accion solo si el ultimo mensaje del asistente ofrecio el giveaway de Simplia y el usuario responde con intencion afirmativa.
No la uses para una aceptacion de consentimiento, agenda, llamada o waitlist.
Devuelve unicamente:
[[GIVEAWAY_REGISTER]]
[[/GIVEAWAY_REGISTER]]

Si el usuario rechaza el giveaway, responde brevemente que no hay problema y continua el flujo comercial normal. No uses opciones numeradas.`;
  if (!prompt.includes("ACCION INTERNA DE GIVEAWAY")) {
    prompt = prompt.replace("CONTEXTO GENERAL\n", `${giveawayBlock}\n\nCONTEXTO GENERAL\n`);
  }

  agent.parameters.options.systemMessage = prompt;
}

function configureSupabaseGetAll(nodeRef, tableId) {
  nodeRef.parameters.operation = "getAll";
  nodeRef.parameters.tableId = tableId;
  nodeRef.parameters.returnAll = true;
  delete nodeRef.parameters.filterType;
  delete nodeRef.parameters.filterString;
}

function configureSupabaseCreate(nodeRef, tableId, fields) {
  nodeRef.parameters = {
    tableId,
    fieldsUi: {
      fieldValues: Object.entries(fields).map(([fieldId, fieldValue]) => ({ fieldId, fieldValue })),
    },
  };
}

function mainPatch(wf) {
  wf.name = 'Simplia Chatwoot Leads Interno';
  configureSupabaseGetAll(node(wf, "Lookup Waitlist Signups"), "waitlist_signups");
  const lookupGiveaway = cloneNode(wf, "Lookup Waitlist Signups", "Lookup Giveaway Signups", {
    position: [22848, 7808],
  });
  configureSupabaseGetAll(lookupGiveaway, "giveaway_signups");
  connect(wf, "Lookup Waitlist Signups", [[{ node: "Lookup Giveaway Signups", type: "main", index: 0 }]]);
  connect(wf, "Lookup Giveaway Signups", [[{ node: "Build Waitlist Context", type: "main", index: 0 }]]);

  setCode(wf, "Normalize Waitlist Identity", `
const vars = $('Variables').first().json || {};
const webhook = $('Webhook').first().json.body || {};
const message = webhook.conversation?.messages?.[0] || webhook.messages?.[0] || {};
const sender = webhook.sender || message.sender || webhook.conversation?.messages?.[0]?.sender || {};
const custom = sender.custom_attributes || {};

function normalizePhone(value) {
  let digits = String(value || '').replace(/\\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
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

const rawEmail = String(formEmailRaw || sender.email || custom.correo || webhook.conversation?.contact_inbox?.contact?.email || '')
  .trim().toLowerCase();
const email = /^[a-z0-9._+-]+@[a-z0-9.-]+\\.[a-z]{2,63}$/.test(rawEmail) ? rawEmail : '';
const phone = normalizePhone(formPhone || vars.telephone || vars.cellphone || sender.phone_number || custom.cellphone || custom.celular);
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
    whatsapp: selected?.whatsapp || selectedGiveaway.whatsapp || '',
    giveaway_registered: true,
  } }];
}

if (waitlistPhoneMatch && waitlistEmailMatch && waitlistPhoneMatch.id !== waitlistEmailMatch.id) {
  return [{ json: {
    ...identity,
    waitlist_state: 'conflict',
    phone_signup_id: waitlistPhoneMatch.id,
    email_signup_id: waitlistEmailMatch.id,
    masked_name: maskName(waitlistPhoneMatch.full_name),
    masked_email: maskEmail(waitlistPhoneMatch.email),
  } }];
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
  whatsapp: selected.whatsapp || '',
  accepted_privacy: selected.accepted_privacy === true,
  wants_webinar: selected.wants_webinar === true,
  giveaway_registered: false,
  masked_name: maskName(selected.full_name),
  masked_email: maskEmail(selected.email),
} }];
`);

  setCode(wf, "Compose Deterministic Waitlist W1", `
const context = $('Build Waitlist Context').first().json || {};
if (context.is_form_lead) {
  return [{ json: {
    ...$json,
    output: [
      '[[WAITLIST_REGISTER]]',
      'full_name: ' + context.form_full_name,
      'company: Pendiente',
      'email: ' + context.form_email,
      'whatsapp: ' + context.form_phone,
      'accepted_privacy: true',
      'identity_confirmed: true',
      'source: form',
      '[[/WAITLIST_REGISTER]]',
    ].join('\\n')
  } }];
}
const message = '👋 Una pregunta rapida: cuando un lead escribe y nadie responde a tiempo, muchas oportunidades se pierden.\\n\\n'
  + '🚀 SimpliaLeads ayuda a captar, responder y dar seguimiento automatico a tus leads por WhatsApp, sin que tu equipo tenga que perseguir cada conversacion.\\n\\n'
  + 'El 28 de octubre de 2026 a las 19:00, hora Ecuador, mostraremos Simplia Waitlist en vivo 🗓️\\n\\n'
  + '¿Quieres que reserve tu cupo? Puedes responder con tus propias palabras, por ejemplo: “si, quiero reservarlo” o “por ahora no”.';
return [{ json: { ...$json, output: message + '\\n[[WAITLIST_W1]]' } }];
`);

  setCode(wf, "Parse Waitlist Action", `
const originalRaw = String($json.output ?? $json.text ?? $json.response ?? '');
const w1Marker = /\\[\\[WAITLIST_W1\\]\\]/gi;
const rejectedMarker = /\\[\\[WAITLIST_REJECTED\\]\\]/gi;
const hasW1 = w1Marker.test(originalRaw);
const hasRejected = rejectedMarker.test(originalRaw);
let raw = originalRaw.replace(w1Marker, '').replace(rejectedMarker, '').trim();
const confirmedMarker = /\\[\\[WAITLIST_CONFIRMED_NOTICE\\]\\]/i;
if (confirmedMarker.test(raw)) {
  return [{ json: { ...$json, output: raw.replace(confirmedMarker, '').trim(), waitlist_action: 'confirmed_notice', waitlist_w1: hasW1, waitlist_rejected: hasRejected } }];
}

if (/\\[\\[GIVEAWAY_REGISTER\\]\\][\\s\\S]*?\\[\\[\\/GIVEAWAY_REGISTER\\]\\]/i.test(raw)) {
  return [{ json: {
    ...$json,
    output: raw.replace(/\\[\\[GIVEAWAY_REGISTER\\]\\][\\s\\S]*?\\[\\[\\/GIVEAWAY_REGISTER\\]\\]/i, '').trim(),
    waitlist_action: 'giveaway_register',
    waitlist_w1: hasW1,
    waitlist_rejected: hasRejected,
  } }];
}

const match = raw.match(/\\[\\[WAITLIST_REGISTER\\]\\]([\\s\\S]*?)\\[\\[\\/WAITLIST_REGISTER\\]\\]/i);
if (!match) {
  return [{ json: { ...$json, output: raw, waitlist_action: hasRejected ? 'rejected' : 'none', waitlist_w1: hasW1, waitlist_rejected: hasRejected } }];
}

const values = {};
for (const line of match[1].split(/\\r?\\n/)) {
  const separator = line.indexOf(':');
  if (separator < 0) continue;
  const key = line.slice(0, separator).trim().toLowerCase();
  const value = line.slice(separator + 1).trim();
  values[key] = value;
}

const cleaned = raw.replace(match[0], '').trim();
return [{ json: { ...$json, output: cleaned, waitlist_action: 'register', waitlist_w1: hasW1, waitlist_rejected: hasRejected, waitlist_registration: values } }];
`);

  setCode(wf, "Normalize Waitlist Registration", `
const action = $json.waitlist_registration || {};
const context = $('Build Waitlist Context').first().json || {};

function normalizePhone(value) {
  let digits = String(value || '').replace(/\\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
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
if (fullName.split(/\\s+/).filter(Boolean).length < 1) errors.push('nombre');
if (!/^[a-z0-9._+-]+@[a-z0-9.-]+\\.[a-z]{2,63}$/.test(email)) errors.push('correo valido');
if (whatsapp.length < 9 || whatsapp.length > 15) errors.push('telefono valido');
if (!accepted) errors.push('consentimiento');

return [{ json: {
  full_name: fullName,
  company,
  job_title: 'No indicado',
  email,
  whatsapp,
  accepted_privacy: accepted,
  identity_confirmed: identityConfirmed,
  registration_source: source,
  main_channel: context.channel || '',
  validation_error: errors.join(', '),
} }];
`);

  configureSupabaseGetAll(node(wf, "Recheck Waitlist Before Save"), "waitlist_signups");
  const recheckGiveaway = cloneNode(wf, "Lookup Giveaway Signups", "Recheck Giveaway Before Save", {
    position: [33776, 7808],
  });
  configureSupabaseGetAll(recheckGiveaway, "giveaway_signups");
  connect(wf, "Recheck Waitlist Before Save", [[{ node: "Recheck Giveaway Before Save", type: "main", index: 0 }]]);
  connect(wf, "Recheck Giveaway Before Save", [[{ node: "Resolve Waitlist Save", type: "main", index: 0 }]]);

  setCode(wf, "Resolve Waitlist Save", `
const data = $('Normalize Waitlist Registration').first().json;
const waitlistRows = $('Recheck Waitlist Before Save').all().map(item => item.json || {});
const giveawayRows = $('Recheck Giveaway Before Save').all().map(item => item.json || {});
const errorRow = [...waitlistRows, ...giveawayRows].find(row => row.error);

function normalizePhone(value) {
  let digits = String(value || '').replace(/\\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith('0')) digits = '593' + digits.slice(1);
  if (digits.length === 9 && digits.startsWith('9')) digits = '593' + digits;
  return digits;
}
function maskEmail(value) {
  const [local, domain] = String(value || '').split('@');
  return local && domain ? local.slice(0, 1) + '***@' + domain : '';
}
function maskName(value) {
  return String(value || '').trim().split(/\\s+/).map(part => part ? part[0] + '*'.repeat(Math.min(Math.max(part.length - 1, 1), 4)) : '').join(' ');
}

if (errorRow) {
  return [{ json: { ...data, save_mode: 'error', error_node: 'Recheck Waitlist/Giveaway Before Save', error_message: String(errorRow.error) } }];
}

const validWaitlist = waitlistRows.filter(row => row.id);
const validGiveaway = giveawayRows.filter(row => row.id);
const phoneMatch = validWaitlist.find(row => normalizePhone(row.whatsapp) === data.whatsapp);
const emailMatch = validWaitlist.find(row => String(row.email || '').trim().toLowerCase() === data.email);
const giveawayMatch = validGiveaway.find(row => normalizePhone(row.whatsapp) === data.whatsapp || String(row.email || '').trim().toLowerCase() === data.email);

if (giveawayMatch) {
  return [{ json: { ...data, save_mode: 'skip_duplicate', giveaway_signup_id: giveawayMatch.id, signup_id: giveawayMatch.waitlist_signup_id || null } }];
}

if (phoneMatch && emailMatch && phoneMatch.id !== emailMatch.id) {
  if (!data.identity_confirmed) {
    return [{ json: { ...data, save_mode: 'conflict', masked_name: maskName(phoneMatch.full_name), masked_email: maskEmail(phoneMatch.email) } }];
  }
  return [{ json: { ...data, save_mode: 'update', signup_id: phoneMatch.id, email: phoneMatch.email, company: data.company || phoneMatch.company || 'Pendiente' } }];
}

const selected = phoneMatch || emailMatch;
return [{ json: {
  ...data,
  save_mode: selected ? 'update' : 'create',
  signup_id: selected?.id || null,
  company: data.company || selected?.company || 'Pendiente',
} }];
`);

  node(wf, "Create Waitlist Signup").parameters.fieldsUi.fieldValues = node(wf, "Create Waitlist Signup").parameters.fieldsUi.fieldValues.map((field) =>
    field.fieldId === "company" ? { ...field, fieldValue: "={{ $json.company || 'Pendiente' }}" } : field
  );
  node(wf, "Update Waitlist Signup").parameters.fieldsUi.fieldValues = node(wf, "Update Waitlist Signup").parameters.fieldsUi.fieldValues.map((field) =>
    field.fieldId === "company" ? { ...field, fieldValue: "={{ $json.company || 'Pendiente' }}" } : field
  );

  setCode(wf, "Evaluate Waitlist Save", `
const source = $input.first().json || {};
const resolved = $('Resolve Waitlist Save').first().json || {};
const error = source.error || null;
const duplicateSave = /duplicate key value violates unique constraint .*?(waitlist_signups_(email|whatsapp)_key|email_key|whatsapp_key)/i.test(String(error || ''));
return [{ json: {
  ...resolved,
  signup_id: source.id || resolved.signup_id || null,
  waitlist_save_success: (!error || duplicateSave) && Boolean(source.id || resolved.signup_id || resolved.save_mode === 'skip_duplicate' || duplicateSave),
  error_node: error && !duplicateSave ? 'Save Waitlist Signup' : null,
  error_message: error && !duplicateSave ? String(error) : null,
  duplicate_save: duplicateSave,
} }];
`);

  setCode(wf, "Compose Waitlist Confirmation", `
const data = $('Evaluate Waitlist Save').first().json || {};
const firstName = String(data.full_name || '').trim().split(/\\s+/)[0] || '';
if (data.registration_source === 'form') {
  const part1 = '¡Perfecto, ' + (firstName || 'tu registro') + '! 🎉\\n\\n'
    + 'Tu registro en la waitlist de SimpliaLeads quedo confirmado para el 28 de octubre de 2026 a las 19:00, hora Ecuador 🗓️\\n\\n'
    + 'Ademas, puedes participar en el giveaway de Simplia y ganar una consultoria gratuita y un curso practico de IA 🎁🤖\\n\\n'
    + '¿Quieres participar? Respondeme “si, quiero participar” o “no, gracias” 😊';
  return [{ json: { part_1: part1, part_2: '', part_3: '', part_4: '', part_5: '' } }];
}
const vars = $('Variables').first().json || {};
const linkLine = vars.waitlist_event_url ? '\\nEnlace del evento: ' + vars.waitlist_event_url : '';
const part1 = '¡Listo' + (firstName ? ', ' + firstName : '') + '! ✅\\n\\nSu cupo en Simplia Waitlist quedo confirmado para el 28 de octubre de 2026 a las 19:00, hora Ecuador 🗓️' + linkLine;
const part2 = 'Ahora puedo mostrarte como Simplia ayuda a captar, atender y convertir mas oportunidades comerciales 🚀\\n\\n¿Que te interesa conocer primero: captacion de leads, automatizacion de WhatsApp o seguimiento comercial?';
return [{ json: { part_1: part1, part_2: part2, part_3: '', part_4: '', part_5: '' } }];
`);

  setCode(wf, "Compose Existing Waitlist Confirmation", `
return [{ json: { part_1: '', part_2: '', part_3: '', part_4: '', part_5: '' } }];
`);

  const giveawayReady = cloneNode(wf, "Waitlist Registration Ready?", "Giveaway Registration Ready?", {
    position: [30904, 7808],
  });
  giveawayReady.parameters.conditions.conditions[0].leftValue = "={{ $json.waitlist_action }}";
  giveawayReady.parameters.conditions.conditions[0].rightValue = "giveaway_register";
  replaceConnectionTarget(wf, "Waitlist Confirmed Notice?", "Waitlist Registration Ready?", "Giveaway Registration Ready?");
  connect(wf, "Giveaway Registration Ready?", [
    [{ node: "Normalize Giveaway Registration", type: "main", index: 0 }],
    [{ node: "Waitlist Registration Ready?", type: "main", index: 0 }],
  ]);

  const normalizeGiveaway = cloneNode(wf, "Normalize Waitlist Registration", "Normalize Giveaway Registration", {
    position: [31624, 7600],
  });
  setCode(wf, "Normalize Giveaway Registration", `
const context = $('Build Waitlist Context').first().json || {};
function normalizePhone(value) {
  let digits = String(value || '').replace(/\\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith('0')) digits = '593' + digits.slice(1);
  if (digits.length === 9 && digits.startsWith('9')) digits = '593' + digits;
  return digits;
}
return [{ json: {
  full_name: context.full_name || context.form_full_name || 'Pendiente',
  company: context.company || 'Pendiente',
  job_title: context.job_title || 'No indicado',
  email: String(context.email || context.normalized_email || context.form_email || '').trim().toLowerCase(),
  whatsapp: normalizePhone(context.whatsapp || context.normalized_phone || context.form_phone),
  accepted_privacy: true,
  source_page: '/giveaway',
  waitlist_signup_id: context.signup_id || null,
} }];
`);

  const recheckGiveawayOnly = cloneNode(wf, "Lookup Giveaway Signups", "Recheck Giveaway Signup", {
    position: [32344, 7600],
  });
  configureSupabaseGetAll(recheckGiveawayOnly, "giveaway_signups");
  const resolveGiveaway = cloneNode(wf, "Resolve Waitlist Save", "Resolve Giveaway Save", {
    position: [33064, 7600],
  });
  setCode(wf, "Resolve Giveaway Save", `
const data = $('Normalize Giveaway Registration').first().json || {};
const rows = $('Recheck Giveaway Signup').all().map(item => item.json || {});
function normalizePhone(value) {
  let digits = String(value || '').replace(/\\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith('0')) digits = '593' + digits.slice(1);
  if (digits.length === 9 && digits.startsWith('9')) digits = '593' + digits;
  return digits;
}
const errorRow = rows.find(row => row.error);
if (errorRow) return [{ json: { ...data, giveaway_save_mode: 'error', error_message: String(errorRow.error) } }];
const match = rows.find(row => row.id && (normalizePhone(row.whatsapp) === data.whatsapp || String(row.email || '').trim().toLowerCase() === data.email));
return [{ json: { ...data, giveaway_save_mode: match ? 'exists' : 'create', giveaway_signup_id: match?.id || null } }];
`);
  const giveawayExists = cloneNode(wf, "Waitlist Record Exists?", "Giveaway Record Exists?", {
    position: [33784, 7600],
  });
  giveawayExists.parameters.conditions.conditions[0].leftValue = "={{ $json.giveaway_save_mode }}";
  giveawayExists.parameters.conditions.conditions[0].rightValue = "exists";
  const createGiveaway = cloneNode(wf, "Create Waitlist Signup", "Create Giveaway Signup", {
    position: [34504, 7800],
  });
  configureSupabaseCreate(createGiveaway, "giveaway_signups", {
    full_name: "={{ $json.full_name }}",
    company: "={{ $json.company || 'Pendiente' }}",
    job_title: "={{ $json.job_title || 'No indicado' }}",
    email: "={{ $json.email }}",
    whatsapp: "={{ $json.whatsapp }}",
    accepted_privacy: "={{ true }}",
    source_page: "={{ '/giveaway' }}",
    waitlist_signup_id: "={{ $json.waitlist_signup_id }}",
    waitlist_status: "={{ $json.waitlist_signup_id ? 'enrolled' : 'pending' }}",
    waitlist_enrolled_at: "={{ $json.waitlist_signup_id ? $now.toISO() : null }}",
  });
  const composeGiveaway = cloneNode(wf, "Compose Waitlist Confirmation", "Compose Giveaway Confirmation", {
    position: [35224, 7600],
  });
  setCode(wf, "Compose Giveaway Confirmation", `
const created = $input.first().json || {};
const resolved = $('Resolve Giveaway Save').first().json || {};
const ok = Boolean(created.id || resolved.giveaway_signup_id);
const message = ok
  ? '¡Excelente! 🎉\\n\\nTu participacion en el giveaway quedo registrada correctamente ✅\\n\\nAhora cuentame, ¿que te interesa conocer primero sobre Simplia? 🚀\\n\\nPuedes preguntarme por captacion de leads, automatizacion de WhatsApp o seguimiento comercial.'
  : 'Gracias por confirmarlo 😊\\n\\nTu cupo en la waitlist se mantiene reservado ✅\\n\\nAhora puedo ayudarte a conocer como Simplia puede mejorar el seguimiento comercial y automatizar conversaciones 🚀';
return [{ json: { part_1: message, part_2: '', part_3: '', part_4: '', part_5: '' } }];
`);

  connect(wf, "Normalize Giveaway Registration", [[{ node: "Recheck Giveaway Signup", type: "main", index: 0 }]]);
  connect(wf, "Recheck Giveaway Signup", [[{ node: "Resolve Giveaway Save", type: "main", index: 0 }]]);
  connect(wf, "Resolve Giveaway Save", [[{ node: "Giveaway Record Exists?", type: "main", index: 0 }]]);
  connect(wf, "Giveaway Record Exists?", [
    [{ node: "Compose Giveaway Confirmation", type: "main", index: 0 }],
    [{ node: "Create Giveaway Signup", type: "main", index: 0 }],
  ]);
  connect(wf, "Create Giveaway Signup", [[{ node: "Compose Giveaway Confirmation", type: "main", index: 0 }]]);
  connect(wf, "Compose Giveaway Confirmation", [[{ node: "Waitlist Response Collector", type: "main", index: 0 }]]);

  const controlledError = node(wf, "Build Waitlist Controlled Error");
  controlledError.parameters.jsCode = String(controlledError.parameters.jsCode || '')
    .replaceAll("workflow_name: 'Simplia Chatwoot'", "workflow_name: 'Simplia Chatwoot Leads Interno'");
  const errorEmail = node(wf, "Notify Waitlist Error by Email");
  errorEmail.parameters.subject = "=[SimpliaLeads] Error controlado en Simplia Chatwoot Leads Interno";
  errorEmail.parameters.message = "=<p>Ocurrio un error controlado en <strong>Simplia Chatwoot Leads Interno</strong>.</p><p>Nodo: {{ $('Build Waitlist Controlled Error').item.json.node_name }}</p><p>Hora Ecuador: {{ $('Build Waitlist Controlled Error').item.json.local_time }}</p><p>Mensaje: {{ $('Build Waitlist Controlled Error').item.json.error_message }}</p>";

  patchPrompt(wf);
}

const cleanForUpdate = (wf) => {
  return {
    name: wf.name,
    nodes: wf.nodes,
    connections: wf.connections,
    settings: wf.settings || { executionOrder: "v1" },
  };
};

const wf = await api(`/workflows/${WORKFLOW_ID}`);
await mkdir(path.resolve("scripts", ".n8n_backups"), { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const backupPath = path.resolve("scripts", ".n8n_backups", `simplia_chatwoot_pre_waitlist_giveaway_${stamp}.json`);
await writeFile(backupPath, JSON.stringify(wf, null, 2), "utf8");

mainPatch(wf);

const checks = [
  node(wf, "Lookup Giveaway Signups"),
  node(wf, "Recheck Giveaway Before Save"),
  node(wf, "Giveaway Registration Ready?"),
  node(wf, "Create Giveaway Signup"),
  node(wf, "Compose Giveaway Confirmation"),
];

console.log(`Backup escrito: ${backupPath}`);
console.log(`Nodos verificados: ${checks.map((n) => n.name).join(", ")}`);
console.log(`Modo: ${APPLY ? "APPLY" : "DRY-RUN"}`);

if (APPLY) {
  const updated = await api(`/workflows/${WORKFLOW_ID}`, {
    method: "PUT",
    body: JSON.stringify(cleanForUpdate(wf)),
  });
  console.log(`Workflow actualizado: ${updated.id} - ${updated.name}`);
} else {
  console.log("Dry-run OK. Ejecuta con --apply para actualizar n8n.");
}
