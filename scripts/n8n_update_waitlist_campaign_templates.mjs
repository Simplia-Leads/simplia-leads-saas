import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const BASE = 'https://primary-production-407f7.up.railway.app';
const TOKEN = process.env.N8N_API_TOKEN || '';
const ID = 'Bxn74jUny6sLrAa6';
if (!TOKEN) throw new Error('Falta N8N_API_TOKEN');

async function api(route, options = {}) {
  const response = await fetch(`${BASE}/api/v1${route}`, {
    ...options,
    headers: { 'X-N8N-API-KEY': TOKEN, 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const text = await response.text();
  const body = text ? JSON.parse(text) : null;
  if (!response.ok) throw new Error(`${options.method || 'GET'} ${route} -> ${response.status}: ${JSON.stringify(body)}`);
  return body;
}

const workflow = await api(`/workflows/${ID}`);
await mkdir(path.resolve('scripts', '.n8n_backups'), { recursive: true });
const backup = path.resolve('scripts', '.n8n_backups', `waitlist_campaign_templates_${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
await writeFile(backup, JSON.stringify(workflow, null, 2), 'utf8');

const w2 = 'Hola, [Nombre] 👋\n\nTe escribo por si todavía deseas reservar tu cupo para conocer Simplia Waitlist 🗓️\n\nPuedes registrarte directamente aquí: [enlace]\n\nSi prefieres, también puedo ayudarte a hacerlo desde este chat 😊';
const w3 = 'Hola, [Nombre] 👋\n\nEste será nuestro último seguimiento por ahora. Todavía puedes reservar tu cupo para la presentación de Simplia Waitlist del 28 de octubre a las 19:00, hora Ecuador 🗓️\n\nRegístrate aquí: [enlace]\n\nSi quieres que lo gestionemos por este chat, responde: “quiero reservar” ✅';

function setMessage(name, message) {
  const node = workflow.nodes.find((item) => item.name === name);
  if (!node) throw new Error(`No existe el nodo ${name}`);
  const firstName = "(String($json.full_name || 'cliente').trim().split(/\\s+/)[0] || 'cliente')";
  const greeting = name === 'Send W2 in Chatwoot'
    ? `'Hola, ' + ${firstName} + ' 👋\\n\\nTe escribo por si todavía deseas reservar tu cupo para conocer Simplia Waitlist 🗓️\\n\\nPuedes registrarte directamente aquí: ' + $('Reminder Configuration').first().json.event_url + '\\n\\nSi prefieres, también puedo ayudarte a hacerlo desde este chat 😊'`
    : `'Hola, ' + ${firstName} + ' 👋\\n\\nEste será nuestro último seguimiento por ahora. Todavía puedes reservar tu cupo para la presentación de Simplia Waitlist del 28 de octubre a las 19:00, hora Ecuador 🗓️\\n\\nRegístrate aquí: ' + $('Reminder Configuration').first().json.event_url + '\\n\\nSi quieres que lo gestionemos por este chat, responde: “quiero reservar” ✅'`;
  node.parameters.jsonBody = `={{ JSON.stringify({ content: ${greeting}, message_type: 'outgoing', private: false }) }}`;
}

setMessage('Send W2 in Chatwoot', w2);
setMessage('Send W3 in Chatwoot', w3);
const notes = workflow.nodes.find((item) => item.name === 'Activation Notes');
if (notes) {
  notes.parameters.content = notes.parameters.content
    .replace(/W3 Chatwoot:[^\n]*/i, 'W3 Chatwoot: +22.5 horas desde el ultimo mensaje entrante, solo no confirmados.')
    .replace(/W3 WhatsApp:[^\n]*/i, 'W3 WhatsApp: deshabilitado; el seguimiento se envia exclusivamente por Chatwoot.');
}

const payload = {
  name: workflow.name,
  nodes: workflow.nodes,
  connections: workflow.connections,
  settings: workflow.settings || { executionOrder: 'v1' },
};
const updated = await api(`/workflows/${ID}`, { method: 'PUT', body: JSON.stringify(payload) });
console.log(JSON.stringify({ workflow_id: updated.id, active: updated.active, backup, updated_nodes: ['Send W2 in Chatwoot', 'Send W3 in Chatwoot'] }));
