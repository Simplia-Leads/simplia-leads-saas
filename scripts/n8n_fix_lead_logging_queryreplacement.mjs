/**
 * Arregla los 5 nodos de auditoria SQL/qualifying que nunca escribieron una sola
 * fila desde que existen (`lead_sql_classifications`, `lead_qualifying_answers`,
 * `lead_appointment_status_events` — las tres en 0 filas en produccion,
 * verificado por SQL antes de este script).
 *
 *   node scripts/n8n_fix_lead_logging_queryreplacement.mjs --dry-run
 *   node scripts/n8n_fix_lead_logging_queryreplacement.mjs --apply
 *
 * ## La causa
 *
 * Los 5 nodos (`log sql classification`, `log appointment status`,
 * `log appointment status cancelled`, `log appointment progress`,
 * `log qualifying answers`) escriben `queryReplacement` como una lista de
 * MULTIPLES `{{ }}` sueltos incrustados en texto literal:
 *
 *   =[
 *     "{{ expr1 }}",
 *     "{{ expr2 }}"
 *   ]
 *
 * Ese patron concatena texto (cada `{{ }}` se resuelve y se pega al texto de
 * alrededor), asi que el resultado es un STRING que solo PARECE un array JSON,
 * no un array real. El nodo Postgres lo interpreta de forma poco fiable y
 * termina enviando menos parametros de los que la consulta necesita ("there is
 * no parameter $N"). Las DOS ejecuciones que fallaron con error visible
 * (`log sql classification`, `log qualifying answers`, 7-8 parametros) son solo
 * la punta: las otras tres (2-3 parametros) tambien estan en 0 filas, osea que
 * fallan igual, solo que no generaron una alerta en las dos ejecuciones que se
 * revisaron.
 *
 * ## El patron correcto (ya probado en produccion)
 *
 * `RAG_SEARCH`, en el mismo workflow, ya resuelve exactamente este problema
 * para un embedding de 1536 numeros (ver CLAUDE.md, "El RAG degrada por tres
 * caminos"): UN SOLO `{{ }}` que envuelve un array literal de JS real, sin
 * comillas ni `{{ }}` por elemento:
 *
 *   ={{ [ $('Variables').first().json.project_id, JSON.stringify($json.data[0].embedding) ] }}
 *
 * Este script reescribe los 5 nodos a esa misma forma, en los dos workflows.
 * `log qualifying answers` difiere entre workflows porque EXTRACT_CONFIRMATION_TEMPLATE
 * emite plano en citas y anidado bajo `.output` en reuniones (ver N8N_WORKFLOW.md
 * 22-23) — cada workflow usa la referencia que le corresponde.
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

const assert = (cond, msg) => {
    if (!cond) throw new Error(msg);
};

// Las 3 que NO dependen de si el workflow anida bajo `.output` o no.
const REPLACEMENTS_COMUNES = {
    "log sql classification": `={{ [
  $('Variables').first().json.project_id,
  $('Variables').first().json.conversation_id,
  $json.matched_template,
  $json.pipeline_stage,
  $json.pipeline_stage === 'interesado',
  $json.pipeline_stage === 'interesado' ? 'Intencion comercial explicita detectada' : 'Fuera de alcance o descalificado',
  'DEFINICION_OPERATIVA_SQL_v1.0',
  $('Variables').first().json.chatwoot_message_id
] }}`,
    "log appointment status": `={{ [
  $('Variables').first().json.project_id,
  $('Variables').first().json.conversation_id
] }}`,
    "log appointment status cancelled": `={{ [
  $('Variables').first().json.project_id,
  $('Variables').first().json.conversation_id
] }}`,
    "log appointment progress": `={{ [
  $('Variables').first().json.project_id,
  $('Variables').first().json.conversation_id,
  $json.matched_template
] }}`,
};

// `log qualifying answers` SI depende del workflow: citas lee plano, reuniones
// anidado bajo `.output` (N8N_WORKFLOW.md 22-23) — nunca compartir transformacion.
const qualifyingAnswersReplacement = (anidado) => {
    const base = anidado
        ? `$('EXTRACT_CONFIRMATION_TEMPLATE').item.json.output`
        : `$('EXTRACT_CONFIRMATION_TEMPLATE').first().json`;
    return `={{ [
  $('Variables').first().json.project_id,
  $('Variables').first().json.conversation_id,
  ${base}.product ?? '',
  ${base}.necesidad_principal ?? '',
  ${base}.volumen_o_frecuencia ?? '',
  ${base}.rango_inversion ?? '',
  'DEFINICION_OPERATIVA_SQL_v1.0'
] }}`;
};

const NOMBRES = [
    "log sql classification",
    "log appointment status",
    "log appointment status cancelled",
    "log appointment progress",
    "log qualifying answers",
];

const procesar = async (nombre, id, apply) => {
    const anidado = nombre === "reuniones";
    const workflow = await api("GET", `/workflows/${id}`);
    console.log(`\n=== ${nombre}: ${workflow.nodes.length} nodos, active=${workflow.active} ===`);

    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);
    const backupPath = path.join(backupDir, `${nombre}_pre_fix_lead_logging_${stamp}Z.json`);
    writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
    console.log(`backup: ${path.relative(root, backupPath)}`);

    const replacements = { ...REPLACEMENTS_COMUNES, "log qualifying answers": qualifyingAnswersReplacement(anidado) };
    const changes = [];

    for (const nodeName of NOMBRES) {
        const node = workflow.nodes.find((n) => n.name === nodeName);
        assert(node, `no existe el nodo ${nodeName} en ${nombre}`);
        assert(node.type === "n8n-nodes-base.postgres", `${nodeName} no es un nodo Postgres en ${nombre}`);
        assert(node.parameters?.options?.queryReplacement, `${nodeName} no tiene queryReplacement en ${nombre}`);
        node.parameters.options.queryReplacement = replacements[nodeName];
        changes.push(`${nodeName}: queryReplacement reescrito a la forma de array unico`);
    }

    for (const change of changes) console.log(`  - ${change}`);

    if (!apply) {
        console.log("  (dry-run: no se envia nada)");
        return true;
    }

    await api("PUT", `/workflows/${id}`, {
        name: workflow.name,
        nodes: workflow.nodes,
        connections: workflow.connections,
        settings: { executionOrder: "v1" },
    });

    const after = await api("GET", `/workflows/${id}`);
    const checks = [
        [after.nodes.length === workflow.nodes.length, `conteo de nodos ${after.nodes.length}`],
        [after.active === true, "sigue activo"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === TECHNICAL_SUPPORT_ID, "errorWorkflow preservado"],
    ];
    for (const nodeName of NOMBRES) {
        const node = after.nodes.find((n) => n.name === nodeName);
        checks.push([
            node?.parameters?.options?.queryReplacement === replacements[nodeName],
            `${nodeName}: queryReplacement quedo como se envio`,
        ]);
    }

    let ok = true;
    for (const [passed, description] of checks) {
        console.log(`  ${passed ? "OK " : "MAL"} ${description}`);
        if (!passed) ok = false;
    }
    if (!ok) console.error(`\n  ${nombre}: la verificacion posterior FALLO. Restaura desde ${path.relative(root, backupPath)}.`);
    return ok;
};

const run = async () => {
    const apply = process.argv.includes("--apply");
    mkdirSync(backupDir, { recursive: true });

    let ok = true;
    for (const [nombre, id] of Object.entries(WORKFLOWS)) {
        if (!(await procesar(nombre, id, apply))) ok = false;
    }
    if (!ok) process.exit(1);
    console.log(apply ? "\nAplicado y verificado en los dos workflows." : "\nDry-run completo: nada enviado.");
};

run().catch((err) => {
    console.error(err);
    process.exit(1);
});
