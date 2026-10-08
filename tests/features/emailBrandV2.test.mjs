import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { AUTH_EMAIL_TEMPLATES, buildAuthMailerPatch, renderAuthEmail } from "../../supabase/templates/email/auth-email-templates.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (relative) => readFileSync(path.join(root, relative), "utf8");
const catalog = JSON.parse(read("docs/email/email-catalog.json"));
const manifest = JSON.parse(read("docs/email/email-evidence-manifest.json"));
const sesEmailSource = read("supabase/functions/_shared/ses-email.ts");
const productionEmailSources = [
  "supabase/functions/_shared/ses-email.ts",
  "supabase/functions/_shared/billing-emails.ts",
  "supabase/functions/_shared/audited-billing-email.ts",
  "supabase/functions/cleanup-expired-trials/index.ts",
  "supabase/functions/organization-integrations-api/index.ts",
  "supabase/functions/payments-onboarding-api/index.ts",
  "supabase/functions/provider-status-api/index.ts",
  "supabase/functions/send-billing-reminders/index.ts",
  "supabase/functions/send-scheduled-reports/index.ts",
  "supabase/functions/support-api/index.ts",
  "scripts/n8n_technical_support_workflow.mjs",
  "scripts/n8n_email_brand_v2.mjs",
].map(read).join("\n");

test("email catalog has one complete, unique entry per stable template", () => {
  assert.equal(catalog.schemaVersion, "2.0.0");
  assert.equal(catalog.entries.length, 68);
  assert.equal(new Set(catalog.entries.map((entry) => entry.id)).size, catalog.entries.length);
  const required = ["id", "family", "process", "moment", "trigger", "reason", "audience", "recipient", "fallback", "sender", "replyTo", "subject", "preheader", "title", "body", "variables", "attachments", "links", "retries", "idempotency", "failure", "source", "operationalStatus", "evidence"];
  for (const entry of catalog.entries) {
    for (const field of required) assert.ok(Object.hasOwn(entry, field), `${entry.id} lacks ${field}`);
  }
});

test("billing and usage contracts COB-01..14 and CON-01..04 are complete", () => {
  const ids = new Set(catalog.entries.map((entry) => entry.id));
  for (let index = 1; index <= 14; index += 1) assert.ok(ids.has(`COB-${String(index).padStart(2, "0")}`));
  for (let index = 1; index <= 4; index += 1) assert.ok(ids.has(`CON-${String(index).padStart(2, "0")}`));
});

test("Brand V2 email renderer owns HTML, text, responsive CTA and per-role sender identity", () => {
  for (const token of ["#F5F5F8", "#FFFFFF", "#071D4F", "#773AFB", "#8F64F4", "#DFDDED", "#5F6F8C"]) assert.match(sesEmailSource, new RegExp(token, "i"));
  assert.match(sesEmailSource, /htmlToPlainText/);
  assert.match(sesEmailSource, /text:\s*params\.text\s*\|\|\s*htmlToPlainText/);
  assert.match(sesEmailSource, /min-height:44px/);
  // Migrado de Resend a SES (2026-10): el concepto de "tags" de Resend
  // desapareció (SMTP no tiene equivalente); la garantía equivalente ahora
  // es que cada rol resuelve su propio remitente fijo, sin fallback cruzado.
  assert.match(sesEmailSource, /ROLE_DEFAULT_ADDRESS/);
  assert.doesNotMatch(sesEmailSource, /onboarding@resend\.dev/);
  assert.match(sesEmailSource, /simplia-email-wordmark\.png/);
  assert.match(sesEmailSource, /alt="Simplia"/);
  assert.doesNotMatch(sesEmailSource, /#152252|#203885|#f8c630/i);
  assert.doesNotMatch(productionEmailSources, /simplialeads-email-wordmark\.png|alt="SimpliaLeads"/i);
});

test("Auth patch is limited to supported mailer subject/content keys and preserves placeholders", () => {
  const patch = buildAuthMailerPatch();
  assert.equal(AUTH_EMAIL_TEMPLATES.length, 13);
  assert.equal(Object.keys(patch).length, 26);
  assert.ok(Object.keys(patch).every((key) => key.startsWith("mailer_subjects_") || key.startsWith("mailer_templates_")));
  const rendered = Object.values(patch).join("\n");
  for (const placeholder of ["{{ .ConfirmationURL }}", "{{ .Token }}", "{{ .NewEmail }}", "{{ .OldEmail }}", "{{ .Provider }}", "{{ .FactorType }}"]) assert.match(rendered, new RegExp(placeholder.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  for (const template of AUTH_EMAIL_TEMPLATES) {
    const html = renderAuthEmail(template);
    assert.match(html, /<!doctype html>/i);
    assert.match(html, /simplia-email-wordmark\.png/);
    assert.match(html, /alt="Simplia"/);
    assert.match(html, /max-width:600px/);
    assert.doesNotMatch(html, /#152252|#203885|#f8c630/i);
  }
});

test("every production template id is wired into source or versioned Auth/n8n inventory", () => {
  const externallyVersioned = new Set(catalog.entries.filter((entry) => entry.family === "auth" || (entry.family === "n8n" && entry.id !== "N8N-WORKFLOW-ERROR")).map((entry) => entry.id));
  for (const entry of catalog.entries) {
    if (externallyVersioned.has(entry.id)) continue;
    assert.match(productionEmailSources, new RegExp(entry.id.replaceAll("-", "\\-")), `${entry.id} not wired`);
  }
});

test("report emails preserve attachments and n8n technical email preserves safety invariants", () => {
  const reports = read("supabase/functions/send-scheduled-reports/index.ts");
  assert.match(reports, /templateId:\s*"RPT-SCHEDULED"/);
  assert.match(reports, /templateId:\s*"RPT-SCHEDULED-AI"/);
  assert.match(reports, /attachments,/);
  const n8n = read("scripts/n8n_technical_support_workflow.mjs");
  assert.match(n8n, /\[SimpliaLeads\]\[n8n\]\[Error\]/);
  assert.match(n8n, /#773AFB/);
  assert.doesNotMatch(n8n, /#152252|#203885|#f8c630/i);
  const verifier = read("scripts/verify-n8n.mjs");
  assert.match(verifier, /binaryMode/);
  assert.match(verifier, /errorWorkflow/);
  const migrator = read("scripts/n8n_email_brand_v2.mjs");
  assert.match(migrator, /N8N_EMAIL_APPLY_CONFIRM/);
  assert.match(migrator, /Cambió el grafo de conexiones/);
  assert.match(migrator, /Cambió una referencia de credencial/);
  assert.match(migrator, /settings:\s*\{ executionOrder/);
  assert.doesNotMatch(migrator, /credentials\s*:/);
});

test("wordmark and all declared local QA evidence files exist", () => {
  const officialSource = path.join(root, "assets/brand/simplia_logo_transparente_1024x1024.png");
  const wordmark = path.join(root, "public/brand/simplia-email-wordmark.png");
  assert.ok(existsSync(officialSource));
  assert.ok(statSync(officialSource).size > 50_000);
  assert.ok(existsSync(wordmark));
  assert.ok(statSync(wordmark).size > 1_000);
  assert.equal(manifest.entries.length, catalog.entries.length);
  const allowedStates = new Set([
    "rendered_qa_pending_received_capture",
    "provider_delivered_payload_captured",
    "received_captured",
  ]);
  for (const item of manifest.entries) {
    assert.ok(existsSync(path.join(root, item.desktopPath)), item.desktopPath);
    assert.ok(allowedStates.has(item.state), `${item.templateId}: estado de evidencia no válido (${item.state})`);
    if (item.state !== "rendered_qa_pending_received_capture") {
      assert.equal(item.deliveryProvider, "resend");
      assert.match(item.deliveryReferenceHash, /^[a-f0-9]{64}$/);
      assert.ok(!Number.isNaN(Date.parse(item.deliveredAt)));
    }
  }
  for (const item of manifest.mobileFamilies) {
    assert.ok(existsSync(path.join(root, item.path)), item.path);
    assert.ok(allowedStates.has(item.state), `${item.family}: estado móvil no válido (${item.state})`);
  }
});
