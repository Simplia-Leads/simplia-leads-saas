// Narrow, repeatable production fixture for the explicitly authorized test organization.
// Run with: node --env-file=.env --env-file=.env.qa scripts/qualification/configure-prodeseg-test.mjs --apply
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { mkdir, writeFile } from 'node:fs/promises';

const PROJECT = 'ed0d9ba9-c5d3-4127-b805-d7aeb3024d90';
const ORGANIZATION = 'c4db1264-cb2a-4abe-ad25-df2381ba3dd4';
const OWNER_EMAIL = 'fotodgd@gmail.com';
const url = process.env.VITE_SUPABASE_URL;
const anon = process.env.VITE_SUPABASE_ANON_KEY;
const service = process.env.SUPABASE_SERVICE_ROLE;
assert(url && anon && service, 'Missing Supabase environment variables');
const db = createClient(url, service, { auth: { persistSession: false } });

const fixture = [
  { name: 'Seguro Vehicular', kind: 'producto', category: 'Seguros',
    description: 'SIMULACIÓN PARA PRUEBAS. Orientación sobre protección de vehículos; coberturas y requisitos reales se confirman con un asesor.',
    priceAmount: 39.90, priceAmountMax: null, priceCurrency: 'USD',
    priceNote: 'SIMULACIÓN: precio mensual ficticio.', isActive: true },
  { name: 'Seguro Médico', kind: 'producto', category: 'Seguros',
    description: 'SIMULACIÓN PARA PRUEBAS. Opciones de salud individuales y familiares; las coberturas dependen de cada caso.',
    priceAmount: 45, priceAmountMax: 120, priceCurrency: 'USD',
    priceNote: 'SIMULACIÓN: rango mensual ficticio.', isActive: true },
  ...['Seguro de Vida', 'Seguro de Hogar', 'Seguro de Accidentes Personales'].map((name) => ({
    name, kind: 'producto', category: 'Seguros',
    description: `SIMULACIÓN PARA PRUEBAS. Información orientativa sobre ${name.toLowerCase()}; alcance y condiciones sujetos a revisión de un asesor.`,
    priceAmount: null, priceAmountMax: null, priceCurrency: null,
    priceNote: 'SIMULACIÓN: sin precio confirmado.', isActive: true,
  })),
  { name: 'Asesoría para elegir un seguro', kind: 'servicio', category: 'Asesoría',
    description: 'SIMULACIÓN PARA PRUEBAS. Una persona del equipo ayuda a comparar alternativas según la necesidad del visitante.',
    priceAmount: null, priceAmountMax: null, priceCurrency: null,
    priceNote: 'SIMULACIÓN: sin tarifa confirmada.', isActive: true },
];

const { data: membership, error: membershipError } = await db.from('organization_members')
  .select('user_id,role,status').eq('organization_id', ORGANIZATION)
  .eq('role', 'company_owner').eq('status', 'active').single();
if (membershipError) throw membershipError;
const { data: owner, error: ownerError } = await db.auth.admin.getUserById(membership.user_id);
if (ownerError) throw ownerError;
assert.equal(owner.user.email, OWNER_EMAIL);
const { data: link, error: linkError } = await db.auth.admin.generateLink({ type: 'magiclink', email: OWNER_EMAIL });
if (linkError) throw linkError;
const { data: session, error: sessionError } = await db.auth.verifyOtp({
  type: 'magiclink', token_hash: link.properties.hashed_token,
});
if (sessionError || !session.session?.access_token) throw sessionError || new Error('No authenticated session');
const call = async (action, input = {}) => {
  const response = await fetch(`${url}/functions/v1/onboarding-bre-api`, {
    method: 'POST', headers: { 'content-type': 'application/json',
      authorization: `Bearer ${session.session.access_token}`, apikey: anon },
    body: JSON.stringify({ action, projectId: PROJECT, ...input }),
  });
  const data = await response.json();
  if (!response.ok || data.error) throw new Error(`${action}: HTTP ${response.status} ${data.error || 'unknown'}`);
  return data;
};
const { project } = await call('get_project');
assert.equal(project.id, PROJECT);
assert.equal(project.name, 'Prodeseg Test');
if (process.argv.includes('--inspect')) {
  const prompt = project.promptVersion?.compiledPrompt || '';
  console.log(JSON.stringify({ status: project.status, promptStatus: project.promptVersion?.status,
    catalog: project.catalog?.items?.map((item) => item.name),
    promptHasVehicle: prompt.includes('Seguro Vehicular'),
    promptHasMedical: prompt.includes('Seguro Médico'),
    promptHasSimulation: prompt.includes('SIMULACIÓN'),
    productExcerpt: prompt.slice(Math.max(0, prompt.indexOf('Seguro Vehicular') - 120),
      prompt.indexOf('Seguro Vehicular') + 350),
    emoji: project.stylePreference?.emojiMode,
    otherOutcomes: project.qualifyingTree?.questions?.flatMap((question) =>
      question.options?.filter((option) => option.label.toLowerCase() === 'otro')
        .map((option) => option.outcome) || []) }));
  process.exit(0);
}
assert(project.qualifyingTree?.questions?.length >= 3);
const before = project.promptVersion;
assert(before?.id);
const tree = structuredClone(project.qualifyingTree);
let changedOther = 0;
for (const question of tree.questions) {
  for (const option of question.options || []) {
    if (option.label.toLocaleLowerCase('es').trim() === 'otro') {
      option.outcome = 'handoff'; option.nextQuestionKey = null; changedOther += 1;
    }
  }
}
assert(changedOther >= 1);
assert(tree.questions.some((question) => question.options?.some((option) =>
  option.label === 'Accidentes Personales' && option.outcome === 'handoff')));
const fullName = project.leadCaptureFields?.find((field) => field.fieldKey === 'full_name');
assert(fullName?.required === true && fullName?.captureTiming === 'conversation_start');
const leadFields = project.leadCaptureFields.map((field) => ({
  fieldKey: field.fieldKey, customKey: field.customKey || null, label: field.label,
  enabled: field.enabled, required: field.required, captureTiming: field.captureTiming,
  blocksEarlyFlow: field.fieldKey === 'full_name' ? true : field.blocksEarlyFlow,
  reason: field.reason, valueType: field.valueType || 'text',
  choiceOptions: field.choiceOptions || [], isSensitive: field.isSensitive || false,
}));
console.log(JSON.stringify({ project: PROJECT, questions: tree.questions.length,
  otherToHandoff: changedOther, fullNameRequiredAtStart: true, catalogItems: fixture.length,
  publishedBefore: before.versionNumber, emojiBefore: project.stylePreference?.emojiMode || null }));
if (!process.argv.includes('--apply')) process.exit(0);

await mkdir('scripts/.qualification_backups', { recursive: true });
await writeFile(`scripts/.qualification_backups/prodeseg_test_${Date.now()}.json`,
  JSON.stringify({ project, published: before }, null, 2));
await call('save_qualifying_tree', { qualifying: tree });
await call('save_catalog_items', { items: fixture });
await call('save_lead_capture_fields', { fields: leadFields });
await call('save_style_preference', { stylePreference: { emojiMode: 'moderate' } });
const generated = await call('generate_bot_version');
const candidateId = generated.project?.promptVersion?.id;
assert(candidateId, 'Candidate not generated');
assert.equal(generated.project.promptVersion.status, 'candidate');
const compiled = generated.project.promptVersion.compiledPrompt || '';
assert(compiled.includes('Seguro Vehicular') && compiled.includes('Seguro Médico'),
  'Candidate must include the simulation catalog');
assert(compiled.includes('SIMULACIÓN: precio mensual ficticio.')
  && compiled.includes('SIMULACIÓN: rango mensual ficticio.'),
  'Fictitious prices must be visibly marked as simulations');
assert(generated.project.catalog?.items?.some((item) => item.name === 'Seguro Vehicular'),
  'Simulation catalog must be stored');
assert(generated.project.qualifyingTree.questions.every((question) =>
  (question.options || []).filter((option) => option.label.toLowerCase() === 'otro')
    .every((option) => option.outcome === 'handoff')));
assert(generated.project.leadCaptureFields.some((field) =>
  field.fieldKey === 'full_name' && field.required === true
  && field.captureTiming === 'conversation_start' && field.blocksEarlyFlow === true));
await call('publish_prompt_version', { promptVersionId: candidateId });
const published = (await call('get_project')).project;
assert.equal(published.promptVersion.id, candidateId);
assert.equal(published.promptVersion.status, 'published');
console.log(JSON.stringify({ published: true, version: published.promptVersion.versionNumber,
  questionCount: published.qualifyingTree.questions.length,
  catalogCount: fixture.length, emojiMode: 'moderate' }));
