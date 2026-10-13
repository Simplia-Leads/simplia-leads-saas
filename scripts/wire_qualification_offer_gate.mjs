import { readFileSync, writeFileSync } from 'node:fs';

const endpoint = 'https://imfgvtcqisknzuyzhsur.supabase.co/functions/v1/qualification-runtime-api';
const gateCode = `const runtime = $('QUALIFICATION_RUNTIME_ADVANCE').first().json;
if (runtime.stage === 'off') return [{ json: { stage: 'off', allowed: true } }];
if (!runtime.requestId) return [{ json: { stage: runtime.stage,
  allowed: runtime.stage === 'observe', reason: 'qualification_not_started' } }];
let secret = '';
try { secret = String($('Variables').first().json.bot_runtime_secret || '').trim(); } catch (_) {}
if (!secret) throw new Error('Qualification offer gate: bot_runtime_secret missing.');
const v = $('Variables').first().json;
const raw = await this.helpers.httpRequest({ method: 'POST', url: '${endpoint}',
  headers: { 'Content-Type': 'application/json', 'x-bot-runtime-secret': secret },
  body: JSON.stringify({ action: 'authorize_booking', organizationId: v.organization_id,
    projectId: v.project_id, conversationId: String(v.conversation_id), requestId: runtime.requestId }) });
const result = typeof raw === 'string' ? JSON.parse(raw) : raw;
if (!result || typeof result.allowed !== 'boolean') throw new Error('Qualification offer gate returned an invalid response.');
return [{ json: { ...result, allowed: runtime.stage === 'observe' ? true : result.allowed,
  observedAllowed: result.allowed } }];`;

for (const flow of ['citas', 'reuniones']) {
  const file = `n8n/workflows/${flow}.json`;
  const workflow = JSON.parse(readFileSync(file, 'utf8'));
  const nodes = workflow.nodes;
  const connections = workflow.connections;
  if (nodes.some((node) => node.name === 'QUALIFICATION_OFFER_GATE')) continue;
  const build = nodes.find((node) => node.name === 'BOT_BUILD_REQUEST');
  const parse = nodes.find((node) => node.name === 'BOT_PARSE_RESPONSE');
  nodes.push({ parameters: { jsCode: gateCode }, type: 'n8n-nodes-base.code', typeVersion: 2,
    id: 'qualification-offer-gate', name: 'QUALIFICATION_OFFER_GATE',
    position: [build.position[0] - 190, build.position[1] - 150] });
  for (const connection of Object.values(connections)) {
    for (const branch of connection.main || []) {
      for (const edge of branch) if (edge.node === 'BOT_BUILD_REQUEST') edge.node = 'QUALIFICATION_OFFER_GATE';
    }
  }
  connections.QUALIFICATION_OFFER_GATE = { main: [[{ node: 'BOT_BUILD_REQUEST', type: 'main', index: 0 }]] };
  build.parameters.jsCode = build.parameters.jsCode.replace(
    "const messages = [{ role: 'system', content: finalSystemContent + runtimeReminder }];",
    `const offerGate = nodeJson('QUALIFICATION_OFFER_GATE');\n` +
    `const noSlots = offerGate.stage === 'enforce' && offerGate.allowed !== true\n` +
    `  ? '\\n\\nAún no está autorizada la agenda: no ofrezcas fechas ni horas disponibles, ni confirmes reservas. Responde la duda y continúa la pregunta o dato pendiente.' : '';\n` +
    `const directFactInstruction = runtime.stage === 'enforce' && runtime.action === 'answer_catalog' && !runtime.requestId\n` +
    `  ? '\\n\\nEn esta respuesta contesta solo la duda factual. No inicies preguntas filtro ni solicites datos personales.' : '';\n` +
    `const fieldReminder = runtime.stage === 'enforce' && runtime.action === 'answer_catalog' && runtime.field\n` +
    `  ? '\\n\\nDespués de responder la duda, retoma únicamente este dato pendiente: ' + runtime.field.question : '';\n` +
    `const messages = [{ role: 'system', content: finalSystemContent + runtimeReminder + noSlots + directFactInstruction + fieldReminder }];`,
  );
  parse.parameters.jsCode = parse.parameters.jsCode.replace(
    'return [{ json: { output: String(content).trim() } }];',
    `const offerGate = $('QUALIFICATION_OFFER_GATE').first().json;\n` +
    `const runtime = $('QUALIFICATION_RUNTIME_ADVANCE').first().json;\n` +
    `let output = String(content).trim();\n` +
    `if (offerGate.stage === 'enforce' && offerGate.allowed !== true\n` +
    `    && /(?:disponib|reserv|agend|cita|reuni[oó]n)/i.test(output)\n` +
    `    && /(?:\\b\\d{1,2}:\\d{2}\\b|\\b(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\\b|\\b(?:hoy|ma[nñ]ana)\\b)/i.test(output)) {\n` +
    `  output = runtime.field?.question || runtime.question?.text ||\n` +
    `    'Antes de ofrecer horarios, necesito completar las preguntas y datos pendientes.';\n` +
    `}\n` +
    `return [{ json: { output } }];`,
  );
  writeFileSync(file, JSON.stringify(workflow, null, 2) + '\n');
}
