/**
 * `lead_sql_classifications` no registraba POR QUÉ se facturó como SQL en los
 * casos más comunes: `tiene_dudas` y `cita_agendada` (confirmación) — la
 * auditoría solo cubría `pipeline_stage === 'interesado'` directo o
 * `PLANTILLA_NO_APLICA`. Encontrado 2026-08-25 cruzando
 * `public.billing_qualified_leads` (lo que realmente se factura) contra
 * `lead_sql_classifications` (el porqué) para varias conversaciones reales de
 * Test 3: la mitad de los leads facturados como SQL no tenían NINGUNA fila de
 * auditoría explicando el motivo.
 *
 *   node scripts/n8n_fix_sql_audit_missing_confirmations.mjs --dry-run
 *   node scripts/n8n_fix_sql_audit_missing_confirmations.mjs --apply
 *
 * ## La causa
 *
 * `label lead` (N8N_WORKFLOW.md §41/§49) agrega 'interesado' también cuando
 * `pipeline_stage` es `tiene_dudas` o `cita_agendada` — la ETIQUETA queda
 * correcta (por eso `billing_qualified_leads`, que lee de
 * `cw.conversation_label_events`, factura bien). Pero `sql classification
 * gate` — el nodo que decide si se escribe una fila de auditoría — solo
 * miraba `pipeline_stage === 'interesado'` directo. Un lead que calificó por
 * pedir un asesor (`tiene_dudas`) o por confirmar una cita (`cita_agendada`)
 * quedaba facturado SIN ningún registro de auditoría que lo explique.
 *
 * ## El fix
 *
 * Ensancha la condición de `sql classification gate` para incluir también
 * `tiene_dudas` y `cita_agendada`, y actualiza `log sql classification` para
 * dar la razón correcta según el caso:
 * - interesado: "Intencion comercial explicita detectada"
 * - tiene_dudas: "Solicito hablar con un asesor o tiene dudas que requieren atencion humana"
 * - cita_agendada: "Cita o reunion confirmada por el cliente"
 * - (ninguno de los anteriores, solo llega aquí por PLANTILLA_NO_APLICA): "Fuera de alcance o descalificado"
 *
 * No cierra el 100% de los casos (una confirmación detectada solo por
 * EXTRACT_CONFIRMATION_TEMPLATE, en una ejecución donde el matcher no haya
 * clasificado también `cita_agendada`, seguiría sin fila) — pero cierra el
 * caso medido, con cambio de una sola condición, sin nodos nuevos.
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

const NEW_GATE_CONDITIONS = {
    options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 3 },
    conditions: [
        { id: randomUUID(), leftValue: "={{ $json.pipeline_stage }}", rightValue: "interesado", operator: { type: "string", operation: "equals" } },
        { id: randomUUID(), leftValue: "={{ $json.pipeline_stage }}", rightValue: "tiene_dudas", operator: { type: "string", operation: "equals" } },
        { id: randomUUID(), leftValue: "={{ $json.pipeline_stage }}", rightValue: "cita_agendada", operator: { type: "string", operation: "equals" } },
        { id: randomUUID(), leftValue: "={{ $json.matched_template }}", rightValue: "PLANTILLA_NO_APLICA", operator: { type: "string", operation: "equals" } },
    ],
    combinator: "or",
};

const NEW_LOG_REPLACEMENT = [
    "={{ [",
    "  $('Variables').first().json.project_id,",
    "  $('Variables').first().json.conversation_id,",
    "  $json.matched_template,",
    "  $json.pipeline_stage,",
    "  $json.pipeline_stage === 'interesado' || $json.pipeline_stage === 'tiene_dudas' || $json.pipeline_stage === 'cita_agendada',",
    "  $json.pipeline_stage === 'interesado' ? 'Intencion comercial explicita detectada' : $json.pipeline_stage === 'tiene_dudas' ? 'Solicito hablar con un asesor o tiene dudas que requieren atencion humana' : $json.pipeline_stage === 'cita_agendada' ? 'Cita o reunion confirmada por el cliente' : 'Fuera de alcance o descalificado',",
    "  'DEFINICION_OPERATIVA_SQL_v1.0',",
    "  $('Variables').first().json.chatwoot_message_id",
    "] }}",
].join("\n");

const procesar = async (nombre, id, apply) => {
    const workflow = await api("GET", `/workflows/${id}`);
    console.log(`\n=== ${nombre}: ${workflow.nodes.length} nodos, active=${workflow.active} ===`);

    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);
    const backupPath = path.join(backupDir, `${nombre}_pre_fix_sql_audit_confirmations_${stamp}Z.json`);
    writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
    console.log(`backup: ${path.relative(root, backupPath)}`);

    const gate = workflow.nodes.find((n) => n.name === "sql classification gate");
    assert(gate, "no existe 'sql classification gate'");
    assert(gate.parameters.conditions.conditions.length === 2, "'sql classification gate' no tiene las 2 condiciones esperadas (¿ya se aplicó este script?)");
    gate.parameters.conditions = NEW_GATE_CONDITIONS;

    const logNode = workflow.nodes.find((n) => n.name === "log sql classification");
    assert(logNode, "no existe 'log sql classification'");
    logNode.parameters.options.queryReplacement = NEW_LOG_REPLACEMENT;

    console.log("  - sql classification gate: agrega tiene_dudas y cita_agendada a la condicion");
    console.log("  - log sql classification: razon correcta segun el caso");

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
    const afterLog = after.nodes.find((n) => n.name === "log sql classification");
    const checks = [
        [after.nodes.length === workflow.nodes.length, `conteo de nodos sin cambio (${after.nodes.length})`],
        [after.active === workflow.active, "active sin cambio"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === TECHNICAL_SUPPORT_ID, "errorWorkflow preservado"],
        [afterGate?.parameters?.conditions?.conditions?.length === 4, "sql classification gate tiene las 4 condiciones"],
        [/tiene_dudas/.test(afterLog?.parameters?.options?.queryReplacement ?? "") && /cita_agendada/.test(afterLog?.parameters?.options?.queryReplacement ?? ""), "log sql classification tiene la nueva logica de razon"],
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
