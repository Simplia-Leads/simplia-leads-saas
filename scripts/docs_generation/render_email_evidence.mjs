import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { AUTH_EMAIL_TEMPLATES, renderAuthEmail } from "../../supabase/templates/email/auth-email-templates.mjs";
import { renderSimpliaEmailV2 } from "../../supabase/functions/_shared/resend.ts";
import { EMAIL_HTML as TECHNICAL_N8N_HTML } from "../n8n_technical_support_workflow.mjs";
import { EMAIL_CATALOG_ENTRIES } from "./email_catalog_source.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const evidenceDir = path.join(repoRoot, "docs/email/evidence");
const manifestPath = path.join(repoRoot, "docs/email/email-evidence-manifest.json");
const command = process.argv[2] || "render";
const now = new Date().toISOString();
const wordmarkDataUrl = `data:image/png;base64,${(await readFile(path.join(repoRoot, "public/brand/simplialeads-email-wordmark.png"))).toString("base64")}`;
const withLocalWordmark = (html) => html.replaceAll("https://simplia-leads-saas.gerencia-49f.workers.dev/brand/simplialeads-email-wordmark.png", wordmarkDataUrl);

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

if (command === "send") {
  const recipient = process.env.EMAIL_EVIDENCE_RECIPIENT || "";
  const apiKey = process.env.RESEND_API_KEY || "";
  const from = process.env.EMAIL_EVIDENCE_FROM || "";
  if (!recipient || !apiKey || !from || process.env.QA_SEND_CONFIRM !== "I_UNDERSTAND_QA_ONLY") {
    throw new Error("Para enviar define EMAIL_EVIDENCE_RECIPIENT, RESEND_API_KEY, EMAIL_EVIDENCE_FROM y QA_SEND_CONFIRM=I_UNDERSTAND_QA_ONLY.");
  }
  if (/example\.(com|invalid)$/i.test(recipient) || recipient.split(",").length !== 1) throw new Error("La evidencia exige una única bandeja QA real y explícita.");
  for (const entry of EMAIL_CATALOG_ENTRIES) {
    const html = htmlFor(entry);
    const response = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": `email-evidence/${entry.id}/brand-v2` }, body: JSON.stringify({ from, to: [recipient], subject: `[QA ${entry.id}] ${synthetic(entry.subject)}`, html, text: synthetic(`${entry.title}\n\n${entry.body}`), tags: [{ name: "template_id", value: entry.id }, { name: "audience", value: "qa" }] }) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.id) throw new Error(`Resend QA falló para ${entry.id}: ${response.status}`);
    console.log(`${entry.id}: accepted ${sha(payload.id).slice(0, 16)}`);
  }
  process.exit(0);
}

if (command === "manifest") {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  manifest.entries = manifest.entries.map((entry) => ({ ...entry, renderedAt: now, state: "rendered_qa_pending_received_capture" }));
  manifest.mobileFamilies = manifest.mobileFamilies.map((entry) => ({ ...entry, renderedAt: now, state: "rendered_qa_pending_received_capture" }));
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  console.log("Manifest actualizado con evidencia QA local.");
  process.exit(0);
}

await mkdir(evidenceDir, { recursive: true });
const executablePath = process.env.PLAYWRIGHT_CHROME_PATH || (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : undefined);
const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
try {
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  for (const entry of EMAIL_CATALOG_ENTRIES) {
    await desktop.setContent(htmlFor(entry), { waitUntil: "load" });
    await desktop.screenshot({ path: path.join(evidenceDir, `${entry.id}-desktop.png`), fullPage: true });
  }
  const families = [...new Set(EMAIL_CATALOG_ENTRIES.map((entry) => entry.family))];
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  for (const family of families) {
    const entry = EMAIL_CATALOG_ENTRIES.find((candidate) => candidate.family === family);
    await mobile.setContent(htmlFor(entry), { waitUntil: "load" });
    await mobile.screenshot({ path: path.join(evidenceDir, `${family}-mobile.png`), fullPage: true });
  }
} finally {
  await browser.close();
}

const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
manifest.entries = manifest.entries.map((entry) => ({ ...entry, renderedAt: now, state: "rendered_qa_pending_received_capture" }));
manifest.mobileFamilies = manifest.mobileFamilies.map((entry) => ({ ...entry, renderedAt: now, state: "rendered_qa_pending_received_capture" }));
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
console.log(`Evidencia local: ${EMAIL_CATALOG_ENTRIES.length} escritorios y ${manifest.mobileFamilies.length} móviles familiares.`);
