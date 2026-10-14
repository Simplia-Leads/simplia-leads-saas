// 2026-10-13 identity/welcome/labels/gpt-4.1-mini deployment (see fix-identity-welcome-labels-2026-10-13.mjs).
// Narrow n8n deployment: preserve unrelated production nodes and connections.
// Run with N8N_API_KEY via .env.qa; append --apply after the local gates pass.
import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const key = process.env.N8N_API_KEY || process.env.N8N_API_TOKEN;
assert(key, 'N8N_API_KEY is required');
const base = 'https://n8n-padre.simpliaconsulting.com/api/v1/workflows';
const targets = [{ name: 'citas', id: 'AxLLw9gXslVlv4Mn' },
  { name: 'reuniones', id: 'wPpki2jnvFZNInw3' }];
const names = ['QUALIFICATION_RUNTIME_ADVANCE', 'QUALIFICATION_DIRECT_REPLY', 'BOT_BUILD_REQUEST',
  'BOT_PARSE_RESPONSE', 'PIPELINE_STAGE_MATCHER', 'label lead', 'have doubts?', 'RESPONSE_CHUNKER_FINAL', 'Is there a stored poduct?'];
const api = async (method, id, payload) => {
  const response = await fetch(`${base}/${id}`, {
    method, headers: { 'X-N8N-API-KEY': key,
      ...(payload ? { 'content-type': 'application/json' } : {}) },
    ...(payload ? { body: JSON.stringify(payload) } : {}),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${id}: HTTP ${response.status} ${text.slice(0, 120)}`);
  return JSON.parse(text);
};
for (const target of targets) {
  const local = JSON.parse(await readFile(`n8n/workflows/${target.name}.json`, 'utf8'));
  const remote = await api('GET', target.id);
  assert(remote.active, `${target.name}: workflow inactive`);
  const replacement = new Map(names.map((name) => [name, local.nodes.find((node) => node.name === name)]));
  assert([...replacement.values()].every(Boolean));
  assert(names.every((name) => remote.nodes.some((node) => node.name === name)), `${target.name}: remote shape changed`);
  const nodes = remote.nodes.map((node) => replacement.has(node.name)
    ? { ...node, parameters: structuredClone(replacement.get(node.name).parameters) } : node);
  console.log(`${target.name}: ${names.filter((name) =>
    JSON.stringify(remote.nodes.find((node) => node.name === name)?.parameters)
      !== JSON.stringify(replacement.get(name).parameters)).join(', ') || 'already current'}`);
  if (!process.argv.includes('--apply')) continue;
  await mkdir('scripts/.n8n_backups', { recursive: true });
  await writeFile(join('scripts/.n8n_backups', `${target.name}_pre_identity_labels_${Date.now()}.json`),
    JSON.stringify(remote, null, 2));
  const settings = { ...remote.settings };
  delete settings.binaryMode;
  delete settings.availableInMCP;
  await api('PUT', target.id, { name: remote.name, nodes, connections: remote.connections, settings });
  const verified = await api('GET', target.id);
  assert.equal(verified.active, true);
  assert.equal(verified.nodes.length, remote.nodes.length);
  assert.deepEqual(verified.connections, remote.connections);
  for (const name of names) assert.deepEqual(verified.nodes.find((node) => node.name === name)?.parameters,
    replacement.get(name).parameters);
  console.log(`${target.name}: applied and verified`);
}
