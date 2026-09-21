import fs from "node:fs";
import path from "node:path";

const APPLY = process.argv.includes("--apply");
const BASE = (process.env.N8N_BASE_URL || process.env.N8N_HOST || "https://primary-production-407f7.up.railway.app").replace(/\/$/, "");
const TOKEN = process.env.N8N_API_TOKEN || process.env.N8N_API_KEY || "";

const TARGETS = [
  { label: "citas", id: "AxLLw9gXslVlv4Mn", file: "n8n/workflows/citas.json" },
  { label: "reuniones", id: "wPpki2jnvFZNInw3", file: "n8n/workflows/reuniones.json" },
];

if (!TOKEN) {
  throw new Error("Falta N8N_API_TOKEN o N8N_API_KEY en el entorno.");
}

const api = async (route, init = {}) => {
  const response = await fetch(`${BASE}/api/v1${route}`, {
    ...init,
    headers: {
      "X-N8N-API-KEY": TOKEN,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const text = await response.text();
  const body = text ? JSON.parse(text) : null;
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}: ${text}`);
  }
  return body;
};

const putBody = (remote, local) => {
  const settings = { ...(local.settings || remote.settings || {}) };
  delete settings.binaryMode;
  delete settings.availableInMCP;
  return {
    name: local.name || remote.name,
    nodes: local.nodes,
    connections: local.connections,
    settings,
  };
};

const backupDir = path.resolve("scripts", ".n8n_backups");
fs.mkdirSync(backupDir, { recursive: true });

for (const target of TARGETS) {
  const remote = await api(`/workflows/${target.id}`);
  const local = JSON.parse(fs.readFileSync(target.file, "utf8"));
  const backupPath = path.join(backupDir, `${target.label}_pre_microsoft_email_calendar_${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(backupPath, JSON.stringify(remote, null, 2) + "\n", "utf8");

  console.log(`${target.label}: remote=${remote.nodes.length} nodos active=${remote.active}; local=${local.nodes.length} nodos; backup=${backupPath}`);

  if (!APPLY) continue;

  await api(`/workflows/${target.id}`, {
    method: "PUT",
    body: JSON.stringify(putBody(remote, local)),
  });
  const after = await api(`/workflows/${target.id}`);
  console.log(`${target.label}: actualizado remote=${after.nodes.length} nodos active=${after.active}`);
}

console.log(APPLY ? "n8n actualizado." : "Dry-run completo. Repite con --apply para actualizar.");
