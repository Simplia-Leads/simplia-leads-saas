/**
 * Aplica el buffer por negocio a Wait_0s en citas y reuniones.
 * Uso: node scripts/n8n_set_business_response_wait.mjs [--apply]
 * Sin --apply solo inspecciona. Guarda backup antes de cualquier escritura.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const host = process.env.N8N_HOST || 'https://n8n-padre.simpliaconsulting.com';
const key = process.env.N8N_API_KEY;
if (!key) throw new Error('Falta N8N_API_KEY.');
const apply = process.argv.includes('--apply');
const workflows = { citas: 'AxLLw9gXslVlv4Mn', reuniones: 'wPpki2jnvFZNInw3' };
const expression = "={{ Math.max(10, Math.min(180, Number($('Resolve Business').first().json.response_wait_seconds) || 90)) }}";
const backupDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '.n8n_backups');

async function api(method, id, body) {
    const response = await fetch(`${host}/api/v1/workflows/${id}`, {
        method,
        headers: { 'X-N8N-API-KEY': key, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw new Error(`${method} ${id}: HTTP ${response.status}`);
    return response.json();
}

for (const [name, id] of Object.entries(workflows)) {
    const workflow = await api('GET', id);
    const wait = workflow.nodes.find((node) => node.name === 'Wait_0s' && node.type === 'n8n-nodes-base.wait');
    const resolver = workflow.nodes.find((node) => node.name === 'Resolve Business');
    if (!wait || !resolver || !String(resolver.parameters?.query).includes('p.bot_enabled')) {
        throw new Error(`${name}: faltan nodos o el contrato esperado de Resolve Business.`);
    }
    const hasColumn = String(resolver.parameters.query).includes('response_wait_seconds');
    if (!hasColumn && !String(resolver.parameters.query).includes('  p.bot_enabled,\n')) {
        throw new Error(`${name}: no se encontró el ancla p.bot_enabled para agregar la columna.`);
    }
    console.log(`${name}: ${hasColumn && wait.parameters.amount === expression ? 'ya configurado' : 'cambio pendiente'}; activo=${workflow.active}`);
    if (!apply || (hasColumn && wait.parameters.amount === expression)) continue;
    await mkdir(backupDir, { recursive: true });
    const backup = path.join(backupDir, `${name}_pre_response_wait_${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    await writeFile(backup, JSON.stringify(workflow, null, 2));
    if (!hasColumn) {
        resolver.parameters.query = resolver.parameters.query.replace(
            '  p.bot_enabled,\n',
            '  p.bot_enabled,\n  coalesce(p.response_wait_seconds, 90) as response_wait_seconds,\n',
        );
    }
    wait.parameters.amount = expression;
    await api('PUT', id, {
        name: workflow.name,
        nodes: workflow.nodes,
        connections: workflow.connections,
        settings: workflow.settings,
    });
    const verified = await api('GET', id);
    if (!verified.active
        || verified.nodes.find((node) => node.name === 'Wait_0s')?.parameters?.amount !== expression
        || !verified.nodes.find((node) => node.name === 'Resolve Business')?.parameters?.query?.includes('response_wait_seconds')) {
        throw new Error(`${name}: no se confirmó el cambio o el workflow quedó inactivo.`);
    }
    console.log(`${name}: aplicado y verificado`);
}
