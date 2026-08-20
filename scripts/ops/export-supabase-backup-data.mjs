#!/usr/bin/env node

import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const outputRoot = resolve(process.argv[2] ?? "");
const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
const serviceRole = process.env.SUPABASE_SERVICE_ROLE;

if (!process.argv[2] || !supabaseUrl || !serviceRole) {
  console.error("Usage: export-supabase-backup-data.mjs <output-dir> with SUPABASE_URL and SUPABASE_SERVICE_ROLE");
  process.exit(2);
}

const headers = {
  apikey: serviceRole,
  Authorization: `Bearer ${serviceRole}`,
};

const checkedPath = (...parts) => {
  const candidate = resolve(outputRoot, ...parts);
  if (candidate !== outputRoot && !candidate.startsWith(`${outputRoot}${sep}`)) {
    throw new Error("Storage object path escaped the backup directory.");
  }
  return candidate;
};

const requireOk = async (response, operation) => {
  if (response.ok) return response;
  const detail = (await response.text()).slice(0, 500);
  throw new Error(`${operation} failed (${response.status}): ${detail}`);
};

const encodeObjectPath = (value) => value.split("/").map(encodeURIComponent).join("/");

const downloadObject = async (bucketName, objectName) => {
  const target = checkedPath("storage", bucketName, ...objectName.split("/"));
  await mkdir(dirname(target), { recursive: true });
  const response = await requireOk(await fetch(
    `${supabaseUrl}/storage/v1/object/authenticated/${encodeURIComponent(bucketName)}/${encodeObjectPath(objectName)}`,
    { headers },
  ), `download ${bucketName}/${objectName}`);
  if (!response.body) throw new Error(`download ${bucketName}/${objectName} returned no body`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(target, { flags: "wx" }));
  return (await stat(target)).size;
};

const listPrefix = async (bucketName, prefix) => {
  const entries = [];
  const limit = 1000;
  for (let offset = 0; ; offset += limit) {
    const response = await requireOk(await fetch(
      `${supabaseUrl}/storage/v1/object/list/${encodeURIComponent(bucketName)}`,
      {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ prefix, limit, offset, sortBy: { column: "name", order: "asc" } }),
      },
    ), `list ${bucketName}/${prefix}`);
    const page = await response.json();
    if (!Array.isArray(page)) throw new Error(`list ${bucketName}/${prefix} returned an invalid page`);
    entries.push(...page);
    if (page.length < limit) break;
  }
  return entries;
};

const mirrorPrefix = async (bucketName, prefix, evidence) => {
  for (const entry of await listPrefix(bucketName, prefix)) {
    if (!entry || typeof entry.name !== "string" || entry.name === ".emptyFolderPlaceholder") continue;
    const objectName = `${prefix}${entry.name}`;
    if (!entry.id && !entry.metadata) {
      await mirrorPrefix(bucketName, `${objectName}/`, evidence);
      continue;
    }
    evidence.bytes += await downloadObject(bucketName, objectName);
    evidence.objects += 1;
  }
};

const bucketResponse = await requireOk(
  await fetch(`${supabaseUrl}/storage/v1/bucket`, { headers }),
  "list Storage buckets",
);
const buckets = await bucketResponse.json();
if (!Array.isArray(buckets)) throw new Error("Storage bucket list was not an array.");

const storageEvidence = [];
for (const bucket of buckets) {
  if (!bucket || typeof bucket.name !== "string") continue;
  const evidence = { bucket: bucket.name, objects: 0, bytes: 0 };
  await mirrorPrefix(bucket.name, "", evidence);
  storageEvidence.push(evidence);
}

const tombstoneColumns = [
  "organization_id",
  "chatwoot_account_id",
  "chatwoot_conversation_id",
  "source_deleted_at",
  "detected_at",
  "deletion_reason",
  "detection_run_id",
];
const tombstones = [];
for (let offset = 0; ; offset += 1000) {
  const query = new URLSearchParams({
    select: tombstoneColumns.join(","),
    order: "organization_id.asc,chatwoot_conversation_id.asc",
    limit: "1000",
    offset: String(offset),
  });
  const response = await requireOk(await fetch(
    `${supabaseUrl}/rest/v1/conversation_source_tombstones?${query}`,
    { headers: { ...headers, "Accept-Profile": "cw" } },
  ), "export deletion ledger");
  const page = await response.json();
  if (!Array.isArray(page)) throw new Error("Deletion ledger response was not an array.");
  tombstones.push(...page);
  if (page.length < 1000) break;
}

const csvCell = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
const ledger = [
  tombstoneColumns.map(csvCell).join(","),
  ...tombstones.map((row) => tombstoneColumns.map((column) => csvCell(row[column])).join(",")),
].join("\n") + "\n";
await writeFile(checkedPath("deletion-ledger.csv"), ledger, { flag: "wx" });

const evidence = {
  generatedAt: new Date().toISOString(),
  storage: storageEvidence,
  tombstones: tombstones.length,
  evidenceSha256: createHash("sha256").update(JSON.stringify(storageEvidence)).update(ledger).digest("hex"),
};
await writeFile(checkedPath("export-evidence.json"), `${JSON.stringify(evidence, null, 2)}\n`, { flag: "wx" });
console.log(JSON.stringify(evidence));
