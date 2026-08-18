/**
 * La confirmacion de reuniones dejaba de detectarse si el modelo omitia UNA
 * linea decorativa.
 *
 *   node scripts/n8n_fix_deteccion_confirmacion.mjs --dry-run
 *   node scripts/n8n_fix_deteccion_confirmacion.mjs --apply
 *
 * POR QUE
 * `EXTRACT_CONFIRMATION_TEMPLATE` decidia `has_confirmation_block` exigiendo
 * TRES marcas a la vez: el ancla ("su reunion ha sido registrada
 * correctamente"), "google meet" y "invitacion enviada a". El comentario del
 * propio nodo justificaba el AND diciendo que las tres son "texto fijo de la
 * plantilla".
 *
 * En produccion no lo son. Ejecucion 11742 del 2026-08-17, Muebles Valencia: el
 * modelo emitio la confirmacion entera SIN la linea "Plataforma: Google Meet".
 * Resultado: `has_confirmation_block = false`, If6 en falso y el flujo parado
 * ahi mismo — sin evento de Calendar, sin correos, sin fila y **sin error**.
 * El cliente habia leido "Su reunion ha sido registrada correctamente".
 *
 * Es intermitente, que es lo que lo hace peligroso: depende de lo que decida
 * escribir el modelo en ese turno, asi que pasa las pruebas la mayoria de las
 * veces. La bateria lo caza porque afirma contra la FILA, no contra el texto.
 *
 * EL ARREGLO, Y POR QUE ESTE Y NO OTRO
 * Ancla + AL MENOS UNA de las otras dos marcas. No se sube la exigencia al
 * modelo —"acuerdate de poner la linea de la plataforma"— porque esa es
 * exactamente la lecha que ya se aprendio con D7: una instruccion enterrada en
 * el prompt pierde contra lo que el modelo decide escribir. Lo que se arregla
 * es el lado que si controlamos, la deteccion.
 *
 * Tampoco se deja el ancla sola: el ancla es una frase, y una frase puede
 * aparecer al hablar DE la confirmacion sin estar confirmando. Exigir una
 * segunda marca de la plantilla mantiene esa puerta cerrada. Cubierto por
 * `tests/features/deteccionConfirmacionReuniones.test.mjs`.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOST = process.env.N8N_HOST || "https://primary-production-407f7.up.railway.app";
const KEY = process.env.N8N_API_KEY;
const WF_REUNIONES = "wPpki2jnvFZNInw3";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backupDir = path.join(root, "scripts", ".n8n_backups");
const NODO = "EXTRACT_CONFIRMATION_TEMPLATE";

/**
 * El bloque que se instala en el nodo. Es la UNICA copia: el test importa este
 * mismo texto y lo ejecuta, asi que no puede divergir de lo que corre en n8n.
 */
export const DETECCION_JS = `const hasMeetingAnchor =
  normalizedLatestMessage.includes("su reunion ha sido registrada correctamente") ||
  normalizedLatestMessage.includes("reunion ha sido registrada correctamente");

const hasMeetPlatform =
  normalizedLatestMessage.includes("google meet");

const hasInvitationLabel =
  normalizedLatestMessage.includes("invitacion enviada a");

// Ancla + AL MENOS UNA de las otras dos.
//
// Antes se exigian las tres con AND, con el argumento de que son "texto fijo de
// la plantilla". Medido: no lo son. El 2026-08-17 el modelo emitio la
// confirmacion sin "Plataforma: Google Meet" (ejecucion 11742) y la reunion se
// perdio entera en silencio, despues de habersela confirmado al cliente.
//
// Y no se deja el ancla sola a proposito: es una frase, y se puede hablar DE la
// confirmacion sin estar confirmando. La segunda marca es la que cierra esa
// puerta.
const hasConfirmationBlock =
  hasMeetingAnchor && (hasMeetPlatform || hasInvitationLabel);`;

/** Mirror del `normalizeText` del nodo, para poder probar el bloque fuera. */
export const normalizarParaDeteccion = (texto) => String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Compila el bloque fuera de n8n. Ver el test del repo. */
export const compilarDeteccion = () => new Function(
    "normalizedLatestMessage",
    `${DETECCION_JS}\nreturn hasConfirmationBlock;`,
);

const api = async (m, e, b) => {
    const r = await fetch(`${HOST}/api/v1${e}`, {
        method: m,
        headers: { "X-N8N-API-KEY": KEY, "Content-Type": "application/json" },
        body: b ? JSON.stringify(b) : undefined,
    });
    if (!r.ok) throw new Error(`${m} ${e} -> ${r.status}: ${(await r.text()).slice(0, 400)}`);
    return r.json();
};

/** Localiza el bloque viejo por sus extremos, sin depender de los comentarios. */
const reemplazarBloque = (codigo) => {
    const ini = codigo.indexOf("const hasMeetingAnchor");
    if (ini === -1) return null;
    const marca = "const hasConfirmationBlock";
    const iniFinal = codigo.indexOf(marca, ini);
    if (iniFinal === -1) return null;
    const fin = codigo.indexOf(";", iniFinal);
    if (fin === -1) return null;
    return codigo.slice(0, ini) + DETECCION_JS + codigo.slice(fin + 1);
};

const run = async () => {
    if (!KEY) { console.error("Falta N8N_API_KEY"); process.exit(2); }
    const apply = process.argv.includes("--apply");
    mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);

    const wf = await api("GET", `/workflows/${WF_REUNIONES}`);
    writeFileSync(path.join(backupDir, `reuniones_pre_deteccion_${stamp}Z.json`), JSON.stringify(wf, null, 2), "utf8");

    const n = wf.nodes.find((x) => x.name === NODO);
    if (!n) { console.error(`ABORTA: no existe ${NODO}`); process.exit(1); }

    const nuevo = reemplazarBloque(n.parameters.jsCode ?? "");
    if (!nuevo) { console.error("ABORTA: no se encontro el bloque de deteccion; revisar a mano"); process.exit(1); }
    try { new Function(nuevo); } catch (e) { console.error(`ABORTA: el nodo no compila tras el cambio: ${e.message}`); process.exit(1); }
    if (!/hasMeetingAnchor && \(hasMeetPlatform \|\| hasInvitationLabel\)/.test(nuevo)) {
        console.error("ABORTA: el resultado no contiene la condicion nueva"); process.exit(1);
    }

    n.parameters.jsCode = nuevo;
    console.log("  · deteccion: ancla AND (plataforma OR invitacion)");

    if (!apply) { console.log("\n(dry-run)"); return; }

    await api("PUT", `/workflows/${WF_REUNIONES}`, {
        name: wf.name, nodes: wf.nodes, connections: wf.connections,
        settings: { executionOrder: "v1" },
    });
    const after = await api("GET", `/workflows/${WF_REUNIONES}`);
    const c = after.nodes.find((x) => x.name === NODO)?.parameters?.jsCode ?? "";
    const checks = [
        [after.nodes.length === wf.nodes.length, `nodos ${after.nodes.length}`],
        [after.active === true, "sigue activo"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === "lwvhKbhFCKEPXJth", "errorWorkflow preservado"],
        [/hasMeetingAnchor && \(hasMeetPlatform \|\| hasInvitationLabel\)/.test(c), "la condicion nueva esta puesta"],
        // El resto del extractor no puede haberse ido por el camino.
        [/canonicalizeProducto/.test(c), "el producto canonico (§23) sigue intacto"],
    ];
    let ok = true;
    for (const [p, d] of checks) { console.log(`  ${p ? "OK " : "MAL"} ${d}`); if (!p) ok = false; }
    if (!ok) { console.error("verificacion FALLO. Restaura desde el respaldo."); process.exit(1); }
    console.log("\naplicado y verificado.");
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    run().catch((e) => { console.error(e.message); process.exit(1); });
}
