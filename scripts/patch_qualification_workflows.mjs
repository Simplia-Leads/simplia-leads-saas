// Applies the same qualification contract to appointments and meetings.
import fs from 'node:fs';
import path from 'node:path';

const directReply = `const r = $input.first().json;
const q = r.question || {};
const v = $('Variables').first().json;
let output = '';
if (r.action === 'welcome' || r.action === 'welcome_field') {
  const name = String(v.organization_name || 'nuestro equipo').replace(/\\s+[Tt]est$/, ' Test');
  output = 'Hola, soy el asistente virtual de ' + name + '. Te ayudo a encontrar lo que necesitas.';
  if (r.action === 'welcome_field') output += '\\n\\n' + (r.field?.question || '¿Con qué nombre y apellido te registro?');
  else output += '\\n\\n¿Qué te gustaría conocer?';
} else if (r.action === 'welcome_repeat') {
  output = 'Cuéntame, ¿qué te gustaría saber?';
} else if (r.action === 'offer_handoff') {
  output = 'Claro, puedo ayudarte a aclararlo. Si prefieres que una persona del equipo continúe contigo, ¿quieres que le avise?';
} else if (r.action === 'offer_declined') {
  output = 'De acuerdo, seguimos por aquí.';
  if (r.question?.text) output += '\\n\\n' + r.question.text
    + (r.question.options || []).map((label) => '\\n• ' + label).join('');
} else if (r.action === 'handoff_pending') {
  output = 'Ya avisé al equipo para que revise tu caso. Si tienes alguna pregunta sobre lo que ofrecemos, puedo ayudarte mientras tanto.';
} else if (r.action === 'ask_field') {
  output = [r.error || '', r.field?.question || 'Necesito un dato para continuar.'].filter(Boolean).join('\\n\\n');
} else if (r.action === 'ask' || r.action === 'clarify' || r.action === 'ask_priority') {
  const options = (q.options || []).map((label) => '• ' + label);
  const prefix = r.action === 'ask_priority'
    ? 'Para continuar, ¿cuál de estas opciones atendemos primero?'
    : r.action === 'clarify' ? 'Creo que no te entendí bien. ¿Cuál de estas opciones se acerca más a lo que buscas?' : '';
  output = [prefix, String(q.text || ''), options.join('\\n')].filter(Boolean).join('\\n\\n');
} else if (r.action === 'disqualified') {
  output = 'Gracias por contarme. Por ahora no encontramos una opción que encaje con lo que buscas. Si quieres explorar otra alternativa, te ayudo.';
} else {
  output = 'Gracias por contarme. Avisé al equipo para que una persona revise tu caso y continúe contigo por este chat. Si tienes dudas sobre nuestros productos, puedo ayudarte mientras tanto.';
}
if (!output.trim()) throw new Error('Qualification runtime did not provide a response.');
return [{ json: { output, qualification_request_id: r.requestId || null,
  notifyHuman: r.notifyHuman === true, duplicate: r.duplicate === true } }];`;

const handoffEmail = `const reply = $input.first().json;
if (reply.notifyHuman !== true || !reply.qualification_request_id) return [{ json: reply }];
let secret = '';
try { secret = String($('Variables').first().json.bot_runtime_secret || '').trim(); } catch (_) {}
if (!secret) { console.error('Qualification handoff: runtime secret missing; scheduled retry will deliver'); return [{ json: reply }]; }
try {
  const raw = await this.helpers.httpRequest({ method: 'POST',
    url: 'https://imfgvtcqisknzuyzhsur.supabase.co/functions/v1/qualification-handoff-dispatcher',
    headers: { 'Content-Type': 'application/json', 'x-bot-runtime-secret': secret },
    body: JSON.stringify({ requestId: reply.qualification_request_id }) });
  const result = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (result?.results?.[0]?.status !== 'sent') console.error('Qualification handoff: notification queued for retry');
} catch (error) { console.error('Qualification handoff: notification queued for retry'); }
return [{ json: reply }];`;

const emojiCode = `const emojiMode = String($('Variables').first().json.emoji_mode || 'moderate');
const emojiPattern = /[\\p{Extended_Pictographic}\\uFE0F\\u200D]/gu;
const emojiPool = [
  [/seguro|protecci[oó]n|cobertura/i, ['🛡️','🤝','✨']],
  [/salud|m[eé]dic|cl[ií]nica/i, ['🩺','💙','🏥']],
  [/veh[ií]cul|auto|carro/i, ['🚗','🛡️','✨']],
  [/hogar|casa/i, ['🏠','✨','🤝']],
  [/precio|valor|presupuesto|cotiz/i, ['💡','💰','✨']],
  [/ciudad|zona horaria|d[oó]nde/i, ['📍','🌎','✨']],
  [/fecha|hora|agenda|cita|reuni[oó]n/i, ['📅','🗓️','⏰']],
  [/nombre|correo|tel[eé]fono|identificaci[oó]n/i, ['📝','✉️','🤝']],
  [/asesor|equipo|persona/i, ['🤝','🙋','✨']],
];
let previousEmoji = '';
try {
  const prior = $('BOT_LOAD_MEMORY').all().map((item) => item.json?.message || {})
    .find((item) => item.type === 'ai');
  const previousText = String(prior?.data?.content || prior?.content || '');
  previousEmoji = [...previousText.matchAll(/\\p{Extended_Pictographic}(?:\\uFE0F|\\u200D\\p{Extended_Pictographic})*/gu)]
    .map((match) => match[0]).at(-1) || '';
} catch (_) { /* a missing history does not block an answer */ }
function applyEmojiMode(part, index) {
  if (!part) return part;
  const commercial = /(?:^|\\n)\\s*(?:hola|bienvenid)|promoci[oó]n|descuento|oferta especial/i.test(String(raw));
  if (emojiMode === 'none' || (emojiMode === 'commercial_only' && !commercial))
    return part.replace(emojiPattern, '').replace(/\\s{2,}/g, ' ').trim();
  const existing = part.match(/\\p{Extended_Pictographic}(?:\\uFE0F|\\u200D\\p{Extended_Pictographic})*/u)?.[0] || '';
  if (existing && existing !== previousEmoji) { previousEmoji = existing; return part; }
  const plain = part.replace(emojiPattern, '').replace(/\\s{2,}/g, ' ').trim();
  const pool = emojiPool.find(([pattern]) => pattern.test(plain))?.[1]
    || (commercial ? ['👋','✨','🤝'] : ['✨','💡','🤝']);
  const chosen = pool.find((icon) => icon !== previousEmoji) || pool[0];
  previousEmoji = chosen;
  return index % 2 === 0 ? chosen + ' ' + plain : plain + ' ' + chosen;
}
`;

for (const filename of ['citas.json', 'reuniones.json']) {
  const target = path.join('n8n', 'workflows', filename);
  const workflow = JSON.parse(fs.readFileSync(target, 'utf8'));
  const node = (name) => workflow.nodes.find((item) => item.name === name);
  if (!node('QUALIFICATION_DIRECT_REPLY') || !node('QUALIFICATION_HANDOFF_EMAIL')) throw new Error(`${filename}: missing node`);
  node('QUALIFICATION_DIRECT_REPLY').parameters.jsCode = directReply;
  node('QUALIFICATION_HANDOFF_EMAIL').parameters.jsCode = handoffEmail;
  const runtime = node('QUALIFICATION_RUNTIME_ADVANCE');
  let code = runtime.parameters.jsCode;
  code = code.replace('advanceOffered }),',
    `advanceOffered, handoffOffered: /(?:avis|pas|contact|conect).{0,80}(?:persona|asesor|equipo)/.test(priorText),
    welcomeSent: /(?:hola, soy el asistente virtual)/.test(priorText) }),`);
  code = code.replace(/const directActions = \[[^\]]+\];/,
    "const directActions = ['ask', 'clarify', 'ask_priority', 'ask_field', 'handoff', 'disqualified', 'handoff_configuration', 'offer_handoff', 'offer_declined', 'welcome', 'welcome_field', 'welcome_repeat', 'handoff_pending'];");
  if (!code.includes("if (result.duplicate === true && result.stage === 'enforce') return [];")) {
    code = code.replace('const directActions =',
      "if (result.duplicate === true && result.stage === 'enforce') return [];\nconst directActions =");
  }
  code = code.replace(/result\.stage === 'enforce' && !result\.duplicate && directActions\.includes\(result\.action\)/,
    "result.stage === 'enforce' && directActions.includes(result.action)");
  runtime.parameters.jsCode = code;
  const requestBuilder = node('BOT_BUILD_REQUEST');
  code = requestBuilder.parameters.jsCode;
  code = code.replace("runtime.action === 'answer_catalog' && !runtime.requestId",
    "runtime.action === 'answer_catalog' && !runtime.question && !runtime.field");
  code = code.replace("const noSlots = offerGate.stage === 'enforce' && offerGate.allowed !== true",
    "const noSlots = runtime.status === 'handoff' ? '\\n\\nLa solicitud se derivó al equipo. Responde solo dudas informativas; no reinicies filtros ni ofrezcas agenda.'\n  : offerGate.stage === 'enforce' && offerGate.allowed !== true");
  requestBuilder.parameters.jsCode = code;
  const chunker = node('RESPONSE_CHUNKER_FINAL');
  code = chunker.parameters.jsCode;
  const start = code.indexOf("const emojiMode = String($('Variables')");
  const finish = code.indexOf('return [', start);
  if (start < 0 || finish < 0) throw new Error(`${filename}: emoji section missing`);
  if (filename === 'citas.json') {
    const end = code.indexOf('for (let idx', start);
    code = code.slice(0, start) + emojiCode + code.slice(end)
      .replace('applyEmojiMode(finalParts[idx] || "")', 'applyEmojiMode(finalParts[idx] || "", idx)');
  } else {
    code = code.slice(0, start) + emojiCode + code.slice(finish)
      .replaceAll('applyEmojiMode(finalBlocks[0] || "")', 'applyEmojiMode(finalBlocks[0] || "", 0)')
      .replaceAll('applyEmojiMode(finalBlocks[1] || "")', 'applyEmojiMode(finalBlocks[1] || "", 1)')
      .replaceAll('applyEmojiMode(finalBlocks[2] || "")', 'applyEmojiMode(finalBlocks[2] || "", 2)')
      .replaceAll('applyEmojiMode(finalBlocks[3] || "")', 'applyEmojiMode(finalBlocks[3] || "", 3)')
      .replaceAll('applyEmojiMode(finalBlocks[4] || "")', 'applyEmojiMode(finalBlocks[4] || "", 4)');
  }
  chunker.parameters.jsCode = code;
  fs.writeFileSync(target, JSON.stringify(workflow, null, 2) + '\n');
}
