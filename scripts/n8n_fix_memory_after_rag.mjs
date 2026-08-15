/**
 * ARREGLO CRÍTICO: BOT_BUILD_REQUEST leía el historial de sus items de entrada.
 *
 *   node scripts/n8n_fix_memory_after_rag.mjs --dry-run
 *   node scripts/n8n_fix_memory_after_rag.mjs --apply
 *
 * Qué pasó (2026-08-14):
 *
 * `BOT_BUILD_REQUEST` reconstruye la conversación así:
 *
 *     const rows = $input.all().map(i => i.json).filter(r => r && r.message);
 *     const history = rows.slice(0, MAX_TURNS).reverse();
 *
 * Es decir, del ITEM QUE LE ENTRA, que históricamente era la salida de
 * `BOT_LOAD_MEMORY`. Al insertar los nodos del RAG (§21) entre esos dos, lo que
 * le llega pasó a ser la fila agregada de `RAG_SEARCH` — que no tiene campo
 * `message` — así que `rows` quedaba VACÍO y el bot perdía TODA la memoria de la
 * conversación en cada mensaje.
 *
 * Sintomas en produccion: reenviaba la plantilla de bienvenida a mitad de
 * conversación, repetía preguntas ya respondidas ("Ya me preguntaste eso"),
 * reenviaba el aviso legal en cada turno y olvidaba el producto que el propio
 * usuario acababa de elegir.
 *
 * Solo afectaba a los negocios CON catálogo: sin catálogo, `RAG_GATE` va por la
 * rama falsa y los items de `BOT_LOAD_MEMORY` llegan intactos. Por eso Test 2 y
 * Test 3 siguieron agendando con normalidad y Test 1, 4 y 5 no.
 *
 * El arreglo lee el historial POR NOMBRE DE NODO, que es inmune a que alguien
 * vuelva a insertar nodos en medio.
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
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backupDir = path.join(root, "scripts", ".n8n_backups");

const ANTES = `const rows = $input.all()
  .map(i => i.json)
  .filter(r => r && r.message);`;

const DESPUES = `// Se lee POR NOMBRE DE NODO, no de $input: entre BOT_LOAD_MEMORY y este nodo
// viven los del RAG (§21), y tomar los items de entrada devolvia la fila
// agregada de RAG_SEARCH — sin campo \`message\` — dejando al bot SIN MEMORIA
// en cada turno. Por nombre es inmune a que se inserten nodos en medio.
const rows = $('BOT_LOAD_MEMORY').all()
  .map(i => i.json)
  .filter(r => r && r.message);`;

const api = async (method, endpoint, body) => {
    const response = await fetch(`${HOST}/api/v1${endpoint}`, {
        method,
        headers: { "X-N8N-API-KEY": KEY, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw new Error(`${method} ${endpoint} -> HTTP ${response.status}: ${(await response.text()).slice(0, 400)}`);
    return response.json();
};

const apply = process.argv.includes("--apply");
mkdirSync(backupDir, { recursive: true });

for (const [label, id] of Object.entries(WORKFLOWS)) {
    const workflow = await api("GET", `/workflows/${id}`);
    const node = workflow.nodes.find((n) => n.name === "BOT_BUILD_REQUEST");
    if (!node) { console.error(`${label}: ABORTA, no existe BOT_BUILD_REQUEST`); process.exit(1); }

    const code = node.parameters.jsCode || "";
    if (code.includes("$('BOT_LOAD_MEMORY').all()")) { console.log(`${label}: ya arreglado`); continue; }
    if (!code.includes(ANTES)) {
        console.error(`${label}: ABORTA, no se encontro el bloque que lee el historial de $input.`);
        process.exit(1);
    }

    writeFileSync(path.join(backupDir, `${label}_pre_fix_memoria_${Date.now()}.json`), JSON.stringify(workflow, null, 2), "utf8");
    node.parameters.jsCode = code.replace(ANTES, DESPUES);
    console.log(`${label}: historial pasa a leerse de BOT_LOAD_MEMORY por nombre`);

    if (!apply) { console.log("  (dry-run: no se envia nada)"); continue; }

    await api("PUT", `/workflows/${id}`, {
        name: workflow.name,
        nodes: workflow.nodes,
        connections: workflow.connections,
        settings: { executionOrder: "v1" },
    });

    const after = await api("GET", `/workflows/${id}`);
    const nuevo = after.nodes.find((n) => n.name === "BOT_BUILD_REQUEST")?.parameters?.jsCode || "";
    const ok = nuevo.includes("$('BOT_LOAD_MEMORY').all()")
        && !/const rows = \$input\.all\(\)/.test(nuevo)
        && after.active === true
        && after.settings?.binaryMode === "separate";
    console.log(`  ${ok ? "OK  aplicado y verificado" : "MAL la verificacion posterior fallo"}`);
    if (!ok) process.exit(1);
}
