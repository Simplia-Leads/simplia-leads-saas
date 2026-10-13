import { readFileSync, writeFileSync } from 'node:fs';

const endpoint = 'https://imfgvtcqisknzuyzhsur.supabase.co/functions/v1/qualification-runtime-api';
const advanceCode = `// In observation mode we record decisions without changing the visitor flow.
const v = $('Variables').first().json;
if (String(v.qualification_stage || 'off') === 'off') {
  return [{ json: { stage: 'off', action: 'disabled', bookingAllowed: null, direct: false } }];
}
let secret = '';
try { secret = String($('Variables').first().json.bot_runtime_secret || '').trim(); } catch (_) {}
if (!secret) throw new Error('Qualification runtime: bot_runtime_secret missing.');
const webhook = $('Webhook').first().json;
const inbound = webhook.body?.conversation?.messages?.[0] || {};
const messageId = String(inbound.id || webhook.body?.id || '').trim();
if (!messageId) throw new Error('Qualification runtime: inbound message id is required.');
const priorAssistant = $('BOT_LOAD_MEMORY').all()
  .map((item) => item.json?.message || {})
  .find((item) => item.type === 'ai');
const priorText = String(priorAssistant?.data?.content || priorAssistant?.content || '')
  .normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().slice(-600);
const advanceOffered = /(?:quieres|deseas|te gustaria|podemos).{0,100}(?:cotiz|agend|reserv|asesor|avanz)|\\b(?:agendamos|avanzamos|continuamos)\\b/.test(priorText);
const raw = await this.helpers.httpRequest({
  method: 'POST', url: '${endpoint}',
  headers: { 'Content-Type': 'application/json', 'x-bot-runtime-secret': secret },
  body: JSON.stringify({ action: 'advance', organizationId: v.organization_id,
    projectId: v.project_id, conversationId: String(v.conversation_id),
    messageId, message: String($('Message & Date').first().json.message || ''), advanceOffered }),
});
const result = typeof raw === 'string' ? JSON.parse(raw) : raw;
if (!result || typeof result !== 'object' || !result.stage) {
  throw new Error('Qualification runtime returned an invalid response.');
}
const directActions = ['ask', 'clarify', 'ask_priority', 'ask_field', 'handoff', 'disqualified', 'handoff_configuration'];
return [{ json: { ...result, direct: result.stage === 'enforce' && directActions.includes(result.action) } }];`;

const replyCode = `const r = $input.first().json;
const q = r.question || {};
if (r.action === 'handoff' || r.action === 'handoff_configuration') {
  const teamId = Number(r.handoffTeamId);
  if (!Number.isSafeInteger(teamId) || teamId <= 0) {
    throw new Error('Qualification handoff needs a configured Chatwoot team.');
  }
  const v = $('Variables').first().json;
  const base = String(v.url_chatwoot || '').replace(/\\/+$/, '');
  const conversationId = String(v.conversation_id || '').trim();
  const token = String(v.chatwoot_api_token || '').trim();
  if (!base || !conversationId || !token) throw new Error('Chatwoot handoff is not configured.');
  const path = base + '/conversations/' + encodeURIComponent(conversationId);
  await this.helpers.httpRequest({ method: 'POST', url: path + '/assignments',
    headers: { api_access_token: token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ team_id: teamId }) });
  await this.helpers.httpRequest({ method: 'POST', url: path + '/toggle_status',
    headers: { api_access_token: token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'open' }) });
}
let output = '';
if (r.action === 'ask_field') {
  output = [r.error || '', r.field?.question || 'Necesito un dato para continuar.'].filter(Boolean).join('\\n\\n');
} else if (r.action === 'ask' || r.action === 'clarify' || r.action === 'ask_priority') {
  // Option keys and numeric replies remain supported internally, but the visitor sees a human-readable list.
  const options = (q.options || []).map((label) => '- ' + label);
  const prefix = r.action === 'ask_priority'
    ? 'Para continuar, ¿cuál de estas opciones atendemos primero?'
    : r.action === 'clarify' ? 'Para orientarte bien, aclaremos esta pregunta:' : '';
  output = [prefix, String(q.text || ''), options.join('\\n')].filter(Boolean).join('\\n\\n');
} else if (r.action === 'disqualified') {
  output = 'Gracias por la información. Por ahora esta solicitud no corresponde a los criterios de atención configurados. Si tienes otra consulta sobre nuestros productos, te ayudo.';
} else {
  output = 'Gracias, ya tengo tu información. Voy a pedir a un asesor del equipo que revise tu caso por este mismo chat. Mientras tanto, si tienes dudas sobre nuestros productos, puedo ayudarte.';
}
if (!output.trim()) throw new Error('Qualification runtime did not provide a question.');
return [{ json: { output, qualification_request_id: r.requestId || null, notifyHuman: r.notifyHuman === true } }];`;

const routeNode = {
  parameters: {
    conditions: { combinator: 'and', conditions: [{
      id: 'qualification-runtime-direct-condition',
      leftValue: '={{ $json.direct }}',
      operator: { operation: 'true', singleValue: true, type: 'boolean' }, rightValue: '',
    }], options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 3 } },
    options: {},
  },
  type: 'n8n-nodes-base.if', typeVersion: 2.2,
  id: 'qualification-runtime-route', name: 'QUALIFICATION_RUNTIME_ROUTE', position: [9250, 3100],
};

for (const flow of ['citas', 'reuniones']) {
  const file = `n8n/workflows/${flow}.json`;
  const workflow = JSON.parse(readFileSync(file, 'utf8'));
  const nodes = workflow.nodes;
  const connections = workflow.connections;
  const installed = nodes.some((node) => node.name === 'QUALIFICATION_RUNTIME_ADVANCE');
  if (installed) {
    nodes.find((node) => node.name === 'QUALIFICATION_RUNTIME_ADVANCE').parameters.jsCode = advanceCode;
    nodes.find((node) => node.name === 'QUALIFICATION_DIRECT_REPLY').parameters.jsCode = replyCode;
    writeFileSync(file, JSON.stringify(workflow, null, 2) + '\n');
    continue;
  }
  const oldGate = nodes.find((node) => node.name === 'QUALIFYING_ENFORCE_GATE');
  const y = oldGate.position[1];
  nodes.push({ parameters: { jsCode: advanceCode }, type: 'n8n-nodes-base.code', typeVersion: 2,
    id: 'qualification-runtime-advance', name: 'QUALIFICATION_RUNTIME_ADVANCE', position: [oldGate.position[0] + 250, y] });
  nodes.push({ ...routeNode, position: [oldGate.position[0] + 500, y] });
  nodes.push({ parameters: { jsCode: replyCode }, type: 'n8n-nodes-base.code', typeVersion: 2,
    id: 'qualification-direct-reply', name: 'QUALIFICATION_DIRECT_REPLY', position: [oldGate.position[0] + 750, y - 150] });
  connections.QUALIFYING_ENFORCE_GATE.main[0] = [{ node: 'QUALIFICATION_RUNTIME_ADVANCE', type: 'main', index: 0 }];
  connections.QUALIFICATION_RUNTIME_ADVANCE = { main: [[{ node: 'QUALIFICATION_RUNTIME_ROUTE', type: 'main', index: 0 }]] };
  connections.QUALIFICATION_RUNTIME_ROUTE = { main: [
    [{ node: 'QUALIFICATION_DIRECT_REPLY', type: 'main', index: 0 }],
    [{ node: 'RAG_GATE', type: 'main', index: 0 }],
  ] };
  connections.QUALIFICATION_DIRECT_REPLY = { main: [[{ node: 'BOT_SAVE_MEMORY', type: 'main', index: 0 }]] };
  const build = nodes.find((node) => node.name === 'BOT_BUILD_REQUEST');
  build.parameters.jsCode = build.parameters.jsCode.replace(
    "qualifyingReinforcement = String(nodeJson('QUALIFYING_ENFORCE_GATE').qualifying_reinforcement || '').trim();",
    "qualifyingReinforcement = nodeJson('QUALIFICATION_RUNTIME_ADVANCE').stage === 'enforce'\n    ? '' : String(nodeJson('QUALIFYING_ENFORCE_GATE').qualifying_reinforcement || '').trim();",
  );
  const marker = "const messages = [{ role: 'system', content: finalSystemContent }];";
  build.parameters.jsCode = build.parameters.jsCode.replace(marker,
    `const runtime = nodeJson('QUALIFICATION_RUNTIME_ADVANCE');\n` +
    `const runtimeReminder = runtime.stage === 'enforce' && runtime.action === 'answer_catalog' && runtime.question\n` +
    `  ? '\\n\\nResponde la consulta factual y luego recuerda que sigue pendiente esta pregunta: ' + runtime.question.text\n` +
    `  : '';\n` +
    `const messages = [{ role: 'system', content: finalSystemContent + runtimeReminder }];`);
  writeFileSync(file, JSON.stringify(workflow, null, 2) + '\n');
}
