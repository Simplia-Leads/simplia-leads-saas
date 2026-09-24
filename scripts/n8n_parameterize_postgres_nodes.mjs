// Pasa a SQL parametrizado todos los nodos Postgres de citas/reuniones que
// interpolaban valores con '{{ ... }}' dentro de la consulta.
//
// POR QUÉ (incidente 2026-09-24, docs/operacion/INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md,
// Fase 3.2): varios de esos valores NO son de confianza — fecha, hora y sede
// salen del texto que escribe el modelo (EXTRACT_CONFIRMATION_TEMPLATE), así que
// un cliente puede empujar por prompt una comilla hasta el SQL. Parametrizar
// elimina la clase entera. De paso, COBROS_CHECK_EXISTING (citas) buscaba citas
// SOLO por conversation_id: con ids de conversación repetidos entre dos
// Chatwoot self-hosted, la cita de un negocio le decía al otro "ya pagó". Se le
// añade el filtro por negocio.
//
// Mecánica: cada '{{ E }}' pasa a $n::text (la misma E reutiliza el mismo $n;
// el ::text evita "could not determine data type", y los casts que ya había —
// ::uuid, ::date, ::time, ::int— siguen aplicando sobre él). Los valores van en
// queryReplacement con la forma de ARRAY (la forma string se parte por comas).
//
// Uso:
//   N8N_API_TOKEN=... node scripts/n8n_parameterize_postgres_nodes.mjs --dry-run
//   N8N_API_TOKEN=... node scripts/n8n_parameterize_postgres_nodes.mjs --emit-sql <dir>
//   N8N_API_TOKEN=... node scripts/n8n_parameterize_postgres_nodes.mjs --apply citas

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.N8N_BASE_URL || "https://primary-production-407f7.up.railway.app";
const TOKEN = process.env.N8N_API_TOKEN;
const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const TECHNICAL_SUPPORT_ID = "lwvhKbhFCKEPXJth";
const BACKUP_DIR = path.join(import.meta.dirname, ".n8n_backups");

if (!TOKEN) {
    console.error("Falta N8N_API_TOKEN.");
    process.exit(2);
}
const args = process.argv.slice(2);
const apply = args.includes("--apply");
const emitIndex = args.indexOf("--emit-sql");
const emitDir = emitIndex >= 0 ? args[emitIndex + 1] : null;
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

const isPostgres = (node) => /postgres/i.test(node.type);
const PROJECT = "$('Variables').first().json.project_id";
const CONVERSATION = "$('Variables').first().json.conversation_id";

/** '{{ A }}::{{ B }}' (BOT_LOAD_MEMORY): un solo literal con dos plantillas. */
const SESSION_TWO_TEMPLATES = "'{{ $('Variables').first().json.project_id }}::{{ $('Variables').first().json.conversation_id }}'";

const genericTransform = (query) => {
    const expressions = [];
    const next = query.replace(/'\{\{\s*([\s\S]*?)\s*\}\}'/g, (_match, expression) => {
        if (expression.includes("}}") || expression.includes("{{")) {
            throw new Error(`literal con varias plantillas: ${expression.slice(0, 80)}`);
        }
        let index = expressions.indexOf(expression);
        if (index < 0) {
            expressions.push(expression);
            index = expressions.length - 1;
        }
        return `$${index + 1}::text`;
    });
    return { query: next, expressions };
};

const arrayReplacement = (expressions) =>
    `={{ [ ${expressions.map((expression) => `String(${expression} ?? '')`).join(", ")} ] }}`;

const transformNode = (node, label) => {
    const query = node.parameters?.query ?? "";
    if (!/\{\{/.test(query)) return null;

    if (node.name === "BOT_LOAD_MEMORY") {
        if (query.split(SESSION_TWO_TEMPLATES).length !== 2) throw new Error("BOT_LOAD_MEMORY: literal de sesión inesperado");
        return {
            query: query.replace(SESSION_TWO_TEMPLATES, "$1::text"),
            replacement: arrayReplacement([`${PROJECT} + '::' + ${CONVERSATION}`]),
        };
    }

    if (node.name === "update data n8n_Chat_histories") {
        // Ya parametrizado $1..$7 (forma string del array); solo el proyecto iba
        // interpolado. Se le agrega como $8 conservando el resto intacto.
        const current = node.parameters?.options?.queryReplacement ?? "";
        const projectLiteral = /'\{\{ \$\((['"])Variables\1\)\.first\(\)\.json\.project_id \}\}'::uuid/;
        if (!projectLiteral.test(query) || !/\n\]$/.test(current) || /\$8/.test(query)) {
            throw new Error("update data n8n_Chat_histories: forma inesperada");
        }
        return {
            query: query.replace(projectLiteral, "$8::uuid"),
            replacement: current.replace(/\n\]$/, `,\n  "{{ ${PROJECT} }}"\n]`),
        };
    }

    if (node.name === "COBROS_CHECK_EXISTING") {
        const legacyFilter = `where conversation_id = '{{ $("Variables").first().json.conversation_id }}'`;
        if (query.split(legacyFilter).length !== 2) throw new Error("COBROS_CHECK_EXISTING: filtro inesperado");
        return {
            query: query.replace(legacyFilter, "where bre_project_id = $1::text::uuid\n    and conversation_id = $2::text"),
            replacement: arrayReplacement([PROJECT, CONVERSATION]),
        };
    }

    const { query: next, expressions } = genericTransform(query);
    if (/\{\{/.test(next)) throw new Error(`${label}/${node.name}: quedó una plantilla sin comillas`);
    return { query: next, replacement: arrayReplacement(expressions) };
};

let failures = 0;
for (const label of targets) {
    const id = WORKFLOWS[label];
    console.log(`\n=== ${label} (${id}) ===`);
    const before = await api("GET", `/workflows/${id}`);
    const nodes = structuredClone(before.nodes);
    const changed = [];
    try {
        for (const node of nodes) {
            if (!isPostgres(node)) continue;
            const result = transformNode(node, label);
            if (!result) continue;
            if (node.parameters.options?.queryReplacement && node.name !== "update data n8n_Chat_histories") {
                throw new Error(`${node.name}: ya tenía queryReplacement y además plantillas en la consulta`);
            }
            node.parameters.query = result.query;
            node.parameters.options = { ...(node.parameters.options ?? {}), queryReplacement: result.replacement };
            changed.push(node);
        }
    } catch (error) {
        failures += 1;
        console.error(`  ABORTADO sin enviar nada: ${error.message}`);
        continue;
    }
    for (const node of changed) console.log(`  ${node.name}: ${node.parameters.options.queryReplacement.slice(0, 110)}`);
    console.log(`  ${changed.length} nodos a parametrizar`);

    if (emitDir) {
        await mkdir(emitDir, { recursive: true });
        await writeFile(
            path.join(emitDir, `${label}_parameterized.json`),
            JSON.stringify(changed.map((node) => ({ name: node.name, query: node.parameters.query, replacement: node.parameters.options.queryReplacement })), null, 2),
        );
        console.log(`  consultas escritas en ${emitDir}`);
    }
    if (!apply || !changed.length) {
        if (!apply) console.log(`  --dry-run: no se envía nada. Repite con --apply ${label}`);
        continue;
    }

    await mkdir(BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:.]/g, "").slice(0, 15) + "Z";
    const backupPath = path.join(BACKUP_DIR, `${label}_pre_parameterize_postgres_${stamp}.json`);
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
    const leftovers = after.nodes.filter((node) => isPostgres(node) && /\{\{/.test(node.parameters?.query ?? ""));
    const checks = [
        [`nodos ${before.nodes.length} -> ${after.nodes.length}`, after.nodes.length === before.nodes.length],
        [`active sigue ${before.active}`, after.active === before.active],
        ["binaryMode preservado", after.settings?.binaryMode === before.settings?.binaryMode],
        ["ninguna consulta Postgres con {{", leftovers.length === 0],
    ];
    for (const [what, ok] of checks) {
        console.log(`  ${ok ? "OK    " : "FALLA "} ${what}${!ok && leftovers.length ? `: ${leftovers.map((n) => n.name).join(", ")}` : ""}`);
        if (!ok) failures += 1;
    }
}

if (failures) {
    console.error(`\n${failures} fallo(s). Revisa el respaldo en ${BACKUP_DIR}.`);
    process.exit(1);
}
console.log("\nListo.");
