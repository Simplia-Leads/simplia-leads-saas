/**
 * Ajusta los nodos Wait de los dos workflows del bot.
 *
 *   node scripts/n8n_set_wait_seconds.mjs --pruebas   # rapido: buffer 1s, trozos 1s
 *   node scripts/n8n_set_wait_seconds.mjs --produccion # valores normales
 *   node scripts/n8n_set_wait_seconds.mjs --dry-run
 *
 * ⚠️ `--pruebas` NO debe quedarse puesto con clientes reales.
 *
 * `Wait_0s` (90 s por defecto en produccion, configurable por negocio) es el buffer que AGRUPA los mensajes seguidos
 * del usuario: cuando alguien escribe en tres mensajes cortos, el bot espera y
 * responde UNA vez a todo junto en lugar de tres veces. Bajarlo a 1 s hace que
 * conteste casi al instante — util para probar — pero rompe esa agrupacion: cada
 * linea suelta se convierte en una respuesta distinta.
 *
 * Los otros cuatro (`Wait 7/8/9/1`, ~2 s) son las pausas entre las partes en que
 * se trocea una respuesta larga, para que lleguen como mensajes seguidos y no
 * como un ladrillo.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOST = process.env.N8N_HOST || "https://n8n-padre.simpliaconsulting.com";
const KEY = process.env.N8N_API_KEY;
if (!KEY) { console.error("Falta N8N_API_KEY."); process.exit(2); }

const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };

/** Valores por nodo. El buffer y los trozos tienen proposito distinto. */
const PERFILES = {
    pruebas:    { "Wait_0s": 1, "Wait 7": 1, "Wait 8": 1, "Wait 9": 1, "Wait 1": 1 },
    produccion: { "Wait_0s": "={{ Math.max(10, Math.min(180, Number($('Resolve Business').first().json.response_wait_seconds) || 90)) }}", "Wait 7": 2.00, "Wait 8": 2.05, "Wait 9": 2.10, "Wait 1": 2.15 },
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backupDir = path.join(root, "scripts", ".n8n_backups");

const api = async (method, endpoint, body) => {
    const r = await fetch(`${HOST}/api/v1${endpoint}`, {
        method, headers: { "X-N8N-API-KEY": KEY, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) throw new Error(`${method} ${endpoint} -> HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
    return r.json();
};

const perfil = process.argv.includes("--pruebas") ? "pruebas"
    : process.argv.includes("--produccion") ? "produccion" : null;
if (!perfil) { console.error("Indica --pruebas o --produccion (o --dry-run con uno de los dos)."); process.exit(2); }
const aplicar = !process.argv.includes("--dry-run");
const valores = PERFILES[perfil];

mkdirSync(backupDir, { recursive: true });

for (const [label, id] of Object.entries(WORKFLOWS)) {
    const wf = await api("GET", `/workflows/${id}`);
    const cambios = [];

    for (const nodo of wf.nodes) {
        if (nodo.type !== "n8n-nodes-base.wait") continue;
        const objetivo = valores[nodo.name];
        if (objetivo === undefined) { console.log(`${label}: Wait sin perfil definido: "${nodo.name}"`); continue; }
        const antes = nodo.parameters?.amount;
        // Ambos lados sin el «=» inicial: el valor de producción de Wait_0s es una expresión («={{ … }}»)
        // y comparar solo uno lo hacía parecer siempre distinto (2026-10-28: repetía el PUT y salía con error).
        if (String(antes).replace(/^=/, "") === String(objetivo).replace(/^=/, "")) continue;
        nodo.parameters = { ...nodo.parameters, amount: objetivo };
        cambios.push(`${nodo.name}: ${antes} -> ${objetivo}`);
    }

    console.log(`\n${label} (perfil ${perfil}): ${cambios.length ? cambios.join(", ") : "sin cambios"}`);
    if (!cambios.length || !aplicar) { if (!aplicar) console.log("  (dry-run)"); continue; }

    writeFileSync(path.join(backupDir, `${label}_pre_waits_${Date.now()}.json`), JSON.stringify(wf, null, 2), "utf8");
    await api("PUT", `/workflows/${id}`, {
        name: wf.name, nodes: wf.nodes, connections: wf.connections,
        settings: { executionOrder: "v1" },
    });
    const after = await api("GET", `/workflows/${id}`);
    const ok = after.active === true && after.settings?.binaryMode === "separate"
        && after.nodes.filter((n) => n.type === "n8n-nodes-base.wait")
            .every((n) => String(n.parameters?.amount).replace(/^=/, "") === String(valores[n.name]).replace(/^=/, ""));
    console.log(`  ${ok ? "OK  aplicado y verificado" : "MAL verificacion posterior"}`);
    if (!ok) process.exit(1);
}
