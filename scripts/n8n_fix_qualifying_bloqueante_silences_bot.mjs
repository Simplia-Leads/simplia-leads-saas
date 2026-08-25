/**
 * EMERGENCIA — `QUALIFYING_BLOQUEANTE_NODES` (§47) dejaba MUDO al bot para
 * cualquier negocio SIN preguntas filtro bloqueantes (sin árbol, o con árbol
 * pero ninguna pregunta `is_required=true`). Encontrado probando Test 4
 * (reuniones, sin árbol) 2026-08-25: la ejecución terminaba en éxito, pero se
 * cortaba justo después de `QUALIFYING_BLOQUEANTE_NODES` — nunca llegaba a
 * RAG_GATE ni a BOT_OPENAI_CHAT, el cliente nunca recibía respuesta.
 *
 *   node scripts/n8n_fix_qualifying_bloqueante_silences_bot.mjs --dry-run
 *   node scripts/n8n_fix_qualifying_bloqueante_silences_bot.mjs --apply
 *
 * ## La causa
 *
 * `QUALIFYING_BLOQUEANTE_NODES` es un SELECT en Postgres que devuelve 0 filas
 * cuando el negocio no tiene preguntas bloqueantes — un caso NORMAL, no un
 * error. Sin `alwaysOutputData: true`, n8n no propaga NINGÚN item a
 * `QUALIFYING_ENFORCE_GATE` cuando la consulta devuelve 0 filas, así que todo
 * lo que sigue en la cadena (RAG, BOT_BUILD_REQUEST, BOT_OPENAI_CHAT,
 * BOT_SAVE_MEMORY, el envío de la respuesta) nunca se ejecuta.
 *
 * El propio código de `QUALIFYING_ENFORCE_GATE` ya está preparado para 0
 * filas ("el nodo siguiente lo detecta y no hace nada", documentado en
 * N8N_WORKFLOW.md §47) — el bug es que nunca llega a correr, no que maneje
 * mal el caso vacío. Exactamente la misma clase de problema que RAG_SEARCH ya
 * resuelve con `alwaysOutputData: true` (verify:n8n §21) — este nodo nuevo no
 * heredó esa protección.
 *
 * Alcance del impacto: cualquier negocio de citas o reuniones SIN árbol de
 * preguntas filtro, o con árbol pero sin ninguna pregunta marcada
 * BLOQUEANTE, quedaba sin respuesta del bot en TODO mensaje, desde que se
 * desplegó §47 hoy. Test 3 (que sí tiene una pregunta bloqueante) nunca lo
 * mostró — por eso no se detectó hasta probar un negocio sin árbol.
 *
 * ## El fix
 *
 * `alwaysOutputData: true` en `QUALIFYING_BLOQUEANTE_NODES`, igual que
 * `RAG_SEARCH`. Una consulta con 0 filas produce un item con datos vacíos en
 * vez de cero items, y el flujo continúa con normalidad.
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

const procesar = async (nombre, id, apply) => {
    const workflow = await api("GET", `/workflows/${id}`);
    console.log(`\n=== ${nombre}: ${workflow.nodes.length} nodos, active=${workflow.active} ===`);

    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);
    const backupPath = path.join(backupDir, `${nombre}_pre_fix_qualifying_bloqueante_silence_${stamp}Z.json`);
    writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
    console.log(`backup: ${path.relative(root, backupPath)}`);

    const node = workflow.nodes.find((n) => n.name === "QUALIFYING_BLOQUEANTE_NODES");
    assert(node, "no existe 'QUALIFYING_BLOQUEANTE_NODES'");
    assert(node.type === "n8n-nodes-base.postgres", "'QUALIFYING_BLOQUEANTE_NODES' no es un nodo Postgres");
    assert(!node.alwaysOutputData, "'QUALIFYING_BLOQUEANTE_NODES' ya tiene alwaysOutputData (¿ya se aplicó este script?)");
    node.alwaysOutputData = true;

    console.log("  - QUALIFYING_BLOQUEANTE_NODES: alwaysOutputData = true (0 filas ya no deja mudo al bot)");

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
    const afterNode = after.nodes.find((n) => n.name === "QUALIFYING_BLOQUEANTE_NODES");
    const checks = [
        [after.nodes.length === workflow.nodes.length, `conteo de nodos sin cambio (${after.nodes.length})`],
        [after.active === workflow.active, "active sin cambio"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === TECHNICAL_SUPPORT_ID, "errorWorkflow preservado"],
        [afterNode?.alwaysOutputData === true, "QUALIFYING_BLOQUEANTE_NODES quedó con alwaysOutputData=true"],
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
