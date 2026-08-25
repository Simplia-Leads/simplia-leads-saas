/**
 * `trigger_message_id` en la auditoría de clasificación SQL —
 * DEFINICION_OPERATIVA_SQL_v1.0.md §8. Cierra el pendiente que
 * `scripts/n8n_add_sql_audit_log.mjs` dejó explícitamente en NULL (no había un
 * id de mensaje limpio disponible en el nodo `Variables`).
 *
 *   node scripts/n8n_add_sql_classification_message_id.mjs --dry-run
 *   node scripts/n8n_add_sql_classification_message_id.mjs --apply
 *
 * ## Qué agrega
 *
 * - Un campo nuevo en `Variables`: `chatwoot_message_id`, leído de
 *   `body.conversation.messages[0].id` — el mismo path de campo que ya usa
 *   `supabase/functions/chatwoot-label-webhook/index.ts` (`message.id`) para
 *   identificar un mensaje de Chatwoot desde su propio webhook. Ningún nodo
 *   nuevo: es una fila más en el Set ya existente.
 * - `log sql classification` pasa a insertar también `trigger_message_id`
 *   (antes quedaba fuera del INSERT por completo, no solo NULL por opción).
 *
 * ## Por qué es de bajo riesgo
 *
 * Mismo tipo de cambio que la Parte A (§41): edición de contenido de 2 nodos
 * existentes, cero nodos nuevos, cero conexiones tocadas.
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

const EXPECTED_QUERY = "INSERT INTO public.lead_sql_classifications\n  (bre_project_id, conversation_id, trigger_template, pipeline_stage, sql_status, qualified_at, sql_reason, rule_version)\nVALUES ($1::uuid, $2, $3, $4, $5::boolean, CASE WHEN $5::boolean THEN now() ELSE NULL END, $6, $7);";
const NEW_QUERY = "INSERT INTO public.lead_sql_classifications\n  (bre_project_id, conversation_id, trigger_template, pipeline_stage, sql_status, qualified_at, sql_reason, rule_version, trigger_message_id)\nVALUES ($1::uuid, $2, $3, $4, $5::boolean, CASE WHEN $5::boolean THEN now() ELSE NULL END, $6, $7, $8::bigint);";

const EXPECTED_REPLACEMENT = [
    "=[",
    '  "{{ $(\'Variables\').first().json.project_id }}",',
    '  "{{ $(\'Variables\').first().json.conversation_id }}",',
    '  "{{ $json.matched_template }}",',
    '  "{{ $json.pipeline_stage }}",',
    '  "{{ $json.pipeline_stage === \'interesado\' }}",',
    "  \"{{ $json.pipeline_stage === 'interesado' ? 'Intencion comercial explicita detectada' : 'Fuera de alcance o descalificado' }}\",",
    '  "DEFINICION_OPERATIVA_SQL_v1.0"',
    "]",
].join("\n");
const NEW_REPLACEMENT = [
    "=[",
    '  "{{ $(\'Variables\').first().json.project_id }}",',
    '  "{{ $(\'Variables\').first().json.conversation_id }}",',
    '  "{{ $json.matched_template }}",',
    '  "{{ $json.pipeline_stage }}",',
    '  "{{ $json.pipeline_stage === \'interesado\' }}",',
    "  \"{{ $json.pipeline_stage === 'interesado' ? 'Intencion comercial explicita detectada' : 'Fuera de alcance o descalificado' }}\",",
    '  "DEFINICION_OPERATIVA_SQL_v1.0",',
    '  "{{ $(\'Variables\').first().json.chatwoot_message_id }}"',
    "]",
].join("\n");

const procesar = async (nombre, id, apply) => {
    const workflow = await api("GET", `/workflows/${id}`);
    console.log(`\n=== ${nombre}: ${workflow.nodes.length} nodos, active=${workflow.active} ===`);

    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);
    const backupPath = path.join(backupDir, `${nombre}_pre_sql_classification_message_id_${stamp}Z.json`);
    writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
    console.log(`backup: ${path.relative(root, backupPath)}`);

    const variables = workflow.nodes.find((n) => n.name === "Variables");
    assert(variables, "no existe 'Variables'");
    const assignments = variables.parameters?.assignments?.assignments;
    assert(Array.isArray(assignments), "'Variables' no tiene el formato esperado");
    assert(
        !assignments.some((a) => a.name === "chatwoot_message_id"),
        "'Variables' ya tiene 'chatwoot_message_id' (¿script ya aplicado?)",
    );

    const sqlLog = workflow.nodes.find((n) => n.name === "log sql classification");
    assert(sqlLog, "no existe 'log sql classification'");
    assert(
        sqlLog.parameters.query === EXPECTED_QUERY,
        "'log sql classification' no tiene la query esperada (¿cambió el nodo?)",
    );
    assert(
        sqlLog.parameters.options?.queryReplacement === EXPECTED_REPLACEMENT,
        "'log sql classification' no tiene el queryReplacement esperado (¿cambió el nodo?)",
    );

    assignments.push({
        id: randomUUID(),
        name: "chatwoot_message_id",
        value: "={{ $('Webhook').first().json.body.conversation.messages[0].id }}",
        type: "string",
    });
    sqlLog.parameters.query = NEW_QUERY;
    sqlLog.parameters.options.queryReplacement = NEW_REPLACEMENT;

    console.log("  - Variables: agrega 'chatwoot_message_id' (body.conversation.messages[0].id)");
    console.log("  - log sql classification: inserta trigger_message_id");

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
    const afterVariables = after.nodes.find((n) => n.name === "Variables");
    const afterSqlLog = after.nodes.find((n) => n.name === "log sql classification");

    const checks = [
        [after.nodes.length === workflow.nodes.length, `conteo de nodos sin cambio (${after.nodes.length})`],
        [after.active === workflow.active, "active sin cambio"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === TECHNICAL_SUPPORT_ID, "errorWorkflow preservado"],
        [(afterVariables?.parameters?.assignments?.assignments ?? []).some((a) => a.name === "chatwoot_message_id"), "Variables tiene chatwoot_message_id"],
        [/trigger_message_id/.test(afterSqlLog?.parameters.query ?? ""), "log sql classification inserta trigger_message_id"],
        [/chatwoot_message_id/.test(afterSqlLog?.parameters.options?.queryReplacement ?? ""), "log sql classification lee chatwoot_message_id de Variables"],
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
