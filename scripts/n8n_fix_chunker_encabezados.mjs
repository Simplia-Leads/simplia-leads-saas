/**
 * Que el troceo no corte una información por la mitad.
 *
 *   node scripts/n8n_fix_chunker_encabezados.mjs --dry-run
 *   node scripts/n8n_fix_chunker_encabezados.mjs --apply
 *
 * El tope de §25 corta en la mejor frontera disponible, pero una frontera puede
 * caer JUSTO detrás de una línea que anuncia algo. Caso reproducido: con el tope
 * en 350, un párrafo de 300 seguido de "Estas son nuestras sedes disponibles:"
 * hace que la mejor frontera de línea quede detrás del encabezado — y el cliente
 * recibe un mensaje que termina anunciando unas sedes que llegan en el
 * siguiente. Lo mismo con "Fecha:" separado de su valor.
 *
 * Regla: una cabeza que termina en dos puntos, o en una línea que es sólo el
 * nombre de un dato, no vale como corte. Se prueba la siguiente frontera y, si
 * ninguna sirve, se deja largo — preferible a partir una información.
 *
 * Se aplica a los DOS workflows, como todo lo del troceo desde §25.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOST = process.env.N8N_HOST || "https://primary-production-407f7.up.railway.app";
const KEY = process.env.N8N_API_KEY;
const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backupDir = path.join(root, "scripts", ".n8n_backups");

const api = async (m, e, b) => {
    const r = await fetch(`${HOST}/api/v1${e}`, {
        method: m,
        headers: { "X-N8N-API-KEY": KEY, "Content-Type": "application/json" },
        body: b ? JSON.stringify(b) : undefined,
    });
    if (!r.ok) throw new Error(`${m} ${e} -> ${r.status}: ${(await r.text()).slice(0, 400)}`);
    return r.json();
};

const GUARDA = `
// Una cabeza que termina en dos puntos —o en una linea que es solo un
// encabezado— esta presentando algo que se quedaria en el otro mensaje.
function anunciaLoQueNoLlega(cabeza) {
  const lineas = String(cabeza).split("\\n");
  const ultima = lineas[lineas.length - 1].trim();
  if (/:$/.test(ultima)) return true;
  if (/^[A-ZÁÉÍÓÚÑ][\\wáéíóúñ ]{1,24}$/.test(ultima) && lineas.length > 1) return true;
  return false;
}
`;

const VIEJO = "      if (cabeza && resto) return [cabeza, resto];";
const NUEVO = `      // Un corte que deja la cabeza ANUNCIANDO algo que no llega no vale.
      if (cabeza && resto && !anunciaLoQueNoLlega(cabeza)) return [cabeza, resto];`;

const run = async () => {
    if (!KEY) { console.error("Falta N8N_API_KEY"); process.exit(2); }
    const apply = process.argv.includes("--apply");
    mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);

    for (const [objetivo, id] of Object.entries(WORKFLOWS)) {
        console.log(`\n=== ${objetivo} ===`);
        const wf = await api("GET", `/workflows/${id}`);
        writeFileSync(path.join(backupDir, `${objetivo}_pre_encabezados_${stamp}Z.json`), JSON.stringify(wf, null, 2), "utf8");

        const nodo = wf.nodes.find((n) => /CHUNKER/i.test(n.name));
        let codigo = nodo.parameters.jsCode || "";
        if (codigo.includes("anunciaLoQueNoLlega")) { console.log("  ya aplicado"); continue; }
        if (!codigo.includes(VIEJO)) { console.error(`  ABORTA: no se encontro el retorno del corte en ${objetivo}`); process.exit(1); }
        if (!codigo.includes("cortarEnFrontera")) { console.error(`  ABORTA: falta el tope de §25 en ${objetivo}`); process.exit(1); }

        codigo = codigo.replace(VIEJO, NUEVO).replace("function repartirHastaElTope", `${GUARDA}\nfunction repartirHastaElTope`);
        try { new Function(codigo); } catch (e) { console.error(`  ABORTA: ${objetivo} no compila: ${e.message}`); process.exit(1); }
        nodo.parameters.jsCode = codigo;
        console.log("  · el corte ya no deja encabezados colgados");

        if (!apply) { console.log("  (dry-run)"); continue; }

        await api("PUT", `/workflows/${id}`, { name: wf.name, nodes: wf.nodes, connections: wf.connections, settings: { executionOrder: "v1" } });
        const after = await api("GET", `/workflows/${id}`);
        const c = after.nodes.find((n) => /CHUNKER/i.test(n.name)).parameters.jsCode || "";
        const checks = [
            [after.nodes.length === wf.nodes.length, `nodos ${after.nodes.length}`],
            [after.active === true, "sigue activo"],
            [after.settings?.binaryMode === "separate", "binaryMode preservado"],
            [after.settings?.errorWorkflow === "lwvhKbhFCKEPXJth", "errorWorkflow preservado"],
            [c.includes("anunciaLoQueNoLlega"), "la guarda esta aplicada"],
            [c.includes("repartirHastaElTope"), "el tope de §25 sigue"],
            [c.includes("pegarVinietasHuerfanas"), "el pegado de viñetas sigue"],
        ];
        let ok = true;
        for (const [p, d] of checks) { console.log(`  ${p ? "OK " : "MAL"} ${d}`); if (!p) ok = false; }
        if (!ok) { console.error("  verificacion FALLO. Restaura desde el backup."); process.exit(1); }
    }
    console.log(apply ? "\naplicado y verificado en los dos." : "\n(dry-run)");
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    run().catch((e) => { console.error(e.message); process.exit(1); });
}
