// Enciende o apaga la EXIGENCIA de firma HMAC en VERIFY_CHATWOOT_SIGNATURE
// (docs/operacion/INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md §5).
//
// Antes de --on: comprobar con --report que las ejecuciones reales recientes
// dan signature_status = 'valid'. Con ENFORCE activo, una firma inválida hace
// fallar la ejecución (alerta a Technical Support) y el bot no responde.
//
// Uso:
//   N8N_API_TOKEN=... node scripts/n8n_set_signature_enforce.mjs --report
//   N8N_API_TOKEN=... node scripts/n8n_set_signature_enforce.mjs --on --apply citas
//   N8N_API_TOKEN=... node scripts/n8n_set_signature_enforce.mjs --off --apply citas

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.N8N_BASE_URL || "https://primary-production-407f7.up.railway.app";
const TOKEN = process.env.N8N_API_TOKEN;
const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const TECHNICAL_SUPPORT_ID = "lwvhKbhFCKEPXJth";
const BACKUP_DIR = path.join(import.meta.dirname, ".n8n_backups");
const VERIFY = "VERIFY_CHATWOOT_SIGNATURE";

if (!TOKEN) {
    console.error("Falta N8N_API_TOKEN.");
    process.exit(2);
}
const args = process.argv.slice(2);
const report = args.includes("--report");
const turnOn = args.includes("--on");
const turnOff = args.includes("--off");
const apply = args.includes("--apply");
const only = args.find((a) => Object.keys(WORKFLOWS).includes(a));

const api = async (method, pathname, body) => {
    const response = await fetch(`${BASE}/api/v1${pathname}`, {
        method,
        headers: { "X-N8N-API-KEY": TOKEN, ...(body ? { "Content-Type": "application/json" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`HTTP ${response.status} en ${method} ${pathname}: ${text.slice(0, 400)}`);
    return JSON.parse(text);
};

if (report) {
    for (const [label, id] of Object.entries(WORKFLOWS)) {
        const executions = await api("GET", `/executions?workflowId=${id}&limit=100&includeData=true`);
        const counts = {};
        for (const execution of executions.data) {
            const status = execution.data?.resultData?.runData?.[VERIFY]?.[0]?.data?.main?.[0]?.[0]?.json?.signature_status;
            if (!status) continue;
            counts[status] = (counts[status] ?? 0) + 1;
        }
        console.log(`${label}: ${JSON.stringify(counts)} (últimas 100 ejecuciones con el nodo)`);
    }
    process.exit(0);
}

if (turnOn === turnOff || !apply || !only) {
    console.error("Uso: --report | (--on | --off) --apply citas|reuniones");
    process.exit(2);
}

const id = WORKFLOWS[only];
const before = await api("GET", `/workflows/${id}`);
const nodes = structuredClone(before.nodes);
const verify = nodes.find((n) => n.name === VERIFY);
if (!verify) throw new Error(`${only}: no existe ${VERIFY}`);
const from = turnOn ? "const ENFORCE = false;" : "const ENFORCE = true;";
const to = turnOn ? "const ENFORCE = true;" : "const ENFORCE = false;";
if (!verify.parameters.jsCode.includes(from)) {
    console.log(`sin cambios: ${only} ya tiene ${to}`);
    process.exit(0);
}
verify.parameters.jsCode = verify.parameters.jsCode.replace(from, to);

await mkdir(BACKUP_DIR, { recursive: true });
const stamp = new Date().toISOString().replace(/[-:.]/g, "").slice(0, 15) + "Z";
await writeFile(path.join(BACKUP_DIR, `${only}_pre_signature_enforce_${stamp}.json`), JSON.stringify(before, null, 2), "utf8");

// PUT sin binaryMode/availableInMCP (incluirlos da 400; omitirlos los preserva, N8N_WORKFLOW.md §0).
await api("PUT", `/workflows/${id}`, {
    name: before.name,
    nodes,
    connections: before.connections,
    settings: {
        ...(before.settings?.timezone ? { timezone: before.settings.timezone } : {}),
        executionOrder: "v1",
        errorWorkflow: before.settings?.errorWorkflow ?? TECHNICAL_SUPPORT_ID,
    },
});
const after = await api("GET", `/workflows/${id}`);
const ok = after.nodes.find((n) => n.name === VERIFY)?.parameters?.jsCode.includes(to) && after.active === before.active;
console.log(ok ? `OK ${only}: ${to}` : `FALLA ${only}: revisa el respaldo en ${BACKUP_DIR}`);
if (!ok) process.exit(1);
