// Pausa Cobros en el chat en el workflow de citas sin afectar los pagos
// de suscripciones. Uso: node --env-file=.env.qa scripts/n8n_pause_chat_cobros.mjs [--apply]
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const token = process.env.N8N_API_TOKEN || process.env.N8N_API_KEY;
const base = (process.env.N8N_BASE_URL || 'https://n8n-padre.simpliaconsulting.com').replace(/\/$/, '');
const id = 'AxLLw9gXslVlv4Mn';
assert(token, 'Falta N8N_API_TOKEN o N8N_API_KEY');

const api = async (method, pathname, body) => {
  const response = await fetch(`${base}/api/v1${pathname}`, {
    method,
    headers: { 'X-N8N-API-KEY': token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const value = await response.text();
  if (!response.ok) throw new Error(`${method} ${pathname}: HTTP ${response.status} ${value.slice(0, 300)}`);
  return JSON.parse(value);
};

const marker = '// CHAT_COBROS_PAUSED_2026_10_12';
const sanitizer = `${marker}
// La versión publicada puede conservar instrucciones de cobro antiguas.
// Se quitan únicamente del prompt que recibe el modelo en este turno.
const withoutChatCobros = (prompt) => {
  if (!prompt.includes('\\n## Cobros\\n')) return prompt;
  const block = /\\n## Cobros\\n[\\s\\S]*?(?=\\n\\n\\d+\\. PLANTILLA_CONFIRMACION\\n)/;
  if (!block.test(prompt)) throw new Error('Bloque Cobros sin final reconocible; no se envía un prompt contradictorio.');
  return prompt
    .replace(block, '')
    .replace(/, y el pago del anticipo esté confirmado \\(ver sección COBROS\\)/gi, '')
    .replace(/^\\d+\\. Si Cobros está activo, verificar que el pago del anticipo esté confirmado \\(sección COBROS\\) antes de continuar\\.\\n/gim, '');
};`;

const patch = (workflow) => {
  const node = (name) => {
    const found = workflow.nodes.find((item) => item.name === name);
    assert(found, `No existe el nodo ${name}`);
    return found;
  };
  const resolver = node('Resolve Business');
  const beforeQuery = 'coalesce(ops.enabled, false) as payment_enabled';
  assert(resolver.parameters.query.includes(beforeQuery) || resolver.parameters.query.includes('false as payment_enabled'), 'Resolve Business cambió');
  resolver.parameters.query = resolver.parameters.query.replace(beforeQuery, 'false as payment_enabled');

  const gate = node('PAYMENT_GATE');
  const condition = gate.parameters.conditions.conditions[0];
  assert(condition.leftValue === "={{ $('Variables').first().json.payment_enabled }}" || condition.leftValue === '={{ false }}', 'PAYMENT_GATE cambió');
  condition.leftValue = '={{ false }}';

  const renderer = node('RENDER_PROMPT_FROM_DB');
  const original = 'let finalPrompt = promptBase;';
  assert(renderer.parameters.jsCode.includes(original) || renderer.parameters.jsCode.includes(marker), 'RENDER_PROMPT_FROM_DB cambió');
  if (!renderer.parameters.jsCode.includes(marker)) {
    renderer.parameters.jsCode = renderer.parameters.jsCode.replace(original, `${sanitizer}\n\nlet finalPrompt = withoutChatCobros(promptBase);`);
  }
  return workflow;
};

const before = await api('GET', `/workflows/${id}`);
const after = patch(structuredClone(before));
assert.equal(after.nodes.length, before.nodes.length);
const changed = JSON.stringify(before.nodes) !== JSON.stringify(after.nodes);
console.log(`citas: ${after.nodes.length} nodos; Cobros en el chat ${changed ? 'se pausará' : 'ya pausado'}`);
if (process.argv.includes('--apply') && changed) {
  const backupDirectory = path.join(import.meta.dirname, '.n8n_backups');
  await mkdir(backupDirectory, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15);
  await writeFile(path.join(backupDirectory, `citas_pre_pause_chat_cobros_${stamp}.json`), JSON.stringify(before, null, 2));
  await api('PUT', `/workflows/${id}`, {
    name: before.name,
    nodes: after.nodes,
    connections: before.connections,
    settings: {
      executionOrder: 'v1',
      ...(before.settings?.timezone ? { timezone: before.settings.timezone } : {}),
      ...(before.settings?.errorWorkflow ? { errorWorkflow: before.settings.errorWorkflow } : {}),
    },
  });
  const verified = await api('GET', `/workflows/${id}`);
  assert.equal(verified.active, before.active);
  assert.equal(verified.nodes.length, before.nodes.length);
  assert.equal(verified.nodes.find((n) => n.name === 'PAYMENT_GATE').parameters.conditions.conditions[0].leftValue, '={{ false }}');
  assert(verified.nodes.find((n) => n.name === 'RENDER_PROMPT_FROM_DB').parameters.jsCode.includes(marker));
  console.log('citas: pausa aplicada y verificada');
}
