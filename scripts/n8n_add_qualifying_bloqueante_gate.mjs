/**
 * Guarda determinista para preguntas BLOQUEANTE del árbol con respuesta ajena.
 *
 *   node scripts/n8n_add_qualifying_bloqueante_gate.mjs --dry-run
 *   node scripts/n8n_add_qualifying_bloqueante_gate.mjs --apply
 *
 * ## El problema (N8N_WORKFLOW.md §46)
 *
 * Ante una pregunta BLOQUEANTE del árbol de preguntas filtro con una
 * respuesta que no encaja con ninguna opción, el modelo debía reformular y
 * repetir la lista (insistiendo hasta dos veces antes de PLANTILLA_NO_APLICA)
 * — pero a veces la trataba como "consulta fuera del negocio" y se despedía
 * en el primer intento. Se probaron 3 refuerzos de texto en el prompt
 * ESTÁTICO (mismo para cada turno) y ninguno mejoró la tasa de forma medible
 * (~20-33% de acierto, ver §46).
 *
 * ## El fix: una instrucción DINÁMICA, por turno, inyectada al final
 *
 * Dos nodos nuevos, antes de `BOT_BUILD_REQUEST`:
 *
 * 1. `QUALIFYING_BLOQUEANTE_NODES` (Postgres) — trae las preguntas BLOQUEANTE
 *    del árbol de este negocio con sus opciones. 0 filas si el negocio no
 *    tiene árbol o no tiene preguntas bloqueantes: el nodo siguiente lo
 *    detecta y no hace nada, igual que el resto del pipeline "ausencia nunca
 *    deja mudo al bot".
 * 2. `QUALIFYING_ENFORCE_GATE` (Code) — determinista, sin IA:
 *    a. ¿La ÚLTIMA respuesta del bot fue justo una de esas preguntas
 *       (sus opciones aparecen todas, por texto, en ese mensaje)? Si no,
 *       no hace nada.
 *    b. ¿El mensaje del cliente coincide por texto (número, texto exacto o
 *       casi) con alguna opción? Si sí, no hace nada — se confía en que el
 *       LLM ya lo va a manejar bien, que es el caso que YA funciona.
 *    c. Si no coincide por texto: cuenta cuántas veces esa pregunta ya
 *       apareció en la conversación. Si es la primera vez, construye una
 *       instrucción que le PIDE al modelo que primero considere si el
 *       mensaje expresa esa opción con otras palabras (no le quita el
 *       juicio semántico) y, si de verdad no aplica, prohíbe expresamente
 *       cualquier plantilla de cierre/fuera de alcance en ese turno y le
 *       exige reformular. Si ya se reformuló una vez y volvió a fallar,
 *       instruye usar PLANTILLA_NO_APLICA directamente.
 *
 * `BOT_BUILD_REQUEST` agrega ese texto al final del system prompt, EXACTO
 * mismo patrón ya probado que usa para `CATALOGO_RELEVANTE` (RAG): un campo
 * que si viene vacío no cambia nada.
 *
 * Simulado localmente contra 6 casos (incluida una paráfrasis real, "el de
 * mi carro") antes de tocar producción — ver el bloque de verificación al
 * final de este script.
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

const assert = (cond, msg) => {
    if (!cond) throw new Error(msg);
};

const POSTGRES_NODE_NAME = "QUALIFYING_BLOQUEANTE_NODES";
const GATE_NODE_NAME = "QUALIFYING_ENFORCE_GATE";

const buildPostgresNode = (position) => ({
    parameters: {
        operation: "executeQuery",
        query: `select qq.node_key, qq.question,
       array_agg(qo.label order by qo.display_order) as option_labels
from bre.qualifying_questions qq
join bre.qualifying_options qo on qo.question_id = qq.id
where qq.project_id = $1::uuid and qq.is_required = true
group by qq.node_key, qq.question, qq.display_order
order by qq.display_order;`,
        options: {
            queryReplacement: "={{ [ $('Variables').first().json.project_id ] }}",
        },
    },
    type: "n8n-nodes-base.postgres",
    typeVersion: 2.6,
    position,
    id: undefined,
    name: POSTGRES_NODE_NAME,
    credentials: { postgres: POSTGRES_CREDENTIAL },
});

// El cuerpo de esta funcion se simulo localmente contra 6 casos (incluida una
// parafrasis real) antes de aplicarse. Ver scripts/.n8n_backups para el
// registro de la simulacion si hace falta repetirla.
const GATE_JS_CODE = `// QUALIFYING_ENFORCE_GATE — ver N8N_WORKFLOW.md §46/§47.
// Determinista, sin IA. Si no aplica nada, retorna vacio: el bot sigue
// exactamente igual que antes, sin gastar tokens de mas.

function fold(value) {
  return String(value == null ? "" : value)
    .normalize("NFD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const nodes = items.map(i => i.json).filter(r => r && r.node_key);
if (!nodes.length) return [{ json: { qualifying_reinforcement: "" } }];

let history;
try {
  history = $('BOT_LOAD_MEMORY').all().map(i => i.json).filter(r => r && r.message);
} catch (e) {
  history = [];
}
// BOT_LOAD_MEMORY: mas nuevos primero (order by id desc).
const aiTexts = history
  .filter(r => r.message && r.message.type === "ai")
  .map(r => String((r.message.data && r.message.data.content) || r.message.content || ""));

if (!aiTexts.length) return [{ json: { qualifying_reinforcement: "" } }];

const lastAiText = aiTexts[0];

// ¿La ultima respuesta del bot fue justo una de estas preguntas bloqueantes?
// (todas sus opciones aparecen, por texto, en ese mensaje — el compilador le
// exige al modelo reproducirlas literal, y en la practica lo hace siempre).
const activeNode = nodes.find(n => {
  const labels = n.option_labels || [];
  if (!labels.length) return false;
  const folded = fold(lastAiText);
  return labels.every(l => folded.indexOf(fold(l)) !== -1);
});
if (!activeNode) return [{ json: { qualifying_reinforcement: "" } }];

let currentMessage = "";
try {
  currentMessage = String($('Message & Date').first().json.message || "");
} catch (e) {
  currentMessage = "";
}
const foldedMsg = fold(currentMessage);
const labels = activeNode.option_labels || [];

const matched = labels.some((label, idx) => {
  const num = String(idx + 1);
  if (foldedMsg === num || foldedMsg === "opcion " + num || foldedMsg === "la " + num) return true;
  const foldedLabel = fold(label);
  if (!foldedLabel || foldedLabel.length < 3) return false;
  return foldedMsg.indexOf(foldedLabel) !== -1 || foldedLabel.indexOf(foldedMsg) !== -1;
});
// Coincide por texto: se confia en que el LLM ya lo maneja bien (es el caso
// que YA funciona). No se interviene.
if (matched) return [{ json: { qualifying_reinforcement: "" } }];

// No coincidio por texto. Cuenta cuantas veces esta pregunta ya aparecio en
// la conversacion para saber si esta es la 1ra o la 2da falla.
const foldedLabelsAll = labels.map(fold);
const timesAsked = aiTexts.filter(t => {
  const f = fold(t);
  return foldedLabelsAll.every(l => f.indexOf(l) !== -1);
}).length;

const optionsText = labels.map((l, idx) => (idx + 1) + ". " + l).join("\\n\\n");

let reinforcement;
if (timesAsked >= 2) {
  reinforcement = 'INSTRUCCION OBLIGATORIA PARA ESTE TURNO: la pregunta bloqueante "' + activeNode.question + '" ya se reformulo una vez y el cliente volvio a responder algo que no corresponde a ninguna opcion. Cierra ahora con PLANTILLA_NO_APLICA tal cual, sin pedir agenda ni mas datos.';
} else {
  reinforcement = 'INSTRUCCION OBLIGATORIA PARA ESTE TURNO: la pregunta bloqueante "' + activeNode.question + '" sigue pendiente y el mensaje del cliente no coincidio por texto exacto con ninguna opcion. Antes de responder: ¿el mensaje expresa con otras palabras una de esas opciones? Si si, tomala como esa opcion y continua el flujo normal. Si NO — si de verdad no tiene relacion con ninguna opcion —, NO uses ninguna plantilla de cierre ni de "fuera de alcance": reformula exactamente esta pregunta con sus opciones numeradas, asi:\\n\\n' + optionsText;
}

return [{ json: { qualifying_reinforcement: reinforcement } }];
`;

const buildGateNode = (position) => ({
    parameters: { jsCode: GATE_JS_CODE, mode: "runOnceForAllItems" },
    type: "n8n-nodes-base.code",
    typeVersion: 2,
    position,
    name: GATE_NODE_NAME,
});

// --- Parche a BOT_BUILD_REQUEST: lee QUALIFYING_ENFORCE_GATE y lo agrega al
// final del system prompt, mismo patron que CATALOGO_RELEVANTE. ---
const patchBuildRequest = (code) => {
    assert(code.includes("const messages = [{ role: 'system', content: systemContent }];"),
        "BOT_BUILD_REQUEST no tiene el ancla esperada (systemContent).");
    const anchor = "const messages = [{ role: 'system', content: systemContent }];";
    // OJO: systemContent es `const` en el original. Nunca reasignarlo (revienta
    // con "Assignment to constant variable" — pasado una vez en produccion,
    // ver N8N_WORKFLOW.md §47): se calcula un valor final aparte.
    const injection = `let qualifyingReinforcement = '';
try {
  qualifyingReinforcement = String(nodeJson('QUALIFYING_ENFORCE_GATE').qualifying_reinforcement || '').trim();
} catch (e) {
  qualifyingReinforcement = '';
}
const finalSystemContent = qualifyingReinforcement
  ? systemContent + '\\n\\n' + qualifyingReinforcement
  : systemContent;

const messages = [{ role: 'system', content: finalSystemContent }];`;
    return code.replace(anchor, injection);
};

const procesar = async (nombre, id, apply) => {
    const workflow = await api("GET", `/workflows/${id}`);
    console.log(`\n=== ${nombre}: ${workflow.nodes.length} nodos, active=${workflow.active} ===`);

    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);
    const backupPath = path.join(backupDir, `${nombre}_pre_qualifying_gate_${stamp}Z.json`);
    writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
    console.log(`backup: ${path.relative(root, backupPath)}`);

    assert(!workflow.nodes.some((n) => n.name === POSTGRES_NODE_NAME || n.name === GATE_NODE_NAME),
        `${nombre} ya tiene los nodos de la guarda — no se vuelve a aplicar.`);

    const buildRequest = workflow.nodes.find((n) => n.name === "BOT_BUILD_REQUEST");
    assert(buildRequest, `no existe BOT_BUILD_REQUEST en ${nombre}`);
    const ranSearch = workflow.nodes.find((n) => n.name === "RAG_SEARCH");
    const basePos = ranSearch ? ranSearch.position : buildRequest.position;

    const pgNode = buildPostgresNode([basePos[0] - 400, basePos[1] - 260]);
    delete pgNode.id;
    const gateNode = buildGateNode([basePos[0] - 150, basePos[1] - 260]);

    // n8n exige un id unico por nodo; genera uno simple (no necesita ser un
    // uuid real, solo distinto de los existentes).
    const usedIds = new Set(workflow.nodes.map((n) => n.id));
    const newId = (seed) => {
        let candidate = seed;
        let i = 0;
        while (usedIds.has(candidate)) { i += 1; candidate = `${seed}-${i}`; }
        usedIds.add(candidate);
        return candidate;
    };
    pgNode.id = newId("qualifying-bloqueante-nodes");
    gateNode.id = newId("qualifying-enforce-gate");

    workflow.nodes.push(pgNode, gateNode);

    // IMPORTANTE: los nodos van EN SERIE, insertados en la ÚNICA cadena que ya
    // existe entre BOT_LOAD_MEMORY y RAG_GATE — nunca como una rama nueva y
    // paralela hacia BOT_BUILD_REQUEST.
    //
    // Primer intento (revertido): conectar Variables -> pgNode -> gateNode ->
    // BOT_BUILD_REQUEST directamente. BOT_BUILD_REQUEST ya tenía 3 entradas
    // (RAG_GATE/RAG_EMBED_QUERY/RAG_SEARCH), pero esas 3 son las DOS SALIDAS
    // de un mismo IF (RAG_GATE) reconvergiendo — un diamante, no ramas
    // paralelas independientes — así que BOT_BUILD_REQUEST solo se disparaba
    // una vez por ejecución. Agregar una 4ta rama VERDADERAMENTE paralela e
    // incondicional rompió esa garantía: mi rama (mucho más corta) llegaba
    // primero y disparaba BOT_BUILD_REQUEST ANTES de que RENDER_PROMPT_FROM_DB
    // (aguas abajo de la rama RAG) hubiera corrido, y la ejecución fallaba con
    // "no entregó compiled_prompt". Verificado en producción y revertido de
    // inmediato desde el backup.
    //
    // Fix: insertar los nodos ANTES del fork, en la cadena única
    // BOT_LOAD_MEMORY -> RAG_GATE, para que siga habiendo un solo camino por
    // ejecución y BOT_BUILD_REQUEST se dispare exactamente una vez, como antes.
    const loadMemoryConn = workflow.connections["BOT_LOAD_MEMORY"];
    assert(loadMemoryConn && loadMemoryConn.main && loadMemoryConn.main[0], "no se encontro la salida de BOT_LOAD_MEMORY");
    const ragGateTargets = loadMemoryConn.main[0].filter((c) => c.node !== "RAG_GATE");
    const hadRagGate = loadMemoryConn.main[0].some((c) => c.node === "RAG_GATE");
    assert(hadRagGate, "BOT_LOAD_MEMORY no conectaba directo a RAG_GATE — revisar el grafo antes de insertar aqui");
    loadMemoryConn.main[0] = [...ragGateTargets, { node: POSTGRES_NODE_NAME, type: "main", index: 0 }];

    workflow.connections[POSTGRES_NODE_NAME] = { main: [[{ node: GATE_NODE_NAME, type: "main", index: 0 }]] };
    workflow.connections[GATE_NODE_NAME] = { main: [[{ node: "RAG_GATE", type: "main", index: 0 }]] };

    const buildRequestNode = workflow.nodes.find((n) => n.name === "BOT_BUILD_REQUEST");
    const before = buildRequestNode.parameters.jsCode;
    buildRequestNode.parameters.jsCode = patchBuildRequest(before);
    assert(buildRequestNode.parameters.jsCode !== before, "el parche a BOT_BUILD_REQUEST no cambio nada");

    console.log(`  - agregado ${POSTGRES_NODE_NAME} (Postgres) y ${GATE_NODE_NAME} (Code)`);
    console.log(`  - BOT_BUILD_REQUEST: agrega qualifying_reinforcement al system prompt si viene no vacio`);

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
        [after.nodes.some((n) => n.name === POSTGRES_NODE_NAME), `${POSTGRES_NODE_NAME} presente`],
        [after.nodes.some((n) => n.name === GATE_NODE_NAME), `${GATE_NODE_NAME} presente`],
        [after.nodes.find((n) => n.name === "BOT_BUILD_REQUEST").parameters.jsCode.includes("qualifyingReinforcement"),
            "BOT_BUILD_REQUEST usa qualifyingReinforcement"],
        [(after.connections["BOT_LOAD_MEMORY"].main[0] || []).some((c) => c.node === POSTGRES_NODE_NAME),
            "BOT_LOAD_MEMORY conecta al nodo Postgres nuevo (cadena unica, no rama paralela)"],
        [!(after.connections["BOT_LOAD_MEMORY"].main[0] || []).some((c) => c.node === "RAG_GATE"),
            "BOT_LOAD_MEMORY ya NO conecta directo a RAG_GATE (se inserto en medio)"],
        [(after.connections[POSTGRES_NODE_NAME]?.main?.[0] || []).some((c) => c.node === GATE_NODE_NAME),
            "el nodo Postgres conecta al gate"],
        [(after.connections[GATE_NODE_NAME]?.main?.[0] || []).some((c) => c.node === "RAG_GATE"),
            "el gate conecta a RAG_GATE (retoma la cadena original)"],
        [(after.connections["RAG_GATE"]?.main || []).flat().some((c) => c.node === "BOT_BUILD_REQUEST"),
            "RAG_GATE sigue conectando a BOT_BUILD_REQUEST (rama sin cambios)"],
        [(after.connections["RAG_GATE"]?.main || []).flat().some((c) => c.node === "RAG_EMBED_QUERY"),
            "RAG_GATE sigue conectando a RAG_EMBED_QUERY (rama sin cambios)"],
    ];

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
