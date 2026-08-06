import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildAuthMailerPatch } from "../supabase/templates/email/auth-email-templates.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const command = process.argv[2] || "dry-run";
const token = process.env.SUPABASE_ACCESS_TOKEN || "";
const projectRef = process.env.SUPABASE_PROJECT_REF || "";
const apiUrl = projectRef ? `https://api.supabase.com/v1/projects/${projectRef}/config/auth` : "";
const snapshotDir = path.join(repoRoot, "tmp/email-brand-v2");
const isMailerKey = (key) => key.startsWith("mailer_subjects_") || key.startsWith("mailer_templates_");
const mailerOnly = (value) => Object.fromEntries(Object.entries(value).filter(([key]) => isMailerKey(key)));
const sha = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

const requireRemoteEnv = () => {
  if (!token || !projectRef) throw new Error("Define SUPABASE_ACCESS_TOKEN y SUPABASE_PROJECT_REF mediante variables de entorno.");
};

const request = async (method, body) => {
  requireRemoteEnv();
  const response = await fetch(apiUrl, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Supabase Management API ${response.status}: ${payload.message || payload.error || "error"}`);
  return payload;
};

const writeSnapshot = async (config) => {
  await mkdir(snapshotDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const output = path.join(snapshotDir, `auth-mailer-${projectRef}-${stamp}.json`);
  const safeSnapshot = mailerOnly(config);
  await writeFile(output, `${JSON.stringify(safeSnapshot, null, 2)}\n`, "utf8");
  console.log(`Snapshot mailer guardado: ${output}`);
  console.log(`Snapshot SHA-256: ${sha(safeSnapshot)}`);
  return output;
};

const desired = buildAuthMailerPatch();
if (Object.keys(desired).some((key) => !isMailerKey(key))) throw new Error("El payload contiene una clave fuera del allowlist mailer.");

if (command === "dry-run") {
  console.log(`Dry-run: ${Object.keys(desired).length} claves mailer, ${Object.keys(desired).length / 2} plantillas Brand V2.`);
  console.log(`Payload SHA-256: ${sha(desired)}`);
} else if (command === "snapshot") {
  await writeSnapshot(await request("GET"));
} else if (command === "apply") {
  const current = await request("GET");
  await writeSnapshot(current);
  await request("PATCH", desired);
  const verified = mailerOnly(await request("GET"));
  const mismatches = Object.entries(desired).filter(([key, value]) => verified[key] !== value).map(([key]) => key);
  if (mismatches.length) throw new Error(`Verificación Auth falló para: ${mismatches.join(", ")}`);
  console.log(`Auth Brand V2 aplicado y verificado (${Object.keys(desired).length / 2} plantillas).`);
} else if (command === "rollback") {
  const snapshotPath = process.argv[3];
  if (!snapshotPath) throw new Error("Uso: node scripts/deploy-auth-email-brand-v2.mjs rollback <snapshot.json>");
  const snapshot = mailerOnly(JSON.parse(await readFile(path.resolve(snapshotPath), "utf8")));
  if (!Object.keys(snapshot).length) throw new Error("El snapshot no contiene claves mailer.");
  await request("PATCH", snapshot);
  console.log(`Rollback Auth aplicado desde ${path.resolve(snapshotPath)}.`);
} else {
  throw new Error("Comando inválido. Usa dry-run, snapshot, apply o rollback.");
}
