// Verificación HMAC del webhook "SimpliaLeads Bot" en citas y reuniones, en
// MODO SOLO-REGISTRO (Fase 3.1 del incidente 2026-09-24,
// docs/operacion/INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md §5).
//
//   Webhook (rawBody: true) -> CAPTURE_RAW_BODY -> "Check if the message arrives…"
//   … Resolve Business (+ chatwoot_bot_webhook_secret) -> BUSINESS_RESOLVED_GATE
//     -> VERIFY_CHATWOOT_SIGNATURE -> Variables
//
// VERIFY anota signature_status en cada ejecución y NO bloquea nada mientras
// ENFORCE = false. Pasarlo a true solo tras comprobar en ejecuciones reales
// que todas dan 'valid' (el runbook del post-mortem dice cómo).
//
// Uso:
//   N8N_API_TOKEN=... node scripts/n8n_add_chatwoot_signature_check.mjs --dry-run
//   N8N_API_TOKEN=... node scripts/n8n_add_chatwoot_signature_check.mjs --apply citas

import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { CAPTURE_RAW_BODY_CODE, VERIFY_SIGNATURE_CODE } from "./n8n/chatwoot-signature-code.mjs";

const BASE = process.env.N8N_BASE_URL || "https://primary-production-407f7.up.railway.app";
const TOKEN = process.env.N8N_API_TOKEN;
const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const TECHNICAL_SUPPORT_ID = "lwvhKbhFCKEPXJth";
const BACKUP_DIR = path.join(import.meta.dirname, ".n8n_backups");

const WEBHOOK = "Webhook";
const CAPTURE = "CAPTURE_RAW_BODY";
const RESOLVE = "Resolve Business";
const GATE = "BUSINESS_RESOLVED_GATE";
const VERIFY = "VERIFY_CHATWOOT_SIGNATURE";
const NEXT = "Variables";
const TOKEN_COLUMN = "public.get_organization_secret(oca.organization_id, 'chatwoot_api_token') as chatwoot_api_token,";
const SECRET_COLUMN = "  public.get_organization_secret(oca.organization_id, 'chatwoot_bot_webhook_secret') as chatwoot_bot_webhook_secret,";

if (!TOKEN) {
    console.error("Falta N8N_API_TOKEN.");
    process.exit(2);
}
const args = process.argv.slice(2);
const apply = args.includes("--apply");
const only = args.find((a) => Object.keys(WORKFLOWS).includes(a));
const targets = only ? [only] : Object.keys(WORKFLOWS);
if (apply && !only) {
    console.error("--apply exige nombrar UN workflow (N8N_WORKFLOW.md §0).");
    process.exit(2);
}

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

const codeNode = (name, jsCode, position, notes) => ({
    parameters: { jsCode },
    type: "n8n-nodes-base.code",
    typeVersion: 2,
    position,
    id: randomUUID(),
    name,
    notes,
});

const patch = (workflow) => {
    if (workflow.nodes.some((n) => n.name === VERIFY || n.name === CAPTURE)) return { skip: "ya tiene la verificación de firma" };
    const nodes = structuredClone(workflow.nodes);
    const connections = structuredClone(workflow.connections);
    const webhook = nodes.find((n) => n.name === WEBHOOK);
    const resolve = nodes.find((n) => n.name === RESOLVE);
    const gate = nodes.find((n) => n.name === GATE);
    if (!webhook || !resolve || !gate) throw new Error("faltan Webhook / Resolve Business / BUSINESS_RESOLVED_GATE");

    const webhookOut = connections[WEBHOOK]?.main ?? [];
    if (webhookOut.length !== 1 || webhookOut[0].length !== 1) throw new Error("el Webhook debía tener una sola salida");
    const firstTarget = webhookOut[0][0].node;
    if (connections[GATE]?.main?.[0]?.[0]?.node !== NEXT || connections[GATE].main[0].length !== 1) {
        throw new Error(`${GATE} debía llevar solo a ${NEXT} por la rama true`);
    }
    const query = resolve.parameters.query ?? "";
    if (query.split(TOKEN_COLUMN).length !== 2) throw new Error("Resolve Business: no encuentro la columna chatwoot_api_token");

    webhook.parameters.options = { ...(webhook.parameters.options ?? {}), rawBody: true };
    resolve.parameters.query = query.replace(TOKEN_COLUMN, `${TOKEN_COLUMN}\n${SECRET_COLUMN}`);

    nodes.push(codeNode(
        CAPTURE,
        CAPTURE_RAW_BODY_CODE,
        [webhook.position[0] + 120, webhook.position[1] + 180],
        "Firma del webhook (2026-09-24): pasa los bytes crudos del Webhook (rawBody) a json.rawBody. json.body queda igual.",
    ));
    nodes.push(codeNode(
        VERIFY,
        VERIFY_SIGNATURE_CODE,
        [gate.position[0] + 120, gate.position[1] - 180],
        "HMAC-SHA256 de Chatwoot en JS puro. ENFORCE=false: solo registra signature_status, no bloquea.",
    ));

    connections[WEBHOOK] = { main: [[{ node: CAPTURE, type: "main", index: 0 }]] };
    connections[CAPTURE] = { main: [[{ node: firstTarget, type: "main", index: 0 }]] };
    connections[GATE].main[0] = [{ node: VERIFY, type: "main", index: 0 }];
    connections[VERIFY] = { main: [[{ node: NEXT, type: "main", index: 0 }]] };
    return { nodes, connections, firstTarget };
};

let failures = 0;
for (const label of targets) {
    const id = WORKFLOWS[label];
    console.log(`\n=== ${label} (${id}) ===`);
    const before = await api("GET", `/workflows/${id}`);
    let result;
    try {
        result = patch(before);
    } catch (error) {
        failures += 1;
        console.error(`  ABORTADO sin enviar nada: ${error.message}`);
        continue;
    }
    if (result.skip) {
        console.log(`  sin cambios: ${result.skip}`);
        continue;
    }
    console.log(`  ${WEBHOOK}(rawBody) -> ${CAPTURE} -> ${result.firstTarget} | ${GATE} -> ${VERIFY} -> ${NEXT}`);
    if (!apply) {
        console.log(`  --dry-run: no se envía nada. Repite con --apply ${label}`);
        continue;
    }

    await mkdir(BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:.]/g, "").slice(0, 15) + "Z";
    const backupPath = path.join(BACKUP_DIR, `${label}_pre_chatwoot_signature_${stamp}.json`);
    await writeFile(backupPath, JSON.stringify(before, null, 2), "utf8");
    console.log(`  respaldo: ${backupPath}`);

    // PUT sin binaryMode/availableInMCP (incluirlos da 400; omitirlos los preserva, N8N_WORKFLOW.md §0).
    await api("PUT", `/workflows/${id}`, {
        name: before.name,
        nodes: result.nodes,
        connections: result.connections,
        settings: {
            ...(before.settings?.timezone ? { timezone: before.settings.timezone } : {}),
            executionOrder: "v1",
            errorWorkflow: before.settings?.errorWorkflow ?? TECHNICAL_SUPPORT_ID,
        },
    });

    const after = await api("GET", `/workflows/${id}`);
    const checks = [
        [`nodos ${before.nodes.length} -> ${after.nodes.length}`, after.nodes.length === before.nodes.length + 2],
        [`active sigue ${before.active}`, after.active === before.active],
        ["binaryMode preservado", after.settings?.binaryMode === before.settings?.binaryMode],
        ["Webhook con rawBody", after.nodes.find((n) => n.name === WEBHOOK)?.parameters?.options?.rawBody === true],
        [`${WEBHOOK} -> ${CAPTURE} -> ${result.firstTarget}`, after.connections?.[WEBHOOK]?.main?.[0]?.[0]?.node === CAPTURE && after.connections?.[CAPTURE]?.main?.[0]?.[0]?.node === result.firstTarget],
        [`${GATE} -> ${VERIFY} -> ${NEXT}`, after.connections?.[GATE]?.main?.[0]?.[0]?.node === VERIFY && after.connections?.[VERIFY]?.main?.[0]?.[0]?.node === NEXT],
        ["Resolve Business trae el secreto", (after.nodes.find((n) => n.name === RESOLVE)?.parameters?.query ?? "").includes("chatwoot_bot_webhook_secret")],
    ];
    for (const [what, ok] of checks) {
        console.log(`  ${ok ? "OK    " : "FALLA "} ${what}`);
        if (!ok) failures += 1;
    }
}

if (failures) {
    console.error(`\n${failures} fallo(s). Revisa el respaldo en ${BACKUP_DIR}.`);
    process.exit(1);
}
console.log("\nListo.");
