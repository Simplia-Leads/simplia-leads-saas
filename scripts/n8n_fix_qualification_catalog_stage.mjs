/**
 * Resilience patch for both scheduling workflows' qualification adapters.
 * The runtime now includes `stage` in catalog replies. During a version mismatch,
 * an otherwise valid informational reply must still reach the normal sales flow.
 * All other malformed responses continue to fail closed.
 *
 * N8N_API_KEY=... node scripts/n8n_fix_qualification_catalog_stage.mjs [--apply]
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const base = (process.env.N8N_BASE_URL || "https://n8n-padre.simpliaconsulting.com").replace(/\/$/, "");
const token = process.env.N8N_API_KEY || process.env.N8N_API_TOKEN;
const targets = [
  { label: "citas", id: "AxLLw9gXslVlv4Mn" },
  { label: "reuniones", id: "wPpki2jnvFZNInw3" },
];
const apply = process.argv.includes("--apply");
if (!token) throw new Error("N8N_API_KEY is required.");

const headers = { "X-N8N-API-KEY": token, "Content-Type": "application/json" };
const api = async (method, route, body) => {
  const response = await fetch(`${base}/api/v1${route}`, {
    method, headers, ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(`n8n API ${method} ${route}: HTTP ${response.status}`);
  return result;
};

const patchWorkflow = async ({ label, id: workflowId }) => {
const workflow = await api("GET", `/workflows/${workflowId}`);
const node = workflow.nodes.find((item) => item.name === "QUALIFICATION_RUNTIME_ADVANCE");
if (!node || typeof node.parameters?.jsCode !== "string") {
  throw new Error(`${label}: QUALIFICATION_RUNTIME_ADVANCE was not found.`);
}
const oldLine = "const result = typeof raw === 'string' ? JSON.parse(raw) : raw;";
const guard = `if (result && typeof result === 'object' && result.action === 'answer_catalog'
  && result.requestId === null && result.bookingAllowed === false && !result.stage
  && ['observe', 'enforce'].includes(String(v.qualification_stage))) {
  result.stage = v.qualification_stage;
}`;
if (node.parameters.jsCode.includes(guard)) {
  console.log(`${label}: qualification catalog stage guard already present.`);
} else {
  if (node.parameters.jsCode.split(oldLine).length !== 2) {
    throw new Error(`${label}: unexpected runtime adapter code; refusing to patch.`);
  }
  if (!apply) {
    console.log(`${label}: dry run passed.`);
  } else {
    const backupDir = path.resolve("scripts", ".n8n_backups");
    await mkdir(backupDir, { recursive: true });
    await writeFile(path.join(backupDir, `${label}_pre_qualification_catalog_stage_${new Date().toISOString().replace(/[:.]/g, "-")}.json`),
      JSON.stringify(workflow, null, 2));
    node.parameters.jsCode = node.parameters.jsCode.replace(oldLine, `${oldLine}\n${guard}`);
    const settings = { ...workflow.settings };
    delete settings.binaryMode;
    delete settings.availableInMCP;
    await api("PUT", `/workflows/${workflowId}`, {
      name: workflow.name, nodes: workflow.nodes, connections: workflow.connections, settings,
    });
    const verified = await api("GET", `/workflows/${workflowId}`);
    const updated = verified.nodes.find((item) => item.name === node.name);
    if (!updated?.parameters?.jsCode?.includes(guard)) throw new Error(`${label}: remote verification failed.`);
    console.log(`${label}: updated and verified workflow ${workflowId}.`);
  }
}
};

for (const target of targets) await patchWorkflow(target);
