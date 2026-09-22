import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const base = (process.env.N8N_BASE_URL || "https://primary-production-407f7.up.railway.app").replace(/\/$/, "");
const token = process.env.N8N_API_TOKEN || "";
const id = "Bxn74jUny6sLrAa6";
const apply = process.argv.includes("--apply");

async function api(route, options = {}) {
  const response = await fetch(base + "/api/v1" + route, {
    ...options,
    headers: { "X-N8N-API-KEY": token, "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const text = await response.text();
  const body = text ? JSON.parse(text) : null;
  if (!response.ok) throw new Error(`${response.status}: ${text}`);
  return body;
}

const workflow = await api(`/workflows/${id}`);
const loadWaitlist = workflow.nodes.find((node) => node.name === "Load Waitlist Signups");
const build = workflow.nodes.find((node) => node.name === "Build Reminder Candidates");
if (!loadWaitlist || !build) throw new Error("No se encontraron los nodos del workflow de recordatorios");

let loadGiveaway = workflow.nodes.find((node) => node.name === "Load Giveaway Signups");
if (!loadGiveaway) {
  loadGiveaway = {
    ...structuredClone(loadWaitlist),
    id: "waitlist-campaign-load-giveaway",
    name: "Load Giveaway Signups",
    position: [loadWaitlist.position[0], loadWaitlist.position[1] + 180],
    parameters: { ...structuredClone(loadWaitlist.parameters), tableId: "giveaway_signups" },
  };
  workflow.nodes.push(loadGiveaway);
}

const source = build.parameters.jsCode;
const oldSignups = "const signups = $input.all().map(item => item.json || {}).filter(row => row.id);";
const newSignups = `const signups = $('Load Waitlist Signups').all().map(item => item.json || {}).filter(row => row.id);
const giveawaySignups = $('Load Giveaway Signups').all().map(item => item.json || {}).filter(row => row.id);
function registered(signup, rows) {
  const signupPhone = phone(signup.whatsapp);
  const signupEmail = email(signup.email);
  return rows.some(row => (signupPhone && phone(row.whatsapp) === signupPhone)
    || (signupEmail && email(row.email) === signupEmail));
}`;
if (source.includes(oldSignups) && !source.includes("const giveawaySignups")) {
  build.parameters.jsCode = source.replace(oldSignups, newSignups);
}
const updated = build.parameters.jsCode;
const skipAnchor = "if (!state.w1_sent_at || state.waitlist_rejected_at) continue;";
const skipReplacement = "if (!state.w1_sent_at || state.waitlist_rejected_at) continue;\n  if (registered(state, signups) || registered(state, giveawaySignups)) continue;";
if (updated.includes(skipAnchor) && !updated.includes("registered(state, giveawaySignups)")) {
  build.parameters.jsCode = updated.replace(skipAnchor, skipReplacement);
}
const w4Anchor = "if (!(signup.accepted_privacy === true && signup.wants_webinar === true)) continue;";
const w4Replacement = "if (!(signup.accepted_privacy === true && signup.wants_webinar === true)) continue;\n    if (registered(signup, giveawaySignups)) continue;";
if (build.parameters.jsCode.includes(w4Anchor) && !build.parameters.jsCode.includes("registered(signup, giveawaySignups)")) {
  build.parameters.jsCode = build.parameters.jsCode.replace(w4Anchor, w4Replacement);
}

// El reclamo debe ser exclusivo antes de enviar. Sin este filtro, dos ticks
// concurrentes pueden actualizar la misma fila y publicar el mismo mensaje.
for (const node of workflow.nodes) {
  if (node.name === "Claim W2") {
    node.parameters.filterString = "={{ 'id=eq.' + $json.state_id + '&w2_sent_at=is.null&w2_claimed_at=is.null' }}";
  }
  if (node.name === "Claim W3") {
    node.parameters.filterString = "={{ 'id=eq.' + $json.state_id + '&w3_sent_at=is.null&w3_claimed_at=is.null' }}";
  }
  if (node.name === "Claim W3 Chat") {
    node.parameters.filterString = "={{ 'id=eq.' + $json.state_id + '&w3_chat_sent_at=is.null&w3_chat_claimed_at=is.null' }}";
  }
}

// Con el cron cada 30 minutos, abrir W3 a las 22:30 evita que el siguiente
// tick llegue demasiado cerca o después de la ventana de 24 horas.
const w3Threshold = "ageHours >= 23 && ageHours < 24";
const saferW3Threshold = "ageHours >= 22.5 && ageHours < 24";
build.parameters.jsCode = build.parameters.jsCode.replaceAll(w3Threshold, saferW3Threshold);

// W3 se entrega exclusivamente como mensaje de Chatwoot; no se usa la
// plantilla de WhatsApp para este flujo.
build.parameters.jsCode = build.parameters.jsCode.replace(
  /\n  if \(ageHours >= 24 && now < eventAt && !state\.w3_sent_at[\s\S]*?\n  \}\n\}/,
  "\n}",
);
workflow.connections["Route Reminder"].main[2] = [];

// W2 y W3 son pasos distintos: cada uno se envía una sola vez por lead.
const w3Gate = "if (ageHours >= 23 && ageHours < 24 && !state.w3_chat_sent_at && claimOpen(state.w3_chat_claimed_at)";
if (build.parameters.jsCode.includes("!state.w2_sent_at && !state.w2_claimed_at && !state.w3_chat_sent_at")) {
  build.parameters.jsCode = build.parameters.jsCode.replace(
    "if (ageHours >= 23 && ageHours < 24 && !state.w2_sent_at && !state.w2_claimed_at && !state.w3_chat_sent_at && claimOpen(state.w3_chat_claimed_at)",
    w3Gate,
  );
}
const w3TemplateGate = "if (ageHours >= 24 && now < eventAt && !state.w3_sent_at && claimOpen(state.w3_claimed_at)";
const blockedW3TemplateGate = "if (ageHours >= 24 && now < eventAt && !state.w2_sent_at && !state.w2_claimed_at && !state.w3_sent_at && claimOpen(state.w3_claimed_at)";
if (build.parameters.jsCode.includes(blockedW3TemplateGate)) {
  build.parameters.jsCode = build.parameters.jsCode.replace(
    blockedW3TemplateGate,
    w3TemplateGate,
  );
}

// Una misma conversacion/etapa solo puede entrar una vez al envio, aunque la
// lectura de estados o signups devuelva items repetidos en el mismo tick.
const dedupe = `const uniqueCandidates = new Map();
for (const item of candidates) {
  const value = item.json || {};
  const key = String(value.state_id || value.contact_key || value.conversation_id || '') + ':' + String(value.action || '');
  if (!uniqueCandidates.has(key)) uniqueCandidates.set(key, item);
}
return [...uniqueCandidates.values()];`;
build.parameters.jsCode = build.parameters.jsCode.replace("return candidates;", dedupe);

workflow.connections["Load Waitlist Signups"].main[0] = [{ node: "Load Giveaway Signups", type: "main", index: 0 }];
workflow.connections["Load Giveaway Signups"] = { main: [[{ node: "Build Reminder Candidates", type: "main", index: 0 }]] };

await mkdir(path.resolve("scripts", ".n8n_backups"), { recursive: true });
const backup = path.resolve("scripts", ".n8n_backups", `waitlist_campaign_pre_registration_gate_${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
await writeFile(backup, JSON.stringify(workflow, null, 2));
console.log(`Backup escrito: ${backup}`);
console.log(`Modo: ${apply ? "APPLY" : "DRY-RUN"}`);
if (apply) {
  const saved = await api(`/workflows/${id}`, {
    method: "PUT",
    body: JSON.stringify({ name: workflow.name, nodes: workflow.nodes, connections: workflow.connections, settings: workflow.settings || { executionOrder: "v1" } }),
  });
  console.log(`Workflow actualizado: ${saved.id}`);
}
