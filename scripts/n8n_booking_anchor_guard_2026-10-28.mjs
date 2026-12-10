// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-28). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Una cita solo se confirma en la fecha y hora que el cliente eligió (2026-10-28).
//
// Visto en vivo (Coriesgos C02/C06 y Test 100 T01): el cliente pide el 4 de noviembre a las 15:00,
// no hay cupo, el asistente ofrece alternativas y, ante «sí, revisa los horarios» o «la alternativa
// más cercana», el modelo CONFIRMA otra fecha (28/10 15:00, el primer hueco de la lista) que el
// cliente nunca aceptó. En Coriesgos la persona terminó con dos citas.
//
// La plantilla de confirmación sale del modelo y es lo único que crea la reserva, así que la
// comprobación va aquí, justo antes de enviarla (BOT_PARSE_RESPONSE de citas): la fecha y la hora
// de la confirmación tienen que salir de lo que dijo el cliente (su mensaje actual o, si ahí no hay
// fecha/hora, el más reciente que la trae, hasta 8 mensajes atrás) o de una propuesta concreta del
// asistente a la que el cliente responde «sí». Si no coincide, NO se agenda: se pregunta
// «¿Confirma que desea su cita el … a las …?». El «sí» siguiente sí pasa, porque la propia pregunta
// queda en la memoria como propuesta. Cualquier fallo de la comprobación deja la respuesta intacta.
//
// Solo citas. Reuniones no se toca.
// Uso: node scripts/n8n_booking_anchor_guard_2026-10-28.mjs [--write-local] [--apply]
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const apply = process.argv.includes("--apply");
const writeLocal = process.argv.includes("--write-local");
const token = process.env.N8N_API_KEY || process.env.N8N_API_TOKEN;
if (apply) assert(token, "N8N_API_KEY or N8N_API_TOKEN is required");

const target = { name: "citas", id: "AxLLw9gXslVlv4Mn" };
export const MARKER = "BOOKING_ANCHOR_GUARD_2026_10_28";
const ANCHOR = "// BOOKING_CONFIRMATION_2026_10_15: la LOPD (si no se envió al inicio) va una sola vez antes de la";
export const BLOCK = String.raw`// ${MARKER}: la confirmación solo vale para la fecha y hora que el cliente eligió.
try {
  const anchorMatch = String(output).match(/Le esperamos el (\d{4})-(\d{2})-(\d{2}) a las (\d{2}):(\d{2})/);
  if (anchorMatch && /ha sido agendad[ao]/i.test(String(output))) {
    const aFold = (value) => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
    const aYear = Number(anchorMatch[1]), aMonth = Number(anchorMatch[2]), aDay = Number(anchorMatch[3]);
    const aHour = Number(anchorMatch[4]), aMinute = Number(anchorMatch[5]);
    const aWeekdays = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
    const aWeekdaysShown = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
    const aMonths = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    const aMonthRe = '(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)';
    const aTargetWeekday = new Date(Date.UTC(aYear, aMonth - 1, aDay, 12)).getUTCDay();

    let aCurrent = '';
    try { aCurrent = String($('Message & Date').first().json.message || ''); } catch (e) { aCurrent = ''; }
    let aMemory = [];
    try {
      aMemory = $('BOT_LOAD_MEMORY').all().map((item) => {
        const m = (item.json && item.json.message) || {};
        return { type: String(m.type || ''), text: String((m.data && m.data.content) || m.content || '') };
      });
    } catch (e) { aMemory = []; }
    // La memoria viene del más nuevo al más viejo; el mensaje actual todavía no está en ella.
    const aHumans = [aFold(aCurrent)].concat(aMemory.filter((m) => m.type === 'human').slice(0, 8).map((m) => aFold(m.text))).filter(Boolean);
    const aLastAi = aFold((aMemory.find((m) => m.type === 'ai') || {}).text || '');

    const aDateMentions = (text) => {
      // «no el 28 de octubre» no es lo que pide.
      const cleaned = text.replace(new RegExp('\\bno\\s+(?:(?:es|para|quiero|el|la|del|dia)\\s+){0,3}(?:(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo)\\s+)?\\d{1,2}(?:\\s*de\\s+' + aMonthRe + '|[/-]\\d{1,2})?', 'g'), ' ');
      const found = [];
      for (const m of cleaned.matchAll(new RegExp('(\\d{1,2})\\s*(?:de\\s+)?' + aMonthRe, 'g'))) {
        found.push({ day: Number(m[1]), month: aMonths.indexOf(m[2] === 'setiembre' ? 'septiembre' : m[2]) + 1 });
      }
      for (const m of cleaned.matchAll(/(?:^|[^\d:])(\d{1,2})[\/-](\d{1,2})(?:[\/-]\d{2,4})?(?!\d)/g)) found.push({ day: Number(m[1]), month: Number(m[2]) });
      for (const m of cleaned.matchAll(/(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo)\s+(\d{1,2})(?![\d:]|\s*h\b|\s*de la)/g)) found.push({ day: Number(m[1]), month: null });
      if (found.length) return { kind: 'explicit', dates: found };
      const weekdays = aWeekdays.filter((w) => new RegExp('\\b' + w + '\\b').test(cleaned)).map((w) => aWeekdays.indexOf(w));
      if (weekdays.length) return { kind: 'weekday', weekdays };
      let offset = null;
      const relative = cleaned.replace(/(?:de|por|en) la manana/g, ' ');
      if (/\bpasado manana\b/.test(relative)) offset = 2;
      else if (/\bmanana\b/.test(relative)) offset = 1;
      else if (/\bhoy\b/.test(relative)) offset = 0;
      return offset === null ? null : { kind: 'relative', offset };
    };
    const aTimezone = (() => { try { return String($('Variables').first().json.business_timezone || 'America/Guayaquil'); } catch (e) { return 'America/Guayaquil'; } })();
    const aToday = new Intl.DateTimeFormat('en-CA', { timeZone: aTimezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const aDateMatches = (mention) => {
      if (mention.kind === 'explicit') return mention.dates.some((d) => d.day === aDay && (d.month === null || d.month === aMonth));
      if (mention.kind === 'weekday') return mention.weekdays.includes(aTargetWeekday);
      const [ty, tm, td] = aToday.split('-').map(Number);
      return Date.UTC(ty, tm - 1, td) + mention.offset * 86400000 === Date.UTC(aYear, aMonth - 1, aDay);
    };

    const aTimeMentions = (text) => {
      const hits = [];
      const period = (rest) => /^\s*(?:pm|p\.m\.|de la tarde|de la noche)/.test(rest) ? 'pm' : /^\s*(?:am|a\.m\.|de la manana)/.test(rest) ? 'am' : null;
      for (const m of text.matchAll(/(?:^|[^\d])(\d{1,2})[:.h](\d{2})(?!\d)/g)) hits.push({ h: Number(m[1]), m: Number(m[2]), p: period(text.slice(m.index + m[0].length)) });
      for (const m of text.matchAll(/(?:^|[^\d:.])(\d{1,2})\s*(?:h|hs|hrs|horas)\b/g)) hits.push({ h: Number(m[1]), m: 0, p: period(text.slice(m.index + m[0].length)) });
      for (const m of text.matchAll(/(?:a las|las|a la|sobre las|desde las)\s*(\d{1,2})(?![\d:.])(?:\s*y\s*(media|cuarto))?/g)) {
        hits.push({ h: Number(m[1]), m: m[2] === 'media' ? 30 : m[2] === 'cuarto' ? 15 : 0, p: period(text.slice(m.index + m[0].length)) });
      }
      for (const m of text.matchAll(/(?:^|[^\d:.])(\d{1,2})\s*(am|pm|a\.m\.|p\.m\.)/g)) hits.push({ h: Number(m[1]), m: 0, p: /^p/.test(m[2]) ? 'pm' : 'am' });
      const bare = text.match(/^\s*(\d{1,2})\s*$/);
      if (bare) hits.push({ h: Number(bare[1]), m: 0, p: null });
      if (/\bmediodia\b/.test(text)) hits.push({ h: 12, m: 0, p: null });
      return hits;
    };
    const aTimeMatches = (hits) => hits.some((t) => {
      if (t.m !== aMinute) return false;
      if (t.h === aHour) return true;
      if (t.h > 12) return false;
      if (t.p === 'pm') return (t.h % 12) + 12 === aHour;
      if (t.p === 'am') return t.h % 12 === aHour;
      return t.h % 12 === aHour % 12;
    });

    // Fecha: la del mensaje más reciente que menciona alguna; si el cliente no dijo ninguna,
    // la que el asistente tenía delante (por ejemplo, una lista de un solo día).
    let dateAnchored = null;
    for (const text of aHumans) { const mention = aDateMentions(text); if (mention) { dateAnchored = aDateMatches(mention); break; } }
    if (dateAnchored === null) { const mention = aDateMentions(aLastAi); dateAnchored = mention ? aDateMatches(mention) : false; }
    let timeAnchored = null;
    for (const text of aHumans) { const hits = aTimeMentions(text); if (hits.length) { timeAnchored = aTimeMatches(hits); break; } }
    // Un «sí» a una propuesta concreta del asistente (una sola fecha y hasta tres horas, con pregunta).
    const aProposalTimes = new Set(aLastAi.match(/\b\d{1,2}:\d{2}\b/g) || []);
    if (timeAnchored === null) {
      // Sin hora del cliente, solo vale la hora de una propuesta; elegir de una lista es del cliente.
      const hhmm = String(aHour).padStart(2, '0') + ':' + String(aMinute).padStart(2, '0');
      timeAnchored = aProposalTimes.size <= 3 && aLastAi.includes(hhmm);
    }
    const aProposalDate = aDateMentions(aLastAi);
    const aAffirmation = /^(?:(?:si|sii|sip|ok|okay|vale|dale|claro|correcto|confirmo|exacto|perfecto|de acuerdo|esta bien|listo|adelante)\b)/.test(aHumans[0] || '') && (aHumans[0] || '').split(' ').length <= 10;
    const proposalAccepted = aAffirmation && aLastAi.includes('?') && aProposalTimes.size > 0 && aProposalTimes.size <= 3
      && aProposalTimes.has(String(aHour).padStart(2, '0') + ':' + String(aMinute).padStart(2, '0'))
      && Boolean(aProposalDate) && aDateMatches(aProposalDate);
    // Sin contexto legible (ni mensajes ni memoria) no hay con qué comprobar: se deja pasar.
    if ((aHumans.length || aLastAi) && !proposalAccepted && !(dateAnchored && timeAnchored)) {
      output = '¿Confirma que desea su cita el ' + aWeekdaysShown[aTargetWeekday] + ' ' + String(aDay).padStart(2, '0') + '/' + String(aMonth).padStart(2, '0') + '/' + aYear
        + ' a las ' + String(aHour).padStart(2, '0') + ':' + String(aMinute).padStart(2, '0') + '?\n\nSi prefiere otra fecha u hora, dígamelo y lo reviso.';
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
    assert(code.includes("SLOT_FULL_GUARD_2026_10_28"), "primero hay que aplicar la guarda de cupo lleno");
    assert.equal(code.split(ANCHOR).length, 2, "ancla no encontrada exactamente una vez");
    node.parameters.jsCode = code.replace(ANCHOR, () => BLOCK + ANCHOR);
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_booking_anchor_guard_2026-10-28.mjs")) {
    const file = `n8n/workflows/${target.name}.json`;
    if (writeLocal) {
        await writeFile(file, `${JSON.stringify(patchWorkflow(JSON.parse(await readFile(file, "utf8"))), null, 2)}\n`);
        console.log("citas: inventario local actualizado");
    }
    if (apply) {
        const remote = await api("GET", target.id);
        assert(remote.active, "citas: workflow inactive");
        await mkdir("scripts/.n8n_backups", { recursive: true });
        await writeFile(join("scripts/.n8n_backups", `citas_pre_booking_anchor_guard_${Date.now()}.json`), JSON.stringify(remote, null, 2));
        patchWorkflow(remote);
        const settings = { ...remote.settings };
        delete settings.binaryMode;
        delete settings.availableInMCP;
        await api("PUT", target.id, { name: remote.name, nodes: remote.nodes, connections: remote.connections, settings });
        const verified = await api("GET", target.id);
        assert(verified.active && verified.nodes.find((n) => n.name === "BOT_PARSE_RESPONSE")?.parameters?.jsCode?.includes(MARKER));
        console.log("citas: guarda de fecha y hora elegidas desplegada y activa");
    }
}
