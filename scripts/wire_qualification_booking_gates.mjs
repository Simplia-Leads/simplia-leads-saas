import { readFileSync, writeFileSync } from 'node:fs';

const endpoint = 'https://imfgvtcqisknzuyzhsur.supabase.co/functions/v1/qualification-runtime-api';
const gateCode = `const runtime = $('QUALIFICATION_RUNTIME_ADVANCE').first().json;
if (runtime.stage === 'off') return [{ json: { allowed: true, stage: 'off' } }];
const requestId = runtime.requestId;
if (!requestId) return [{ json: { allowed: runtime.stage === 'observe',
  stage: runtime.stage, reason: 'qualification_not_started', missingFields: [] } }];
let secret = '';
try { secret = String($('Variables').first().json.bot_runtime_secret || '').trim(); } catch (_) {}
if (!secret) throw new Error('Qualification booking gate: bot_runtime_secret missing.');
const v = $('Variables').first().json;
const raw = await this.helpers.httpRequest({ method: 'POST', url: '${endpoint}',
  headers: { 'Content-Type': 'application/json', 'x-bot-runtime-secret': secret },
  body: JSON.stringify({ action: 'authorize_booking', organizationId: v.organization_id,
    projectId: v.project_id, conversationId: String(v.conversation_id), requestId }) });
const result = typeof raw === 'string' ? JSON.parse(raw) : raw;
if (!result || typeof result.allowed !== 'boolean') throw new Error('Qualification booking gate returned an invalid response.');
return [{ json: { ...result, allowed: runtime.stage === 'observe' ? true : result.allowed,
  observedAllowed: result.allowed } }];`;

const confirmCode = `const runtime = $('QUALIFICATION_RUNTIME_ADVANCE').first().json;
if (runtime.stage === 'off' || !runtime.requestId) return [{ json: { confirmed: false, stage: 'off' } }];
let secret = '';
try { secret = String($('Variables').first().json.bot_runtime_secret || '').trim(); } catch (_) {}
if (!secret) throw new Error('Qualification booking confirmation: bot_runtime_secret missing.');
const v = $('Variables').first().json;
const appointment = $input.first().json;
const externalBookingId = String(appointment.id || appointment.meeting_id || '').trim();
if (!externalBookingId) throw new Error('Qualification booking confirmation: appointment id missing.');
const raw = await this.helpers.httpRequest({ method: 'POST', url: '${endpoint}',
  headers: { 'Content-Type': 'application/json', 'x-bot-runtime-secret': secret },
  body: JSON.stringify({ action: 'confirm_booking', organizationId: v.organization_id,
    projectId: v.project_id, conversationId: String(v.conversation_id),
    requestId: runtime.requestId, externalBookingId }) });
const result = typeof raw === 'string' ? JSON.parse(raw) : raw;
if (runtime.stage === 'enforce' && result?.confirmed !== true) {
  throw new Error('Qualification booking could not be confirmed after persistence.');
}
return [{ json: { ...result, externalBookingId } }];`;

const ifNode = (name, x, y) => ({
  parameters: { conditions: { combinator: 'and', conditions: [{
    id: `${name}-condition`, leftValue: '={{ $json.allowed }}',
    operator: { operation: 'true', singleValue: true, type: 'boolean' }, rightValue: '',
  }], options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 3 } }, options: {} },
  type: 'n8n-nodes-base.if', typeVersion: 2.2, id: `${name.toLowerCase()}-id`, name,
  position: [x + 190, y],
});

for (const flow of ['citas', 'reuniones']) {
  const file = `n8n/workflows/${flow}.json`;
  const workflow = JSON.parse(readFileSync(file, 'utf8'));
  const nodes = workflow.nodes;
  const connections = workflow.connections;
  if (nodes.some((node) => node.name === 'QUALIFICATION_CONFIRM_BOOKING')) continue;
  const cloneBlock = structuredClone(nodes.find((node) => node.name === (flow === 'citas'
    ? 'Answer cita duplicada' : 'Answer reunion duplicada')));
  cloneBlock.name = 'QUALIFICATION_BOOKING_BLOCKED';
  cloneBlock.id = 'qualification-booking-blocked';
  cloneBlock.position = [15000, flow === 'citas' ? 4850 : 4750];
  cloneBlock.parameters.jsonBody = `={
  "content": {{ JSON.stringify('Antes de reservar, necesito completar la calificación y los datos pendientes: ' + (($json.missingFields || []).join(', ') || 'continuar con las preguntas pendientes') + '. Puedo ayudarte con eso ahora.') }},
  "message_type": "outgoing", "private": false
}`;
  nodes.push(cloneBlock);

  const addGate = (name, source, branch, destination, x, y) => {
    nodes.push({ parameters: { jsCode: gateCode }, type: 'n8n-nodes-base.code', typeVersion: 2,
      id: name.toLowerCase() + '-id', name, position: [x, y] });
    const route = `${name}_IF`;
    nodes.push(ifNode(route, x, y));
    const edges = connections[source].main[branch];
    const index = edges.findIndex((edge) => edge.node === destination);
    if (index < 0) throw new Error(`${flow}: ${source} does not lead to ${destination}`);
    edges[index] = { node: name, type: 'main', index: 0 };
    connections[name] = { main: [[{ node: route, type: 'main', index: 0 }]] };
    connections[route] = { main: [
      [{ node: destination, type: 'main', index: 0 }],
      [{ node: 'QUALIFICATION_BOOKING_BLOCKED', type: 'main', index: 0 }],
    ] };
  };

  if (flow === 'citas') {
    addGate('QUALIFICATION_PREPAY_GATE', 'TRIAL_PERSIST_GATE', 0, 'PAYMENT_GATE', 13650, 3950);
    addGate('QUALIFICATION_FINAL_BOOKING_GATE', 'PAYMENT_GATE', 1, 'create new appointment', 13900, 4110);
  } else {
    addGate('QUALIFICATION_FINAL_BOOKING_GATE', 'That appointment already exists?', 1,
      'Create an event', 14500, 4200);
    addGate('QUALIFICATION_FINAL_STORAGE_GATE', 'TRIAL_PERSIST_GATE', 0,
      'create new appointment', 14900, 4290);
  }
  nodes.push({ parameters: { jsCode: confirmCode }, type: 'n8n-nodes-base.code', typeVersion: 2,
    id: 'qualification-confirm-booking', name: 'QUALIFICATION_CONFIRM_BOOKING',
    position: [flow === 'citas' ? 14000 : 15200, flow === 'citas' ? 4110 : 4290] });
  connections['create new appointment'].main[0].push({ node: 'QUALIFICATION_CONFIRM_BOOKING', type: 'main', index: 0 });
  writeFileSync(file, JSON.stringify(workflow, null, 2) + '\n');
}
