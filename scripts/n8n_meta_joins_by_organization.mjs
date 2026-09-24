// "Resolve Business" une cw.meta_capi_configs / cw.meta_ads_configs por
// NEGOCIO, no por chatwoot account_id.
//
// POR QUÉ (incidente 2026-09-24, docs/operacion/INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md):
// esas tablas eran únicas por account_id y dos Chatwoot self-hosted comparten
// la cuenta 1, así que el bot de Test 4 leía el dataset/token de Meta de Test 3.
// La migración 20260924130000 las hizo únicas por organization_id; este script
// cambia el join de n8n para que lea la fila de SU negocio. Aplicar DESPUÉS de
// la migración (la columna tiene que existir).
//
// Uso:
//   N8N_API_TOKEN=... node scripts/n8n_meta_joins_by_organization.mjs --dry-run
//   N8N_API_TOKEN=... node scripts/n8n_meta_joins_by_organization.mjs --apply citas
//   N8N_API_TOKEN=... node scripts/n8n_meta_joins_by_organization.mjs --apply reuniones

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.N8N_BASE_URL || "https://primary-production-407f7.up.railway.app";
const TOKEN = process.env.N8N_API_TOKEN;
const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const TECHNICAL_SUPPORT_ID = "lwvhKbhFCKEPXJth";
const BACKUP_DIR = path.join(import.meta.dirname, ".n8n_backups");
const RESOLVE = "Resolve Business";

const OLD_JOINS = `left join cw.meta_capi_configs mcc
  on mcc.account_id = oca.chatwoot_account_id
left join cw.meta_ads_configs mac
  on mac.account_id = oca.chatwoot_account_id`;
const NEW_JOINS = `left join cw.meta_capi_configs mcc
  on mcc.organization_id = oca.organization_id
left join cw.meta_ads_configs mac
  on mac.organization_id = oca.organization_id`;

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

let failures = 0;
for (const label of targets) {
    const id = WORKFLOWS[label];
    console.log(`\n=== ${label} (${id}) ===`);
    const before = await api("GET", `/workflows/${id}`);
    const node = before.nodes.find((n) => n.name === RESOLVE);
    const query = node?.parameters?.query ?? "";
    if (query.includes(NEW_JOINS)) {
        console.log("  sin cambios: ya une por organization_id");
        continue;
    }
    if (query.split(OLD_JOINS).length !== 2) {
        failures += 1;
        console.error("  ABORTADO sin enviar nada: los joins de Meta no son los esperados");
        continue;
    }
    console.log("  mcc/mac: account_id -> organization_id");
    if (!apply) {
        console.log(`  --dry-run: no se envía nada. Repite con --apply ${label}`);
        continue;
    }

    const nodes = structuredClone(before.nodes);
    nodes.find((n) => n.name === RESOLVE).parameters.query = query.replace(OLD_JOINS, NEW_JOINS);

    await mkdir(BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:.]/g, "").slice(0, 15) + "Z";
    const backupPath = path.join(BACKUP_DIR, `${label}_pre_meta_joins_by_organization_${stamp}.json`);
    await writeFile(backupPath, JSON.stringify(before, null, 2), "utf8");
    console.log(`  respaldo: ${backupPath}`);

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
    const afterQuery = after.nodes.find((n) => n.name === RESOLVE)?.parameters?.query ?? "";
    const checks = [
        [`nodos ${before.nodes.length} -> ${after.nodes.length}`, after.nodes.length === before.nodes.length],
        [`active sigue ${before.active}`, after.active === before.active],
        ["binaryMode preservado", after.settings?.binaryMode === before.settings?.binaryMode],
        ["joins por organization_id", afterQuery.includes(NEW_JOINS) && !afterQuery.includes("mcc.account_id") && !afterQuery.includes("mac.account_id")],
    ];
    for (const [what, ok] of checks) {
        console.log(`  ${ok ? "OK    " : "FALLA "} ${what}`);
        if (!ok) failures += 1;
    }
}

if (failures) {
    console.error(`\n${failures} comprobación(es) fallida(s). Revisa el respaldo en ${BACKUP_DIR}.`);
    process.exit(1);
}
console.log("\nListo.");
