// Cobros en el Chat — Servicios (SL-PMO-016), Fase 6, paso 1 de N8N_WORKFLOW.md
// §13.16: "el nodo que resuelve el negocio y el que expone variables ganan
// los campos de cobros".
//
// Decisión de arquitectura ya tomada y documentada (§13.16, CLAUDE.md): los
// datos de cobro (métodos activos, cuentas bancarias, monto configurado) se
// resuelven EN VIVO en cada mensaje — igual que plan_tier o los tokens de
// Meta/Google — nunca horneados en el prompt compilado. Este script SOLO
// añade esa resolución de datos (Resolve Business + Variables); no toca
// ninguna rama de conversación, no agrega la compuerta de pago ni la cadena
// de visión — esas exigen diseño y verificación conversacional aparte y
// quedan para un script posterior. Es deliberadamente el cambio más chico y
// más seguro posible: mismo patrón "Wave 1" ya usado para Meta CAPI y para
// Google Calendar/Gmail (agregar columnas a un SELECT + campos a un Set),
// cero riesgo de romper una conversación existente porque ningún negocio sin
// Cobros activo verá NINGÚN campo nuevo usado en ninguna rama todavía.
//
// Uso:
//   N8N_API_TOKEN=... node scripts/n8n_add_cobros_fields.mjs --dry-run
//   N8N_API_TOKEN=... node scripts/n8n_add_cobros_fields.mjs --apply citas
//   N8N_API_TOKEN=... node scripts/n8n_add_cobros_fields.mjs --apply reuniones
//
// SIEMPRE citas primero, verificar, y solo entonces reuniones (N8N_WORKFLOW.md §0).

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

const BASE = process.env.N8N_BASE_URL || "https://primary-production-407f7.up.railway.app";
const TOKEN = process.env.N8N_API_TOKEN;

const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const BACKUP_DIR = path.join(import.meta.dirname, ".n8n_backups");

if (!TOKEN) {
    console.error("Falta N8N_API_TOKEN. Uso: N8N_API_TOKEN=... node scripts/n8n_add_cobros_fields.mjs --dry-run");
    process.exit(2);
}

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const only = args.find((a) => Object.keys(WORKFLOWS).includes(a));
const targets = only ? [only] : Object.keys(WORKFLOWS);

if (apply && !only) {
    console.error("--apply exige nombrar UN workflow: --apply citas  |  --apply reuniones");
    console.error("N8N_WORKFLOW.md §0: se aplica primero en citas, se verifica, y solo entonces en reuniones.");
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

const JOIN_MARKER = "left join public.organization_notification_settings ons\n  on ons.organization_id = oca.organization_id";
const JOIN_INSERT = `${JOIN_MARKER}\nleft join public.organization_payment_settings ops\n  on ops.organization_id = oca.organization_id`;

const SELECT_MARKER = "  o.name as organization_name,";
const SELECT_INSERT = `  o.name as organization_name,
  -- Cobros (SL-PMO-016 §13.16): resuelto EN VIVO, nunca horneado en el
  -- prompt — un negocio que cambia de cuenta bancaria no debe seguir
  -- ofreciendo la vieja hasta un "Generar".
  coalesce(ops.enabled, false) as payment_enabled,
  coalesce(ops.enabled_methods, '{}') as payment_methods,
  ops.default_currency as payment_currency,
  ops.amount_mode as payment_amount_mode,
  ops.fixed_amount_cents as payment_fixed_amount_cents,
  ops.percentage_bps as payment_percentage_bps,
  ops.bank_accounts as payment_bank_accounts,
  ops.payment_window_hours as payment_window_hours,`;

const patchResolveBusiness = (node) => {
    const query = node.parameters?.query;
    if (typeof query !== "string") throw new Error("Resolve Business no tiene parameters.query como string.");
    if (query.includes("payment_enabled")) return { query, changed: false };
    if (!query.includes(JOIN_MARKER)) throw new Error("No se encontró el JOIN de organization_notification_settings — el workflow cambió de forma, abortar.");
    if (!query.includes(SELECT_MARKER)) throw new Error("No se encontró 'o.name as organization_name' en el SELECT — el workflow cambió de forma, abortar.");
    const withJoin = query.replace(JOIN_MARKER, JOIN_INSERT);
    const withSelect = withJoin.replace(SELECT_MARKER, SELECT_INSERT);
    return { query: withSelect, changed: true };
};

const COBROS_VARIABLE_FIELDS = [
    ["payment_enabled", "boolean", "payment_enabled"],
    ["payment_methods", "string", "payment_methods"],
    ["payment_currency", "string", "payment_currency"],
    ["payment_amount_mode", "string", "payment_amount_mode"],
    ["payment_fixed_amount_cents", "string", "payment_fixed_amount_cents"],
    ["payment_percentage_bps", "string", "payment_percentage_bps"],
    ["payment_bank_accounts", "string", "payment_bank_accounts"],
    ["payment_window_hours", "string", "payment_window_hours"],
];

const patchVariables = (node) => {
    const assignments = node.parameters?.assignments?.assignments;
    if (!Array.isArray(assignments)) throw new Error("Variables no tiene parameters.assignments.assignments como array.");
    if (assignments.some((a) => a.name === "payment_enabled")) return { assignments, changed: false };
    const added = COBROS_VARIABLE_FIELDS.map(([name, type, resolveKey]) => ({
        id: randomUUID(),
        name,
        type,
        value: `={{ $('Resolve Business').first().json.${resolveKey} }}`,
    }));
    return { assignments: [...assignments, ...added], changed: true };
};

const patch = (workflow) => {
    const resolveNode = workflow.nodes.find((n) => n.name === "Resolve Business");
    const variablesNode = workflow.nodes.find((n) => n.name === "Variables");
    if (!resolveNode) throw new Error('falta el nodo "Resolve Business"');
    if (!variablesNode) throw new Error('falta el nodo "Variables"');

    const resolveResult = patchResolveBusiness(resolveNode);
    const variablesResult = patchVariables(variablesNode);
    if (!resolveResult.changed && !variablesResult.changed) {
        return { skip: "ambos nodos ya tienen los campos de Cobros" };
    }

    const nodes = structuredClone(workflow.nodes);
    const newResolveNode = nodes.find((n) => n.name === "Resolve Business");
    const newVariablesNode = nodes.find((n) => n.name === "Variables");
    newResolveNode.parameters.query = resolveResult.query;
    newVariablesNode.parameters.assignments.assignments = variablesResult.assignments;

    return { nodes, connections: workflow.connections, resolveChanged: resolveResult.changed, variablesChanged: variablesResult.changed };
};

const putBody = (workflow, nodes, connections) => ({
    name: workflow.name,
    nodes,
    connections,
    settings: { executionOrder: "v1" },
});

let failures = 0;
for (const label of targets) {
    const id = WORKFLOWS[label];
    console.log(`\n=== ${label} (${id}) ===`);
    const before = await api("GET", `/workflows/${id}`);
    console.log(`  antes: ${before.nodes.length} nodos, activo=${before.active}`);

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
    console.log(`  Resolve Business cambiado: ${result.resolveChanged} · Variables cambiado: ${result.variablesChanged}`);

    if (!apply) {
        console.log("  --dry-run: no se envía nada. Repite con --apply " + label);
        continue;
    }

    await mkdir(BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:.]/g, "").slice(0, 15) + "Z";
    const backupPath = path.join(BACKUP_DIR, `${label}_pre_cobros_fields_${stamp}.json`);
    await writeFile(backupPath, JSON.stringify(before, null, 2), "utf8");
    console.log(`  respaldo: ${backupPath}`);

    await api("PUT", `/workflows/${id}`, putBody(before, result.nodes, result.connections));

    const after = await api("GET", `/workflows/${id}`);
    const afterVars = after.nodes.find((n) => n.name === "Variables")?.parameters?.assignments?.assignments ?? [];
    const afterQuery = after.nodes.find((n) => n.name === "Resolve Business")?.parameters?.query ?? "";
    const checks = [
        [`nodos ${before.nodes.length} -> ${after.nodes.length} (sin cambio: solo se editó contenido de 2 nodos)`, after.nodes.length === before.nodes.length],
        ["active sigue igual", after.active === before.active],
        ["binaryMode preservado", after.settings?.binaryMode === before.settings?.binaryMode],
        ["availableInMCP preservado", after.settings?.availableInMCP === before.settings?.availableInMCP],
        ["errorWorkflow preservado", after.settings?.errorWorkflow === before.settings?.errorWorkflow],
        ["Resolve Business trae payment_enabled", afterQuery.includes("payment_enabled")],
        ["Variables trae los 8 campos payment_*", COBROS_VARIABLE_FIELDS.every(([name]) => afterVars.some((a) => a.name === name))],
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
