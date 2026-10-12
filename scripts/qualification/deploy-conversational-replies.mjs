// Updates only the deterministic qualification reply node in both live workflows.
// Usage: node --env-file=.env.qa scripts/qualification/deploy-conversational-replies.mjs [--apply]
import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const token = process.env.N8N_API_KEY || process.env.N8N_API_TOKEN;
assert(token, 'N8N_API_KEY or N8N_API_TOKEN is required');
const base = 'https://n8n-padre.simpliaconsulting.com/api/v1';
const targets = [
  { name: 'citas', id: 'AxLLw9gXslVlv4Mn' },
  { name: 'reuniones', id: 'wPpki2jnvFZNInw3' },
];
const api = async (method, id, body) => {
  const response = await fetch(`${base}/workflows/${id}`, {
    method,
    headers: { 'X-N8N-API-KEY': token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const value = await response.text();
  if (!response.ok) throw new Error(`${method} workflow ${id}: HTTP ${response.status} ${value.slice(0, 180)}`);
  return JSON.parse(value);
};
for (const target of targets) {
  const local = JSON.parse(await readFile(`n8n/workflows/${target.name}.json`, 'utf8'));
  const remote = await api('GET', target.id);
  const localCode = local.nodes.find((node) => node.name === 'QUALIFICATION_DIRECT_REPLY')?.parameters?.jsCode;
  const remoteNode = remote.nodes.find((node) => node.name === 'QUALIFICATION_DIRECT_REPLY');
  assert(localCode && remoteNode && remote.active, `${target.name}: qualification node missing or workflow inactive`);
  assert(remoteNode.parameters.jsCode.includes("'/assignments'") && remoteNode.parameters.jsCode.includes("'/toggle_status'"),
    `${target.name}: handoff behavior changed unexpectedly`);
  const changed = remoteNode.parameters.jsCode !== localCode;
  console.log(`${target.name}: ${changed ? 'conversational copy pending' : 'already current'}; nodes=${remote.nodes.length}`);
  if (!process.argv.includes('--apply') || !changed) continue;
  const backupDir = join('scripts', '.n8n_backups');
  await mkdir(backupDir, { recursive: true });
  await writeFile(join(backupDir, `${target.name}_pre_conversational_${Date.now()}.json`), JSON.stringify(remote, null, 2));
  const nodes = remote.nodes.map((node) => node.name === 'QUALIFICATION_DIRECT_REPLY'
    ? { ...node, parameters: { ...node.parameters, jsCode: localCode } } : node);
  const settings = { ...remote.settings };
  delete settings.binaryMode;
  delete settings.availableInMCP;
  await api('PUT', target.id, { name: remote.name, nodes, connections: remote.connections, settings });
  const verified = await api('GET', target.id);
  assert.equal(verified.active, remote.active);
  assert.equal(verified.nodes.length, remote.nodes.length);
  assert.equal(JSON.stringify(verified.connections), JSON.stringify(remote.connections));
  assert.equal(verified.nodes.find((node) => node.name === 'QUALIFICATION_DIRECT_REPLY')?.parameters?.jsCode, localCode);
  console.log(`${target.name}: applied and verified`);
}
