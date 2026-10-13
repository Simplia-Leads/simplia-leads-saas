// Narrow, reviewable Prodeseg Test-only publishing step. No billing cutover.
// Usage: node --env-file=.env.qa scripts/qualification/publish-prodeseg-test-sales-v3.mjs [--apply]
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { buildQualifyingTreeBlock, validateQualifyingTree } from '../../src/domain/bre/qualifyingTree.ts';

const projectId = 'ed0d9ba9-c5d3-4127-b805-d7aeb3024d90';
const organizationId = 'c4db1264-cb2a-4abe-ad25-df2381ba3dd4';
const questions = {
  pregunta_1: 'Te ayudo a encontrar un seguro según lo que necesitas. ¿Qué te gustaría proteger?',
  pregunta_4: '¿Por qué valor aproximado te gustaría asegurar tu vehículo?',
  pregunta_5: '¿El seguro médico sería solo para ti o también para alguien más?',
  pregunta_6: '¿Qué te gustaría priorizar en tu cobertura médica?',
  pregunta_7: '¿Cuántas personas te gustaría incluir en la cobertura?',
};
const key = process.env.SUPABASE_SERVICE_ROLE;
assert(key, 'SUPABASE_SERVICE_ROLE is required');
const db = createClient('https://imfgvtcqisknzuyzhsur.supabase.co', key, { auth: { persistSession: false } });
const bre = db.schema('bre');
const checked = async (promise) => {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
};
const [project, rollout, versions, matcherVersions, liveQuestions, liveOptions] = await Promise.all([
  checked(bre.from('projects').select('id,name,organization_id').eq('id', projectId).single()),
  checked(db.from('qualification_runtime_rollouts').select('stage,handoff_team_id').eq('organization_id', organizationId).single()),
  checked(bre.from('prompt_versions').select('*').eq('project_id', projectId).order('version_number')),
  checked(bre.from('matcher_versions').select('*').eq('project_id', projectId).order('version_number')),
  checked(bre.from('qualifying_questions').select('id,node_key,question,completion_outcome').eq('project_id', projectId)),
  checked(bre.from('qualifying_options').select('id,question_id,outcome,next_question_id').eq('project_id', projectId)),
]);
assert.equal(project.name, 'Prodeseg Test');
assert.equal(project.organization_id, organizationId);
assert.equal(rollout.stage, 'enforce');
assert.equal(versions.filter((item) => item.status === 'published').length, 1);
const old = versions.find((item) => item.status === 'published');
assert.equal(old.version_number, 2);
const matcher = matcherVersions.find((item) => item.status === 'published');
assert(matcher);
const tree = structuredClone(old.qualifying_tree_snapshot);
assert(tree?.config?.enabled && tree.questions?.length === 5);
assert.deepEqual(new Set(tree.questions.map((item) => item.nodeKey)), new Set(Object.keys(questions)));
for (const item of tree.questions) {
  item.question = questions[item.nodeKey];
  if (item.answerKind === 'free_text') item.completionOutcome = 'qualify';
  for (const option of item.options) {
    if (option.outcome === 'handoff' || option.outcome === 'end_branch') option.outcome = 'qualify';
  }
}
assert.deepEqual(validateQualifyingTree(tree), []);
const blocks = await checked(bre.from('prompt_blocks').select('block_key,content,metadata').eq('prompt_version_id', old.id));
const oldBlock = blocks.find((item) => item.block_key === 'qualifying_tree_block')?.content;
const newBlock = buildQualifyingTreeBlock(tree, 'meetings');
assert(oldBlock && newBlock && old.compiled_prompt.split(oldBlock).length === 2);
const compiled = old.compiled_prompt.replace(oldBlock, newBlock);
assert(!compiled.includes('Cierra invitándole a responder con el número'));
console.log(JSON.stringify({ project: project.name, from: old.version_number, to: 3,
  questions: tree.questions.map((item) => item.question), allTerminalOutcomes: 'qualify', billingCutover: false }, null, 2));
if (!process.argv.includes('--apply')) process.exit(0);

const backupDir = join('scripts', '.qualification_backups');
await mkdir(backupDir, { recursive: true });
await writeFile(join(backupDir, `prodeseg_test_pre_sales_v3_${Date.now()}.json`), JSON.stringify({ project, rollout, old, matcher, blocks, liveQuestions, liveOptions }, null, 2));
const nextVersion = 3;
const created = await checked(bre.from('prompt_versions').insert({
  project_id: projectId, version_number: nextVersion, status: 'candidate', source: 'settings',
  compiled_prompt: compiled,
  input_snapshot: { settingsModule: 'qualifying', qualificationRepair: 'prodeseg_test_sales_copy_and_agenda' },
  qualifying_tree_snapshot: tree, lead_fields_snapshot: old.lead_fields_snapshot,
}).select('id').single());
await checked(bre.from('prompt_blocks').insert(blocks.map((item) => ({
  project_id: projectId, prompt_version_id: created.id, block_key: item.block_key,
  content: item.block_key === 'qualifying_tree_block' ? newBlock : item.block_key === 'compiled_prompt' ? compiled : item.content,
  metadata: item.metadata || {},
}))));
await checked(bre.from('matcher_versions').insert({
  project_id: projectId, version_number: nextVersion, status: 'candidate',
  labels: matcher.labels, matcher_config: matcher.matcher_config, matcher_code: matcher.matcher_code,
}));
for (const item of liveQuestions) {
  await checked(bre.from('qualifying_questions').update({ question: questions[item.node_key],
    ...(item.completion_outcome === 'handoff' ? { completion_outcome: 'qualify' } : {}),
  }).eq('id', item.id));
}
for (const item of liveOptions.filter((option) => ['handoff', 'end_branch'].includes(option.outcome))) {
  await checked(bre.from('qualifying_options').update({ outcome: 'qualify' }).eq('id', item.id));
}
await checked(bre.from('prompt_versions').update({ status: 'archived' }).eq('id', old.id));
await checked(bre.from('matcher_versions').update({ status: 'archived' }).eq('id', matcher.id));
const publishedAt = new Date().toISOString();
await checked(bre.from('prompt_versions').update({ status: 'published', published_at: publishedAt }).eq('id', created.id));
await checked(bre.from('matcher_versions').update({ status: 'published', published_at: publishedAt })
  .eq('project_id', projectId).eq('version_number', nextVersion));
await checked(bre.from('audit_logs').insert({ project_id: projectId, actor_type: 'worker',
  action: 'prodeseg_test_sales_copy_published', entity_type: 'prompt_version', entity_id: created.id,
  payload: { versionNumber: nextVersion, terminalOutcomes: 'qualify', billingCutover: false },
}));
console.log('Prodeseg Test v3 published. All completed branches may proceed to agenda; billing cutover unchanged.');
