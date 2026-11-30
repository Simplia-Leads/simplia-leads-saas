// Controlled Brand V2 migration for the email-producing nodes in the two live
// appointment workflows. This script never invents a workflow from an old
// export: apply/snapshot always start with a fresh GET and abort if any expected
// node or safety invariant is missing.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const BASE = (process.env.N8N_BASE_URL || "https://n8n-padre.simpliaconsulting.com").replace(/\/$/, "");
const TOKEN = process.env.N8N_API_TOKEN || "";
const BACKUP_DIR = path.resolve("scripts/.n8n_backups");
const WORKFLOWS = [
  { key: "citas", id: "AxLLw9gXslVlv4Mn" },
  { key: "reuniones", id: "wPpki2jnvFZNInw3" },
];
const EXPECTED_ERROR_WORKFLOW = "lwvhKbhFCKEPXJth";
const OLD_COLORS = /#152252|#203885|#f8c630|#0b63f6|#0069ed/i;

const sha = (value) => createHash("sha256").update(typeof value === "string" ? value : JSON.stringify(value)).digest("hex");
const clone = (value) => JSON.parse(JSON.stringify(value));
const stable = (value) => JSON.stringify(value, Object.keys(value || {}).sort());

const api = async (pathname, init = {}) => {
  if (!TOKEN) throw new Error("Falta N8N_API_TOKEN. Debe proporcionarse mediante variable de entorno.");
  const response = await fetch(`${BASE}/api/v1${pathname}`, {
    ...init,
    headers: { "X-N8N-API-KEY": TOKEN, "Content-Type": "application/json", ...(init.headers || {}) },
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`${init.method || "GET"} ${pathname} -> HTTP ${response.status}: ${body.slice(0, 300)}`);
  return body ? JSON.parse(body) : null;
};

const field = (node, name) => {
  const values = node?.parameters?.assignments?.assignments;
  if (!Array.isArray(values)) throw new Error(`El nodo ${node?.name || "desconocido"} ya no tiene assignments.`);
  const result = values.find((item) => item.name === name);
  if (!result) throw new Error(`Falta el campo ${name} en ${node.name}.`);
  return result;
};

const emailShell = ({ brand, eyebrow, title, intro, rows = [], cta, note, cobrand = false }) => {
  const rowHtml = rows.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;border:1px solid #DFDDED;border-radius:12px;background:#FBFAFF;">${rows.map(([label, value]) => `<tr><td style="padding:9px 14px;color:#5F6F8C;font-size:13px;vertical-align:top;">${label}</td><td style="padding:9px 14px;color:#071D4F;font-size:14px;font-weight:600;text-align:right;">${value}</td></tr>`).join("")}</table>`
    : "";
  const ctaHtml = cta ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 8px;"><tr><td style="border-radius:12px;background:#773AFB;background-image:linear-gradient(135deg,#773AFB,#8F64F4);"><a href="${cta.url}" style="display:inline-block;min-height:44px;box-sizing:border-box;padding:14px 24px;color:#FFFFFF;text-decoration:none;font-weight:700;border-radius:12px;">${cta.label}</a></td></tr></table>` : "";
  const header = cobrand
    ? `<p style="margin:0;color:#071D4F;font-size:20px;font-weight:800;">${brand}</p>`
    : `<img src="https://simplialeads.com/brand/simplia-email-wordmark.png" width="156" height="50" alt="Simplia" style="display:block;width:156px;height:auto;border:0;color:#071D4F;font-size:20px;font-weight:800;">`;
  const footer = cobrand ? "Gestionado con SimpliaLeads" : "SimpliaLeads · Agentes IA para empresas";
  return `=<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>@media(max-width:620px){.sl-p{padding:24px 20px!important}.sl-s{padding:16px 10px!important}}</style></head><body style="margin:0;background:#F5F5F8;font-family:Arial,Helvetica,sans-serif;"><div style="display:none;max-height:0;overflow:hidden;opacity:0;">${intro}</div><table class="sl-s" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F5F8;padding:30px 16px;"><tr><td align="center"><table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#FFFFFF;border:1px solid #DFDDED;border-radius:18px;overflow:hidden;"><tr><td class="sl-p" style="padding:24px 34px;border-bottom:1px solid #DFDDED;">${header}</td></tr><tr><td class="sl-p" style="padding:34px;"><p style="margin:0 0 10px;color:#773AFB;font-size:12px;line-height:1.4;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;">${eyebrow}</p><h1 style="margin:0 0 18px;color:#071D4F;font-size:27px;line-height:1.2;">${title}</h1><p style="margin:0 0 16px;color:#5F6F8C;font-size:15px;line-height:1.65;">${intro}</p>${rowHtml}${ctaHtml}${note ? `<p style="margin:22px 0 0;padding:13px 15px;background:#FBFAFF;border:1px solid #DFDDED;border-radius:10px;color:#5F6F8C;font-size:13px;line-height:1.55;">${note}</p>` : ""}</td></tr><tr><td class="sl-p" style="padding:18px 34px;background:#FBFAFF;border-top:1px solid #DFDDED;text-align:center;color:#5F6F8C;font-size:12px;">${footer}</td></tr></table></td></tr></table></body></html>`;
};

const EXPRESSIONS = {
  org: "{{ $('Variables').first().json.organization_name || 'Tu empresa' }}",
  conversation: "{{ $('Variables').first().json.conversation_id }}",
  lead: "{{ $('EXTRACT_CONFIRMATION_TEMPLATE').first().json.output.NombreCompleto || $('EXTRACT_CONFIRMATION_TEMPLATE').first().json.output.full_name || 'Cliente' }}",
  leadEmail: "{{ $('EXTRACT_CONFIRMATION_TEMPLATE').first().json.output.correo || $('EXTRACT_CONFIRMATION_TEMPLATE').first().json.output.email || 'No registrado' }}",
  businessDate: "{{ $('EXTRACT_CONFIRMATION_TEMPLATE').first().json.output.fecha_negocio || $('EXTRACT_CONFIRMATION_TEMPLATE').first().json.output.appointment_date }}",
  businessTime: "{{ $('EXTRACT_CONFIRMATION_TEMPLATE').first().json.output.hora_negocio || $('EXTRACT_CONFIRMATION_TEMPLATE').first().json.output.appointment_time }}",
  userDate: "{{ $('EXTRACT_CONFIRMATION_TEMPLATE').first().json.output.fecha_usuario || $('EXTRACT_CONFIRMATION_TEMPLATE').first().json.output.appointment_date }}",
  userTime: "{{ $('EXTRACT_CONFIRMATION_TEMPLATE').first().json.output.hora_usuario || $('EXTRACT_CONFIRMATION_TEMPLATE').first().json.output.appointment_time }}",
  timezone: "{{ $('Variables').first().json.business_timezone }}",
  meeting: "{{ $('Create an event').first().json.hangoutLink || $('Create an event').first().json.htmlLink }}",
};

const patchSetNode = (workflow, nodeName, subject, html) => {
  const node = workflow.nodes.find((item) => item.name === nodeName);
  if (!node || node.type !== "n8n-nodes-base.set") throw new Error(`Falta el nodo Set esperado: ${nodeName}`);
  field(node, "subject").value = subject;
  field(node, "html").value = html;
};

export const applyEmailBrandV2 = (workflow) => {
  const next = clone(workflow);
  // `Send a message2 Fields` ya no existe desde el 2026-11-30: el aviso de «tiene dudas» lo manda el despachador
  // por SES (TEAM_HANDOFF_GUARD, scripts/n8n_team_handoff_guard_2026-11-30.mjs). Se parchea solo si sigue ahí.
  for (const required of ["Send a message Fields", "Send a message1 Fields"]) {
    if (!next.nodes.some((node) => node.name === required)) throw new Error(`Workflow ${workflow.id}: falta ${required}.`);
  }
  patchSetNode(next, "Send a message Fields",
    `=[SimpliaLeads][Asistente][Error] Conversación ${EXPRESSIONS.conversation}`,
    emailShell({ brand: "SimpliaLeads", eyebrow: "ASISTENTE · ACCIÓN REQUERIDA", title: "No se pudo procesar un mensaje", intro: `La conversación <strong>${EXPRESSIONS.conversation}</strong> necesita revisión manual.`, rows: [["Negocio", EXPRESSIONS.org], ["Conversación", EXPRESSIONS.conversation]], cta: { label: "Abrir conversación", url: "{{ $json.link }}" }, note: "Revisa el contexto y responde desde la bandeja operativa." }));
  patchSetNode(next, "Send a message1 Fields",
    `=[SimpliaLeads][Citas][Cancelada] Conversación ${EXPRESSIONS.conversation}`,
    emailShell({ brand: "SimpliaLeads", eyebrow: "CITAS · CANCELACIÓN", title: "Una cita fue cancelada", intro: "El cliente canceló su cita. Revisa el caso si deseas proponer una nueva fecha.", rows: [["Negocio", EXPRESSIONS.org], ["Conversación", EXPRESSIONS.conversation], ["Contacto / sede", "{{ $('delete quote').first().json.full_name || $('delete quote').first().json.agency || 'No registrado' }}"], ["Fecha", "{{ $('delete quote').first().json.appointment_date }}"], ["Hora", "{{ $('delete quote').first().json.appointment_time }}"]], cta: { label: "Abrir conversación", url: "{{ $json.link }}" } }));
  if (next.nodes.some((node) => node.name === "Send a message2 Fields")) patchSetNode(next, "Send a message2 Fields",
    `=[SimpliaLeads][Asistente][Revisión] Conversación ${EXPRESSIONS.conversation}`,
    emailShell({ brand: "SimpliaLeads", eyebrow: "ASISTENTE · REVISIÓN", title: "Un lead solicita ayuda del equipo", intro: `La conversación <strong>${EXPRESSIONS.conversation}</strong> requiere una respuesta humana.`, rows: [["Negocio", EXPRESSIONS.org], ["Conversación", EXPRESSIONS.conversation]], cta: { label: "Abrir conversación", url: "{{ $json.link }}" }, note: "Responde lo antes posible para mantener activa la oportunidad." }));

  if (next.nodes.some((node) => node.name === "Meeting Email")) {
    patchSetNode(next, "Meeting Email",
      `=Confirmación de tu reunión con ${EXPRESSIONS.org}`,
      emailShell({ brand: EXPRESSIONS.org, cobrand: true, eyebrow: "REUNIÓN CONFIRMADA", title: "Tu reunión está confirmada", intro: `Hola <strong>${EXPRESSIONS.lead}</strong>. Tu reunión quedó agendada correctamente.`, rows: [["Fecha", EXPRESSIONS.userDate], ["Hora", EXPRESSIONS.userTime], ["Plataforma", "{{ $('EXTRACT_CONFIRMATION_TEMPLATE').first().json.output.meeting_platform || 'Google Meet' }}"]], cta: { label: "Abrir reunión", url: EXPRESSIONS.meeting }, note: "Guarda este correo para consultar el enlace cuando lo necesites." }));
    patchSetNode(next, "Business Meeting Email",
      `=[SimpliaLeads][Citas][Confirmada] ${EXPRESSIONS.lead}`,
      emailShell({ brand: "SimpliaLeads", eyebrow: "CITAS · CONFIRMADA", title: "Nueva reunión confirmada", intro: "El evento ya está en el calendario del negocio.", rows: [["Cliente", EXPRESSIONS.lead], ["Correo", EXPRESSIONS.leadEmail], ["Fecha", EXPRESSIONS.businessDate], ["Hora", `${EXPRESSIONS.businessTime} (${EXPRESSIONS.timezone})`]], cta: { label: "Abrir reunión", url: EXPRESSIONS.meeting }, note: "El cliente recibió su propia confirmación con la hora correspondiente." }));
  }
  return next;
};

const snapshotPath = (key) => {
  mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  return path.join(BACKUP_DIR, `${key}_email_brand_v2_${stamp}.json`);
};

const assertSafety = (before, after, { requireLiveErrorWorkflow = true } = {}) => {
  if (before.nodes.length !== after.nodes.length) throw new Error("Cambió el número de nodos.");
  if (JSON.stringify(before.connections) !== JSON.stringify(after.connections)) throw new Error("Cambió el grafo de conexiones.");
  if (before.active !== after.active) throw new Error("Cambió el estado active.");
  if (before.settings?.binaryMode !== after.settings?.binaryMode) throw new Error("Cambió settings.binaryMode.");
  if (requireLiveErrorWorkflow && (before.settings?.errorWorkflow !== EXPECTED_ERROR_WORKFLOW || after.settings?.errorWorkflow !== EXPECTED_ERROR_WORKFLOW)) throw new Error("errorWorkflow no coincide con el manejador técnico esperado.");
  const beforeCredentials = before.nodes.map((node) => [node.id, node.credentials || null]);
  const afterCredentials = after.nodes.map((node) => [node.id, node.credentials || null]);
  if (JSON.stringify(beforeCredentials) !== JSON.stringify(afterCredentials)) throw new Error("Cambió una referencia de credencial.");
  const changed = after.nodes.filter((node, index) => JSON.stringify(node.parameters) !== JSON.stringify(before.nodes[index]?.parameters)).map((node) => node.name);
  const allow = new Set(["Send a message Fields", "Send a message1 Fields", "Send a message2 Fields", "Meeting Email", "Business Meeting Email"]);
  if (!changed.length || changed.some((name) => !allow.has(name))) throw new Error(`Cambio fuera de allowlist: ${changed.join(", ") || "ninguno"}.`);
  const changedSource = changed.map((name) => JSON.stringify(after.nodes.find((node) => node.name === name)?.parameters)).join("\n");
  if (OLD_COLORS.test(changedSource)) throw new Error("Una plantilla actualizada todavía contiene colores antiguos.");
  if (!["#071D4F", "#773AFB", "#8F64F4", "#DFDDED", "#5F6F8C"].every((token) => changedSource.includes(token))) throw new Error("Faltan tokens Brand V2 en los nodos modificados.");
  return changed;
};

const putBody = (workflow) => ({
  name: workflow.name,
  nodes: workflow.nodes,
  connections: workflow.connections,
  settings: { executionOrder: workflow.settings?.executionOrder || "v1" },
});

const loadFixture = (file) => JSON.parse(readFileSync(path.resolve(file), "utf8"));

const runOne = async (descriptor, command, fixture) => {
  const before = fixture ? loadFixture(fixture) : await api(`/workflows/${descriptor.id}`);
  if (String(before.id) !== descriptor.id) throw new Error(`El snapshot no corresponde a ${descriptor.key}.`);
  const desired = applyEmailBrandV2(before);
  const changed = assertSafety(before, desired, { requireLiveErrorWorkflow: !fixture });
  if (command === "dry-run") {
    console.log(`[dry-run] ${descriptor.key}: ${changed.join(", ")} · sha ${sha(putBody(desired)).slice(0, 12)}`);
    return;
  }
  const backup = snapshotPath(descriptor.key);
  writeFileSync(backup, JSON.stringify(before, null, 2));
  console.log(`Snapshot ${descriptor.key}: ${backup} · sha ${sha(before).slice(0, 12)}`);
  if (command === "snapshot") return;
  await api(`/workflows/${descriptor.id}`, { method: "PUT", body: JSON.stringify(putBody(desired)) });
  const after = await api(`/workflows/${descriptor.id}`);
  assertSafety(before, after);
  if (JSON.stringify(putBody(after)) !== JSON.stringify(putBody(desired))) throw new Error(`${descriptor.key}: la verificación GET no coincide con el cambio solicitado.`);
  console.log(`Aplicado ${descriptor.key}: active=${after.active}, binaryMode=${after.settings?.binaryMode}, ${after.nodes.length} nodos.`);
};

const rollback = async (file) => {
  if (!file) throw new Error("Uso: node scripts/n8n_email_brand_v2.mjs rollback <snapshot.json>");
  const snapshot = loadFixture(file);
  const descriptor = WORKFLOWS.find((item) => item.id === String(snapshot.id));
  if (!descriptor) throw new Error("El snapshot no pertenece a un workflow autorizado.");
  const current = await api(`/workflows/${descriptor.id}`);
  const currentBackup = snapshotPath(`${descriptor.key}_before_rollback`);
  writeFileSync(currentBackup, JSON.stringify(current, null, 2));
  await api(`/workflows/${descriptor.id}`, { method: "PUT", body: JSON.stringify(putBody(snapshot)) });
  const restored = await api(`/workflows/${descriptor.id}`);
  if (restored.nodes.length !== snapshot.nodes.length || JSON.stringify(restored.connections) !== JSON.stringify(snapshot.connections)) throw new Error("Rollback no verificó nodos/conexiones.");
  console.log(`Rollback verificado para ${descriptor.key}. Respaldo previo: ${currentBackup}`);
};

const main = async () => {
  const [command = "dry-run", arg1, arg2] = process.argv.slice(2);
  if (command === "rollback") return rollback(arg1);
  if (!["dry-run", "snapshot", "apply"].includes(command)) throw new Error("Comandos: dry-run [workflow fixture], snapshot, apply, rollback <snapshot>.");
  if (command === "apply" && process.env.N8N_EMAIL_APPLY_CONFIRM !== "APPLY_BRAND_V2") throw new Error("Falta N8N_EMAIL_APPLY_CONFIRM=APPLY_BRAND_V2.");
  if (arg1 && arg2) {
    const descriptor = WORKFLOWS.find((item) => item.key === arg1);
    if (!descriptor) throw new Error("Fixture: workflow debe ser citas o reuniones.");
    return runOne(descriptor, "dry-run", arg2);
  }
  for (const descriptor of WORKFLOWS) await runOne(descriptor, command);
};

if (process.argv[1]?.endsWith("n8n_email_brand_v2.mjs")) main().catch((error) => { console.error(error.message); process.exit(1); });
