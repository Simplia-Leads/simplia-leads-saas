// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-27). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Agendar directo cuando ya están los datos, sin inventar horas ocupadas, y el
// aviso LOPDP siempre una vez (2026-10-27).
//
// Visto en vivo (VISIT360 Ecuador, reuniones, motor en enforce):
// - el cliente pidió «el viernes a las 10» y el modelo contestó que no estaba
//   disponible, aunque el sistema la tenía en sus horarios libres;
// - eligió «10:30», el bot pidió «¿confirmo su reunión?», el cliente escribió «se»
//   (por «sí») y el bot volvió a ofrecer horarios desde cero («ya te dije pues»);
// - el aviso LOPDP nunca salió (solo se añadía en la confirmación final).
//
// Ahora:
// - BOT_BUILD_REQUEST resuelve en código el día y la hora que escribe el cliente
//   contra los horarios libres reales. Si está libre, ordena la plantilla de
//   confirmación de inmediato (sin resumen previo ni «¿Confirmo…?»); si no, da las
//   horas libres más cercanas. Un «sí»/«se»/«ya te dije» recupera la última
//   elección del historial.
// - BOT_PARSE_RESPONSE envía PLANTILLA_LOPDP una sola vez: con el motor, en la primera
//   respuesta después de recibir los datos; sin motor, al pedir datos o al confirmar.
//
// Uso: node scripts/n8n_booking_direct_and_lopd_2026-10-27.mjs [--write-local] [--apply]
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const apply = process.argv.includes("--apply");
const writeLocal = process.argv.includes("--write-local");
const token = process.env.N8N_API_KEY || process.env.N8N_API_TOKEN;
if (apply) assert(token, "N8N_API_KEY or N8N_API_TOKEN is required");

const apiBase = "https://n8n-padre.simpliaconsulting.com/api/v1/workflows";
const targets = [
    { name: "citas", id: "AxLLw9gXslVlv4Mn" },
    { name: "reuniones", id: "wPpki2jnvFZNInw3" },
];
const MARKER = "BOOKING_DIRECT_2026_10_27";
const LOPD_MARKER = "LOPD_ALWAYS_2026_10_27";

const api = async (method, id, payload) => {
    const response = await fetch(`${apiBase}/${id}`, {
        method,
        headers: { "X-N8N-API-KEY": token, ...(payload ? { "Content-Type": "application/json" } : {}) },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    const body = await response.text();
    if (!response.ok) throw new Error(`${method} ${id}: HTTP ${response.status} ${body.slice(0, 200)}`);
    return JSON.parse(body);
};

const replaceOnce = (code, from, to, label) => {
    assert.equal(code.split(from).length, 2, `${label}: no se encontró exactamente una vez`);
    return code.replace(from, () => to);
};

// ---------------------------------------------------------------- BOT_BUILD_REQUEST
const OLD_STEPS = "    '3) Cuando el cliente elija un día y una hora libres, responde con un resumen breve (fecha, hora, nombre y correo) y pregunta «¿Confirmo su ' + bookingNoun + '?». No preguntes por la plataforma ni pidas otras confirmaciones.',\n    '4) Cuando el cliente confirme, responde de inmediato con la plantilla de confirmación completa.'].join('\\n')";
const NEW_STEPS = "    '3) Cuando el cliente elija un día y una hora libres y ya tengas sus datos, responde DE INMEDIATO con la plantilla de confirmación completa. No hagas un resumen previo, no preguntes «¿Confirmo…?» ni pidas otras confirmaciones.'].join('\\n')";

const RESOLVER = String.raw`
// ${MARKER}: el día y la hora que elige el cliente se resuelven en código contra los
// horarios libres reales; el modelo ya no decide si una hora está libre ni pide «¿Confirmo…?».
const slotFold = (value) => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const SLOT_WEEKDAYS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const slotNear = (a, b) => {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1 || b.length < 5) return false;
  if (a.length === b.length && a.split('').sort().join('') === b.split('').sort().join('')) return true;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
};
const slotWeekdays = (text) => [...new Set(slotFold(text).split(/[^a-z]+/)
  .map((word) => SLOT_WEEKDAYS.find((day) => slotNear(day, word))).filter(Boolean))];
const slotTz = (runtime.freeSlots && runtime.freeSlots.timezone) || 'America/Guayaquil';
const slotDateIn = (offsetDays) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: slotTz }).format(new Date());
  const base = new Date(today + 'T12:00:00Z');
  base.setUTCDate(base.getUTCDate() + offsetDays);
  return base.toISOString().slice(0, 10);
};
function slotDayFrom(text) {
  const t = slotFold(text);
  const dm = t.match(/\b(\d{1,2})[\/\-](\d{1,2})\b/);
  if (dm) {
    const hit = freeSlotDays.find((d) => { const p = String(d.date).split('-').map(Number); return p[2] === Number(dm[1]) && p[1] === Number(dm[2]); });
    if (hit) return hit;
  }
  const weekdays = slotWeekdays(t);
  if (weekdays.length === 1) {
    return freeSlotDays.find((d) => slotFold(d.label).startsWith(weekdays[0])) || { label: weekdays[0], date: null, slots: [] };
  }
  const relative = /\bpasado manana\b/.test(t) ? 2 : /\bhoy\b/.test(t) ? 0 : /(?:^|[^a-z])manana\b/.test(t) && !/\b(?:la|en la|por la|de la) manana\b/.test(t) ? 1 : -1;
  if (relative >= 0) {
    const date = slotDateIn(relative);
    return freeSlotDays.find((d) => d.date === date) || { label: relative === 0 ? 'hoy' : 'mañana', date, slots: [] };
  }
  return null;
}
function slotTimeFrom(text) {
  const t = slotFold(text).replace(/\b(\d{1,2})\s*h\s*(\d{2})\b/g, '$1:$2');
  let m = t.match(/\b(\d{1,2})[:.](\d{2})\s*(am|pm|a\.\s?m\.?|p\.\s?m\.?|de la tarde|de la noche|de la manana)?/);
  if (!m) m = t.match(/\b(?:a las?|las|tipo|como a las)\s+(\d{1,2})()\s*(am|pm|de la tarde|de la noche|de la manana)?\b/);
  if (!m) m = t.match(/\b(\d{1,2})()\s*(am|pm)\b/);
  if (!m) m = t.match(/^(?:si|ok|vale|dale|mejor|el)?[\s,]*(\d{1,2})()()\s*$/);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = m[2] ? Number(m[2]) : 0;
  if (hour > 23 || minute > 59) return null;
  return { hour, minute, meridiem: m[3] || '' };
}
function slotPick(day, time) {
  const pad = (n) => String(n).padStart(2, '0');
  const pm = /p|tarde|noche/.test(time.meridiem);
  const am = /a|manana/.test(time.meridiem) && !pm;
  const hours = pm ? [time.hour < 12 ? time.hour + 12 : time.hour] : am ? [time.hour === 12 ? 0 : time.hour]
    : time.hour <= 7 ? [time.hour + 12, time.hour] : [time.hour];
  const wanted = hours.map((h) => pad(h) + ':' + pad(time.minute));
  return { asked: wanted[0], free: wanted.find((value) => (day.slots || []).includes(value)) || '' };
}
function slotNearest(day, asked) {
  const toMin = (value) => { const p = value.split(':').map(Number); return p[0] * 60 + p[1]; };
  return (day.slots || []).slice().sort((a, b) => Math.abs(toMin(a) - toMin(asked)) - Math.abs(toMin(b) - toMin(asked))).slice(0, 4).sort();
}
function slotResolve(text, contextText) {
  const time = slotTimeFrom(text);
  let day = slotDayFrom(text);
  if (!day && time) {
    const contextDays = slotWeekdays(contextText);
    if (contextDays.length === 1) day = slotDayFrom(contextDays[0]);
  }
  return time && day ? { day, time } : null;
}
// En reuniones la hora la escribe el cliente en SU zona: solo se resuelve cuando es la misma del negocio.
const SLOT_EC_CITIES = /\b(?:quito|guayaquil|cuenca|ambato|manta|loja|machala|portoviejo|ibarra|riobamba|santo domingo|esmeraldas|latacunga|salinas|duran|milagro|babahoyo|quevedo|tulcan|otavalo|ecuador)\b/;
const slotKnownCity = slotFold(Object.entries(runtime.knownFields || {})
  .filter(([key]) => /ciudad|city|pais|country/i.test(key)).map(([, value]) => value).join(' '));
const slotSameZone = runtime.objective === 'appointments' || !slotKnownCity
  || (slotTz === 'America/Guayaquil' && SLOT_EC_CITIES.test(slotKnownCity));
let chosenSlotLine = '';
if (freeSlotDays.length && slotSameZone) {
  const affirm = /^(?:si+|se|sip|claro|dale|ok|okay|de acuerdo|confirmo|perfecto|correcto|esta bien|listo|asi es|por favor|eso|esa|ese)\b/.test(currentPlain)
    || /\bya (?:te|le) (?:dije|indique|di)\b/.test(currentPlain);
  let choice = slotResolve(currentMessage, lastAssistantText);
  if (!choice && affirm) {
    const recent = [...history].reverse().slice(0, 10);
    for (let index = 0; index < recent.length && !choice; index++) {
      const m = recent[index].message || {};
      const content = String((m.data && m.data.content) || m.content || '');
      if (m.type === 'ai') {
        const summary = slotFold(content).match(/\b(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b[^\n]{0,30}?\ba las (\d{1,2}:\d{2})/);
        if (summary) choice = slotResolve(summary[1] + ' a las ' + summary[2], '');
      } else if (m.type === 'human') {
        const before = recent.slice(index + 1).find((item) => (item.message || {}).type === 'ai');
        const beforeText = before ? String((before.message.data && before.message.data.content) || before.message.content || '') : '';
        choice = slotResolve(content, beforeText);
      }
    }
  }
  if (choice) {
    const label = String(choice.day.label || '');
    const pick = slotPick(choice.day, choice.time);
    const missing = Array.isArray(runtime.missingFields) ? runtime.missingFields : [];
    if (pick.free && !missing.length) {
      chosenSlotLine = 'EL CLIENTE ELIGIÓ el ' + label + ' a las ' + pick.free + ' (hora del negocio) y ESA HORA ESTÁ LIBRE. '
        + 'Sus datos ya están completos. Responde AHORA con la plantilla de confirmación completa para ese día y esa hora'
        + (choice.day.date ? ' (fecha ' + choice.day.date + ')' : '') + '. No hagas un resumen previo, no preguntes «¿Confirmo…?» y no ofrezcas otros horarios.';
    } else if (pick.free) {
      chosenSlotLine = 'El cliente eligió el ' + label + ' a las ' + pick.free + ', que ESTÁ LIBRE. Para confirmarla solo falta: '
        + missing.map((field) => String(field.label || field.key || field)).join(', ') + '. Pide solo eso, en un único mensaje, y no ofrezcas otros horarios.';
    } else if ((choice.day.slots || []).length) {
      chosenSlotLine = 'El cliente pidió el ' + label + ' a las ' + pick.asked + ' y esa hora NO está libre. Díselo en una frase y ofrécele estas horas libres de ese mismo día: '
        + slotNearest(choice.day, pick.asked).join(', ') + '. No digas que otras horas están ocupadas.';
    } else {
      chosenSlotLine = 'El cliente pidió el ' + label + ', pero ese día no hay horarios libres. Díselo y ofrécele los días que sí tienen horarios libres.';
    }
  }
}
const noWaitLine = 'Nunca digas que vas a validar o verificar la disponibilidad ni pidas que espere un momento: decide en esta misma respuesta.';
`;

const patchBuildRequest = (code) => {
    if (code.includes(MARKER)) return code;
    code = replaceOnce(code, OLD_STEPS, NEW_STEPS, "pasos para agendar");
    const confirmedEnd = "  ? 'EL CLIENTE YA CONFIRMÓ el día y la hora del resumen anterior: responde AHORA con la plantilla de confirmación completa con esos datos. No hagas más preguntas.'\n  : '';\n";
    code = replaceOnce(code, confirmedEnd, confirmedEnd + RESOLVER, "confirmedLine");
    code = replaceOnce(code, "  confirmedLine,\n", "  confirmedLine,\n  chosenSlotLine,\n  noWaitLine,\n", "turnContext");
    return code;
};

// ---------------------------------------------------------------- LOPDP
const LOPD_HELPERS = String.raw`
// ${LOPD_MARKER}: PLANTILLA_LOPDP una sola vez, al pedir datos personales o al confirmar.
function lopdTemplateText() {
  let promptText = '';
  try { promptText = String($('RENDER_PROMPT_FROM_DB').first().json.compiled_prompt || ''); } catch (e) { promptText = ''; }
  const match = promptText.match(/Plantilla:\nPLANTILLA_LOPDP\n([\s\S]*?)(?=\n\s*\n)/);
  const raw = (match ? match[1] : '').replace(/\\n/g, '\n').trim();
  return raw || '🔒 Al compartir sus datos, acepta que sean tratados conforme a la ley de protección de datos personales. Puede solicitar su acceso, corrección o eliminación en cualquier momento.';
}
function lopdFoldText(text) {
  return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\[nombre\]/g, ' ').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
function lopdSignature() {
  // Frase contigua DESPUÉS de [nombre]: con el nombre del cliente puesto, lo anterior ya no coincide.
  const afterName = lopdTemplateText().split(/\[nombre\]/i).pop();
  return lopdFoldText(afterName).split(' ').filter(Boolean).slice(0, 6).join(' ');
}
function lopdAlreadySent(extraText) {
  let memoryText = '';
  try {
    memoryText = $('BOT_LOAD_MEMORY').all().map((item) => {
      const m = (item.json && item.json.message) || {};
      return m.type === 'ai' ? String((m.data && m.data.content) || m.content || '') : '';
    }).join(' ');
  } catch (e) { memoryText = ''; }
  const folded = lopdFoldText(memoryText + ' ' + (extraText || ''));
  const signature = lopdSignature();
  return (signature && folded.includes(signature)) || /proteccion de datos/.test(folded);
}
function lopdForName(name) {
  return lopdTemplateText().replace(/\[nombre\]/gi, name || '').replace(/\s+!/g, '!').replace(/[ \t]{2,}/g, ' ').trim();
}
`;

const OLD_CONFIRM_LOPD = "  if (runtime.lopdPending === true && !/proteccion de datos/.test(plainMemory)) {";
const NEW_CONFIRM_LOPD = "  if (false) { // " + LOPD_MARKER + ": la LOPDP la añade el bloque general de arriba.";
const PARSE_LOPD_BLOCK = String.raw`${LOPD_HELPERS}{
  const outputFolded = lopdFoldText(output);
  const asksPersonalData = /\b(?:nombre y apellido|nombre completo|su nombre|correo|numero de contacto|telefono|celular|cedula|identificacion)\b/.test(outputFolded)
    && /\b(?:compart\w*|indique\w*|proporcion\w*|necesito|envie\w*|digame|escrib\w*|confirm\w*)\b/.test(outputFolded);
  const isConfirmation = /(?:ha sido registrad[ao]|ha sido agendad[ao]|qued[oó] (?:agendad|registrad|confirmad))/i.test(output);
  // Con los datos pedidos todos juntos, el nombre llega con el resto y la siguiente respuesta
  // es del modelo: el aviso va ahí, con el nombre (antes solo salía si se llegaba a confirmar).
  const afterData = runtime.stage === 'enforce' && runtime.action === 'ready_to_book' && runtime.lopdPending === true;
  const withoutEngine = runtime.stage !== 'enforce' && (asksPersonalData || isConfirmation);
  const atConfirmation = isConfirmation && runtime.lopdPending !== false;
  if ((afterData || withoutEngine || atConfirmation) && !lopdAlreadySent(output)) {
    const known = runtime.knownFields || {};
    const knownName = String(known.nombre || known.full_name || known.nombre_apellido || '').trim().split(/\s+/)[0] || '';
    const name = afterData && knownName ? knownName.charAt(0).toUpperCase() + knownName.slice(1).toLowerCase() : '';
    output = lopdForName(name) + '\n\n' + output;
  }
}
`;
const PARSE_ANCHOR = "// BOOKING_CONFIRMATION_2026_10_15:";

const patchParseResponse = (code) => {
    if (code.includes(LOPD_MARKER)) return code;
    code = replaceOnce(code, OLD_CONFIRM_LOPD, NEW_CONFIRM_LOPD, "LOPD en confirmación");
    return replaceOnce(code, PARSE_ANCHOR, PARSE_LOPD_BLOCK + PARSE_ANCHOR, "bloque LOPD");
};

const patchWorkflow = (workflow) => {
    const node = (name) => {
        const found = workflow.nodes.find((n) => n.name === name);
        assert(found?.parameters?.jsCode, `${name} missing`);
        return found;
    };
    node("BOT_BUILD_REQUEST").parameters.jsCode = patchBuildRequest(node("BOT_BUILD_REQUEST").parameters.jsCode);
    node("BOT_PARSE_RESPONSE").parameters.jsCode = patchParseResponse(node("BOT_PARSE_RESPONSE").parameters.jsCode);
    return workflow;
};

for (const target of targets) {
    const file = `n8n/workflows/${target.name}.json`;
    if (writeLocal) {
        const local = patchWorkflow(JSON.parse(await readFile(file, "utf8")));
        await writeFile(file, `${JSON.stringify(local, null, 2)}\n`);
        console.log(`${target.name}: inventario local actualizado`);
    }
    if (!apply) continue;
    const remote = await api("GET", target.id);
    assert(remote.active, `${target.name}: workflow inactive`);
    await mkdir("scripts/.n8n_backups", { recursive: true });
    await writeFile(join("scripts/.n8n_backups", `${target.name}_pre_booking_direct_${Date.now()}.json`), JSON.stringify(remote, null, 2));
    patchWorkflow(remote);
    const settings = { ...remote.settings };
    delete settings.binaryMode;
    delete settings.availableInMCP;
    await api("PUT", target.id, { name: remote.name, nodes: remote.nodes, connections: remote.connections, settings });
    const verified = await api("GET", target.id);
    assert(verified.active, `${target.name}: workflow inactive after update`);
    assert(verified.nodes.find((n) => n.name === "BOT_BUILD_REQUEST")?.parameters?.jsCode?.includes(MARKER));
    assert(verified.nodes.find((n) => n.name === "BOT_PARSE_RESPONSE")?.parameters?.jsCode?.includes(LOPD_MARKER));
    console.log(`${target.name}: agendamiento directo y LOPDP desplegados y activos`);
}
