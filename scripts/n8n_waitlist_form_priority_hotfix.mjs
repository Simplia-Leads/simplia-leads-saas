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

function putBody(wf) {
  return {
    name: wf.name,
    nodes: wf.nodes,
    connections: wf.connections,
    settings: wf.settings || { executionOrder: "v1" },
  };
}

function patch(wf) {
  const formGate = cloneNode(wf, "New Waitlist Invitation?", "Form Lead Detected?", {
    position: [27312, 8000],
  });
  formGate.parameters.conditions.conditions = [{
    id: "form-lead-detected",
    leftValue: "={{ String($('Build Waitlist Context').first().json.is_form_lead === true) }}",
    rightValue: "true",
    operator: { type: "string", operation: "equals" },
  }];

  replaceEdge(wf, "Waitlist Conflict Follow-up?", "New Waitlist Invitation?", "Form Lead Detected?");
  connect(wf, "Form Lead Detected?", [
    [{ node: "Compose Deterministic Waitlist W1", type: "main", index: 0 }],
    [{ node: "New Waitlist Invitation?", type: "main", index: 0 }],
  ]);

  setCode(wf, "Detect Waitlist Reply Intent", `
const context = $('Build Waitlist Context').first().json || {};
const text = String($('Message & Date').first().json.message || '').trim();
const plain = text.toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');
const affirmative = /\\b(si|ok|okay|oki|bueno|claro|dale|listo|perfecto|acepto|quiero|me interesa|de una|va|porfa|por favor)\\b/i.test(plain);
const negative = /\\b(no|nop|no gracias|no deseo|ahora no|despues|luego|mas tarde|prefiero que no)\\b/i.test(plain);
const pending = context.waitlist_offer_pending === true;
const interestPending = context.waitlist_interest_pending === true;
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
  output = 'Hola, soy el asistente de Simplia Consulting.\\n\\nPuedo ayudarle con informacion sobre nuestras soluciones para automatizar captacion, seguimiento, cobranza y procesos comerciales con IA.\\n\\nSobre que le gustaria conversar?\\n1. SimpliaLeads: captacion y seguimiento de leads por WhatsApp.\\n2. SimpliaCollect: cobranza y recuperacion de cartera.\\n3. Consultoria o automatizaciones personalizadas.';
} else if (interestPending && affirmative && !negative) {
  outcome = 'consent_accepted';
  output = [
    'Gracias. Para registrar su cupo en Simplia Waitlist, envieme por favor estos datos:',
    '',
    'Nombre y apellido',
    'Correo electronico',
    'Numero de WhatsApp',
    'Empresa'
  ].join('\\n');
}

return [{
  json: {
    ...$json,
    output,
    waitlist_reply_intent: Boolean(outcome),
    waitlist_reply_outcome: outcome,
    waitlist_offer_pending_next: outcome ? 'false' : '',
    waitlist_interest_pending_next: outcome === 'accepted' || outcome === 'consent_accepted' ? 'true' : 'false',
    waitlist_data_pending_next: outcome === 'consent_accepted' ? 'true' : ''
  }
}];
`);

  const persistReply = node(wf, "Persist Waitlist Reply State");
  persistReply.parameters.jsonBody = `={
  "custom_attributes": {
    "waitlist_offer_pending": "{{ $('Detect Waitlist Reply Intent').first().json.waitlist_offer_pending_next }}",
    "waitlist_interest_pending": "{{ $('Detect Waitlist Reply Intent').first().json.waitlist_interest_pending_next }}",
    "waitlist_data_pending": "{{ $('Detect Waitlist Reply Intent').first().json.waitlist_data_pending_next }}"
  }
}`;

  const normalize = node(wf, "Normalize Waitlist Identity").parameters.jsCode;
  if (!normalize.includes("waitlist_data_pending")) {
    setCode(wf, "Normalize Waitlist Identity", normalize.replace(
      "waitlist_interest_pending: boolAttr(custom.waitlist_interest_pending),",
      "waitlist_interest_pending: boolAttr(custom.waitlist_interest_pending),\n  waitlist_data_pending: boolAttr(custom.waitlist_data_pending),"
    ));
  }

  const promptNode = node(wf, "AI Agent Conversational");
  const prompt = promptNode.parameters.options.systemMessage;
  if (!prompt.includes("waitlist_data_pending")) {
    promptNode.parameters.options.systemMessage = prompt.replace(
      "REGLA RESPUESTA WAITLIST",
      "REGLA DATOS WAITLIST\n- Si waitlist_interest_pending o waitlist_data_pending es true, estas en flujo de Simplia Waitlist, no en agendamiento de reunion.\n- Si el usuario ya acepto autorizacion de waitlist, no vuelvas a pedir autorizacion para agendar ni cambies al flujo de reunion.\n- En ese estado debes pedir o completar full_name, email, whatsapp y company para devolver [[WAITLIST_REGISTER]] con accepted_privacy true cuando esten completos.\n\nREGLA RESPUESTA WAITLIST"
    );
  }
}

const wf = await api(`/workflows/${WORKFLOW_ID}`);
await mkdir(path.resolve("scripts", ".n8n_backups"), { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const backupPath = path.resolve("scripts", ".n8n_backups", `simplia_chatwoot_pre_form_priority_hotfix_${stamp}.json`);
await writeFile(backupPath, JSON.stringify(wf, null, 2), "utf8");

patch(wf);

const checks = [
  "Form Lead Detected?",
  "Compose Deterministic Waitlist W1",
  "Detect Waitlist Reply Intent",
  "Persist Waitlist Reply State",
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
