import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { AUTH_EMAIL_TEMPLATES, renderAuthEmail } from "../../supabase/templates/email/auth-email-templates.mjs";
import { renderSimpliaEmailV2 } from "../../supabase/functions/_shared/ses-email.ts";
import { EMAIL_HTML as TECHNICAL_N8N_HTML } from "../n8n_technical_support_workflow.mjs";
import { EMAIL_CATALOG_ENTRIES } from "./email_catalog_source.mjs";

// MIGRADO 2026-10-07 (Resend -> Amazon SES, ver docs/email/MIGRACION_RESEND_A_SES.md):
// solo se corrigió el import de arriba (rompía con un "module not found" real,
// ya que _shared/resend.ts fue eliminado). El comando "send" de este script MÁS
// ABAJO sigue hablando con la API HTTP de Resend (`https://api.resend.com/emails`,
// `RESEND_API_KEY`) para mandar el correo QA y confirmar entrega — eso NO fue
// portado a SES todavía. SES no tiene un endpoint HTTP equivalente con API key;
// el transporte nuevo es SMTP puro (`_shared/ses-smtp.ts`/`sendSimpliaEmail`), que
// no da un "GET /emails/{id}" para releer el envío después. El catálogo de 68
// variantes ya está cerrado (evidencia congelada, `deliveryProvider: "resend"` a
// propósito en el manifiesto — ver la regla "Closure rules" en CLAUDE.md), así que
// este script no se ha vuelto a ejecutar desde ese cierre. Si se necesita volver a
// capturar evidencia (p. ej. una variante nueva), reescribir el comando "send" para
// enviar por `sendSimpliaEmail` y decidir cómo verificar la entrega sin la API de
// Resend (p. ej. leyendo la bandeja QA real, o confiando en el 250 Ok de SMTP).

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const evidenceDir = path.join(repoRoot, "docs/email/evidence");
const manifestPath = path.join(repoRoot, "docs/email/email-evidence-manifest.json");
const command = process.argv[2] || "render";
const now = new Date().toISOString();
const wordmarkDataUrl = `data:image/png;base64,${(await readFile(path.join(repoRoot, "public/brand/simplia-email-wordmark.png"))).toString("base64")}`;
const withLocalWordmark = (html) => html.replaceAll("https://simplialeads.com/brand/simplia-email-wordmark.png", wordmarkDataUrl);

const fixtures = {
  "{{ .Email }}": "qa+usuario@empresa-aurora.example",
  "{{ .NewEmail }}": "qa+nuevo@empresa-aurora.example",
  "{{ .OldEmail }}": "qa+anterior@empresa-aurora.example",
  "{{ .Phone }}": "+593 99 000 0000",
  "{{ .OldPhone }}": "+593 98 000 0000",
  "{{ .Provider }}": "Google",
  "{{ .FactorType }}": "aplicación autenticadora",
  "{{ .Token }}": "482731",
  "{{ .ConfirmationURL }}": "https://example.invalid/auth/consumed-token",
  "{{ .SiteURL }}": "https://example.invalid",
  "{{ .RedirectTo }}": "https://example.invalid/login",
};

const synthetic = (value) => {
  let output = String(value ?? "")
    .replaceAll("{{organizationName}}", "Empresa Aurora")
    .replaceAll("{{businessName}}", "Empresa Aurora")
    .replaceAll("{{ticketNumber}}", "SUP-QA2026")
    .replaceAll("{{amount}}", "$549,00")
    .replaceAll("{{dueDate}}", "15 de agosto de 2026")
    .replaceAll("{{cycleEnd}}", "15 de agosto")
    .replaceAll("{{payableFrom}}", "16 de agosto")
    .replaceAll("{{lastPayDate}}", "22 de agosto")
    .replaceAll("{{suspensionDate}}", "23 de agosto")
    .replaceAll("{{invoiceNumber}}", "SL-QA-0001")
    .replaceAll("{{reportName}}", "Reporte comercial semanal")
    .replaceAll("{{rangeLabel}}", "1–7 de agosto de 2026")
    .replaceAll("{{provider}}", "Chatwoot")
    .replaceAll("{{state}}", "Incidente activo")
    .replaceAll("{{incidentTitle}}", "Demoras en la entrega de mensajes")
    .replaceAll("{{leadName}}", "Valeria QA")
    .replaceAll("{{workflowName}}", "Follow-up QA")
    .replaceAll("{{token}}", "token-consumido-qa")
    .replaceAll("{{officialUrl}}", "https://status.example.invalid/incidents/qa")
    .replaceAll("{{meetingUrl}}", "https://meet.example.invalid/qa");
  for (const [placeholder, replacement] of Object.entries(fixtures)) output = output.replaceAll(placeholder, replacement);
  return output;
};

const htmlFor = (entry) => {
  const auth = AUTH_EMAIL_TEMPLATES.find((template) => template.templateId === entry.id);
  if (auth) return withLocalWordmark(synthetic(renderAuthEmail(auth)));
  if (entry.id === "N8N-WORKFLOW-ERROR") {
    return withLocalWordmark(TECHNICAL_N8N_HTML.slice(1)
      .replaceAll(/{{[^{}]*workflow_name[^{}]*}}/g, "Follow-up QA")
      .replaceAll(/{{[^{}]*local_time[^{}]*}}/g, "6 de agosto de 2026, 10:30")
      .replaceAll(/{{[^{}]*node_name[^{}]*}}/g, "Crear evento QA")
      .replaceAll(/{{[^{}]*failure_kind[^{}]*}}/g, "api_error")
      .replaceAll(/{{[^{}]*severity[^{}]*}}/g, "high")
      .replaceAll(/{{[^{}]*error_message[^{}]*}}/g, "Respuesta sintética del proveedor para QA")
      .replace(/{{[^{}]*execution_url[^{}]*}}/g, '<a href="https://example.invalid/n8n/consumed" style="display:inline-block;padding:14px 26px;background:#773AFB;color:#fff;text-decoration:none;border-radius:12px;">Abrir ejecución</a>'));
  }
  const body = synthetic(entry.body).split(/\n{2,}/).map((paragraph) => paragraph.replaceAll("\n", "<br>"));
  const eyebrowByFamily = { billing: "FACTURACIÓN", consumption: "CONSUMO DEL PLAN", support: "SOPORTE", reports: "REPORTE PROGRAMADO", operations: "OPERACIÓN", payments: "PAGOS Y ACTIVACIÓN", activation: "ACTIVACIÓN", onboarding: "CONFIGURACIÓN INICIAL", trial: "ESTADO DE TU PRUEBA", n8n: "ASISTENTE DE VENTAS" };
  return withLocalWordmark(renderSimpliaEmailV2({
    templateId: entry.id,
    audience: entry.audience === "lead" ? "lead" : entry.audience,
    preheader: synthetic(entry.preheader),
    eyebrow: entry.audience === "internal" ? "OPERACIÓN SIMPLIALEADS" : (eyebrowByFamily[entry.family] || entry.family.toUpperCase()),
    brandMode: entry.brandMode,
    businessName: entry.brandMode === "cobrand" ? "Empresa Aurora" : undefined,
    title: synthetic(entry.title),
    paragraphsHtml: body,
    cta: entry.cta ? { label: entry.cta.label, url: `https://example.invalid${synthetic(entry.cta.url).startsWith("/") ? synthetic(entry.cta.url) : "/qa-action"}` } : undefined,
    footnote: "Vista QA con datos sintéticos. No corresponde a un cliente real.",
  }).html);
};

const sha = (value) => createHash("sha256").update(value).digest("hex");
const terminalEvidenceStates = new Set(["provider_delivered_payload_captured", "received_captured"]);
const markRenderedWithoutDowngrade = (entry) => ({
  ...entry,
  renderedAt: now,
  state: terminalEvidenceStates.has(entry.state) ? entry.state : "rendered_qa_pending_received_capture",
});

if (command === "send") {
  const recipient = process.env.EMAIL_EVIDENCE_RECIPIENT || "";
  const apiKey = process.env.RESEND_API_KEY || "";
  const from = process.env.EMAIL_EVIDENCE_FROM || "";
  const proxyUrl = process.env.EMAIL_EVIDENCE_PROXY_URL || "";
  const proxyToken = process.env.EMAIL_EVIDENCE_PROXY_TOKEN || "";
  const directMode = Boolean(apiKey && from);
  const proxyMode = Boolean(proxyUrl && proxyToken);
  if (!recipient || (!directMode && !proxyMode) || process.env.QA_SEND_CONFIRM !== "I_UNDERSTAND_QA_ONLY") {
    throw new Error("Para enviar define la bandeja QA, confirmación y credenciales directas de Resend o del puente QA temporal.");
  }
  if (/example\.(com|invalid)$/i.test(recipient) || recipient.split(",").length !== 1) throw new Error("La evidencia exige una única bandeja QA real y explícita.");
  const deliveryByTemplate = new Map();
  for (const entry of EMAIL_CATALOG_ENTRIES) {
    const html = htmlFor(entry);
    const subject = `[QA ${entry.id}] ${synthetic(entry.subject)}`;
    const textBody = synthetic(`${entry.title}\n\n${entry.body}`);
    let response;
    let payload = {};
    for (let attempt = 0; attempt < 3; attempt += 1) {
      response = directMode
        ? await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": `email-evidence/${entry.id}/brand-v2/${sha(recipient).slice(0, 12)}` }, body: JSON.stringify({ from, to: [recipient], subject, html, text: textBody, tags: [{ name: "template_id", value: entry.id }, { name: "audience", value: "qa" }] }) })
        : await fetch(proxyUrl, { method: "POST", headers: { Authorization: `Bearer ${proxyToken}`, "Content-Type": "application/json", "x-qa-confirm": "EMAIL_BRAND_V2_QA_ONLY" }, body: JSON.stringify({ action: "send", recipient, templateId: entry.id, subject, html, text: textBody }) });
      payload = await response.json().catch(() => ({}));
      if (response.ok && payload.id) break;
      if (attempt === 2 || (response.status !== 429 && response.status < 500)) break;
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
    }
    if (!response.ok || !payload.id) throw new Error(`Resend QA falló para ${entry.id}: ${response.status}`);
    deliveryByTemplate.set(entry.id, { id: payload.id, state: "accepted" });
    console.log(`${entry.id}: accepted ${sha(payload.id).slice(0, 16)}`);
    await new Promise((resolve) => setTimeout(resolve, 550));
  }

  if (proxyMode) {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const unresolved = [...deliveryByTemplate.values()].filter((delivery) => delivery.state !== "delivered");
      if (!unresolved.length) break;
      const statuses = [];
      for (let offset = 0; offset < unresolved.length; offset += 10) {
        const messageIds = unresolved.slice(offset, offset + 10).map((delivery) => delivery.id);
        let response;
        let payload = {};
        for (let statusAttempt = 0; statusAttempt < 3; statusAttempt += 1) {
          response = await fetch(proxyUrl, { method: "POST", headers: { Authorization: `Bearer ${proxyToken}`, "Content-Type": "application/json", "x-qa-confirm": "EMAIL_BRAND_V2_QA_ONLY" }, body: JSON.stringify({ action: "statuses", messageIds }) });
          payload = await response.json().catch(() => ({}));
          if (response.ok && Array.isArray(payload.statuses)) break;
          if (statusAttempt === 2 || (response.status !== 429 && response.status < 500)) break;
          await new Promise((resolve) => setTimeout(resolve, 1000 * (statusAttempt + 1)));
        }
        if (!response.ok || !Array.isArray(payload.statuses)) throw new Error(`Consulta de entrega QA falló: ${response.status}`);
        statuses.push(...payload.statuses);
      }
      const byId = new Map(statuses.map((status) => [status.id, status]));
      for (const delivery of unresolved) {
        const status = byId.get(delivery.id) || {};
        delivery.state = status.lastEvent || "unknown";
        delivery.createdAt = status.createdAt || null;
      }
      const pending = [...deliveryByTemplate.values()].filter((delivery) => delivery.state !== "delivered").length;
      const stateCounts = [...deliveryByTemplate.values()].reduce((counts, delivery) => {
        counts[delivery.state] = (counts[delivery.state] || 0) + 1;
        return counts;
      }, {});
      console.log(`Entrega QA: ${deliveryByTemplate.size - pending}/${deliveryByTemplate.size} delivered · ${JSON.stringify(stateCounts)}.`);
      const terminalFailures = ["bounced", "complained", "failed", "suppressed"]
        .reduce((total, state) => total + (stateCounts[state] || 0), 0);
      if (terminalFailures) {
        throw new Error(`${terminalFailures} correos QA terminaron en un estado no entregable: ${JSON.stringify(stateCounts)}.`);
      }
      if (pending === 0) break;
      if (attempt === 5) throw new Error(`${pending} correos QA no alcanzaron el estado delivered.`);
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }

  const deliveredAt = new Date().toISOString();
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  manifest.qaMailbox = `sha256:${sha(recipient)}`;
  manifest.note = "Cada captura corresponde al HTML real enviado con datos QA. Resend confirmó delivered; no se almacenan el destinatario, el id del mensaje ni enlaces activos.";
  manifest.entries = manifest.entries.map((entry) => {
    const delivery = deliveryByTemplate.get(entry.templateId);
    return {
      ...entry,
      deliveryProvider: "resend",
      deliveryReferenceHash: sha(delivery.id),
      deliveredAt,
      receivedCapturedAt: null,
      state: delivery.state === "delivered" ? "provider_delivered_payload_captured" : `provider_${delivery.state}`,
    };
  });
  manifest.mobileFamilies = manifest.mobileFamilies.map((entry) => ({
    ...entry,
    deliveryProvider: "resend",
    deliveredAt,
    state: "provider_delivered_payload_captured",
  }));
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  console.log(`Entrega QA confirmada: ${deliveryByTemplate.size} variantes.`);
  process.exit(0);
}

if (command === "manifest") {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  manifest.entries = manifest.entries.map(markRenderedWithoutDowngrade);
  manifest.mobileFamilies = manifest.mobileFamilies.map(markRenderedWithoutDowngrade);
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  console.log("Manifest actualizado con evidencia QA local.");
  process.exit(0);
}

await mkdir(evidenceDir, { recursive: true });
const executablePath = process.env.PLAYWRIGHT_CHROME_PATH || (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : undefined);
const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
try {
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  // EMAIL_EVIDENCE_ONLY=COB-15,COB-16 renderiza solo esas variantes (una plantilla nueva no reescribe las 79 capturas).
  const only = new Set((process.env.EMAIL_EVIDENCE_ONLY || "").split(",").map((id) => id.trim()).filter(Boolean));
  for (const entry of EMAIL_CATALOG_ENTRIES) {
    if (only.size && !only.has(entry.id)) continue;
    await desktop.setContent(htmlFor(entry), { waitUntil: "load" });
    await desktop.screenshot({ path: path.join(evidenceDir, `${entry.id}-desktop.png`), fullPage: true });
  }
  const families = [...new Set(EMAIL_CATALOG_ENTRIES.map((entry) => entry.family))];
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  for (const family of families) {
    if (only.size) break;
    const entry = EMAIL_CATALOG_ENTRIES.find((candidate) => candidate.family === family);
    await mobile.setContent(htmlFor(entry), { waitUntil: "load" });
    await mobile.screenshot({ path: path.join(evidenceDir, `${family}-mobile.png`), fullPage: true });
  }
} finally {
  await browser.close();
}

const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
const onlyIds = new Set((process.env.EMAIL_EVIDENCE_ONLY || "").split(",").map((id) => id.trim()).filter(Boolean));
manifest.entries = manifest.entries.map((entry) => (onlyIds.size && !onlyIds.has(entry.templateId) ? entry : markRenderedWithoutDowngrade(entry)));
if (!onlyIds.size) manifest.mobileFamilies = manifest.mobileFamilies.map(markRenderedWithoutDowngrade);
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
console.log(`Evidencia local: ${EMAIL_CATALOG_ENTRIES.length} escritorios y ${manifest.mobileFamilies.length} móviles familiares.`);
