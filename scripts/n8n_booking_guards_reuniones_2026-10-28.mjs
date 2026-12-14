// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-28). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Las tres correcciones de citas del 2026-10-28, aplicadas también a REUNIONES.
//
// Visto en una conversación real de reuniones (VISIT360): «el jueves 5 de noviembre no está
// disponible… Le puedo confirmar la reunión para el jueves 29 de octubre» y enseguida la reunión
// quedó registrada el 29/10 sin que el cliente la aceptara. Es el mismo defecto de citas.
//
//   1. Cupo lleno: no se confirma un horario que otras conversaciones ya llenaron.
//   2. Fecha y hora elegidas: la reunión solo se registra en lo que el cliente pidió o aceptó.
//   3. Cancelar eligiendo con «la 1» / «reunión número 1», no solo con «1».
//
// La lógica es la de los scripts de citas (se importa, no se copia); solo cambia dónde lee la
// fecha: la plantilla de reuniones trae DOS líneas, «Reunión agendada: <fecha> a las <hora>, hora de
// <ciudad del cliente>» y «Para el equipo: <fecha> a las <hora>, hora del negocio».
//   - La fecha y hora ELEGIDAS se comparan con la línea del cliente (así las escribe el cliente).
//   - El CUPO se comprueba con la línea del equipo (así se guarda en scheduled_appointments).
//   - «Mañana» se resuelve en la zona horaria del cliente si se conoce, si no en la del negocio.
//   - Reuniones no tiene sede: el cupo es por fecha y hora, igual que su comprobación en SQL.
//
// Uso: node scripts/n8n_booking_guards_reuniones_2026-10-28.mjs [--write-local] [--apply]
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { BLOCK as CITAS_ANCHOR_BLOCK, MARKER as ANCHOR_MARKER } from "./n8n_booking_anchor_guard_2026-10-28.mjs";
import { patchWorkflow as patchCancel, MARKER as CANCEL_MARKER } from "./n8n_cancel_number_lenient_2026-10-28.mjs";
import { BLOCK as CITAS_SLOT_BLOCK, MARKER as SLOT_MARKER } from "./n8n_slot_full_guard_2026-10-28.mjs";

const apply = process.argv.includes("--apply");
const writeLocal = process.argv.includes("--write-local");
const token = process.env.N8N_API_KEY || process.env.N8N_API_TOKEN;
if (apply) assert(token, "N8N_API_KEY or N8N_API_TOKEN is required");

const target = { name: "reuniones", id: "wPpki2jnvFZNInw3" };
const ANCHOR = "// BOOKING_CONFIRMATION_2026_10_15: la LOPD (si no se envió al inicio) va una sola vez antes de la";

const swap = (block, from, to) => {
    assert.equal(block.split(from).length, 2, `fragmento no encontrado exactamente una vez: ${from.slice(0, 60)}`);
    return block.replace(from, () => to);
};

export const SLOT_BLOCK = [
    [String.raw`const slotMatch = String(output).match(/Le esperamos el (\d{4}-\d{2}-\d{2}) a las (\d{2}:\d{2}) en la sede ([^\n]+?)\.?\s*(?:\n|$)/);`,
        String.raw`const slotMatch = String(output).match(/Para el equipo:\s+(\d{4}-\d{2}-\d{2}) a las (\d{2}:\d{2})/);`],
    [String.raw`/ha sido agendad[ao]/i.test(String(output))`, String.raw`/Reuni[oó]n agendada:/i.test(String(output))`],
    [String.raw`      const slotSede = slotFold(slotMatch[3]);
`, ""],
    [String.raw`
          && (() => { const agency = slotFold(row.agency); return Boolean(agency) && (agency === slotSede || slotSede.endsWith(' ' + agency)); })())`, ")"],
].reduce((block, [from, to]) => swap(block, from, to), CITAS_SLOT_BLOCK);

export const ANCHOR_BLOCK = [
    [String.raw`const anchorMatch = String(output).match(/Le esperamos el (\d{4})-(\d{2})-(\d{2}) a las (\d{2}):(\d{2})/);`,
        String.raw`const anchorMatch = String(output).match(/Reuni[oó]n agendada:\s+(\d{4})-(\d{2})-(\d{2}) a las (\d{2}):(\d{2})/);`],
    [String.raw`/ha sido agendad[ao]/i.test(String(output))`, String.raw`/Reuni[oó]n agendada:/i.test(String(output))`],
    ["$('Variables').first().json.business_timezone || 'America/Guayaquil'", "$('Variables').first().json.requester_timezone || $('Variables').first().json.business_timezone || 'America/Guayaquil'"],
    ["'¿Confirma que desea su cita el '", "'¿Confirma que desea su reunión el '"],
].reduce((block, [from, to]) => swap(block, from, to), CITAS_ANCHOR_BLOCK);

const api = async (method, id, payload) => {
    const response = await fetch(`https://n8n-padre.simpliaconsulting.com/api/v1/workflows/${id}`, {
        method,
        headers: { "X-N8N-API-KEY": token, ...(payload ? { "Content-Type": "application/json" } : {}) },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    const body = await response.text();
    if (!response.ok) throw new Error(`${method} ${id}: HTTP ${response.status} ${body.slice(0, 200)}`);
    return JSON.parse(body);
};

export const patchWorkflow = (workflow) => {
    const node = workflow.nodes.find((n) => n.name === "BOT_PARSE_RESPONSE");
    assert(node?.parameters?.jsCode, "BOT_PARSE_RESPONSE missing");
    let code = node.parameters.jsCode;
    if (!code.includes(SLOT_MARKER)) {
        assert.equal(code.split(ANCHOR).length, 2, "ancla no encontrada exactamente una vez");
        code = code.replace(ANCHOR, () => SLOT_BLOCK + ANCHOR);
    }
    if (!code.includes(ANCHOR_MARKER)) {
        assert.equal(code.split(ANCHOR).length, 2, "ancla no encontrada exactamente una vez");
        code = code.replace(ANCHOR, () => ANCHOR_BLOCK + ANCHOR);
    }
    node.parameters.jsCode = code;
    return patchCancel(workflow);
};

if (process.argv[1]?.endsWith("n8n_booking_guards_reuniones_2026-10-28.mjs")) {
    const file = `n8n/workflows/${target.name}.json`;
    if (writeLocal) {
        await writeFile(file, `${JSON.stringify(patchWorkflow(JSON.parse(await readFile(file, "utf8"))), null, 2)}\n`);
        console.log("reuniones: inventario local actualizado");
    }
    if (apply) {
        const remote = await api("GET", target.id);
        assert(remote.active, "reuniones: workflow inactive");
        await mkdir("scripts/.n8n_backups", { recursive: true });
        await writeFile(join("scripts/.n8n_backups", `reuniones_pre_booking_guards_${Date.now()}.json`), JSON.stringify(remote, null, 2));
        patchWorkflow(remote);
        const settings = { ...remote.settings };
        delete settings.binaryMode;
        delete settings.availableInMCP;
        await api("PUT", target.id, { name: remote.name, nodes: remote.nodes, connections: remote.connections, settings });
        const verified = await api("GET", target.id);
        const parse = verified.nodes.find((n) => n.name === "BOT_PARSE_RESPONSE")?.parameters?.jsCode || "";
        const picker = verified.nodes.find((n) => n.name === "Which appointment do you want to delete?")?.parameters?.jsCode || "";
        assert(verified.active && parse.includes(SLOT_MARKER) && parse.includes(ANCHOR_MARKER) && picker.includes(CANCEL_MARKER));
        console.log("reuniones: guardas de cupo, fecha elegida y cancelación por número, desplegadas y activas");
    }
}
