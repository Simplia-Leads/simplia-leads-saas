// Deploys n8n/workflows/{citas,reuniones}.json as a whole (nodes + connections),
// because fix-welcome-labels-all-businesses-2026-10-14.mjs adds nodes and edges.
// Safety: only proceeds when the live workflow is semantically identical to the
// last committed export (git HEAD), so no live change made outside the repo is
// overwritten. Without --apply it only reports. Run with N8N_API_KEY (.env.qa).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const key = process.env.N8N_API_KEY || process.env.N8N_API_TOKEN;
assert(key, 'N8N_API_KEY is required');
const base = 'https://n8n-padre.simpliaconsulting.com/api/v1/workflows';
const targets = [{ name: 'citas', id: 'AxLLw9gXslVlv4Mn' }, { name: 'reuniones', id: 'wPpki2jnvFZNInw3' }];
const api = async (method, id, payload) => {
  const response = await fetch(`${base}/${id}`, {
    method, headers: { 'X-N8N-API-KEY': key, ...(payload ? { 'content-type': 'application/json' } : {}) },
    ...(payload ? { body: JSON.stringify(payload) } : {}),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${id}: HTTP ${response.status} ${text.slice(0, 160)}`);
  return JSON.parse(text);
};
// Order-insensitive comparison of what matters: node parameters/type and edges.
const shape = (workflow) => JSON.stringify({
  nodes: [...workflow.nodes].map((node) => [node.name, node.type, node.parameters]).sort((a, b) => a[0].localeCompare(b[0])),
  connections: Object.fromEntries(Object.entries(workflow.connections).sort(([a], [b]) => a.localeCompare(b))
    .map(([from, value]) => [from, (value.main || []).map((edges) => edges.map((edge) => `${edge.node}#${edge.index}`).sort())])),
}, (_, value) => (value && typeof value === 'object' && !Array.isArray(value)
  ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value));

for (const target of targets) {
  const file = `n8n/workflows/${target.name}.json`;
  const local = JSON.parse(await readFile(file, 'utf8'));
  // BASELINE_DIR: compare against a snapshot of the live workflow taken just before
  // (used when an uncommitted iteration was already deployed); default git HEAD.
  const committed = process.env.BASELINE_DIR
    ? JSON.parse(await readFile(join(process.env.BASELINE_DIR, `${target.name}.json`), 'utf8'))
    : JSON.parse(execFileSync('git', ['show', `HEAD:${file}`], { encoding: 'utf8', maxBuffer: 1e8 }));
  const remote = await api('GET', target.id);
  assert(remote.active, `${target.name}: workflow inactive`);
  assert.equal(shape(remote), shape(committed), `${target.name}: live workflow drifted from git HEAD — export and review first`);
  console.log(`${target.name}: live == HEAD; local adds ${local.nodes.length - remote.nodes.length} node(s)`);
  if (!process.argv.includes('--apply')) continue;
  await mkdir('scripts/.n8n_backups', { recursive: true });
  await writeFile(join('scripts/.n8n_backups', `${target.name}_pre_welcome_labels_${Date.now()}.json`), JSON.stringify(remote, null, 2));
  const settings = { ...remote.settings };
  delete settings.binaryMode;
  delete settings.availableInMCP;
  await api('PUT', target.id, { name: remote.name, nodes: local.nodes, connections: local.connections, settings });
  const verified = await api('GET', target.id);
  assert.equal(verified.active, true);
  assert.equal(shape(verified), shape(local), `${target.name}: verification mismatch`);
  console.log(`${target.name}: applied and verified (${verified.nodes.length} nodes)`);
}
