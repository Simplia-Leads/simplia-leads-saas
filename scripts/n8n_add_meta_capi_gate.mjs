// Inserta el nodo META_CAPI_GATE en los dos workflows del bot (citas y
// reuniones), justo antes de "payload Meta CAPI".
//
// POR QUÉ (SL-PMO-014): Meta CAPI pasó a ser OPCIONAL. Hasta ahora el nodo
// "CAPI meta" se disparaba SIEMPRE después de crear la cita, construyendo su
// URL con `meta_capi_dataset_id`. Un negocio sin configuración Meta hace que
// ese campo llegue null (los LEFT JOIN de "Resolve Business" son
// intencionales, N8N_WORKFLOW.md §2), la URL sale
// ".../v20.0/null/events", Meta responde 400, el nodo revienta y salta una
// alerta al workflow de soporte técnico. Con Meta opcional eso pasaría de
// caso raro a caso NORMAL: una alerta falsa por cada cita de cada negocio que
// no anuncia en Meta.
//
// Se descartó a propósito poner `onError: continueRegularOutput` en "CAPI
// meta": enmascararía también los fallos REALES de Meta (token vencido,
// dataset mal escrito), que es justo lo que la alerta debe cazar.
//
// Mismo patrón que TRIAL_PERSIST_GATE: un IF cuya rama `false` no conecta con
// nada, de modo que el flujo termina limpio y sin error.
//
// Uso:
//   N8N_API_TOKEN=... node scripts/n8n_add_meta_capi_gate.mjs --dry-run
//   N8N_API_TOKEN=... node scripts/n8n_add_meta_capi_gate.mjs --apply citas
//   N8N_API_TOKEN=... node scripts/n8n_add_meta_capi_gate.mjs --apply reuniones
//
// SIEMPRE citas primero, verificar, y solo entonces reuniones
// (N8N_WORKFLOW.md §0).

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.N8N_BASE_URL || "https://primary-production-407f7.up.railway.app";
const TOKEN = process.env.N8N_API_TOKEN;

const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };

const GATE_NAME = "META_CAPI_GATE";
const TARGET_NODE = "payload Meta CAPI";
const BACKUP_DIR = path.join(import.meta.dirname, ".n8n_backups");

if (!TOKEN) {
    console.error("Falta N8N_API_TOKEN. Uso: N8N_API_TOKEN=... node scripts/n8n_add_meta_capi_gate.mjs --dry-run");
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
        headers: {
            "X-N8N-API-KEY": TOKEN,
            ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`HTTP ${response.status} en ${method} ${pathname}: ${text.slice(0, 400)}`);
    return JSON.parse(text);
};

/**
 * El nodo IF. `typeValidation: "strict"` obliga a que el valor SEA una cadena,
 * y aquí puede llegar null (negocio sin fila en cw.meta_capi_configs), que es
 * precisamente el caso que se quiere detectar: por eso ambos lados se
 * normalizan con String(... ?? '').trim() dentro de la expresión, en vez de
 * relajar la validación del nodo entero.
 */
const buildGateNode = (position) => ({
    parameters: {
        conditions: {
            options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 3 },
            conditions: [
                {
                    id: "m3tacap1-0000-4000-8000-datasetPresent",
                    leftValue: "={{ String($('Variables').first().json.meta_capi_dataset_id ?? '').trim() }}",
                    rightValue: "",
                    operator: { type: "string", operation: "notEmpty", singleValue: true },
                },
                {
                    id: "m3tacap1-0000-4000-8000-tokenPresent00",
                    leftValue: "={{ String($('Variables').first().json.meta_capi_access_token ?? '').trim() }}",
                    rightValue: "",
                    operator: { type: "string", operation: "notEmpty", singleValue: true },
                },
            ],
            combinator: "and",
        },
        options: {},
    },
    type: "n8n-nodes-base.if",
    typeVersion: 2.3,
    position,
    id: "m3tacap1-node-4000-8000-metacapigate01",
    name: GATE_NAME,
    notes: "Meta CAPI es OPCIONAL (SL-PMO-014). Sin dataset_id y token el evento no se intenta: la rama false no conecta con nada y el flujo termina limpio. Antes se llamaba siempre y un negocio sin Meta producía .../v20.0/null/events -> 400 -> alerta falsa de soporte.",
});

/** Quién apunta hoy a `payload Meta CAPI`, recorriendo connections (nunca por nombre: el nodo vecino real lleva dos U+200B). */
const findFeeders = (connections) => {
    const feeders = [];
    for (const [source, conn] of Object.entries(connections)) {
        (conn.main ?? []).forEach((branch, outputIndex) => {
            (branch ?? []).forEach((link, linkIndex) => {
                if (link.node === TARGET_NODE) feeders.push({ source, outputIndex, linkIndex });
            });
        });
    }
    return feeders;
};

const patch = (workflow) => {
    // Asserts: si el workflow cambió de forma, abortar SIN enviar nada.
    if (workflow.nodes.some((n) => n.name === GATE_NAME)) {
        return { skip: `ya tiene ${GATE_NAME}` };
    }
    const target = workflow.nodes.find((n) => n.name === TARGET_NODE);
    if (!target) throw new Error(`falta el nodo "${TARGET_NODE}"`);
    const feeders = findFeeders(workflow.connections);
    if (feeders.length !== 1) {
        throw new Error(`se esperaba exactamente 1 nodo apuntando a "${TARGET_NODE}", hay ${feeders.length}`);
    }

    const nodes = structuredClone(workflow.nodes);
    const connections = structuredClone(workflow.connections);
    const [feeder] = feeders;

    // El gate va a la izquierda de payload Meta CAPI, en su misma fila.
    nodes.push(buildGateNode([target.position[0] - 208, target.position[1]]));

    // Quien alimentaba a payload Meta CAPI ahora alimenta al gate.
    connections[feeder.source].main[feeder.outputIndex][feeder.linkIndex] = {
        node: GATE_NAME,
        type: "main",
        index: 0,
    };
    // true -> payload Meta CAPI ; false -> nada (rama muerta a propósito).
    connections[GATE_NAME] = {
        main: [
            [{ node: TARGET_NODE, type: "main", index: 0 }],
            [],
        ],
    };

    return { nodes, connections, feeder: feeder.source };
};

/** El PUT solo admite estas 4 claves; incluir binaryMode/availableInMCP da 400, pero OMITIRLAS los preserva (N8N_WORKFLOW.md §0). */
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
    console.log(`  antes: ${before.nodes.length} nodos, activo=${before.active}, settings=${JSON.stringify(before.settings)}`);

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
    console.log(`  "${result.feeder}" -> ${GATE_NAME} -> "${TARGET_NODE}" (rama false sin conectar)`);

    if (!apply) {
        console.log("  --dry-run: no se envía nada. Repite con --apply " + label);
        continue;
    }

    await mkdir(BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:.]/g, "").slice(0, 15) + "Z";
    const backupPath = path.join(BACKUP_DIR, `${label}_pre_meta_capi_gate_${stamp}.json`);
    await writeFile(backupPath, JSON.stringify(before, null, 2), "utf8");
    console.log(`  respaldo: ${backupPath}`);

    await api("PUT", `/workflows/${id}`, putBody(before, result.nodes, result.connections));

    // Verificación contra el respaldo: nº de nodos, active, settings y conexiones.
    const after = await api("GET", `/workflows/${id}`);
    const checks = [
        [`nodos ${before.nodes.length} -> ${after.nodes.length}`, after.nodes.length === before.nodes.length + 1],
        [`active sigue ${before.active}`, after.active === before.active],
        ["binaryMode preservado", after.settings?.binaryMode === before.settings?.binaryMode],
        ["availableInMCP preservado", after.settings?.availableInMCP === before.settings?.availableInMCP],
        ["errorWorkflow preservado", after.settings?.errorWorkflow === before.settings?.errorWorkflow],
        [`${GATE_NAME} presente`, after.nodes.some((n) => n.name === GATE_NAME)],
        [
            `${GATE_NAME} -> ${TARGET_NODE} por la rama true`,
            after.connections?.[GATE_NAME]?.main?.[0]?.[0]?.node === TARGET_NODE,
        ],
        [
            "rama false sin conectar",
            (after.connections?.[GATE_NAME]?.main?.[1] ?? []).length === 0,
        ],
        [
            `solo ${GATE_NAME} alimenta a ${TARGET_NODE}`,
            findFeeders(after.connections).every((f) => f.source === GATE_NAME),
        ],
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
