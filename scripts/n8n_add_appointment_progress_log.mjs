/**
 * appointment_status = 'proposed' / 'pending_data' — DEFINICION_OPERATIVA_SQL_v1.0.md §5.
 * Cierra dos de los 4 estados que faltaban tras N8N_WORKFLOW.md §42
 * (scheduled/cancelled ya cubiertos; completed/no_show quedan a mano del
 * asesor, sin señal automática — ver migración 20260825140000).
 *
 *   node scripts/n8n_add_appointment_progress_log.mjs --dry-run
 *   node scripts/n8n_add_appointment_progress_log.mjs --apply
 *
 * ## Qué agrega
 *
 * Reusa el MISMO punto de enganche que `sql classification gate` (§42):
 * `thank you template?`, rama falsa — ya expone `$json.matched_template` y
 * `$json.pipeline_stage` por cada turno, sin necesidad de ningún nodo previo.
 *
 * - `appointment progress gate` (IF nuevo): true cuando `matched_template` es
 *   una de las plantillas que representan "el usuario ya propuso o compartió
 *   fecha/hora" (`proposed`) o "el usuario ya está entregando datos para
 *   agendar" (`pending_data`) — DEFINICION_OPERATIVA_SQL_v1.0.md §3.
 * - `log appointment progress` (Postgres INSERT): un evento en
 *   `lead_appointment_status_events`, con el status resuelto por CASE dentro
 *   de la misma query según qué plantilla disparó.
 *
 * Lista combinada de ambos objetivos (una plantilla de reuniones nunca
 * aparece en citas y viceversa, así que usar la misma lista en los dos
 * workflows es inofensivo — solo hace match la que exista en ese catálogo):
 *
 * - proposed: PLANTILLA_FECHA_PASADA, PLANTILLA_HORA_INTERVALO,
 *   PLANTILLA_HORA_NO_EN_PUNTO, PLANTILLA_HORA_FUERA_DE_ATENCION,
 *   PLANTILLA_HORA_OCUPADA, PLANTILLA_NO_AGENDAR_HOY, PLANTILLA_DIA_NO_HABIL,
 *   PLANTILLA_MOSTRAR_HORARIOS.
 * - pending_data: PLANTILLA_DATOS_CITA, PLANTILLA_DATOS_INCOMPLETOS,
 *   PLANTILLA_DATOS_REUNION, PLANTILLA_DATOS_REUNION_INCOMPLETOS.
 *
 * ## Por qué es seguro
 *
 * Fan-out puro (una salida más desde `thank you template?`, que ya alimenta
 * `label lead` y `sql classification gate` sin problema) + 2 nodos nuevos, sin
 * tocar ninguna conexión existente.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const HOST = process.env.N8N_HOST || "https://primary-production-407f7.up.railway.app";
const KEY = process.env.N8N_API_KEY;
if (!KEY) {
    console.error("Falta N8N_API_KEY en el entorno.");
    process.exit(2);
}

const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const TECHNICAL_SUPPORT_ID = "lwvhKbhFCKEPXJth";
const POSTGRES_CREDENTIAL = { id: "0bbeSrwCut57D5Gb", name: "Simplia Leads SaaS Production" };

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backupDir = path.join(root, "scripts", ".n8n_backups");

const api = async (method, endpoint, body) => {
    const response = await fetch(`${HOST}/api/v1${endpoint}`, {
        method,
        headers: { "X-N8N-API-KEY": KEY, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
        throw new Error(`${method} ${endpoint} -> HTTP ${response.status}: ${(await response.text()).slice(0, 600)}`);
    }
    return response.json();
};

const assert = (condition, message) => {
    if (!condition) throw new Error(`ABORTA (no se toca nada): ${message}`);
};

const PROPOSED_TEMPLATES = [
    "PLANTILLA_FECHA_PASADA",
    "PLANTILLA_HORA_INTERVALO",
    "PLANTILLA_HORA_NO_EN_PUNTO",
    "PLANTILLA_HORA_FUERA_DE_ATENCION",
    "PLANTILLA_HORA_OCUPADA",
    "PLANTILLA_NO_AGENDAR_HOY",
    "PLANTILLA_DIA_NO_HABIL",
    "PLANTILLA_MOSTRAR_HORARIOS",
];
const PENDING_DATA_TEMPLATES = [
    "PLANTILLA_DATOS_CITA",
    "PLANTILLA_DATOS_INCOMPLETOS",
    "PLANTILLA_DATOS_REUNION",
    "PLANTILLA_DATOS_REUNION_INCOMPLETOS",
];
const ALL_TEMPLATES = [...PROPOSED_TEMPLATES, ...PENDING_DATA_TEMPLATES];

const buildGateNode = (position) => ({
    parameters: {
        conditions: {
            options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 3 },
            conditions: ALL_TEMPLATES.map((name) => ({
                id: randomUUID(),
                leftValue: "={{ $json.matched_template }}",
                rightValue: name,
                operator: { type: "string", operation: "equals" },
            })),
            combinator: "or",
        },
        options: {},
    },
    type: "n8n-nodes-base.if",
    typeVersion: 2.3,
    position,
    id: randomUUID(),
    name: "appointment progress gate",
});

const buildProgressLogNode = (position) => {
    const pendingList = PENDING_DATA_TEMPLATES.map((n) => `'${n}'`).join(",");
    return {
        parameters: {
            operation: "executeQuery",
            query: [
                "INSERT INTO public.lead_appointment_status_events",
                "  (bre_project_id, conversation_id, appointment_status)",
                `VALUES ($1::uuid, $2, CASE WHEN $3 IN (${pendingList}) THEN 'pending_data' ELSE 'proposed' END);`,
            ].join("\n"),
            options: {
                // Un solo {{ }} envolviendo un array literal real — no uno
                // por elemento incrustado en texto. Ver N8N_WORKFLOW.md §45.
                queryReplacement: [
                    "={{ [",
                    "  $('Variables').first().json.project_id,",
                    "  $('Variables').first().json.conversation_id,",
                    "  $json.matched_template",
                    "] }}",
                ].join("\n"),
            },
        },
        type: "n8n-nodes-base.postgres",
        typeVersion: 2.6,
        position,
        id: randomUUID(),
        name: "log appointment progress",
        retryOnFail: true,
        credentials: { postgres: POSTGRES_CREDENTIAL },
    };
};

const addFanOutTarget = (connections, sourceName, outputIndex, targetName) => {
    assert(connections[sourceName], `no existen conexiones de salida para '${sourceName}'`);
    const outputs = connections[sourceName].main;
    assert(outputs && outputs[outputIndex], `'${sourceName}' no tiene una salida en el índice ${outputIndex}`);
    const alreadyThere = outputs[outputIndex].some((edge) => edge.node === targetName);
    assert(!alreadyThere, `'${sourceName}' ya conecta con '${targetName}' (¿ya se aplicó este script?)`);
    outputs[outputIndex].push({ node: targetName, type: "main", index: 0 });
};

const procesar = async (nombre, id, apply) => {
    const workflow = await api("GET", `/workflows/${id}`);
    console.log(`\n=== ${nombre}: ${workflow.nodes.length} nodos, active=${workflow.active} ===`);

    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);
    const backupPath = path.join(backupDir, `${nombre}_pre_appointment_progress_log_${stamp}Z.json`);
    writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
    console.log(`backup: ${path.relative(root, backupPath)}`);

    const thankYou = workflow.nodes.find((n) => n.name === "thank you template?");
    assert(thankYou, "no existe 'thank you template?'");
    const labelLead = workflow.nodes.find((n) => n.name === "label lead");
    assert(labelLead, "no existe 'label lead'");
    assert(
        !workflow.nodes.some((n) => n.name === "appointment progress gate"),
        "'appointment progress gate' ya existe (¿script ya aplicado?)",
    );
    assert(
        !workflow.nodes.some((n) => n.name === "log appointment progress"),
        "'log appointment progress' ya existe (¿script ya aplicado?)",
    );

    const gateNode = buildGateNode([labelLead.position[0], labelLead.position[1] + 416]);
    const logNode = buildProgressLogNode([gateNode.position[0] + 288, gateNode.position[1]]);
    workflow.nodes.push(gateNode, logNode);

    addFanOutTarget(workflow.connections, "thank you template?", 1, "appointment progress gate");
    workflow.connections["appointment progress gate"] = { main: [[{ node: "log appointment progress", type: "main", index: 0 }], []] };
    workflow.connections["log appointment progress"] = { main: [[]] };

    console.log("  - appointment progress gate: matched_template en la lista -> log appointment progress");
    console.log("  - log appointment progress: INSERT 'proposed'/'pending_data' en public.lead_appointment_status_events");

    if (!apply) {
        console.log("  (dry-run: no se envía nada)");
        return true;
    }

    await api("PUT", `/workflows/${id}`, {
        name: workflow.name,
        nodes: workflow.nodes,
        connections: workflow.connections,
        settings: { executionOrder: "v1" },
    });

    const after = await api("GET", `/workflows/${id}`);
    const afterGate = after.nodes.find((n) => n.name === "appointment progress gate");
    const afterLog = after.nodes.find((n) => n.name === "log appointment progress");

    const checks = [
        [after.nodes.length === workflow.nodes.length, `conteo de nodos +2 (${after.nodes.length})`],
        [after.active === workflow.active, "active sin cambio"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === TECHNICAL_SUPPORT_ID, "errorWorkflow preservado"],
        [Boolean(afterGate), "appointment progress gate existe"],
        [Boolean(afterLog) && /lead_appointment_status_events/.test(afterLog?.parameters.query ?? ""), "log appointment progress inserta en lead_appointment_status_events"],
        [Boolean(afterLog) && /'pending_data'/.test(afterLog?.parameters.query ?? "") && /'proposed'/.test(afterLog?.parameters.query ?? ""), "el CASE cubre proposed y pending_data"],
        [(after.connections["thank you template?"]?.main?.[1] ?? []).some((e) => e.node === "appointment progress gate"), "thank you template? también alimenta la nueva compuerta"],
        [(after.connections["thank you template?"]?.main?.[1] ?? []).some((e) => e.node === "label lead"), "thank you template? sigue alimentando label lead"],
        [(after.connections["thank you template?"]?.main?.[1] ?? []).some((e) => e.node === "sql classification gate"), "thank you template? sigue alimentando sql classification gate"],
    ];

    let ok = true;
    for (const [passed, description] of checks) {
        console.log(`  ${passed ? "OK " : "MAL"} ${description}`);
        if (!passed) ok = false;
    }
    if (!ok) console.error(`\n  ${nombre}: verificación FALLÓ. Restaura desde ${path.relative(root, backupPath)}.`);
    return ok;
};

const run = async () => {
    const apply = process.argv.includes("--apply");
    mkdirSync(backupDir, { recursive: true });

    let ok = true;
    for (const [nombre, id] of Object.entries(WORKFLOWS)) {
        if (!(await procesar(nombre, id, apply))) {
            ok = false;
            if (apply) {
                console.error(`\n${nombre} falló la verificación — no se continúa con el siguiente workflow.`);
                break;
            }
        }
    }
    if (!ok) process.exit(1);
    console.log(apply ? "\nAplicado y verificado en los dos workflows." : "\nDry-run completo: nada enviado.");
};

run().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
