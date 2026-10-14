// One-off backfill (2026-10-14): index the existing catalog fichas into the RAG.
// From now on onboarding-bre-api does it on every catalog save; this covers the
// businesses that saved their fichas before that. Uses each business's own app
// key (openai_api_key_app, SL-PMO-010) and skips a business without one.
// Usage: SUPABASE_SERVICE_ROLE=… node scripts/catalog/backfill-catalog-item-chunks.mjs [--apply]
import { createClient } from '@supabase/supabase-js';
import createJiti from 'jiti';

const { buildCatalogItemChunkContent, buildCatalogItemChunkRows, embedTexts } = createJiti(import.meta.url)(
    '../../supabase/functions/_shared/catalog-item-chunks.ts');
const serviceRole = process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!serviceRole) throw new Error('SUPABASE_SERVICE_ROLE is required');
const apply = process.argv.includes('--apply');
const admin = createClient('https://imfgvtcqisknzuyzhsur.supabase.co', serviceRole, { auth: { persistSession: false } });
const bre = admin.schema('bre');

const { data: items, error } = await bre.from('catalog_items')
    .select('id,project_id,name,kind,category,description,price_amount,price_amount_max,price_currency,price_note,attributes')
    .eq('is_active', true).order('display_order');
if (error) throw error;
const byProject = new Map();
for (const item of items || []) byProject.set(item.project_id, [...(byProject.get(item.project_id) || []), item]);

for (const [projectId, projectItems] of byProject) {
    const { data: project, error: projectError } = await bre.from('projects').select('name,organization_id').eq('id', projectId).single();
    if (projectError) throw projectError;
    const { data: appKey } = await admin.rpc('get_organization_secret', {
        p_organization_id: project.organization_id, p_secret_key: 'openai_api_key_app' });
    const label = `${project.name}: ${projectItems.length} ficha(s)`;
    if (!appKey) { console.log(`${label} — omitido, sin openai_api_key_app`); continue; }
    if (!apply) { console.log(`${label} — se indexaría (dry run)`); continue; }
    const { error: deleteError } = await bre.from('catalog_chunks').delete()
        .eq('project_id', projectId).eq('source_kind', 'catalog_item');
    if (deleteError) throw deleteError;
    const embeddings = await embedTexts(String(appKey), projectItems.map(buildCatalogItemChunkContent));
    const rows = await buildCatalogItemChunkRows(projectId, projectItems, embeddings);
    const { error: insertError } = await bre.from('catalog_chunks')
        .upsert(rows, { onConflict: 'project_id,content_hash', ignoreDuplicates: true });
    if (insertError) throw insertError;
    console.log(`${label} — indexadas ${rows.length}`);
}
