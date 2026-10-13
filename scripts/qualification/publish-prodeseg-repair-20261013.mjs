import fs from 'node:fs';
import path from 'node:path';

const projectId = 'ed0d9ba9-c5d3-4127-b805-d7aeb3024d90';
const actorId = '71a9d1c0-a3b1-4dcf-a96b-01724c203713';
const base = process.env.VITE_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE;
if (!base || !key) throw new Error('Supabase credentials missing from environment');
const apply = process.argv.includes('--apply');
const api = async (resource, { method = 'GET', body, schema = 'bre', prefer } = {}) => {
  const response = await fetch(`${base}/rest/v1/${resource}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`,
      [method === 'GET' ? 'Accept-Profile' : 'Content-Profile']: schema,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(prefer ? { Prefer: prefer } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${resource}: ${response.status} ${text}`);
  return text ? JSON.parse(text) : null;
};
const versions = await api(`prompt_versions?select=*&project_id=eq.${projectId}&order=version_number.desc`);
const candidate = versions.find((v) => v.status === 'candidate');
if (!candidate || !candidate.qualifying_tree_snapshot || !Array.isArray(candidate.lead_fields_snapshot)) {
  throw new Error('Reviewed candidate with tree and lead fields required');
}
const tree = structuredClone(candidate.qualifying_tree_snapshot);
const roots = tree.questions.filter((q) => q.isRoot);
if (roots.length !== 1) throw new Error('Tree must have exactly one root');
const keys = new Set(tree.questions.map((q) => q.nodeKey));
for (const question of tree.questions) {
  for (const option of question.options || []) {
    if (option.outcome === 'continue' && !keys.has(option.nextQuestionKey)) {
      throw new Error(`Broken route from ${question.nodeKey}`);
    }
    if (option.label.trim().toLowerCase() === 'otro') {
      option.outcome = 'handoff';
      option.nextQuestionKey = null;
    }
  }
}
const oldStyle = 'Las plantillas ya fueron redactadas respetando la decisión de emojis del onboarding. No agregues emojis extra fuera de las plantillas.';
if (!candidate.compiled_prompt.includes(oldStyle)) throw new Error('Candidate style anchor changed');
const compiledPrompt = candidate.compiled_prompt.replace(oldStyle,
  'Usa un emoji adecuado en cada mensaje, incluidas respuestas sobre productos, preguntas filtro y datos del lead. Habla con cercanía como un asesor comercial y evita frases rígidas o técnicas.');
if (versions.some((v) => v.status === 'published')) throw new Error('A published version already exists; review before replacing it');
const backupDir = path.resolve('scripts/.n8n_backups');
fs.mkdirSync(backupDir, { recursive: true });
const backup = path.join(backupDir, `prodeseg_test_prompt_pre_publish_${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
fs.writeFileSync(backup, JSON.stringify(candidate, null, 2));
console.log(`Reviewed candidate v${candidate.version_number}; ${tree.questions.length} questions; backup ${backup}`);
if (!apply) process.exit(0);
await api(`prompt_versions?id=eq.${candidate.id}`, { method: 'PATCH',
  body: { qualifying_tree_snapshot: tree, compiled_prompt: compiledPrompt } });
const now = new Date().toISOString();
await api(`prompt_versions?id=eq.${candidate.id}`, { method: 'PATCH',
  body: { status: 'published', published_at: now, published_by: actorId } });
await api(`matcher_versions?project_id=eq.${projectId}&version_number=eq.${candidate.version_number}&status=eq.candidate`,
  { method: 'PATCH', body: { status: 'published', published_at: now, published_by: actorId } });
await api('audit_logs', { method: 'POST', body: { project_id: projectId,
  actor_id: actorId, actor_type: 'user', action: 'prompt_published',
  entity_type: 'prompt_version', entity_id: candidate.id,
  payload: { versionNumber: candidate.version_number, source: 'repair_after_onboarding_invalidation',
    otherOutcome: 'handoff' } } });
const published = await api(`prompt_versions?select=id,status,version_number&project_id=eq.${projectId}&status=eq.published`);
if (published.length !== 1 || published[0].id !== candidate.id) throw new Error('Publication verification failed');
console.log(`Published v${candidate.version_number} for Prodeseg Test`);
