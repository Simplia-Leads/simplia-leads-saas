// Exporta los árboles PUBLICADOS de todos los negocios a tests/conversation/fixtures/real/.
// El simulador conversacional (npm run test:conversation) corre contra estos archivos, sin
// base de datos ni modelo, para que un cambio pensado para un negocio se pruebe contra todos.
//
// Solo lee configuración publicada (árbol + datos a pedir). Nada de leads ni conversaciones.
// Correrlo cuando un negocio publique un árbol distinto y commitear el diff.
//
// Env: MGMT_TOKEN (token de gestión de Supabase). Uso:
//   node scripts/qa/export-conversation-fixtures.mjs           escribe los archivos
//   node scripts/qa/export-conversation-fixtures.mjs --check   falla si difieren de lo publicado
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const MGMT = process.env.MGMT_TOKEN;
if (!MGMT) throw new Error('MGMT_TOKEN is required');
const check = process.argv.includes('--check');
const DIR = 'tests/conversation/fixtures/real';

const response = await fetch('https://api.supabase.com/v1/projects/imfgvtcqisknzuyzhsur/database/query', {
    method: 'POST',
    headers: { Authorization: `Bearer ${MGMT}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query: `
        with latest as (
            select distinct on (pv.project_id) pv.project_id, pv.version_number,
                pv.qualifying_tree_snapshot as tree, pv.lead_fields_snapshot as lead_fields
            from bre.prompt_versions pv
            where pv.status = 'published' and pv.qualifying_tree_snapshot is not null
            order by pv.project_id, pv.version_number desc
        )
        select o.name, l.project_id, l.version_number, oo.objective, l.tree, l.lead_fields
        from latest l
        join bre.projects p on p.id = l.project_id
        join public.organizations o on o.id = p.organization_id
        left join bre.operational_objectives oo on oo.project_id = l.project_id
        order by o.name` }),
});
const rows = await response.json();
if (!Array.isArray(rows)) throw new Error(`sql: ${JSON.stringify(rows).slice(0, 200)}`);

const slug = (name) => name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

await mkdir(DIR, { recursive: true });
const expected = new Set();
let drift = 0;
for (const row of rows) {
    const file = `${slug(row.name)}.json`;
    expected.add(file);
    const content = `${JSON.stringify({
        business: row.name, projectId: row.project_id, publishedVersion: row.version_number,
        objective: row.objective, tree: row.tree, leadFields: row.lead_fields,
    }, null, 2)}\n`;
    if (check) {
        const current = await readFile(join(DIR, file), 'utf8').catch(() => '');
        if (current !== content) { drift += 1; console.log(`distinto: ${file}`); }
    } else {
        await writeFile(join(DIR, file), content);
        console.log(`${file}: v${row.version_number}, ${row.objective}, ${row.tree?.questions?.length ?? 0} preguntas`);
    }
}
for (const file of await readdir(DIR)) {
    if (file.endsWith('.json') && !expected.has(file)) { drift += 1; console.log(`sin negocio publicado: ${file}`); }
}
if (check && drift) process.exit(1);
if (check) console.log(`${rows.length} negocios coinciden con lo publicado`);
