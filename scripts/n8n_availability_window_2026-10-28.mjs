// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-28). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Disponibilidad a 30 días: el cliente puede pedir cualquier fecha libre del próximo mes (2026-10-28).
//
// Visto en el QA por el widget (Coriesgos, hoy 28/10): el asistente solo conocía los SEIS primeros días
// abiertos (hasta el 4/11) y rechazaba cualquier fecha posterior con «esa fecha no está disponible»
// aunque el día estuviera vacío («el jueves 12 de noviembre a las 10:00»). La regla era nuestra:
// el motor devolvía seis días y n8n le ordenaba al modelo «solo puedes ofrecer y aceptar estas horas».
// Cambiar de modelo no lo resuelve; es una regla de código.
//
// Ahora el motor (`qualification-runtime-api`) devuelve además `freeSlots.window` con los próximos 30
// días: `list` (los días completos, para el código) y `text` (una línea por día en rangos de hora de
// inicio, para el modelo). Aquí, en `BOT_BUILD_REQUEST` de citas y reuniones:
//   - la lista corta sigue siendo lo que el asistente OFRECE; lo que ACEPTA es cualquier hora libre de
//     la ventana (línea «DISPONIBILIDAD DE LOS PRÓXIMOS 30 DÍAS»);
//   - el resolutor determinista del día pedido (`slotDayFrom`, que ya fija «EL CLIENTE ELIGIÓ… ESA HORA
//     ESTÁ LIBRE») busca en la ventana, y entiende «12 de noviembre» y «jueves 12» (antes solo `dd/mm`,
//     día de la semana y hoy/mañana; «jueves» a secas sigue eligiendo el próximo jueves);
//   - una fecha más allá de la ventana recibe una frase propia en vez de «ese día no hay horarios».
//
// Uso: node scripts/n8n_availability_window_2026-10-28.mjs [--write-local] [--apply]
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const apply = process.argv.includes("--apply");
const writeLocal = process.argv.includes("--write-local");
const token = process.env.N8N_API_KEY || process.env.N8N_API_TOKEN;
if (apply) assert(token, "N8N_API_KEY or N8N_API_TOKEN is required");

const targets = [
    { name: "citas", id: "AxLLw9gXslVlv4Mn" },
    { name: "reuniones", id: "wPpki2jnvFZNInw3" },
];
export const MARKER = "AVAILABILITY_WINDOW_2026_10_28";

export const REPLACEMENTS = [
    // 1. Qué puede aceptar el modelo: la lista corta se ofrece, la ventana se acepta.
    [`    + 'Solo puedes ofrecer y aceptar estas horas. Si el cliente pide una hora que está en la lista, está libre: nunca digas que está ocupada. '
    + 'Si pide una que no está, dile que no está disponible y ofrece las más cercanas de la lista. '
`,
        `    + 'Estas son las primeras opciones para OFRECER. Si el cliente pide una hora de esta lista, está libre: nunca digas que está ocupada. '
    + 'Si pide otra fecha u hora, mira la DISPONIBILIDAD DE LOS PRÓXIMOS ' + (runtime.freeSlots.window ? Number(runtime.freeSlots.window.days) || 30 : 30) + ' DÍAS (más abajo): '
    + 'si ese día y esa hora caen dentro de un rango, ESTÁ LIBRE y puedes agendarla aunque no esté en esta lista corta; si no caen, dile que no está disponible y ofrece las más cercanas. '
`],
    // 2. La ventana: días completos para el código, texto compacto para el modelo.
    [`// FIRST_DIRECT_2026_10_14: primer mensaje con intención concreta → sin bienvenida.`,
        String.raw`// ${MARKER}: el cliente puede pedir cualquier día libre de los próximos 30, no solo los seis primeros.
const slotWindow = runtime.stage === 'enforce' && runtime.action === 'ready_to_book' && runtime.freeSlots && runtime.freeSlots.window
  && Array.isArray(runtime.freeSlots.window.list) ? runtime.freeSlots.window : null;
const slotWindowDays = slotWindow && slotWindow.list.length ? slotWindow.list : freeSlotDays;
const slotWindowSize = slotWindow ? Number(slotWindow.days) || 30 : 0;
const windowLine = freeSlotDays.length && slotWindow && slotWindow.text
  ? 'DISPONIBILIDAD DE LOS PRÓXIMOS ' + slotWindowSize + ' DÍAS (horas de inicio libres, cada ' + slotWindow.intervalMinutes + ' min, hora del negocio '
    + (runtime.freeSlots.timezone || '') + '). Un día que no aparece está cerrado o sin cupo; más allá de estos ' + slotWindowSize + ' días todavía no se agenda.\n'
    + slotWindow.text
  : '';
// FIRST_DIRECT_2026_10_14: primer mensaje con intención concreta → sin bienvenida.`],
    // 3. La línea llega al modelo justo después de la lista corta.
    [`  freeSlotsLine,
  firstDirectLine,`, `  freeSlotsLine,
  windowLine,
  firstDirectLine,`],
    // 4. El resolutor del día pedido busca en la ventana y entiende «12 de noviembre» y «jueves 12».
    [String.raw`  const dm = t.match(/\b(\d{1,2})[\/\-](\d{1,2})\b/);
  if (dm) {
    const hit = freeSlotDays.find((d) => { const p = String(d.date).split('-').map(Number); return p[2] === Number(dm[1]) && p[1] === Number(dm[2]); });
    if (hit) return hit;
  }
  const weekdays = slotWeekdays(t);
  if (weekdays.length === 1) {
    return freeSlotDays.find((d) => slotFold(d.label).startsWith(weekdays[0])) || { label: weekdays[0], date: null, slots: [] };
  }`,
        String.raw`  const slotPad = (n) => String(n).padStart(2, '0');
  const dayHit = (day, month) => slotWindowDays.find((d) => { const p = String(d.date).split('-').map(Number); return p[2] === day && (!month || p[1] === month); });
  const SLOT_MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const named = t.match(/\b(\d{1,2})\s*(?:de\s+)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\b/);
  if (named) {
    const day = Number(named[1]);
    const month = SLOT_MONTHS.indexOf(named[2] === 'setiembre' ? 'septiembre' : named[2]) + 1;
    const hit = dayHit(day, month);
    if (hit) return hit;
    const today = slotDateIn(0);
    let iso = today.slice(0, 4) + '-' + slotPad(month) + '-' + slotPad(day);
    if (iso < today) iso = (Number(today.slice(0, 4)) + 1) + iso.slice(4);
    return { label: day + ' de ' + named[2], date: iso, slots: [], beyondWindow: slotWindowSize > 0 && iso > slotDateIn(slotWindowSize) };
  }
  const dm = t.match(/\b(\d{1,2})[\/\-](\d{1,2})\b/);
  if (dm) {
    const hit = dayHit(Number(dm[1]), Number(dm[2]));
    if (hit) return hit;
  }
  const numbered = t.match(/\b(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\s+(\d{1,2})\b(?!\s*(?::|h\b))/);
  if (numbered) {
    const hit = dayHit(Number(numbered[2]), 0);
    if (hit && slotFold(hit.label).startsWith(numbered[1])) return hit;
  }
  const weekdays = slotWeekdays(t);
  if (weekdays.length === 1) {
    return slotWindowDays.find((d) => slotFold(d.label).startsWith(weekdays[0])) || { label: weekdays[0], date: null, slots: [] };
  }`],
    [`    return freeSlotDays.find((d) => d.date === date) || { label: relative === 0 ? 'hoy' : 'mañana', date, slots: [] };`,
        `    return slotWindowDays.find((d) => d.date === date) || { label: relative === 0 ? 'hoy' : 'mañana', date, slots: [] };`],
    // 5. Una fecha más allá de la ventana tiene su propia respuesta.
    [`      chosenSlotLine = 'El cliente pidió el ' + label + ', pero ese día no hay horarios libres. Díselo y ofrécele los días que sí tienen horarios libres.';`,
        `      chosenSlotLine = choice.day.beyondWindow
        ? 'El cliente pidió el ' + label + ', que queda más allá de los próximos ' + slotWindowSize + ' días: todavía no se agenda tan adelante. Díselo en una frase y ofrécele los horarios libres más cercanos de la lista.'
        : 'El cliente pidió el ' + label + ', pero ese día no hay horarios libres. Díselo y ofrécele los días que sí tienen horarios libres.';`],
];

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

// Segunda pasada (QA en vivo, C24): con la ventana larga, «a las 10:30» tras «el jueves 12 de noviembre
// no está disponible…» se resolvía al PRIMER jueves de la ventana (29/10) porque el contexto solo se leía
// como «un día de la semana». Si el mensaje anterior del asistente nombra UNA sola fecha concreta, esa es
// la fecha de contexto; con varias (una lista de días) se conserva la regla de un único día de la semana.
export const CONTEXT_MARKER = "AVAILABILITY_CONTEXT_DAY_2026_10_28";
export const CONTEXT_REPLACEMENT = [`  if (!day && time) {
    const contextDays = slotWeekdays(contextText);
    if (contextDays.length === 1) day = slotDayFrom(contextDays[0]);
  }`,
String.raw`  if (!day && time) {
    // ${CONTEXT_MARKER}: una única fecha concreta en el mensaje anterior manda sobre el día de la semana.
    const ctx = slotFold(contextText);
    const monthNumber = (name) => ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
      .indexOf(name === 'setiembre' ? 'septiembre' : name) + 1;
    const contextDates = new Set();
    for (const m of ctx.matchAll(/\b(\d{1,2})\s*(?:de\s+)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\b/g)) contextDates.add(Number(m[1]) + '-' + monthNumber(m[2]));
    for (const m of ctx.matchAll(/\b(\d{1,2})[\/\-](\d{1,2})\b/g)) contextDates.add(Number(m[1]) + '-' + Number(m[2]));
    if (contextDates.size === 1) day = slotDayFrom(contextText);
    if (!day) {
      const contextDays = slotWeekdays(contextText);
      if (contextDays.length === 1) day = slotDayFrom(contextDays[0]);
    }
  }`];

export const patchWorkflow = (workflow) => {
    const node = workflow.nodes.find((n) => n.name === "BOT_BUILD_REQUEST");
    assert(node?.parameters?.jsCode, "BOT_BUILD_REQUEST missing");
    let code = node.parameters.jsCode;
    if (!code.includes(MARKER)) {
        for (const [from, to] of REPLACEMENTS) {
            assert.equal(code.split(from).length, 2, `fragmento no encontrado exactamente una vez: ${from.slice(0, 70)}`);
            code = code.replace(from, () => to);
        }
    }
    if (!code.includes(CONTEXT_MARKER)) {
        const [from, to] = CONTEXT_REPLACEMENT;
        assert.equal(code.split(from).length, 2, `fragmento no encontrado exactamente una vez: ${from.slice(0, 70)}`);
        code = code.replace(from, () => to);
    }
    node.parameters.jsCode = code;
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_availability_window_2026-10-28.mjs")) {
    for (const target of targets) {
        const file = `n8n/workflows/${target.name}.json`;
        if (writeLocal) {
            await writeFile(file, `${JSON.stringify(patchWorkflow(JSON.parse(await readFile(file, "utf8"))), null, 2)}\n`);
            console.log(`${target.name}: inventario local actualizado`);
        }
        if (apply) {
            const remote = await api("GET", target.id);
            assert(remote.active, `${target.name}: workflow inactive`);
            await mkdir("scripts/.n8n_backups", { recursive: true });
            await writeFile(join("scripts/.n8n_backups", `${target.name}_pre_availability_window_${Date.now()}.json`), JSON.stringify(remote, null, 2));
            patchWorkflow(remote);
            const settings = { ...remote.settings };
            delete settings.binaryMode;
            delete settings.availableInMCP;
            await api("PUT", target.id, { name: remote.name, nodes: remote.nodes, connections: remote.connections, settings });
            const verified = await api("GET", target.id);
            assert(verified.active && verified.nodes.find((n) => n.name === "BOT_BUILD_REQUEST")?.parameters?.jsCode?.includes(CONTEXT_MARKER));
            console.log(`${target.name}: disponibilidad a 30 días desplegada y activa`);
        }
    }
}
