// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-23). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Deploys only the three qualification nodes changed by the runtime-tree boundary.
// It refuses to overwrite live drift: each remote node must match git HEAD first.
// Usage: node --env-file=.env.qa scripts/qualification/deploy-runtime-tree-boundary-2026-10-23.mjs [--apply]
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const token = process.env.N8N_API_KEY || process.env.N8N_API_TOKEN;
assert(token, 'N8N_API_KEY or N8N_API_TOKEN is required');
const base = 'https://n8n-padre.simpliaconsulting.com/api/v1/workflows';
const targets = [
  { name: 'citas', id: 'AxLLw9gXslVlv4Mn' },
  { name: 'reuniones', id: 'wPpki2jnvFZNInw3' },
];
const nodeNames = ['BOT_BUILD_REQUEST', 'BOT_PARSE_RESPONSE', 'QUALIFICATION_RUNTIME_ADVANCE'];
const api = async (method, id, payload) => {
  const response = await fetch(`${base}/${id}`, {
    method,
    headers: { 'X-N8N-API-KEY': token, ...(payload ? { 'content-type': 'application/json' } : {}) },
    ...(payload ? { body: JSON.stringify(payload) } : {}),
  });
  const value = await response.text();
  if (!response.ok) throw new Error(`${method} ${id}: HTTP ${response.status} ${value.slice(0, 180)}`);
  return JSON.parse(value);
};

for (const target of targets) {
  const file = `n8n/workflows/${target.name}.json`;
  const local = JSON.parse(await readFile(file, 'utf8'));
  const committed = JSON.parse(execFileSync('git', ['show', `HEAD:${file}`], { encoding: 'utf8', maxBuffer: 1e8 }));
  const remote = await api('GET', target.id);
  assert(remote.active, `${target.name}: workflow inactive`);
  for (const name of nodeNames) {
    const remoteCode = remote.nodes.find((node) => node.name === name)?.parameters?.jsCode;
    const committedCode = committed.nodes.find((node) => node.name === name)?.parameters?.jsCode;
    assert.equal(remoteCode, committedCode, `${target.name}/${name}: live drifted from git HEAD`);
  }
  console.log(`${target.name}: live nodes match HEAD; patch is safe`);
  if (!process.argv.includes('--apply')) continue;
  await mkdir('scripts/.n8n_backups', { recursive: true });
  await writeFile(join('scripts/.n8n_backups', `${target.name}_pre_runtime_tree_boundary_${Date.now()}.json`),
    JSON.stringify(remote, null, 2));
  const localCodes = new Map(nodeNames.map((name) => [name,
    local.nodes.find((node) => node.name === name)?.parameters?.jsCode]));
  const nodes = remote.nodes.map((node) => localCodes.has(node.name)
    ? { ...node, parameters: { ...node.parameters, jsCode: localCodes.get(node.name) } }
    : node);
  const settings = { ...remote.settings };
  delete settings.binaryMode;
  delete settings.availableInMCP;
  await api('PUT', target.id, { name: remote.name, nodes, connections: remote.connections, settings });
  const verified = await api('GET', target.id);
  assert.equal(verified.active, true);
  assert.equal(verified.nodes.length, remote.nodes.length);
  assert.equal(JSON.stringify(verified.connections), JSON.stringify(remote.connections));
  for (const name of nodeNames) {
    assert.equal(verified.nodes.find((node) => node.name === name)?.parameters?.jsCode, localCodes.get(name),
      `${target.name}/${name}: deployment verification failed`);
  }
  console.log(`${target.name}: applied and verified`);
}
