/**
 * ARREGLO: el cliente veía el NOMBRE de la plantilla en el chat.
 *
 *   node scripts/n8n_strip_template_name.mjs --dry-run
 *   node scripts/n8n_strip_template_name.mjs --apply
 *
 * El modelo antepone el nombre de la plantilla que está usando, así que al
 * cliente le llegaba literalmente:
 *
 *     PLANTILLA_LISTADO_CITAS_PARA_ELIMINAR
 *     📅 Estas son sus citas agendadas:
 *     ...
 *
 * Se quita SOLO del mensaje que sale hacia Chatwoot, dentro de `sanitize()` en
 * RESPONSE_CHUNKER_FINAL — el punto por el que pasan todas las partes en los dos
 * workflows.
 *
 * NO se toca lo que guarda BOT_SAVE_MEMORY, y es deliberado: ese nombre es una
 * de las anclas con las que EXTRACT_TEMPLATE_LIST_OF_MEETINGS_TO_CANCEL
 * reconoce el estado de la conversación, y ese nodo lee de la MEMORIA, no del
 * mensaje enviado. Quitarlo de la memoria rompería la cancelación.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOST = process.env.N8N_HOST || "https://primary-production-407f7.up.railway.app";
const KEY = process.env.N8N_API_KEY;
if (!KEY) { console.error("Falta N8N_API_KEY."); process.exit(2); }

const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const NODO = "RESPONSE_CHUNKER_FINAL";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backupDir = path.join(root, "scripts", ".n8n_backups");

const ANCLA = "function sanitize(text) {";

const NUEVO = `// Quita el nombre de la plantilla que el modelo antepone
// ("PLANTILLA_CITA_CANCELADA"), que llegaba tal cual al cliente. Solo afecta al
// mensaje que SALE: la memoria conserva el texto completo porque ese nombre es
// una de las anclas con las que el extractor de cancelaciones detecta el estado.
function stripTemplateName(text) {
  return String(text == null ? "" : text)
    .replace(/^\\s*PLANTILLA_[A-Z0-9_]+[ \\t]*(?:\\r?\\n)+/, "")
    .replace(/^\\s*PLANTILLA_[A-Z0-9_]+[ \\t]*$/, "");
}

function sanitize(text) {
  text = stripTemplateName(text);`;

const api = async (method, endpoint, body) => {
    const r = await fetch(`${HOST}/api/v1${endpoint}`, {
        method, headers: { "X-N8N-API-KEY": KEY, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) throw new Error(`${method} ${endpoint} -> HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
    return r.json();
};

const aplicar = process.argv.includes("--apply");
mkdirSync(backupDir, { recursive: true });

for (const [label, id] of Object.entries(WORKFLOWS)) {
    const wf = await api("GET", `/workflows/${id}`);
    const nodo = wf.nodes.find((n) => n.name === NODO);
    if (!nodo) { console.error(`${label}: ABORTA, no existe ${NODO}`); process.exit(1); }

    const code = nodo.parameters.jsCode || "";
    if (code.includes("stripTemplateName")) { console.log(`${label}: ya arreglado`); continue; }
    if (code.split(ANCLA).length - 1 !== 1) {
        console.error(`${label}: ABORTA, se esperaba exactamente 1 definicion de sanitize y hay ${code.split(ANCLA).length - 1}.`);
        process.exit(1);
    }

    writeFileSync(path.join(backupDir, `${label}_pre_striptpl_${Date.now()}.json`), JSON.stringify(wf, null, 2), "utf8");
    nodo.parameters.jsCode = code.replace(ANCLA, NUEVO);
    console.log(`${label}: sanitize() limpia el nombre de plantilla`);

    if (!aplicar) { console.log("  (dry-run: no se envia nada)"); continue; }

    await api("PUT", `/workflows/${id}`, {
        name: wf.name, nodes: wf.nodes, connections: wf.connections,
        settings: { executionOrder: "v1" },
    });

    const after = await api("GET", `/workflows/${id}`);
    const nuevo = after.nodes.find((n) => n.name === NODO)?.parameters?.jsCode || "";
    const ok = nuevo.includes("stripTemplateName")
        && after.active === true
        && after.settings?.binaryMode === "separate";
    console.log(`  ${ok ? "OK  aplicado y verificado" : "MAL verificacion posterior"}`);
    if (!ok) process.exit(1);
}
