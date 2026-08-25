/**
 * Auditoría de clasificación SQL y estado de agendamiento — DEFINICION_OPERATIVA_SQL_v1.0.md §8.
 *
 *   node scripts/n8n_add_sql_audit_log.mjs --dry-run
 *   node scripts/n8n_add_sql_audit_log.mjs --apply
 *
 * ## Qué agrega
 *
 * Dos tablas nuevas (migración 20260825120000_lead_sql_audit_trail.sql) y 3
 * nodos nuevos por workflow que las alimentan:
 *
 * - `sql classification gate` (IF): true cuando el turno resultó en
 *   `interesado` o en `PLANTILLA_NO_APLICA` (proxy de descalificación — el
 *   matcher no distingue "descalificado por el árbol" de "consulta fuera de
 *   alcance", ambos mapean a PLANTILLA_NO_APLICA; ver la nota de alcance
 *   reducido en la migración).
 * - `log sql classification` (Postgres INSERT): un evento en
 *   `public.lead_sql_classifications` por cada turno que pasó la compuerta.
 * - `log appointment status` (Postgres INSERT): un evento `'scheduled'` en
 *   `public.lead_appointment_status_events`, alimentado por LAS DOS ramas de
 *   confirmación (`appointment scheduled` y `appointment scheduled1`).
 *
 * ## Por qué es seguro (fan-out puro, cero conexiones existentes tocadas)
 *
 * Verificado en vivo antes de escribir: `label lead` no tiene NINGUNA conexión
 * de salida (es un nodo terminal), y las dos ramas de confirmación
 * (`appointment scheduled`/`1`) SÍ tienen downstream (`label "Cita
 * Agendada"1"`/`label "CITA AGENDADA"` → `Get Chat History`/`save data1`), así
 * que ahí no se empalma en medio de la cadena — se agrega una salida MÁS
 * desde el mismo nodo origen (`thank you template?` rama falsa, `appointment
 * scheduled`, `appointment scheduled1`), en paralelo. Ningún nodo existente
 * cambia su `parameters` ni pierde ninguna conexión que ya tuviera.
 *
 * ## Alcance reducido a propósito (ver migración + DEFINICION_OPERATIVA_SQL_v1.0.md)
 *
 * `appointment_status` solo cubre `scheduled` en este script. `cancelled` NO
 * se conecta todavía: la rama de cancelación de citas no se identificó con
 * certeza en esta sesión (no hay un nodo Postgres de cancelación con un nombre
 * reconocible, a diferencia de las rutas de confirmación) y conectar a ciegas
 * es más riesgo del que vale la pena para un campo que ya se documentó como de
 * fidelidad reducida. `not_started` es el default (ninguna fila) y no requiere
 * ningún nodo. Queda como pendiente explícito, no como olvido.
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
const RULE_VERSION = "DEFINICION_OPERATIVA_SQL_v1.0";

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

const buildGateNode = (position) => ({
    parameters: {
        conditions: {
            options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 3 },
            conditions: [
                {
                    id: randomUUID(),
                    leftValue: "={{ $json.pipeline_stage }}",
                    rightValue: "interesado",
                    operator: { type: "string", operation: "equals" },
                },
                {
                    id: randomUUID(),
                    leftValue: "={{ $json.matched_template }}",
                    rightValue: "PLANTILLA_NO_APLICA",
                    operator: { type: "string", operation: "equals" },
                },
            ],
            combinator: "or",
        },
        options: {},
    },
    type: "n8n-nodes-base.if",
    typeVersion: 2.3,
    position,
    id: randomUUID(),
    name: "sql classification gate",
});

const buildSqlLogNode = (position) => ({
    parameters: {
        operation: "executeQuery",
        query: [
            "INSERT INTO public.lead_sql_classifications",
            "  (bre_project_id, conversation_id, trigger_template, pipeline_stage, sql_status, qualified_at, sql_reason, rule_version)",
            "VALUES ($1::uuid, $2, $3, $4, $5::boolean, CASE WHEN $5::boolean THEN now() ELSE NULL END, $6, $7);",
        ].join("\n"),
        options: {
            // Un SOLO {{ }} envolviendo un array literal real — NO uno por
            // elemento incrustado en texto (eso produce un string que solo
            // PARECE JSON, Postgres recibe menos parametros de los que la
            // consulta pide). Ver N8N_WORKFLOW.md §45.
            queryReplacement: [
                "={{ [",
                "  $('Variables').first().json.project_id,",
                "  $('Variables').first().json.conversation_id,",
                "  $json.matched_template,",
                "  $json.pipeline_stage,",
                "  $json.pipeline_stage === 'interesado',",
                "  $json.pipeline_stage === 'interesado' ? 'Intencion comercial explicita detectada' : 'Fuera de alcance o descalificado',",
                `  '${RULE_VERSION}'`,
                "] }}",
            ].join("\n"),
        },
    },
    type: "n8n-nodes-base.postgres",
    typeVersion: 2.6,
    position,
    id: randomUUID(),
    name: "log sql classification",
    retryOnFail: true,
    credentials: { postgres: POSTGRES_CREDENTIAL },
});

const buildAppointmentStatusNode = (position) => ({
    parameters: {
        operation: "executeQuery",
        query: [
            "INSERT INTO public.lead_appointment_status_events",
            "  (bre_project_id, conversation_id, appointment_status)",
            "VALUES ($1::uuid, $2, 'scheduled');",
        ].join("\n"),
        options: {
            // Ver nota de buildSqlLogNode: un solo {{ }} con un array real.
            queryReplacement: [
                "={{ [",
                "  $('Variables').first().json.project_id,",
                "  $('Variables').first().json.conversation_id",
                "] }}",
            ].join("\n"),
        },
    },
    type: "n8n-nodes-base.postgres",
    typeVersion: 2.6,
    position,
    id: randomUUID(),
    name: "log appointment status",
    retryOnFail: true,
    credentials: { postgres: POSTGRES_CREDENTIAL },
});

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
    const backupPath = path.join(backupDir, `${nombre}_pre_sql_audit_log_${stamp}Z.json`);
    writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
    console.log(`backup: ${path.relative(root, backupPath)}`);

    const thankYou = workflow.nodes.find((n) => n.name === "thank you template?");
    assert(thankYou, "no existe 'thank you template?'");
    const labelLead = workflow.nodes.find((n) => n.name === "label lead");
    assert(labelLead, "no existe 'label lead'");
    const apptScheduled = workflow.nodes.find((n) => n.name === "appointment scheduled");
    assert(apptScheduled, "no existe 'appointment scheduled'");
    const apptScheduled1 = workflow.nodes.find((n) => n.name === "appointment scheduled1");
    assert(apptScheduled1, "no existe 'appointment scheduled1'");

    assert(!workflow.nodes.some((n) => n.name === "sql classification gate"), "'sql classification gate' ya existe (¿script ya aplicado?)");
    assert(!workflow.nodes.some((n) => n.name === "log sql classification"), "'log sql classification' ya existe (¿script ya aplicado?)");
    assert(!workflow.nodes.some((n) => n.name === "log appointment status"), "'log appointment status' ya existe (¿script ya aplicado?)");

    const gateNode = buildGateNode([labelLead.position[0], labelLead.position[1] + 208]);
    const sqlLogNode = buildSqlLogNode([gateNode.position[0] + 288, gateNode.position[1]]);
    const apptStatusNode = buildAppointmentStatusNode([apptScheduled1.position[0] + 288, apptScheduled1.position[1] + 208]);

    workflow.nodes.push(gateNode, sqlLogNode, apptStatusNode);

    addFanOutTarget(workflow.connections, "thank you template?", 1, "sql classification gate");
    workflow.connections["sql classification gate"] = { main: [[{ node: "log sql classification", type: "main", index: 0 }], []] };
    workflow.connections["log sql classification"] = { main: [[]] };

    addFanOutTarget(workflow.connections, "appointment scheduled", 0, "log appointment status");
    addFanOutTarget(workflow.connections, "appointment scheduled1", 0, "log appointment status");
    workflow.connections["log appointment status"] = { main: [[]] };

    console.log("  - sql classification gate: interesado o PLANTILLA_NO_APLICA -> log sql classification");
    console.log("  - log sql classification: INSERT en public.lead_sql_classifications");
    console.log("  - log appointment status: INSERT 'scheduled' en public.lead_appointment_status_events (desde las dos ramas de confirmación)");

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
    const afterGate = after.nodes.find((n) => n.name === "sql classification gate");
    const afterSqlLog = after.nodes.find((n) => n.name === "log sql classification");
    const afterApptStatus = after.nodes.find((n) => n.name === "log appointment status");

    const checks = [
        [after.nodes.length === workflow.nodes.length, `conteo de nodos +3 (${after.nodes.length})`],
        [after.active === workflow.active, "active sin cambio"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === TECHNICAL_SUPPORT_ID, "errorWorkflow preservado"],
        [Boolean(afterGate), "sql classification gate existe"],
        [Boolean(afterSqlLog) && /lead_sql_classifications/.test(afterSqlLog?.parameters.query ?? ""), "log sql classification inserta en lead_sql_classifications"],
        [Boolean(afterApptStatus) && /lead_appointment_status_events/.test(afterApptStatus?.parameters.query ?? ""), "log appointment status inserta en lead_appointment_status_events"],
        [(after.connections["thank you template?"]?.main?.[1] ?? []).some((e) => e.node === "sql classification gate"), "thank you template? también alimenta la compuerta"],
        [(after.connections["appointment scheduled"]?.main?.[0] ?? []).some((e) => e.node === "log appointment status"), "appointment scheduled también alimenta log appointment status"],
        [(after.connections["appointment scheduled1"]?.main?.[0] ?? []).some((e) => e.node === "log appointment status"), "appointment scheduled1 también alimenta log appointment status"],
        [(after.connections["label lead"] ?? {}).main === undefined || (after.connections["label lead"]?.main?.[0] ?? []).length === 0, "label lead sigue sin conexiones de salida (no se tocó)"],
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
