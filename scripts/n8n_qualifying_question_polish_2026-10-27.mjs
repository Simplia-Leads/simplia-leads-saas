// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-27). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Preguntas filtro bien presentadas y saludos que no rompen el flujo (2026-10-27).
//
// Visto en vivo (VISIT360 Ecuador, reuniones, recién publicado con el motor en
// enforce):
// 1. «/start» de Telegram contaba como «intención» → sin bienvenida.
// 2. La pregunta salía tal como el negocio la escribió: «A donde quieres viajar»,
//    sin ¿?, y opciones en minúscula («sierra», «amazonia»).
// 3. Un «hola» a mitad de la pregunta se trataba como respuesta inválida
//    («Disculpe, no logré identificar su respuesta»).
//
// Solo cambia cómo se MUESTRA la pregunta; la configuración y el emparejamiento
// de respuestas (qualification-runtime-api) quedan iguales.
//
// Uso: node scripts/n8n_qualifying_question_polish_2026-10-27.mjs [--write-local] [--apply]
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
const MARKER = "QUESTION_POLISH_2026_10_27";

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

// Mismo formato en los dos nodos que muestran la pregunta.
const POLISH_HELPERS = String.raw`
// ${MARKER}: la pregunta se muestra con ¿…? y las opciones con mayúscula inicial,
// aunque el negocio las haya escrito sin signos. La configuración no cambia.
function polishQuestion(text) {
  let t = String(text || '').trim();
  if (!t) return '';
  t = t.charAt(0).toUpperCase() + t.slice(1);
  if (!/[?.:!]\s*$/.test(t)) t = t + '?';
  if (/\?\s*$/.test(t) && t.indexOf('¿') === -1) t = '¿' + t;
  return t;
}
function polishOption(label) {
  const t = String(label || '').trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
`;

const patchDirectReply = (code) => {
    if (code.includes(MARKER)) return code;
    code = replaceOnce(code, "const q = r.question || {};\n", String.raw`const q = r.question || {};
${POLISH_HELPERS}const qText = polishQuestion(q.text);
const qOptions = (q.options || []).map(polishOption);
// Un saludo a mitad de una pregunta no es una respuesta inválida.
let incomingFolded = '';
try {
  incomingFolded = String($('Message & Date').first().json.message || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
} catch (e) { incomingFolded = ''; }
const incomingIsGreeting = /^(?:h?o+l+a+s?|buen[oa]s?(?: (?:dias|tardes|noches))?|buen dia|saludos|hey|que tal)[\s!.,¡]*$/.test(incomingFolded)
  || /^\/start\b/.test(incomingFolded);
`, "direct helpers");
    code = replaceOnce(code,
        "  if (r.question?.text) output += '\\n\\n' + r.question.text\n    + (r.question.options || []).map((label) => '\\n• ' + label).join('');",
        "  if (r.question?.text) output += '\\n\\n' + qText\n    + qOptions.map((label) => '\\n• ' + label).join('');",
        "offer_declined");
    code = replaceOnce(code,
        "    String(q.text || ''), (q.options || []).map((label) => '• ' + label).join('\\n')].filter(Boolean).join('\\n\\n');",
        "    qText, qOptions.map((label) => '• ' + label).join('\\n')].filter(Boolean).join('\\n\\n');",
        "explain_question");
    code = replaceOnce(code,
        "  const options = (q.options || []).map((label) => '• ' + label);",
        "  const options = qOptions.map((label) => '• ' + label);",
        "ask options");
    code = replaceOnce(code,
        "    : r.action === 'clarify' ? 'Disculpe, no logré identificar su respuesta.",
        "    : r.action === 'clarify' && incomingIsGreeting ? '¡Hola! 😊 Con gusto seguimos.'\n    : r.action === 'clarify' ? 'Disculpe, no logré identificar su respuesta.",
        "clarify greeting");
    code = replaceOnce(code,
        "prefix, String(q.text || ''), options.join('\\n')]",
        "prefix, qText, options.join('\\n')]",
        "ask text");
    return code;
};

const patchParseResponse = (code) => {
    if (code.includes(MARKER)) return code;
    return replaceOnce(code,
        "  output += '\\n\\nPara continuar: ' + runtime.question.text\n    + (runtime.question.options || []).map(function (label) { return '\\n• ' + label; }).join('');",
        String.raw`  {${POLISH_HELPERS}
    output += '\n\nPara continuar: ' + polishQuestion(runtime.question.text)
      + (runtime.question.options || []).map(function (label) { return '\n• ' + polishOption(label); }).join('');
  }`,
        "Para continuar");
};

const patchAdvance = (code) => {
    if (code.includes(MARKER)) return code;
    return replaceOnce(code, "function classifyFirstMessage(message) {\n",
        String.raw`function classifyFirstMessage(message) {
  // ${MARKER}: Telegram abre todo chat nuevo con «/start», una apertura sin tema.
  if (/^\/start\b/i.test(String(message || '').trim())) return 'greeting';
`, "classifyFirstMessage");
};

const patchWorkflow = (workflow) => {
    const node = (name) => {
        const found = workflow.nodes.find((n) => n.name === name);
        assert(found?.parameters?.jsCode, `${name} missing`);
        return found;
    };
    node("QUALIFICATION_DIRECT_REPLY").parameters.jsCode = patchDirectReply(node("QUALIFICATION_DIRECT_REPLY").parameters.jsCode);
    node("BOT_PARSE_RESPONSE").parameters.jsCode = patchParseResponse(node("BOT_PARSE_RESPONSE").parameters.jsCode);
    node("QUALIFICATION_RUNTIME_ADVANCE").parameters.jsCode = patchAdvance(node("QUALIFICATION_RUNTIME_ADVANCE").parameters.jsCode);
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
    await writeFile(join("scripts/.n8n_backups", `${target.name}_pre_question_polish_${Date.now()}.json`), JSON.stringify(remote, null, 2));
    patchWorkflow(remote);
    const settings = { ...remote.settings };
    delete settings.binaryMode;
    delete settings.availableInMCP;
    await api("PUT", target.id, { name: remote.name, nodes: remote.nodes, connections: remote.connections, settings });
    const verified = await api("GET", target.id);
    assert(verified.active, `${target.name}: workflow inactive after update`);
    for (const name of ["QUALIFICATION_DIRECT_REPLY", "BOT_PARSE_RESPONSE", "QUALIFICATION_RUNTIME_ADVANCE"]) {
        assert(verified.nodes.find((n) => n.name === name)?.parameters?.jsCode?.includes(MARKER), `${target.name}/${name} sin marcador`);
    }
    console.log(`${target.name}: preguntas pulidas y saludos a mitad de pregunta, desplegado y activo`);
}
