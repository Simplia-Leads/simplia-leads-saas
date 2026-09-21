import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const base = (process.env.N8N_BASE_URL || "https://primary-production-407f7.up.railway.app").replace(/\/$/, "");
const token = process.env.N8N_API_TOKEN || "";
const id = "iyNiZMuWGmkmiRaY";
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
const detect = workflow.nodes.find((node) => node.name === "Detect Waitlist Reply Intent");
const persist = workflow.nodes.find((node) => node.name === "Persist Waitlist Reply State");
if (!detect || !persist) throw new Error("No se encontraron los nodos de estado del waitlist");

const code = detect.parameters.jsCode;
if (!code.includes("waitlist_rejected_next")) {
  detect.parameters.jsCode = code.replace(
    "waitlist_data_pending_next: dataPendingNext }",
    "waitlist_data_pending_next: dataPendingNext, waitlist_rejected_next: outcome === 'declined' }",
  );
}
const jsonBody = String(persist.parameters.jsonBody || "");
if (!jsonBody.includes("waitlist_rejected")) {
  persist.parameters.jsonBody = `={"custom_attributes":{"waitlist_offer_pending":"{{ $('Detect Waitlist Reply Intent').first().json.waitlist_offer_pending_next }}","waitlist_interest_pending":"{{ $('Detect Waitlist Reply Intent').first().json.waitlist_interest_pending_next }}","waitlist_data_pending":"{{ $('Detect Waitlist Reply Intent').first().json.waitlist_data_pending_next }}","waitlist_rejected":"{{ $('Detect Waitlist Reply Intent').first().json.waitlist_rejected_next }}"}}`;
}

await mkdir(path.resolve("scripts", ".n8n_backups"), { recursive: true });
const backup = path.resolve("scripts", ".n8n_backups", `simplia_chatwoot_pre_rejection_state_${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
await writeFile(backup, JSON.stringify(workflow, null, 2));
console.log(`Backup escrito: ${backup}`);
console.log(`Modo: ${apply ? "APPLY" : "DRY-RUN"}`);
if (apply) {
  const updated = await api(`/workflows/${id}`, {
    method: "PUT",
    body: JSON.stringify({ name: workflow.name, nodes: workflow.nodes, connections: workflow.connections, settings: workflow.settings || { executionOrder: "v1" } }),
  });
  console.log(`Workflow actualizado: ${updated.id}`);
}
