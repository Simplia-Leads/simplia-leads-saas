// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-27). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Tres ajustes vistos en vivo el 2026-10-27 (VISIT360 Ecuador y Test 100):
//
// 1. Sin correo ni calendario (modo no_email/demo) la confirmación de reunión salía con
//    «Para el equipo», «Inicio/Fin del evento» en formato técnico y «Descripcion». El
//    troceador solo reconocía la confirmación si traía Google Meet e invitación, que en
//    ese modo se quitan, así que se enviaba entera. Ahora se arma un mensaje corto:
//    «¡Listo, Luis! Ya tenemos sus datos y su reunión quedó registrada para el viernes
//    30/10/2026 a las 10:30 (hora de Quito, Ecuador).» + «Un asesor le compartirá el enlace».
// 2. «para el ienres a las 10» no se reconocía como viernes (faltaban dos letras), así que
//    el modelo volvió a decidir solo y dijo que no había cupo. El día de la semana tolera
//    ahora dos errores si comparte casi todas sus letras («tienes» sigue sin ser viernes).
// 3. Cuando el runtime deshace una derivación porque el cliente pidió agendar
//    (reason booking_requested), la respuesta es «Con gusto le ayudo a agendar.».
//
// Uso: node scripts/n8n_friendly_confirmation_2026-10-27.mjs [--write-local] [--apply]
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
const MARKER = "FRIENDLY_FLOW_2026_10_27";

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

const OLD_NEAR = "const slotNear = (a, b) => {\n  if (a === b) return true;\n  if (Math.abs(a.length - b.length) > 1 || b.length < 5) return false;\n  if (a.length === b.length && a.split('').sort().join('') === b.split('').sort().join('')) return true;\n  let i = 0, j = 0, edits = 0;\n  while (i < a.length && j < b.length) {\n    if (a[i] === b[j]) { i++; j++; continue; }\n    if (++edits > 1) return false;\n    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }\n  }\n  return edits + (a.length - i) + (b.length - j) <= 1;\n};\n";
const NEW_NEAR = String.raw`// ${MARKER}: distancia de Damerau (cambio, inserción, borrado y letras invertidas).
// Dos errores solo si la palabra comparte casi todas las letras del día («ienres» sí,
// «tienes» no), para no convertir palabras comunes en días de la semana.
const slotNear = (a, b) => {
  if (a === b) return true;
  if (b.length < 4 || Math.abs(a.length - b.length) > 2) return false;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i].concat(new Array(b.length).fill(0)));
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  const distance = d[a.length][b.length];
  if (distance <= 1) return b.length >= 5;
  if (distance > 2 || b.length < 5) return false;
  const pool = a.split('');
  let common = 0;
  for (const ch of b) { const at = pool.indexOf(ch); if (at >= 0) { pool.splice(at, 1); common++; } }
  return common >= a.length - 1;
};
`;

const CHUNKER_ANCHOR = "if (isConfirmationMeeting(text)) {";
const CHUNKER_BLOCK = String.raw`// ${MARKER}: sin correo ni calendario no hay enlace ni invitación; la confirmación
// se reduce a lo que le sirve al cliente (la memoria guarda la plantilla completa).
function isNoLinkMeetingConfirmation(textValue) {
  const n = normalizeForMatch(textValue);
  return n.includes("su reunion ha sido registrada correctamente") && !n.includes("invitacion enviada");
}
if (isNoLinkMeetingConfirmation(text)) {
  const WEEKDAY_NAMES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const nameMatch = text.match(/Listo,?\s*([^.\n]+)\./);
  const firstName = nameMatch ? nameMatch[1].trim().split(/\s+/)[0] : '';
  const headerAt = lines.findIndex((line) => normalizeForMatch(line).includes("reunion agendada"));
  const dateLine = headerAt >= 0 ? String(lines[headerAt + 1] || '') : '';
  const dm = dateLine.match(/(\d{4})-(\d{2})-(\d{2})\s+a las\s+(\d{1,2}:\d{2})(.*)$/);
  let when = '';
  if (dm) {
    const weekday = WEEKDAY_NAMES[new Date(Date.UTC(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), 12)).getUTCDay()];
    const zone = dm[5].replace(/^[,\s]+/, '').trim();
    when = 'el ' + weekday + ' ' + dm[3] + '/' + dm[2] + '/' + dm[1] + ' a las ' + dm[4] + (zone ? ' (' + zone + ')' : '');
  } else if (dateLine && !/^[•\-]/.test(dateLine.trim())) {
    when = dateLine.trim();
  }
  const before = [];
  for (const line of lines) {
    if (normalizeForMatch(line).includes("su reunion ha sido registrada")) break;
    before.push(line);
  }
  const friendly = before.concat([
    '✅ ¡Listo' + (firstName ? ', ' + firstName : '') + '! Ya tenemos sus datos y su reunión quedó registrada' + (when ? ' para ' + when : '') + '.',
    '💻 Un asesor le compartirá el enlace de la reunión antes de la hora.',
  ]);
  return [{ json: { part_1: sanitize(cleanBlock(friendly.join('\n\n'))), part_2: "", part_3: "", part_4: "", part_5: "" } }];
}

`;

const OLD_DECLINED = "  output = 'De acuerdo, seguimos por aquí.';";
const NEW_DECLINED = "  // " + MARKER + ": pedir agendar deshizo la derivación.\n  output = r.reason === 'booking_requested' ? 'Con gusto le ayudo a agendar.' : 'De acuerdo, seguimos por aquí.';";

const patchWorkflow = (workflow, name) => {
    const node = (nodeName) => {
        const found = workflow.nodes.find((n) => n.name === nodeName);
        assert(found?.parameters?.jsCode, `${nodeName} missing`);
        return found;
    };
    const build = node("BOT_BUILD_REQUEST");
    if (!build.parameters.jsCode.includes(MARKER)) build.parameters.jsCode = replaceOnce(build.parameters.jsCode, OLD_NEAR, NEW_NEAR, "slotNear");
    const direct = node("QUALIFICATION_DIRECT_REPLY");
    if (!direct.parameters.jsCode.includes(MARKER)) direct.parameters.jsCode = replaceOnce(direct.parameters.jsCode, OLD_DECLINED, NEW_DECLINED, "offer_declined");
    if (name === "reuniones") {
        const chunker = node("RESPONSE_CHUNKER_FINAL");
        if (!chunker.parameters.jsCode.includes(MARKER)) chunker.parameters.jsCode = replaceOnce(chunker.parameters.jsCode, CHUNKER_ANCHOR, CHUNKER_BLOCK + CHUNKER_ANCHOR, "chunker");
    }
    return workflow;
};

for (const target of targets) {
    const file = `n8n/workflows/${target.name}.json`;
    if (writeLocal) {
        const local = patchWorkflow(JSON.parse(await readFile(file, "utf8")), target.name);
        await writeFile(file, `${JSON.stringify(local, null, 2)}\n`);
        console.log(`${target.name}: inventario local actualizado`);
    }
    if (!apply) continue;
    const remote = await api("GET", target.id);
    assert(remote.active, `${target.name}: workflow inactive`);
    await mkdir("scripts/.n8n_backups", { recursive: true });
    await writeFile(join("scripts/.n8n_backups", `${target.name}_pre_friendly_flow_${Date.now()}.json`), JSON.stringify(remote, null, 2));
    patchWorkflow(remote, target.name);
    const settings = { ...remote.settings };
    delete settings.binaryMode;
    delete settings.availableInMCP;
    await api("PUT", target.id, { name: remote.name, nodes: remote.nodes, connections: remote.connections, settings });
    const verified = await api("GET", target.id);
    assert(verified.active, `${target.name}: workflow inactive after update`);
    assert(verified.nodes.find((n) => n.name === "BOT_BUILD_REQUEST")?.parameters?.jsCode?.includes(MARKER));
    console.log(`${target.name}: ajustes desplegados y activos`);
}
