import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EMAIL_CATALOG_ENTRIES } from "./email_catalog_source.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const docsDir = path.join(repoRoot, "docs/email");
const generatedAt = process.env.EMAIL_CATALOG_DATE || new Date().toISOString().slice(0, 10);
await mkdir(path.join(docsDir, "evidence"), { recursive: true });

const duplicateIds = EMAIL_CATALOG_ENTRIES.map((entry) => entry.id).filter((id, index, all) => all.indexOf(id) !== index);
if (duplicateIds.length) throw new Error(`IDs duplicados: ${duplicateIds.join(", ")}`);

const catalog = {
  schemaVersion: "2.0.0",
  brandVersion: "SimpliaLeads Brand V2",
  generatedAt,
  syntheticQaBusiness: "Empresa Aurora",
  policy: {
    qaOnly: true,
    realRecipientsForbidden: true,
    secretsForbidden: true,
    receivedEvidenceRequiredForRelease: true,
  },
  entries: EMAIL_CATALOG_ENTRIES,
};

const families = [...new Set(EMAIL_CATALOG_ENTRIES.map((entry) => entry.family))];
const evidence = {
  schemaVersion: "1.0.0",
  generatedAt,
  qaMailbox: null,
  note: "Las capturas renderizadas prueban la plantilla real con datos sintéticos. La evidencia de recepción queda pendiente hasta configurar EMAIL_EVIDENCE_RECIPIENT y completar los envíos QA.",
  entries: EMAIL_CATALOG_ENTRIES.map((entry) => ({
    templateId: entry.id,
    desktopPath: entry.evidence.desktop,
    mobileFamilyPath: entry.evidence.mobile,
    renderedAt: null,
    deliveryProvider: null,
    deliveryReferenceHash: null,
    deliveredAt: null,
    receivedCapturedAt: null,
    state: "pending_render",
  })),
  mobileFamilies: families.map((family) => ({ family, path: `docs/email/evidence/${family}-mobile.png`, state: "pending_render" })),
};

const e = (value) => String(value ?? "").replaceAll("|", "\\|").replaceAll("\n", " ");
const list = (values) => values?.length ? values.map((value) => `\`${value}\``).join(", ") : "Ninguno";
const sectionOrder = ["auth", "onboarding", "trial", "activation", "payments", "billing", "consumption", "support", "reports", "operations", "n8n"];
const sectionNames = {
  auth: "Auth y acceso",
  onboarding: "Onboarding",
  trial: "Prueba gratuita",
  activation: "Alta y activación",
  payments: "Pagos iniciales y recurrentes",
  billing: "Cobranza y facturación",
  consumption: "Consumo",
  support: "Soporte",
  reports: "Reportes",
  operations: "Operación y proveedores",
  n8n: "Asistente y n8n",
};

const md = [];
md.push("# Manual Integral de Correos SimpliaLeads — Brand V2", "", `**Versión:** 2.0 · **Fecha de corte:** ${generatedAt} · **Estado:** fuente viva`, "", "> Este manual documenta las comunicaciones de producto, Auth, facturación, soporte, reportes, operación y asistente. Todos los ejemplos usan datos sintéticos de “Empresa Aurora”. No contiene tokens, enlaces firmados vigentes, RUC, conversaciones privadas ni correos reales.", "");
md.push("## 1. Arquitectura general de comunicaciones", "", "- **Resend / Edge Functions:** renderizador canónico `renderSimpliaEmailV2` produce HTML compatible y texto plano. `sendResendEmail` normaliza remitentes y añade etiquetas no sensibles.", "- **Supabase Auth/GoTrue:** plantillas versionadas en el repositorio y aplicadas con un PATCH limitado a claves `mailer_subjects_*` y `mailer_templates_*`.", "- **n8n/Gmail:** los workflows conservan credenciales, conexiones, `binaryMode`, `errorWorkflow`, Calendar y estado activo. Las comunicaciones al lead usan co-branding del negocio y el pie “Gestionado con SimpliaLeads”.", "- **Evidencia:** el harness local renderiza cada variante. La liberación de evidencia recibida exige una bandeja QA explícita y nunca reutiliza destinatarios operativos.", "");
md.push("### Contrato visual Brand V2", "", "Fondo `#F5F5F8`, superficie `#FFFFFF`, navy `#071D4F`, violeta `#773AFB/#8F64F4`, borde `#DFDDED` y texto secundario `#5F6F8C`. El HTML usa tablas de presentación, CSS inline, fuentes Arial/Helvetica, ancho máximo de 600 px, preheader oculto y CTA táctil de al menos 44 px.", "");
md.push("## 2. Matriz maestra de correos", "", "| ID | Familia | Audiencia | Momento | Asunto | Estado | Fuente |", "|---|---|---|---|---|---|---|");
for (const entry of EMAIL_CATALOG_ENTRIES) md.push(`| ${e(entry.id)} | ${e(entry.family)} | ${e(entry.audience)} | ${e(entry.moment)} | ${e(entry.subject)} | ${e(entry.operationalStatus)} | ${e(entry.source)} |`);
md.push("");

let chapter = 3;
for (const family of sectionOrder) {
  const entries = EMAIL_CATALOG_ENTRIES.filter((entry) => entry.family === family);
  if (!entries.length) continue;
  md.push(`## ${chapter}. ${sectionNames[family] || family}`, "");
  for (const entry of entries) {
    md.push(`### ${entry.id} — ${entry.title}`, "", `**Proceso y momento.** ${entry.process}. ${entry.moment}.`, "", `**Disparador.** ${entry.trigger}.`, "", `**Motivo.** ${entry.reason}`, "", `**Audiencia y destinatario.** ${entry.audience}; ${entry.recipient}. Fallback: ${entry.fallback}.`, "", `**Remitente y reply-to.** ${entry.sender}; ${entry.replyTo}.`, "", `**Asunto exacto.** ${entry.subject}`, "", `**Preheader.** ${entry.preheader}`, "", `**Título.** ${entry.title}`, "", `**Contenido completo.** ${entry.body}`, "", `**Variables.** ${list(entry.variables)}`, "", `**CTA.** ${entry.cta ? `${entry.cta.label} → \`${entry.cta.url}\`` : "Sin CTA"}.`, "", `**Adjuntos.** ${entry.attachments.length ? entry.attachments.join(", ") : "Ninguno"}.`, "", `**Reintentos e idempotencia.** ${entry.retries}. ${entry.idempotency}.`, "", `**Fallo.** ${entry.failure}.`, "", `**Fuente y estado.** \`${entry.source}\`; ${entry.operationalStatus}.`, "", `**Evidencia.** Escritorio: \`${entry.evidence.desktop}\`. Móvil familiar: \`${entry.evidence.mobile}\`. Estado: ${entry.evidence.state}.`, "");
  }
  chapter += 1;
}

md.push(`## ${chapter}. Evidencias, mantenimiento y rollback`, "", "### Evidencia reproducible", "", "1. Ejecutar `node scripts/docs_generation/build_email_catalog.mjs`.", "2. Ejecutar el harness de evidencia con datos sintéticos y sin `--send` para generar previews locales.", "3. Para evidencia recibida, definir `EMAIL_EVIDENCE_RECIPIENT` y `RESEND_API_KEY` mediante secretos, ejecutar en modo QA y comprobar `delivered` antes de capturar la bandeja.", "4. No guardar tokens Auth, URLs firmadas activas ni encabezados completos de mensajes.", "", "### Rollback", "", "- Worker: `wrangler rollback <VERSION_ID>` usando la versión registrada antes del despliegue.", "- Edge Functions: redesplegar desde el commit previo.", "- Auth: `node scripts/deploy-auth-email-brand-v2.mjs rollback <snapshot.json>`.", "- n8n: restaurar los JSON originales desde `scripts/.n8n_backups/` y ejecutar `npm run verify:n8n`.", "", "### Criterio de publicación", "", "No se considera cerrada la evidencia externa hasta que todas las variantes tengan entrega QA comprobada y captura recibida. La ausencia de credenciales QA nunca se sustituye por evidencia fabricada.", "");

await Promise.all([
  writeFile(path.join(docsDir, "email-catalog.json"), `${JSON.stringify(catalog, null, 2)}\n`, "utf8"),
  writeFile(path.join(docsDir, "email-evidence-manifest.json"), `${JSON.stringify(evidence, null, 2)}\n`, "utf8"),
  writeFile(path.join(docsDir, "Manual_Integral_Correos_SimpliaLeads_Brand_V2.md"), `${md.join("\n")}\n`, "utf8"),
]);

console.log(`Catálogo generado: ${EMAIL_CATALOG_ENTRIES.length} variantes, ${families.length} familias.`);
