/**
 * `interesado` también en dudas y como red de seguridad al confirmar.
 *
 *   node scripts/n8n_add_interesado_safety_net.mjs --dry-run
 *   node scripts/n8n_add_interesado_safety_net.mjs --apply
 *
 * ## Qué arregla
 *
 * DEFINICION_OPERATIVA_SQL_v1.0.md (§6) pide que:
 * - PLANTILLA_CLIENTE_TIENE_DUDAS también deje aplicado `interesado` (el usuario
 *   pidió un asesor: eso ya es intención comercial explícita).
 * - PLANTILLA_CONFIRMACION/PLANTILLA_CONFIRMACION_REUNION lo garanticen como red
 *   de seguridad al confirmar, por si ningún turno anterior lo aplicó.
 *
 * El clasificador (`PIPELINE_STAGE_MATCHER`, generado por `buildMatcherCode()`)
 * solo puede devolver UNA etapa por turno — no puede resolver esto por su
 * cuenta. El ajuste vive donde de verdad se decide qué se escribe en Chatwoot:
 * los nodos httpRequest que hacen `POST .../labels`. Verificado en vivo
 * (GET-only) el 2026-08-25 que NINGUNO de esos nodos lee las labels actuales
 * antes de escribir — cada POST siempre REEMPLAZA el set completo. Por eso
 * basta con que la MISMA escritura incluya dos labels en vez de una; no hace
 * falta un mecanismo de lectura-fusión general (ver docs/ajustes/PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md,
 * ahora superado por DEFINICION_OPERATIVA_SQL_v1.0.md, para el análisis completo).
 *
 * ## Nodos tocados (3 por workflow, contenido verificado en vivo antes de tocar)
 *
 * - `label lead` (alimentado por PIPELINE_STAGE_MATCHER vía "thank you
 *   template?"): pasa de un body con `$json.pipeline_stage` plano a un IIFE
 *   (mismo patrón ya usado en `phoneConfirmationLine`, onboarding-bre-api/index.ts)
 *   que agrega 'interesado' cuando el stage es 'tiene_dudas'.
 * - `label "Cita Agendada"1` y `label "CITA AGENDADA"` (dos ramas de
 *   confirmación distintas, ninguna pasa por el matcher): cambio estático,
 *   `["cita_agendada"]` -> `["cita_agendada", "interesado"]`.
 *
 * No se agrega ningún nodo nuevo — es edición de contenido de nodos existentes,
 * el grafo de conexiones no cambia. `pipeline_stage` sigue siendo una sola
 * etapa por turno; lo que cambia es qué se escribe en Chatwoot, no la
 * clasificación en sí.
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

const BODY_CITA_ANTES = '{\n  "labels": ["cita_agendada"]\n}\n';
const BODY_CITA_DESPUES = '{\n  "labels": ["cita_agendada", "interesado"]\n}\n';

const BODY_LABEL_LEAD_ANTES = '={\n  "labels": ["{{ $json.pipeline_stage }}"]\n}\n';
const BODY_LABEL_LEAD_DESPUES = [
    "={{ (function () {",
    "  var stage = $json.pipeline_stage;",
    "  var labels = stage === 'tiene_dudas' ? [stage, 'interesado'] : [stage];",
    "  return JSON.stringify({ labels: labels });",
    "})() }}",
].join("\n");

const parcharLabelCitaEstatico = (nodo) => {
    const actual = nodo.parameters.jsonBody || "";
    assert(actual === BODY_CITA_ANTES, `${nodo.name}: jsonBody no es el esperado (¿ya se aplicó este script, o el nodo cambió?)`);
    nodo.parameters.jsonBody = BODY_CITA_DESPUES;
};

const parcharLabelLead = (nodo) => {
    const actual = nodo.parameters.jsonBody || "";
    assert(actual === BODY_LABEL_LEAD_ANTES, `${nodo.name}: jsonBody no es el esperado (¿ya se aplicó este script, o el nodo cambió?)`);
    nodo.parameters.jsonBody = BODY_LABEL_LEAD_DESPUES;
};

const procesar = async (nombre, id, apply) => {
    const workflow = await api("GET", `/workflows/${id}`);
    console.log(`\n=== ${nombre}: ${workflow.nodes.length} nodos, active=${workflow.active} ===`);

    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);
    const backupPath = path.join(backupDir, `${nombre}_pre_interesado_safety_net_${stamp}Z.json`);
    writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
    console.log(`backup: ${path.relative(root, backupPath)}`);

    const labelLead = workflow.nodes.find((node) => node.name === "label lead");
    assert(labelLead, "no existe 'label lead'");
    parcharLabelLead(labelLead);

    const citaAgendada1 = workflow.nodes.find((node) => node.name === 'label "Cita Agendada"1');
    assert(citaAgendada1, 'no existe \'label "Cita Agendada"1\'');
    parcharLabelCitaEstatico(citaAgendada1);

    const citaAgendadaMayus = workflow.nodes.find((node) => node.name === 'label "CITA AGENDADA"');
    assert(citaAgendadaMayus, 'no existe \'label "CITA AGENDADA"\'');
    parcharLabelCitaEstatico(citaAgendadaMayus);

    console.log("  - label lead: agrega 'interesado' cuando pipeline_stage es 'tiene_dudas'");
    console.log('  - label "Cita Agendada"1: agrega \'interesado\' junto a \'cita_agendada\'');
    console.log('  - label "CITA AGENDADA": agrega \'interesado\' junto a \'cita_agendada\'');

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
    const afterLabelLead = after.nodes.find((n) => n.name === "label lead")?.parameters.jsonBody || "";
    const afterCita1 = after.nodes.find((n) => n.name === 'label "Cita Agendada"1')?.parameters.jsonBody || "";
    const afterCitaMayus = after.nodes.find((n) => n.name === 'label "CITA AGENDADA"')?.parameters.jsonBody || "";

    const checks = [
        [after.nodes.length === workflow.nodes.length, `conteo de nodos sin cambio (${after.nodes.length})`],
        [after.active === workflow.active, "active sin cambio"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === TECHNICAL_SUPPORT_ID, "errorWorkflow preservado"],
        [afterLabelLead.includes("tiene_dudas") && afterLabelLead.includes("interesado"), "label lead: incluye la condición tiene_dudas -> interesado"],
        [afterCita1.includes('"cita_agendada", "interesado"'), 'label "Cita Agendada"1: incluye interesado'],
        [afterCitaMayus.includes('"cita_agendada", "interesado"'), 'label "CITA AGENDADA": incluye interesado'],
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
