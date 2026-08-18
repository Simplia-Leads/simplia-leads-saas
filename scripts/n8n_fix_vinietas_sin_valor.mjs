/**
 * Una viñeta sin valor nunca llega al cliente.
 *
 *   node scripts/n8n_fix_vinietas_sin_valor.mjs --dry-run
 *   node scripts/n8n_fix_vinietas_sin_valor.mjs --apply
 *
 * POR QUE
 * El prompt ya lo prohibe, con estas palabras: "nunca escribas '• Campo:'
 * seguido de nada, de un espacio vacio o de un placeholder sin resolver". Y aun
 * asi el modelo lo hace. Medido el 2026-08-18 en la bateria
 * (`reuniones/camino-feliz-con-arbol`): Ciudaris emitio "• Número celular:" en
 * la confirmacion, en un negocio donde el telefono es campo activo y el cliente
 * nunca lo dio.
 *
 * Ahi NO se vio, porque el camino de la confirmacion de reuniones ya limpia las
 * lineas internas antes de entregar. Pero esa limpieza es de ESE camino: en
 * cualquier otra plantilla la viñeta vacia habria llegado tal cual al cliente.
 *
 * Es la leccion de esta ronda aplicada tal cual: **no basta con pedirle al
 * modelo que no lo haga, hay que quitarselo**. Endurecer una regla que ya
 * existe y que ya es explicita no habria cambiado nada.
 *
 * DONDE
 * Justo donde el troceador parte el texto en lineas, antes de construir los
 * bloques, para que valga en TODAS las plantillas y en los dos objetivos. Los
 * dos troceadores siguen siendo implementaciones distintas bajo el mismo nombre
 * de nodo, asi que el unico punto comun fiable es `const lines = text...` — y
 * el filtro va autosuficiente a proposito: `hasUsefulValueAfterColon` solo
 * existe en reuniones.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOST = process.env.N8N_HOST || "https://primary-production-407f7.up.railway.app";
const KEY = process.env.N8N_API_KEY;
const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backupDir = path.join(root, "scripts", ".n8n_backups");

/**
 * El filtro que se instala. Copia unica: el test del repo importa este mismo
 * texto y lo ejecuta, asi que no puede divergir de lo que corre en n8n.
 */
export const FILTRO_JS = `
// Una viñeta cuyo valor quedo vacio no se entrega. El prompt ya lo prohibe y el
// modelo lo incumple igual (medido 2026-08-18: "• Número celular:").
// Autosuficiente a proposito: no usa hasUsefulValueAfterColon, que solo existe
// en el troceador de reuniones.
function esVinietaSinValor(linea) {
  const l = String(linea == null ? "" : linea).trim();
  // Sin barras invertidas a proposito: este texto viaja por la API de n8n y por
  // heredocs, y un patron con \s se degrada a "s" sin que nada avise — paso al
  // escribirlo la primera vez, y el filtro dejaba de reconocer las viñetas.
  if (!(l.indexOf("• ") === 0 || l.indexOf("- ") === 0)) return false;
  const dosPuntos = l.indexOf(":");
  // Sin dos puntos NO es un campo, es un elemento de lista ("• Nombre y
  // Apellido", "• Hela Spa Polanco"): quitarlo dejaria al cliente sin saber
  // que le estan pidiendo.
  if (dosPuntos === -1) return false;
  const valor = l.slice(dosPuntos + 1).trim().toLowerCase();
  if (valor === "") return true;
  return ["n/a", "na", "null", "undefined", "no registrado", "no aplica", "sin dato", "sin datos", "-", "--"]
    .indexOf(valor) !== -1;
}
`;

/** Compila el filtro fuera de n8n para poder probarlo. Ver el test del repo. */
export const compilarFiltro = () => new Function(`${FILTRO_JS}\nreturn esVinietaSinValor;`)();

const api = async (m, e, b) => {
    const r = await fetch(`${HOST}/api/v1${e}`, {
        method: m,
        headers: { "X-N8N-API-KEY": KEY, "Content-Type": "application/json" },
        body: b ? JSON.stringify(b) : undefined,
    });
    if (!r.ok) throw new Error(`${m} ${e} -> ${r.status}: ${(await r.text()).slice(0, 400)}`);
    return r.json();
};

const ANCLA = /const lines = text[\s\S]{0,200}?;/;

const parchear = (codigo) => {
    if (/esVinietaSinValor/.test(codigo)) return { codigo, yaEstaba: true };
    const m = codigo.match(ANCLA);
    if (!m) return null;
    // El filtro se encadena al final de la cadena que ya construye `lines`, que
    // es `const` y no se puede reasignar.
    const conFiltro = `${m[0].slice(0, -1)}\n  .filter(l => !esVinietaSinValor(l));`;
    return { codigo: codigo.replace(m[0], `${FILTRO_JS}\n${conFiltro}`), yaEstaba: false };
};

const run = async () => {
    if (!KEY) { console.error("Falta N8N_API_KEY"); process.exit(2); }
    const apply = process.argv.includes("--apply");
    mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);

    for (const [objetivo, id] of Object.entries(WORKFLOWS)) {
        console.log(`\n=== ${objetivo} ===`);
        const wf = await api("GET", `/workflows/${id}`);
        writeFileSync(path.join(backupDir, `${objetivo}_pre_vinietas_${stamp}Z.json`), JSON.stringify(wf, null, 2), "utf8");

        const nodo = wf.nodes.find((n) => /CHUNKER/i.test(n.name));
        if (!nodo) { console.error("  ABORTA: no hay nodo CHUNKER"); process.exit(1); }

        const res = parchear(nodo.parameters.jsCode ?? "");
        if (!res) { console.error("  ABORTA: no se encontro 'const lines = text...'; revisar a mano"); process.exit(1); }
        if (res.yaEstaba) { console.log("  ya estaba aplicado"); continue; }

        try { new Function(res.codigo); } catch (e) { console.error(`  ABORTA: no compila: ${e.message}`); process.exit(1); }
        nodo.parameters.jsCode = res.codigo;
        console.log("  · filtro de viñetas sin valor encadenado a `lines`");

        if (!apply) { console.log("  (dry-run)"); continue; }

        await api("PUT", `/workflows/${id}`, {
            name: wf.name, nodes: wf.nodes, connections: wf.connections,
            settings: { executionOrder: "v1" },
        });
        const after = await api("GET", `/workflows/${id}`);
        const c = after.nodes.find((n) => /CHUNKER/i.test(n.name))?.parameters?.jsCode ?? "";
        const checks = [
            [after.nodes.length === wf.nodes.length, `nodos ${after.nodes.length}`],
            [after.active === true, "sigue activo"],
            [after.settings?.binaryMode === "separate", "binaryMode preservado"],
            [after.settings?.errorWorkflow === "lwvhKbhFCKEPXJth", "errorWorkflow preservado"],
            [/function esVinietaSinValor/.test(c), "el filtro esta puesto"],
            [/\.filter\(l => !esVinietaSinValor\(l\)\)/.test(c), "y esta encadenado a lines"],
            // Los dos arreglos anteriores del troceador no pueden haberse ido.
            [/pegarVinietasHuerfanas/.test(c), "§29 (viñeta pegada) intacto"],
            [/repartirHastaElTope/.test(c), "§25 (tope de longitud) intacto"],
        ];
        let ok = true;
        for (const [p, d] of checks) { console.log(`  ${p ? "OK " : "MAL"} ${d}`); if (!p) ok = false; }
        if (!ok) { console.error("  verificacion FALLO. Restaura desde el respaldo."); process.exit(1); }
    }
    console.log(apply ? "\naplicado y verificado." : "\n(dry-run)");
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    run().catch((e) => { console.error(e.message); process.exit(1); });
}
