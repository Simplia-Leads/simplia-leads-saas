// One-time, reviewable repair for the TEST business only. Requires --apply and
// SUPABASE_SERVICE_ROLE in the process environment. No credentials are logged.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { buildQualifyingTreeBlock, validateQualifyingTree } from '../../src/domain/bre/qualifyingTree.ts';

const PROJECT_ID = 'ed0d9ba9-c5d3-4127-b805-d7aeb3024d90';
const ORGANIZATION_ID = 'c4db1264-cb2a-4abe-ad25-df2381ba3dd4';
const KEEP = ['pregunta_1', 'pregunta_4', 'pregunta_5', 'pregunta_6', 'pregunta_7'];
const REPLACEMENTS = {
    pregunta_4: { question: '¿Cuál es el valor aproximado por el que desea asegurar el vehículo?', captureVariable: 'rango_inversion' },
    pregunta_6: { question: '¿Qué cobertura o necesidad médica le interesa atender?', captureVariable: 'necesidad_principal' },
    pregunta_7: { question: '¿Cuántas personas desea incluir en el seguro médico?', captureVariable: 'volumen_o_frecuencia' },
};

const url = 'https://imfgvtcqisknzuyzhsur.supabase.co';
const key = process.env.SUPABASE_SERVICE_ROLE;
assert(key, 'SUPABASE_SERVICE_ROLE is required');
const db = createClient(url, key, { auth: { persistSession: false } });
const bre = db.schema('bre');
const checked = async (promise) => {
    const result = await promise;
    if (result.error) throw result.error;
    return result.data;
};

const [project, rollout, configRows, rawQuestions, rawOptions, leadRows, versions, matcherRows] = await Promise.all([
    checked(bre.from('projects').select('id,name,organization_id').eq('id', PROJECT_ID).single()),
    checked(db.from('qualification_runtime_rollouts').select('stage,handoff_team_id').eq('organization_id', ORGANIZATION_ID).single()),
    checked(bre.from('qualifying_config').select('*').eq('project_id', PROJECT_ID)),
    checked(bre.from('qualifying_questions').select('*').eq('project_id', PROJECT_ID)),
    checked(bre.from('qualifying_options').select('*').eq('project_id', PROJECT_ID)),
    checked(bre.from('lead_capture_fields').select('*').eq('project_id', PROJECT_ID).order('display_order')),
    checked(bre.from('prompt_versions').select('*').eq('project_id', PROJECT_ID).order('version_number')),
    checked(bre.from('matcher_versions').select('*').eq('project_id', PROJECT_ID).order('version_number')),
]);
assert.equal(project.name, 'Prodeseg Test');
assert.equal(project.organization_id, ORGANIZATION_ID);
assert.equal(rollout.stage, 'off');
assert(Number(rollout.handoff_team_id) > 0, 'A real handoff team is required');
assert.equal(configRows.length, 1);
assert.equal(rawQuestions.length, 7);
assert.equal(versions.length, 1);
assert.equal(versions[0].status, 'candidate');
assert.equal(matcherRows.length, 1);
assert.equal(matcherRows[0].status, 'candidate');
assert(!leadRows.some((field) => field.enabled && field.value_type === 'file'));

const keyById = new Map(rawQuestions.map((row) => [row.id, row.node_key]));
const sourceByKey = new Map(rawQuestions.map((row) => [row.node_key, row]));
const optionsByQuestionId = new Map();
for (const row of rawOptions) {
    const list = optionsByQuestionId.get(row.question_id) || [];
    list.push(row);
    optionsByQuestionId.set(row.question_id, list);
}

const tree = {
    config: { enabled: true, maxQuestionsPerConversation: 7, askAllQuestions: true },
    questions: KEEP.map((key, index) => {
        const row = sourceByKey.get(key);
        assert(row, `Missing ${key}`);
        const replacement = REPLACEMENTS[key];
        return {
            nodeKey: key,
            question: replacement?.question || row.question,
            helpText: row.help_text,
            isRoot: key === 'pregunta_1',
            isRequired: true,
            answerKind: row.answer_kind,
            captureVariable: replacement?.captureVariable || row.capture_variable,
            nextQuestionKey: null,
            completionOutcome: row.answer_kind === 'free_text' ? 'handoff' : null,
            fallbackOutcome: null,
            fallbackQuestionKey: null,
            displayOrder: index,
            options: (optionsByQuestionId.get(row.id) || []).sort((a, b) => a.display_order - b.display_order)
                .map((option) => ({
                    optionKey: option.option_key,
                    label: option.label,
                    displayOrder: option.display_order,
                    nextQuestionKey: option.outcome === 'continue' ? keyById.get(option.next_question_id) : null,
                    outcome: option.outcome === 'continue' ? 'continue' : 'handoff',
                    captureVariable: option.capture_variable,
                    captureValue: option.capture_value,
                })),
        };
    }),
};
const errors = validateQualifyingTree(tree);
assert.deepEqual(errors, []);
assert(tree.questions.every((question) => question.answerKind === 'free_text'
    ? question.completionOutcome === 'handoff'
    : question.options.every((option) => option.outcome !== 'qualify')));
const old = versions[0];
const blocks = await checked(bre.from('prompt_blocks').select('block_key,content,metadata').eq('prompt_version_id', old.id));
const oldBlock = blocks.find((block) => block.block_key === 'qualifying_tree_block')?.content;
const newBlock = buildQualifyingTreeBlock(tree, 'meetings');
assert(oldBlock && newBlock && old.compiled_prompt.split(oldBlock).length === 2);
const compiled = old.compiled_prompt.replace(oldBlock, newBlock);
const leadFields = leadRows.map((field) => ({
    fieldKey: field.field_key, customKey: field.custom_key, label: field.label,
    enabled: field.enabled, required: field.required, captureTiming: field.capture_timing,
    blocksEarlyFlow: field.blocks_early_flow, valueType: field.value_type || 'text',
    choiceOptions: field.choice_options || [], isSensitive: Boolean(field.is_sensitive),
}));
console.log(JSON.stringify({ project: project.name, questions: tree.questions.map((q) => q.question),
    terminalOutcomes: 'handoff only', published: false, observe: false }, null, 2));
if (!process.argv.includes('--apply')) process.exit(0);

const backupPath = join(tmpdir(), `prodeseg-test-qualification-${Date.now()}.json`);
await writeFile(backupPath, JSON.stringify({ project, rollout, configRows, rawQuestions, rawOptions, leadRows, versions, matcherRows, blocks }, null, 2));
console.log(`Source backup: ${backupPath}`);

const nextVersion = Number(old.version_number) + 1;
const prompt = await checked(bre.from('prompt_versions').insert({
    project_id: PROJECT_ID, version_number: nextVersion, status: 'candidate', source: 'settings',
    compiled_prompt: compiled,
    input_snapshot: { settingsModule: 'qualifying', qualificationRepair: 'prodeseg_test_safe_handoff' },
    qualifying_tree_snapshot: tree, lead_fields_snapshot: leadFields,
}).select('id').single());
await checked(bre.from('prompt_blocks').insert(blocks.map((block) => ({
    project_id: PROJECT_ID, prompt_version_id: prompt.id, block_key: block.block_key,
    content: block.block_key === 'qualifying_tree_block' ? newBlock
        : block.block_key === 'compiled_prompt' ? compiled : block.content,
    metadata: block.metadata || {},
}))));
const matcher = matcherRows[0];
await checked(bre.from('matcher_versions').insert({
    project_id: PROJECT_ID, version_number: nextVersion, status: 'candidate',
    labels: matcher.labels, matcher_config: matcher.matcher_config,
    matcher_code: matcher.matcher_code,
}));

const obsoleteIds = rawQuestions.filter((row) => !KEEP.includes(row.node_key)).map((row) => row.id);
await checked(bre.from('qualifying_options').delete().eq('project_id', PROJECT_ID).in('question_id', obsoleteIds));
for (const option of rawOptions.filter((row) => KEEP.some((key) => sourceByKey.get(key)?.id === row.question_id)
    && row.outcome === 'end_branch')) {
    await checked(bre.from('qualifying_options').update({ outcome: 'handoff' }).eq('id', option.id));
}
await checked(bre.from('qualifying_questions').update({ is_root: false }).eq('project_id', PROJECT_ID).eq('is_root', true));
await checked(bre.from('qualifying_questions').delete().eq('project_id', PROJECT_ID).in('id', obsoleteIds));
for (const question of tree.questions) {
    await checked(bre.from('qualifying_questions').update({
        question: question.question, is_root: question.isRoot, is_required: question.isRequired,
        capture_variable: question.captureVariable, completion_outcome: question.completionOutcome,
        fallback_outcome: null, fallback_question_id: null, display_order: question.displayOrder,
    }).eq('project_id', PROJECT_ID).eq('node_key', question.nodeKey));
}
await checked(bre.from('qualifying_config').update({ ask_all_questions: true }).eq('project_id', PROJECT_ID));

const publishedAt = new Date().toISOString();
await checked(bre.from('prompt_versions').update({ status: 'published', published_at: publishedAt })
    .eq('id', prompt.id).eq('status', 'candidate'));
await checked(bre.from('matcher_versions').update({ status: 'published', published_at: publishedAt })
    .eq('project_id', PROJECT_ID).eq('version_number', nextVersion));
await checked(bre.from('prompt_versions').update({ status: 'archived' }).eq('id', old.id));
await checked(bre.from('matcher_versions').update({ status: 'archived' }).eq('id', matcher.id));
await checked(bre.from('audit_logs').insert({
    project_id: PROJECT_ID, actor_type: 'worker', action: 'qualification_tree_repaired',
    entity_type: 'prompt_version', entity_id: prompt.id,
    payload: { versionNumber: nextVersion, root: 'pregunta_1', terminalOutcomes: 'handoff',
        removedNodes: ['pregunta_2', 'pregunta_3'], billingCutover: false },
}));
await checked(db.from('qualification_runtime_rollouts').update({ stage: 'observe' })
    .eq('organization_id', ORGANIZATION_ID).eq('stage', 'off'));
console.log(`Published Prodeseg Test v${nextVersion}; runtime stage observe; billing cutover unchanged.`);
