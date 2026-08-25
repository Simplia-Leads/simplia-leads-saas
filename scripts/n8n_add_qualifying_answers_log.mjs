/**
 * §11 — eventos granulares por pregunta del árbol de calificación
 * (DEFINICION_OPERATIVA_SQL_v1.0.md §8), alcance reducido a las 4 variables
 * "wired" (ver migración 20260825160000_lead_qualifying_answers.sql para el
 * porqué del alcance — el árbol completo vive en el razonamiento del modelo,
 * no en estado que n8n pueda leer sin tocar "Resolve Business").
 *
 *   node scripts/n8n_add_qualifying_answers_log.mjs --dry-run
 *   node scripts/n8n_add_qualifying_answers_log.mjs --apply
 *
 * ## Qué agrega
 *
 * Un único nodo Postgres nuevo, `log qualifying answers`, alimentado desde el
 * MISMO punto que ya alimenta `save data1` (`label "CITA AGENDADA"`, rama 0):
 * fan-out puro, no toca la conexión existente hacia `save data1`. Inserta una
 * fila por variable capturada (0 a 4 filas) usando el mismo filtro SQL
 * (`coalesce(...) <> ''`) para no dejar basura de valores vacíos.
 *
 * Lee los mismos campos que `save data1` YA lee y en los que ya se confía
 * (EXTRACT_CONFIRMATION_TEMPLATE, verificado en vivo 2026-08-25):
 * - citas:     `$('EXTRACT_CONFIRMATION_TEMPLATE').first().json.<campo>`
 * - reuniones: `$('EXTRACT_CONFIRMATION_TEMPLATE').item.json.output.<campo>`
 * (N8N_WORKFLOW.md ya documenta esta diferencia de forma entre workflows.)
 *
 * ## Por qué es seguro
 *
 * No toca "Resolve Business", no toca EXTRACT_CONFIRMATION_TEMPLATE, no
 * cambia ninguna conexión existente — solo agrega un segundo destino a una
 * salida que hoy solo alimenta `save data1`. Mismo patrón de nodo/crédito
 * Postgres que `log sql classification`/`log appointment status`/`log
 * appointment progress`, ya probados en producción hoy.
 *
 * ## Limitación heredada (documentada, no un olvido)
 *
 * Solo se registra si el lead llega a CONFIRMAR — un lead que responde el
 * árbol y abandona antes no deja rastro aquí, igual que ya le pasa a
 * `producto_interes` hoy (CLAUDE.md, "Límite conocido").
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

/** citas lee plano vía `.first()`; reuniones anida bajo `.item.json.output`. */
const fieldExpr = (workflowName, field) => (workflowName === "reuniones"
    ? `$('EXTRACT_CONFIRMATION_TEMPLATE').item.json.output.${field}`
    : `$('EXTRACT_CONFIRMATION_TEMPLATE').first().json.${field}`);

const buildLogNode = (workflowName, position) => ({
    parameters: {
        operation: "executeQuery",
        query: [
            "INSERT INTO public.lead_qualifying_answers",
            "  (bre_project_id, conversation_id, variable, captured_value, rule_version)",
            "SELECT $1::uuid, $2, v.variable, v.captured_value, $7",
            "FROM (VALUES",
            "  ('producto_interes', $3),",
            "  ('necesidad_principal', $4),",
            "  ('volumen_o_frecuencia', $5),",
            "  ('rango_inversion', $6)",
            ") AS v(variable, captured_value)",
            "WHERE coalesce(v.captured_value, '') <> '';",
        ].join("\n"),
        options: {
            // Un solo {{ }} envolviendo un array literal real — no uno por
            // elemento incrustado en texto. Ver N8N_WORKFLOW.md §45.
            queryReplacement: [
                "={{ [",
                "  $('Variables').first().json.project_id,",
                "  $('Variables').first().json.conversation_id,",
                `  ${fieldExpr(workflowName, "product")} ?? '',`,
                `  ${fieldExpr(workflowName, "necesidad_principal")} ?? '',`,
                `  ${fieldExpr(workflowName, "volumen_o_frecuencia")} ?? '',`,
                `  ${fieldExpr(workflowName, "rango_inversion")} ?? '',`,
                `  '${RULE_VERSION}'`,
                "] }}",
            ].join("\n"),
        },
    },
    type: "n8n-nodes-base.postgres",
    typeVersion: 2.6,
    position,
    id: randomUUID(),
    name: "log qualifying answers",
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
    const backupPath = path.join(backupDir, `${nombre}_pre_qualifying_answers_log_${stamp}Z.json`);
    writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
    console.log(`backup: ${path.relative(root, backupPath)}`);

    const labelCitaAgendada = workflow.nodes.find((n) => n.name === 'label "CITA AGENDADA"');
    assert(labelCitaAgendada, `no existe 'label "CITA AGENDADA"'`);
    const saveData1 = workflow.nodes.find((n) => n.name === "save data1");
    assert(saveData1, "no existe 'save data1'");
    assert(
        !workflow.nodes.some((n) => n.name === "log qualifying answers"),
        "'log qualifying answers' ya existe (¿script ya aplicado?)",
    );
    const feedsSaveData1 = (workflow.connections['label "CITA AGENDADA"']?.main?.[0] ?? [])
        .some((edge) => edge.node === "save data1");
    assert(feedsSaveData1, `'label "CITA AGENDADA"' no alimenta 'save data1' — la forma del workflow cambió, revisa antes de continuar`);

    const logNode = buildLogNode(nombre, [saveData1.position[0], saveData1.position[1] + 224]);
    workflow.nodes.push(logNode);

    addFanOutTarget(workflow.connections, 'label "CITA AGENDADA"', 0, "log qualifying answers");
    workflow.connections["log qualifying answers"] = { main: [[]] };

    console.log('  - log qualifying answers: fan-out desde \'label "CITA AGENDADA"\' (mismo punto que save data1)');
    console.log("  - INSERT condicional en public.lead_qualifying_answers (0-4 filas según qué variables llegaron con valor)");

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
    const afterLog = after.nodes.find((n) => n.name === "log qualifying answers");
    const afterFeedsSaveData1 = (after.connections['label "CITA AGENDADA"']?.main?.[0] ?? [])
        .some((edge) => edge.node === "save data1");
    const afterFeedsLog = (after.connections['label "CITA AGENDADA"']?.main?.[0] ?? [])
        .some((edge) => edge.node === "log qualifying answers");

    const checks = [
        [after.nodes.length === workflow.nodes.length, `conteo de nodos +1 (${after.nodes.length})`],
        [after.active === workflow.active, "active sin cambio"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === TECHNICAL_SUPPORT_ID, "errorWorkflow preservado"],
        [Boolean(afterLog), "log qualifying answers existe"],
        [Boolean(afterLog) && /lead_qualifying_answers/.test(afterLog?.parameters.query ?? ""), "inserta en lead_qualifying_answers"],
        [Boolean(afterLog) && /coalesce\(v\.captured_value, ''\) <> ''/.test(afterLog?.parameters.query ?? ""), "filtra valores vacíos"],
        [afterFeedsSaveData1, 'label "CITA AGENDADA" sigue alimentando save data1'],
        [afterFeedsLog, 'label "CITA AGENDADA" también alimenta log qualifying answers'],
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
