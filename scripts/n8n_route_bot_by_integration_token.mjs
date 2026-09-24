// Resuelve el negocio del bot por el token de la URL, no por account_id.
//
// POR QUÉ (incidente 2026-09-24, docs/operacion/INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md):
// "Resolve Business" filtraba `where oca.chatwoot_account_id = <body.account.id>
// order by p.created_at asc limit 1`. Test 3 y Test 4 viven en dos Chatwoot
// self-hosted distintos y los dos tienen account_id = 1 (cada instancia numera
// desde 1), así que TODO mensaje de Test 4 se procesó como si fuera de Test 3:
// bienvenida de Coriesgos dentro de una conversación de Test 3 (la "bienvenida
// doble") y un PUT a un contacto que no existía en esa instancia (404: Test 4
// nunca recibió respuesta). Fue una fuga entre inquilinos: clave OpenAI,
// memoria y etiquetas de un negocio usadas para el tráfico del otro.
//
// Arreglo:
//  1. El webhook "SimpliaLeads Bot" de cada negocio lleva ya
//     `?integration=<webhook_route_token>` (organization-integrations-api /
//     onboarding-bre-api, _shared/n8n-bot-webhook.ts).
//  2. Aquí: Resolve Business filtra por ese token Y el account_id. Sin token,
//     solo resuelve si exactamente UNA organización tiene ese account_id
//     (compatibilidad legacy); ambiguo => cero filas, jamás adivinar.
//  3. Los valores van por `queryReplacement` en forma de ARRAY — la forma
//     string se parte por comas — lo que además elimina la interpolación
//     cruda de `body.account.id` (inyección SQL en un webhook público).
//  4. alwaysOutputData + dos IF nuevos:
//       BUSINESS_RESOLVED_GATE (project_id presente) -> true: Variables (flujo intacto)
//                                                    -> false: UNRESOLVED_INCOMING?
//       UNRESOLVED_INCOMING? (message_type = incoming) -> true: Stop and Error
//                                                         (dispara Technical Support)
//                                                      -> false: nada (los mensajes
//                                                         salientes del propio bot
//                                                         también pasan por aquí,
//                                                         alertar sería spam).
//
// Uso:
//   N8N_API_TOKEN=... node scripts/n8n_route_bot_by_integration_token.mjs --dry-run
//   N8N_API_TOKEN=... node scripts/n8n_route_bot_by_integration_token.mjs --apply citas
//   N8N_API_TOKEN=... node scripts/n8n_route_bot_by_integration_token.mjs --apply reuniones

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.N8N_BASE_URL || "https://primary-production-407f7.up.railway.app";
const TOKEN = process.env.N8N_API_TOKEN;
const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const TECHNICAL_SUPPORT_ID = "lwvhKbhFCKEPXJth";
const BACKUP_DIR = path.join(import.meta.dirname, ".n8n_backups");

const RESOLVE = "Resolve Business";
const NEXT = "Variables";
const GATE = "BUSINESS_RESOLVED_GATE";
const INCOMING = "UNRESOLVED_INCOMING?";
const STOP = "Webhook sin negocio identificable";

const OLD_WHERE = `where oca.chatwoot_account_id = {{ $('Webhook').first().json.body.account.id }}::bigint
order by p.created_at asc
limit 1;`;

const NEW_WHERE = `where oca.chatwoot_account_id = nullif($2::text, '')::bigint
  and (
    oca.webhook_route_token::text = nullif($1::text, '')
    or (
      nullif($1::text, '') is null
      and (
        select count(*)
        from public.organization_chatwoot_accounts x
        where x.chatwoot_account_id = nullif($2::text, '')::bigint
      ) = 1
    )
  )
order by p.created_at asc
limit 1;`;

const QUERY_REPLACEMENT =
    "={{ [ String($('Webhook').first().json.query?.integration ?? ''), String($('Webhook').first().json.body?.account?.id ?? '') ] }}";

if (!TOKEN) {
    console.error("Falta N8N_API_TOKEN.");
    process.exit(2);
}

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const only = args.find((a) => Object.keys(WORKFLOWS).includes(a));
const targets = only ? [only] : Object.keys(WORKFLOWS);
if (apply && !only) {
    console.error("--apply exige nombrar UN workflow: --apply citas | --apply reuniones (N8N_WORKFLOW.md §0).");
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

const strictOptions = { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 3 };

const buildNodes = ([x, y]) => [
    {
        parameters: {
            conditions: {
                options: strictOptions,
                conditions: [{
                    id: "bizres01-0000-4000-8000-projectIdPres",
                    leftValue: "={{ String($json.project_id ?? '').trim() }}",
                    rightValue: "",
                    operator: { type: "string", operation: "notEmpty", singleValue: true },
                }],
                combinator: "and",
            },
            options: {},
        },
        type: "n8n-nodes-base.if",
        typeVersion: 2.3,
        position: [x + 208, y],
        id: "bizres01-node-4000-8000-resolvedgate1",
        name: GATE,
        notes: "Incidente 2026-09-24: sin negocio resuelto no se sigue. Nunca adivinar el inquilino (antes: limit 1 sobre account_id compartido entre instancias).",
    },
    {
        parameters: {
            conditions: {
                options: strictOptions,
                conditions: [{
                    id: "bizres01-0000-4000-8000-isIncomingMsg",
                    leftValue: "={{ String($('Webhook').first().json.body?.message_type ?? '') }}",
                    rightValue: "incoming",
                    operator: { type: "string", operation: "equals" },
                }],
                combinator: "and",
            },
            options: {},
        },
        type: "n8n-nodes-base.if",
        typeVersion: 2.3,
        position: [x + 416, y + 200],
        id: "bizres01-node-4000-8000-unresincoming",
        name: INCOMING,
        notes: "Solo un mensaje ENTRANTE sin negocio es alarma real. Los salientes del propio bot también pasan por Resolve Business.",
    },
    {
        parameters: {
            errorMessage: "={{ 'Webhook del bot sin negocio identificable: integration=' + String($('Webhook').first().json.query?.integration ?? '(sin token)') + ', account_id=' + String($('Webhook').first().json.body?.account?.id ?? '') + '. Revisar organization_chatwoot_accounts.webhook_route_token y la URL del webhook SimpliaLeads Bot en Chatwoot.' }}",
        },
        type: "n8n-nodes-base.stopAndError",
        typeVersion: 1,
        position: [x + 624, y + 200],
        id: "bizres01-node-4000-8000-stopunresolvd",
        name: STOP,
    },
];

const patch = (workflow) => {
    if (workflow.nodes.some((n) => n.name === GATE)) return { skip: `ya tiene ${GATE}` };
    const resolve = workflow.nodes.find((n) => n.name === RESOLVE);
    if (!resolve) throw new Error(`falta "${RESOLVE}"`);
    const query = resolve.parameters.query ?? "";
    if (!query.includes(OLD_WHERE)) throw new Error(`la cláusula where de "${RESOLVE}" no es la esperada`);
    if ((query.match(/\{\{/g) ?? []).length !== 1) throw new Error(`"${RESOLVE}" tiene expresiones inesperadas`);
    const out = workflow.connections[RESOLVE]?.main ?? [];
    if (out.length !== 1 || out[0]?.length !== 1 || out[0][0].node !== NEXT) {
        throw new Error(`"${RESOLVE}" debía conectar solo con "${NEXT}"`);
    }

    const nodes = structuredClone(workflow.nodes);
    const connections = structuredClone(workflow.connections);
    const target = nodes.find((n) => n.name === RESOLVE);
    target.parameters.query = query.replace(OLD_WHERE, NEW_WHERE);
    target.parameters.options = { ...(target.parameters.options ?? {}), queryReplacement: QUERY_REPLACEMENT };
    target.alwaysOutputData = true;

    nodes.push(...buildNodes(target.position));
    connections[RESOLVE] = { main: [[{ node: GATE, type: "main", index: 0 }]] };
    connections[GATE] = { main: [[{ node: NEXT, type: "main", index: 0 }], [{ node: INCOMING, type: "main", index: 0 }]] };
    connections[INCOMING] = { main: [[{ node: STOP, type: "main", index: 0 }], []] };
    return { nodes, connections };
};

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
    console.log(`  ${RESOLVE} -> ${GATE} -> ${NEXT} | false -> ${INCOMING} -> ${STOP}`);
    if (!apply) {
        console.log(`  --dry-run: no se envía nada. Repite con --apply ${label}`);
        continue;
    }

    await mkdir(BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:.]/g, "").slice(0, 15) + "Z";
    const backupPath = path.join(BACKUP_DIR, `${label}_pre_route_by_integration_token_${stamp}.json`);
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
    const resolved = after.nodes.find((n) => n.name === RESOLVE);
    const checks = [
        [`nodos ${before.nodes.length} -> ${after.nodes.length}`, after.nodes.length === before.nodes.length + 3],
        [`active sigue ${before.active}`, after.active === before.active],
        ["binaryMode preservado", after.settings?.binaryMode === before.settings?.binaryMode],
        ["errorWorkflow preservado", after.settings?.errorWorkflow === (before.settings?.errorWorkflow ?? TECHNICAL_SUPPORT_ID)],
        ["consulta sin {{", !/\{\{/.test(resolved?.parameters?.query ?? "")],
        ["filtra por webhook_route_token", (resolved?.parameters?.query ?? "").includes("oca.webhook_route_token::text = nullif($1::text, '')")],
        ["queryReplacement en forma de array", resolved?.parameters?.options?.queryReplacement === QUERY_REPLACEMENT],
        ["alwaysOutputData", resolved?.alwaysOutputData === true],
        [`${GATE} true -> ${NEXT}`, after.connections?.[GATE]?.main?.[0]?.[0]?.node === NEXT],
        [`${INCOMING} true -> ${STOP}`, after.connections?.[INCOMING]?.main?.[0]?.[0]?.node === STOP],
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
