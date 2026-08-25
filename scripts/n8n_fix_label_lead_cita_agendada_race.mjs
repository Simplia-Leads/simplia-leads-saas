/**
 * `label lead` podía BORRAR el `interesado` que la confirmación acababa de
 * aplicar — encontrado probando en vivo Test 3 (Coriesgos), 2026-08-25.
 *
 *   node scripts/n8n_fix_label_lead_cita_agendada_race.mjs --dry-run
 *   node scripts/n8n_fix_label_lead_cita_agendada_race.mjs --apply
 *
 * ## La causa (verificada con dos ejecuciones reales de n8n)
 *
 * `PLANTILLA_CONFIRMACION`/`PLANTILLA_CONFIRMACION_REUNION` clasifican a
 * `pipeline_stage = 'cita_agendada'` en el matcher (bre-matcher.ts:240-241) —
 * NO solo a través de EXTRACT_CONFIRMATION_TEMPLATE. Un mensaje de
 * confirmación real dispara DOS ramas independientes en la misma ejecución:
 *
 * 1. EXTRACT_CONFIRMATION_TEMPLATE -> If6 -> appointment scheduled1 ->
 *    `label "CITA AGENDADA"` escribe ["cita_agendada", "interesado"] (correcto,
 *    §41 de hoy).
 * 2. PIPELINE_STAGE_MATCHER -> thank you template? -> `label lead`, cuyo IIFE
 *    solo agregaba 'interesado' cuando stage==='tiene_dudas' — para
 *    stage==='cita_agendada' escribía SOLO ["cita_agendada"].
 *
 * Chatwoot reemplaza el set completo de etiquetas (verificado toda la sesión):
 * si `label lead` corre DESPUÉS de `label "CITA AGENDADA"` en la misma
 * ejecución, borra el `interesado` que la otra rama acababa de aplicar — sin
 * ningún error, sin ninguna alerta. Confirmado con las ejecuciones 23250/23251
 * de citas contra conversación 43: el estado final en Chatwoot quedó en
 * `["cita_agendada"]`, `cw.conversation_label_events` registró
 * `removed_labels: ["interesado"]`.
 *
 * ## El fix
 *
 * Mismo patrón defensivo ya probado hoy para 'tiene_dudas': `label lead`
 * agrega 'interesado' también cuando stage==='cita_agendada'. No hace falta
 * tocar la rama de EXTRACT_CONFIRMATION_TEMPLATE ni resolver el orden de
 * ejecución entre las dos ramas — con esto, CUALQUIERA de las dos que corra
 * última deja el mismo resultado correcto.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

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

const OLD_BODY = "={{ (function () {\n  var stage = $json.pipeline_stage;\n  var labels = stage === 'tiene_dudas' ? [stage, 'interesado'] : [stage];\n  return JSON.stringify({ labels: labels });\n})() }}";

const NEW_BODY = "={{ (function () {\n  var stage = $json.pipeline_stage;\n  var necesitaInteresado = stage === 'tiene_dudas' || stage === 'cita_agendada';\n  var labels = necesitaInteresado ? [stage, 'interesado'] : [stage];\n  return JSON.stringify({ labels: labels });\n})() }}";

const procesar = async (nombre, id, apply) => {
    const workflow = await api("GET", `/workflows/${id}`);
    console.log(`\n=== ${nombre}: ${workflow.nodes.length} nodos, active=${workflow.active} ===`);

    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);
    const backupPath = path.join(backupDir, `${nombre}_pre_label_lead_cita_race_${stamp}Z.json`);
    writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
    console.log(`backup: ${path.relative(root, backupPath)}`);

    const node = workflow.nodes.find((n) => n.name === "label lead");
    assert(node, "no existe 'label lead'");
    assert(
        node.parameters.jsonBody === OLD_BODY,
        "'label lead' no tiene el jsonBody esperado (¿ya se aplicó este script o cambió el nodo?)",
    );
    node.parameters.jsonBody = NEW_BODY;

    console.log("  - label lead: agrega 'interesado' también cuando stage==='cita_agendada' (no solo 'tiene_dudas')");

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
    const afterNode = after.nodes.find((n) => n.name === "label lead");
    const checks = [
        [after.nodes.length === workflow.nodes.length, `conteo de nodos sin cambio (${after.nodes.length})`],
        [after.active === workflow.active, "active sin cambio"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === TECHNICAL_SUPPORT_ID, "errorWorkflow preservado"],
        [afterNode?.parameters?.jsonBody === NEW_BODY, "label lead quedó con el nuevo jsonBody"],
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
