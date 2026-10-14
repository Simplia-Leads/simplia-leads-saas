// Recompila (determinista, sin IA) y publica el prompt de Prodeseg Test con el
// compilador del 2026-10-13 (regla de identidad + bienvenida en usted). Usa la
// misma vía que Asistente de Ventas → "Actualizar" + "Publicar": las acciones
// regenerate_bot_settings y publish_prompt_version de onboarding-bre-api, con una
// sesión emitida para el dueño del negocio por la Auth Admin API (no envía correo).
// Uso: VITE_SUPABASE_URL=… SUPABASE_SERVICE_ROLE=… VITE_SUPABASE_ANON_KEY=… \
//      node scripts/qualification/republish-prodeseg-test-identity.mjs [--apply]
import { createClient } from '@supabase/supabase-js';

const url = process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE;
const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
const projectId = 'ed0d9ba9-c5d3-4127-b805-d7aeb3024d90';
const ownerEmail = 'fotodgd@gmail.com';
if (!url || !serviceKey || !anonKey) throw new Error('Supabase credentials missing');

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email: ownerEmail });
if (linkError) throw linkError;
const { data: verified, error: verifyError } = await admin.auth.verifyOtp({
  type: 'magiclink', token_hash: link.properties.hashed_token });
if (verifyError) throw verifyError;
const accessToken = verified.session.access_token;

const call = async (body) => {
  const response = await fetch(`${url}/functions/v1/onboarding-bre-api`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, apikey: anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId, ...body }),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${body.action}: HTTP ${response.status} ${json?.error || ''}`);
  return json;
};

// The `bre` schema is not exposed to PostgREST, so versions are read through the
// same Edge Function. Check the candidate's content by SQL before --apply:
//   select position('IDENTIDAD:' in compiled_prompt) > 0 from bre.prompt_versions …
const existing = (await call({ action: 'get_bot_settings' })).settings;
let candidate = (existing.versions || []).find((version) => version.status === 'candidate');
if (!candidate || process.argv.includes('--regenerate')) {
  const regenerated = await call({ action: 'regenerate_bot_settings' });
  console.log('changed blocks:', JSON.stringify(regenerated.changedBlocks));
  candidate = (regenerated.settings.versions || []).find((version) => version.status === 'candidate');
}
if (!candidate) throw new Error('No candidate created');
console.log(`candidate v${candidate.versionNumber} (${candidate.id})`);
if (!process.argv.includes('--apply')) process.exit(0);
await call({ action: 'publish_prompt_version', promptVersionId: candidate.id });
const after = (await call({ action: 'get_bot_settings' })).settings.versions || [];
const published = after.filter((version) => version.status === 'published');
if (published.length !== 1 || published[0].id !== candidate.id) throw new Error('Publication verification failed');
console.log(`Published v${candidate.versionNumber} for Prodeseg Test`);
