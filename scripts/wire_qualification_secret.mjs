import { readFileSync, writeFileSync } from 'node:fs';

for (const flow of ['citas', 'reuniones']) {
    const file = `n8n/workflows/${flow}.json`;
    const workflow = JSON.parse(readFileSync(file, 'utf8'));
    const resolve = workflow.nodes.find((node) => node.name === 'Resolve Business');
    const variables = workflow.nodes.find((node) => node.name === 'Variables');
    if (!resolve.parameters.query.includes('qualification_runtime_shared_secret')) {
        resolve.parameters.query = resolve.parameters.query.replace(
            'as has_catalog\nfrom public.organization_chatwoot_accounts',
            `as has_catalog,\n  (select decrypted_secret from vault.decrypted_secrets\n` +
            `   where name = 'qualification_runtime_shared_secret') as bot_runtime_secret\n` +
            `from public.organization_chatwoot_accounts`,
        );
        if (!resolve.parameters.query.includes('qualification_runtime_shared_secret')) {
            throw new Error(`${flow}: Resolve Business query anchor not found`);
        }
    }
    if (!resolve.parameters.query.includes('qualification_runtime_rollouts')) {
        resolve.parameters.query = resolve.parameters.query.replace(
            `as bot_runtime_secret\nfrom public.organization_chatwoot_accounts`,
            `as bot_runtime_secret,\n  (select stage from public.qualification_runtime_rollouts qrr\n` +
            `   where qrr.organization_id = oca.organization_id) as qualification_stage\n` +
            `from public.organization_chatwoot_accounts`,
        );
        if (!resolve.parameters.query.includes('qualification_runtime_rollouts')) {
            throw new Error(`${flow}: rollout stage query anchor not found`);
        }
    }
    const assignments = variables.parameters.assignments.assignments;
    if (!assignments.some((item) => item.name === 'bot_runtime_secret')) {
        assignments.push({ id: 'qualification-runtime-secret-variable', name: 'bot_runtime_secret',
            type: 'string', value: "={{ $('Resolve Business').first().json.bot_runtime_secret }}" });
    }
    if (!assignments.some((item) => item.name === 'qualification_stage')) {
        assignments.push({ id: 'qualification-runtime-stage-variable', name: 'qualification_stage',
            type: 'string', value: "={{ $('Resolve Business').first().json.qualification_stage || 'off' }}" });
    }
    writeFileSync(file, JSON.stringify(workflow, null, 2) + '\n');
}
