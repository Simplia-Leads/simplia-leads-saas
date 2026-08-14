/**
 * Ajusta el umbral de similitud del nodo RAG_SEARCH en los dos workflows.
 *
 *   node scripts/n8n_tune_rag_threshold.mjs --dry-run
 *   node scripts/n8n_tune_rag_threshold.mjs --apply
 *
 * Por qué 0.30 y no 0.25 (el valor con el que se desplegó):
 *
 * Medido en produccion el 2026-08-14 sobre los tres negocios con catalogo
 * indexado (Dentalgreen, Muebles Valencia, Ciudaris), con
 * `text-embedding-3-small` y preguntas escritas como las escribiria un cliente:
 *
 *   aciertos legitimos     0.345 .. 0.669
 *   preguntas fuera de tema 0.190 .. 0.292
 *
 * Con 0.25 pasaban las de fuera de tema: preguntarle a una tienda de muebles
 * "venden departamentos en Lima?" devolvia su propio catalogo con 0.292, y el
 * bot recibia un bloque CATALOGO_RELEVANTE que no venia a cuento. 0.30 queda por
 * encima del maximo observado de ruido (0.292) y por debajo del minimo acierto
 * real (0.345).
 *
 * El margen es estrecho a proposito y conviene revisarlo cuando haya catalogos
 * grandes de verdad: los rangos se separan mas cuando un documento se trocea en
 * muchos fragmentos, porque el fragmento pertinente sube y el resto baja. Con
 * corpus pequenos (un documento = un fragmento) toda pregunta se parece un poco
 * "al documento entero", que es justo lo que estrecha la separacion.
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
const ANTES = "6, 0.25)";
const DESPUES = "6, 0.30)";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backupDir = path.join(root, "scripts", ".n8n_backups");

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
    const node = workflow.nodes.find((n) => n.name === "RAG_SEARCH");
    if (!node) { console.log(`${label}: no existe RAG_SEARCH`); continue; }

    const sql = node.parameters.query || "";
    if (sql.includes(DESPUES)) { console.log(`${label}: ya esta en 0.30`); continue; }
    if (!sql.includes(ANTES)) {
        console.error(`${label}: ABORTA, no se encontro "${ANTES}" en la consulta de RAG_SEARCH.`);
        process.exit(1);
    }

    writeFileSync(path.join(backupDir, `${label}_pre_umbral_${Date.now()}.json`), JSON.stringify(workflow, null, 2), "utf8");
    node.parameters.query = sql.replace(ANTES, DESPUES);
    console.log(`${label}: 0.25 -> 0.30`);

    if (!apply) { console.log("  (dry-run: no se envia nada)"); continue; }

    await api("PUT", `/workflows/${id}`, {
        name: workflow.name,
        nodes: workflow.nodes,
        connections: workflow.connections,
        settings: { executionOrder: "v1" },
    });
    const after = await api("GET", `/workflows/${id}`);
    const ok = (after.nodes.find((n) => n.name === "RAG_SEARCH")?.parameters?.query || "").includes(DESPUES)
        && after.active === true
        && after.settings?.binaryMode === "separate";
    console.log(`  ${ok ? "OK  aplicado y verificado" : "MAL la verificacion posterior fallo"}`);
    if (!ok) process.exit(1);
}
