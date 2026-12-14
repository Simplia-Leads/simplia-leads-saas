// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-28). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Una confirmación de cita nunca sale para un horario que ya está completo (2026-10-28).
//
// Visto en vivo (Coriesgos, escenario C06): dos personas piden el mismo horario con cupo 1.
// El modelo le confirmó la cita a la segunda («¡Su cita ha sido agendada con éxito!») y recién
// DESPUÉS «Ese horario acaba de completarse»: no hubo doble reserva (la comprobación posterior
// y el índice único la frenan), pero el cliente leyó dos mensajes contradictorios.
//
// BOT_PARSE_RESPONSE ya recibe las citas agendadas desde hoy («Bring records of all
// appointments…»). Antes de enviar una confirmación, si ese horario + sede ya están llenos por
// OTRAS conversaciones, la respuesta pasa a ser el mismo aviso de «sin cupo» que ya existía, y
// la memoria guarda ese aviso (no hay confirmación que extraer ni segundo mensaje). Cualquier
// fallo de la comprobación deja la respuesta intacta: la red de seguridad posterior sigue ahí.
//
// Solo citas (cupo por sede). Reuniones no se toca.
// Uso: node scripts/n8n_slot_full_guard_2026-10-28.mjs [--write-local] [--apply]
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const apply = process.argv.includes("--apply");
const writeLocal = process.argv.includes("--write-local");
const token = process.env.N8N_API_KEY || process.env.N8N_API_TOKEN;
if (apply) assert(token, "N8N_API_KEY or N8N_API_TOKEN is required");

const target = { name: "citas", id: "AxLLw9gXslVlv4Mn" };
export const MARKER = "SLOT_FULL_GUARD_2026_10_28";
const ANCHOR = "// BOOKING_CONFIRMATION_2026_10_15: la LOPD (si no se envió al inicio) va una sola vez antes de la";
export const BLOCK = String.raw`// ${MARKER}: no se confirma un horario que ya tiene el cupo lleno por otra conversación.
try {
  const slotMatch = String(output).match(/Le esperamos el (\d{4}-\d{2}-\d{2}) a las (\d{2}:\d{2}) en la sede ([^\n]+?)\.?\s*(?:\n|$)/);
  if (slotMatch && /ha sido agendad[ao]/i.test(String(output))) {
    const slotFold = (value) => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
    const rawCapacity = $('Variables').first().json.capacity_per_slot;
    const slotCapacity = rawCapacity === null || rawCapacity === undefined || rawCapacity === '' ? 1 : Number(rawCapacity);
    if (slotCapacity > 0) {
      const slotSede = slotFold(slotMatch[3]);
      const slotConversation = String($('Variables').first().json.conversation_id ?? '');
      const slotTaken = $('Bring records of all appointments already scheduled from the current date onwards').all()
        .map((item) => item.json || {})
        .filter((row) => String(row.status ?? 'scheduled') === 'scheduled'
          && String(row.appointment_date ?? '').slice(0, 10) === slotMatch[1]
          && String(row.appointment_time ?? '').slice(0, 5) === slotMatch[2]
          && String(row.conversation_id ?? '') !== slotConversation
          && (() => { const agency = slotFold(row.agency); return Boolean(agency) && (agency === slotSede || slotSede.endsWith(' ' + agency)); })())
        .length;
      if (slotTaken >= slotCapacity) {
        output = 'Ese horario acaba de completarse y ya no queda cupo disponible.\n\n¿Le gustaría que revisemos otra hora para ese mismo día, u otra fecha?';
      }
    }
  }
} catch (e) { /* ante cualquier duda se deja la respuesta tal cual */ }
`;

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
    const code = node.parameters.jsCode;
    if (code.includes(MARKER)) return workflow;
    assert.equal(code.split(ANCHOR).length, 2, "ancla no encontrada exactamente una vez");
    node.parameters.jsCode = code.replace(ANCHOR, () => BLOCK + ANCHOR);
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_slot_full_guard_2026-10-28.mjs")) {
    const file = `n8n/workflows/${target.name}.json`;
    if (writeLocal) {
        await writeFile(file, `${JSON.stringify(patchWorkflow(JSON.parse(await readFile(file, "utf8"))), null, 2)}\n`);
        console.log("citas: inventario local actualizado");
    }
    if (apply) {
        const remote = await api("GET", target.id);
        assert(remote.active, "citas: workflow inactive");
        await mkdir("scripts/.n8n_backups", { recursive: true });
        await writeFile(join("scripts/.n8n_backups", `citas_pre_slot_full_guard_${Date.now()}.json`), JSON.stringify(remote, null, 2));
        patchWorkflow(remote);
        const settings = { ...remote.settings };
        delete settings.binaryMode;
        delete settings.availableInMCP;
        await api("PUT", target.id, { name: remote.name, nodes: remote.nodes, connections: remote.connections, settings });
        const verified = await api("GET", target.id);
        assert(verified.active && verified.nodes.find((n) => n.name === "BOT_PARSE_RESPONSE")?.parameters?.jsCode?.includes(MARKER));
        console.log("citas: guarda de cupo lleno desplegada y activa");
    }
}
