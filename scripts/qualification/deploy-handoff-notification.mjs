// Narrow deployment of the qualification handoff email path in citas/reuniones.
// Usage: node --env-file=.env.qa scripts/qualification/deploy-handoff-notification.mjs [--apply]
import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const token = process.env.N8N_API_KEY || process.env.N8N_API_TOKEN;
assert(token, 'N8N_API_KEY or N8N_API_TOKEN is required');
const base = 'https://n8n-padre.simpliaconsulting.com/api/v1';
const targets = [{ name: 'citas', id: 'AxLLw9gXslVlv4Mn' }, { name: 'reuniones', id: 'wPpki2jnvFZNInw3' }];
const api = async (method, id, body) => {
  const response = await fetch(`${base}/workflows/${id}`, {
    method, headers: { 'X-N8N-API-KEY': token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const value = await response.text();
  if (!response.ok) throw new Error(`${method} workflow ${id}: HTTP ${response.status} ${value.slice(0, 180)}`);
  return JSON.parse(value);
};
for (const target of targets) {
  const local = JSON.parse(await readFile(`n8n/workflows/${target.name}.json`, 'utf8'));
  const remote = await api('GET', target.id);
  const names = ['Resolve Business', 'Variables', 'QUALIFICATION_DIRECT_REPLY', 'QUALIFICATION_HANDOFF_EMAIL'];
  const localNodes = Object.fromEntries(names.map((name) => [name, local.nodes.find((node) => node.name === name)]));
  assert(names.every((name) => localNodes[name]), `${target.name}: local nodes missing`);
  assert(remote.active && remote.nodes.find((node) => node.name === 'QUALIFICATION_DIRECT_REPLY'), `${target.name}: inactive or no qualification route`);
  assert.equal(remote.connections.QUALIFICATION_DIRECT_REPLY?.main?.[0]?.[0]?.node, 'BOT_SAVE_MEMORY', `${target.name}: unexpected direct reply route`);
  const nextNodes = remote.nodes.map((node) => names.includes(node.name)
    ? { ...node, parameters: structuredClone(localNodes[node.name].parameters) } : node);
  if (!remote.nodes.some((node) => node.name === 'QUALIFICATION_HANDOFF_EMAIL')) nextNodes.push(localNodes.QUALIFICATION_HANDOFF_EMAIL);
  const nextConnections = structuredClone(remote.connections);
  nextConnections.QUALIFICATION_DIRECT_REPLY = local.connections.QUALIFICATION_DIRECT_REPLY;
  nextConnections.QUALIFICATION_HANDOFF_EMAIL = local.connections.QUALIFICATION_HANDOFF_EMAIL;
  console.log(`${target.name}: handoff mail ${remote.nodes.some((node) => node.name === 'QUALIFICATION_HANDOFF_EMAIL') ? 'update' : 'add'}; nodes ${remote.nodes.length} -> ${nextNodes.length}`);
  if (!process.argv.includes('--apply')) continue;
  const backupDir = join('scripts', '.n8n_backups');
  await mkdir(backupDir, { recursive: true });
  await writeFile(join(backupDir, `${target.name}_pre_handoff_${Date.now()}.json`), JSON.stringify(remote, null, 2));
  const settings = { ...remote.settings };
  delete settings.binaryMode;
  delete settings.availableInMCP;
  await api('PUT', target.id, { name: remote.name, nodes: nextNodes, connections: nextConnections, settings });
  const verified = await api('GET', target.id);
  assert.equal(verified.active, true);
  assert.equal(verified.nodes.length, nextNodes.length);
  for (const name of names) assert.deepEqual(verified.nodes.find((node) => node.name === name)?.parameters, localNodes[name].parameters);
  assert.deepEqual(verified.connections.QUALIFICATION_DIRECT_REPLY, local.connections.QUALIFICATION_DIRECT_REPLY);
  assert.deepEqual(verified.connections.QUALIFICATION_HANDOFF_EMAIL, local.connections.QUALIFICATION_HANDOFF_EMAIL);
  console.log(`${target.name}: applied and verified`);
}
