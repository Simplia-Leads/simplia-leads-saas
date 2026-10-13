import fs from 'node:fs';
import crypto from 'node:crypto';

for (const kind of process.argv.slice(2).length ? process.argv.slice(2) : ['citas', 'reuniones']) {
  const path = `n8n/workflows/${kind}.json`;
  const workflow = JSON.parse(fs.readFileSync(path, 'utf8'));
  const node = (name) => {
    const value = workflow.nodes.find((candidate) => candidate.name === name);
    if (!value) throw new Error(`${kind}: missing ${name}`);
    return value;
  };
  const replace = (value, before, after, name) => {
    if (!value.includes(before)) throw new Error(`${kind}: ${name} patch anchor missing`);
    return value.replace(before, after);
  };
  const business = node('Resolve Business');
  business.parameters.query = replace(business.parameters.query,
    '  p.id as project_id,',
    "  p.id as project_id,\n  coalesce(sp.emoji_mode, 'moderate') as emoji_mode,", 'Resolve Business select');
  business.parameters.query = replace(business.parameters.query,
    'left join bre.service_hours sh',
    'left join bre.style_preferences sp on sp.project_id = p.id\nleft join bre.service_hours sh', 'Resolve Business join');
  const variables = node('Variables').parameters.assignments.assignments;
  variables.push({ id: crypto.randomUUID(), name: 'emoji_mode', type: 'string',
    value: "={{ $('Resolve Business').first().json.emoji_mode }}" });
  const advance = node('QUALIFICATION_RUNTIME_ADVANCE');
  advance.parameters.jsCode = replace(advance.parameters.jsCode,
    '/(?:quieres|deseas|te gustaria|podemos).{0,100}(?:cotiz|agend|reserv|asesor|avanz)|\\b(?:agendamos|avanzamos|continuamos)\\b/',
    '/(?:quieres|quiere|deseas|desea|te gustaria|le gustaria|podemos).{0,120}(?:revis|cotiz|agend|reserv|asesor|avanz|continu|horari)|\\b(?:agendamos|avanzamos|continuamos)\\b/', 'advance offer');
  const parse = node('BOT_PARSE_RESPONSE');
  const parseStart = parse.parameters.jsCode.indexOf('const offerGate =');
  const parseEnd = parse.parameters.jsCode.indexOf('return [{ json: { output } }];', parseStart);
  if (parseStart < 0 || parseEnd < 0) throw new Error(`${kind}: parse gate missing`);
  parse.parameters.jsCode = parse.parameters.jsCode.slice(0, parseStart)
    + "// The booking nodes enforce authorization. Do not replace a request for a preferred\n"
    + "// date or city: those are lead details, not an offer of available slots.\n"
    + "const output = String(content).trim();\n"
    + parse.parameters.jsCode.slice(parseEnd);
  const request = node('BOT_BUILD_REQUEST');
  request.parameters.jsCode = replace(request.parameters.jsCode,
    'no ofrezcas fechas ni horas disponibles, ni confirmes reservas. Responde la duda y continúa la pregunta o dato pendiente.',
    'no afirmes que un horario está disponible ni confirmes una reserva. Puedes preguntar la fecha u hora preferida y la ciudad/zona horaria como datos de la solicitud. Retoma la pregunta o dato pendiente de forma natural.', 'noSlots');
  const direct = node('QUALIFICATION_DIRECT_REPLY');
  direct.parameters.jsCode = replace(direct.parameters.jsCode,
    "'Para orientarte bien, aclaremos esta pregunta:'",
    "'Para ayudarte mejor, cuéntame un poquito más:'", 'direct clarification');
  const chunker = node('RESPONSE_CHUNKER_FINAL');
  if (kind === 'citas') chunker.parameters.jsCode = replace(chunker.parameters.jsCode,
    'const out = emptyOutput();\n\nfor (let idx = 0; idx < MAX_PARTS; idx++) {\n  out[`part_${idx + 1}`] = sanitize(finalParts[idx] || "");\n}',
    `const out = emptyOutput();
const emojiMode = String($('Variables').first().json.emoji_mode || 'moderate');
const pictographic = /\\p{Extended_Pictographic}/u;
function applyEmojiMode(part) {
  if (!part) return part;
  if (emojiMode === 'none') return part.replace(/[\\p{Extended_Pictographic}\\uFE0F\\u200D]/gu, '').trim();
  if (emojiMode === 'commercial_only') {
    const commercial = /(?:^|\\n)\\s*(?:hola|bienvenid)|(?:promoci[oó]n|descuento|oferta especial)/i.test(String(raw));
    return commercial ? (/\\p{Extended_Pictographic}/u.test(part) ? part : part.trim() + ' ✨') : part.replace(/[\\p{Extended_Pictographic}\\uFE0F\\u200D]/gu, '').trim();
  }
  if (emojiMode === 'moderate' && !pictographic.test(part)) {
    const icon = /\\b(?:ciudad|zona horaria|d[oó]nde)/i.test(part) ? '📍'
      : /\\b(?:fecha|hora|agenda|cita|reuni[oó]n)/i.test(part) ? '📅'
      : /\\b(?:nombre|correo|tel[eé]fono|identificaci[oó]n)/i.test(part) ? '📝' : '💬';
    return part.trim() + ' ' + icon;
  }
  return part;
}
for (let idx = 0; idx < MAX_PARTS; idx++) {
  out[\`part_\${idx + 1}\`] = sanitize(applyEmojiMode(finalParts[idx] || ""));
}`, 'emoji final chunks');
  else {
    const emojiHelper = `const emojiMode = String($('Variables').first().json.emoji_mode || 'moderate');
function applyEmojiMode(part) {
  if (!part) return part;
  if (emojiMode === 'none') return part.replace(/[\\p{Extended_Pictographic}\\uFE0F\\u200D]/gu, '').trim();
  if (emojiMode === 'commercial_only') {
    const commercial = /(?:^|\\n)\\s*(?:hola|bienvenid)|(?:promoci[oó]n|descuento|oferta especial)/i.test(String(raw));
    return commercial ? (/\\p{Extended_Pictographic}/u.test(part) ? part : part.trim() + ' ✨') : part.replace(/[\\p{Extended_Pictographic}\\uFE0F\\u200D]/gu, '').trim();
  }
  if (emojiMode === 'moderate' && !/\\p{Extended_Pictographic}/u.test(part)) {
    const icon = /\\b(?:ciudad|zona horaria|d[oó]nde)/i.test(part) ? '📍'
      : /\\b(?:fecha|hora|agenda|cita|reuni[oó]n)/i.test(part) ? '📅'
      : /\\b(?:nombre|correo|tel[eé]fono|identificaci[oó]n)/i.test(part) ? '📝' : '💬';
    return part.trim() + ' ' + icon;
  }
  return part;
}
`;
    chunker.parameters.jsCode = replace(chunker.parameters.jsCode,
      'return [\n  {\n    json: {\n      part_1: sanitize(finalBlocks[0] || ""),',
      emojiHelper + 'return [\n  {\n    json: {\n      part_1: sanitize(applyEmojiMode(finalBlocks[0] || "")),', 'meeting emoji helper');
    for (let index = 2; index <= 5; index++) {
      chunker.parameters.jsCode = replace(chunker.parameters.jsCode,
        `part_${index}: sanitize(finalBlocks[${index - 1}] || "")`,
        `part_${index}: sanitize(applyEmojiMode(finalBlocks[${index - 1}] || ""))`, 'meeting emoji part');
    }
  }
  fs.writeFileSync(path, JSON.stringify(workflow, null, 2) + '\n');
  console.log(`${kind}: patched`);
}
