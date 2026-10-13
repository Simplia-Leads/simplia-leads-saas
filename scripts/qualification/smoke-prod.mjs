// Run with `node --env-file=.env --env-file=.env.qa scripts/qualification/smoke-prod.mjs`.
// Read-only smoke of the distinct payment directions and lead files.
import assert from 'node:assert/strict';

const base = 'https://imfgvtcqisknzuyzhsur.supabase.co';
const anon = process.env.VITE_SUPABASE_ANON_KEY;
assert(anon, 'VITE_SUPABASE_ANON_KEY is required');

// Invalid input cannot create a checkout intent. It must reach normal validation,
// rather than the temporary global 503 that was introduced by mistake.
const checkout = await fetch(`${base}/functions/v1/payments-onboarding-api`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', apikey: anon, authorization: `Bearer ${anon}` },
  body: JSON.stringify({ action: 'create_checkout_intent' }),
});
const checkoutBody = await checkout.text();
assert.notEqual(checkout.status, 503, `checkout still paused: ${checkoutBody.slice(0, 200)}`);
assert.match(checkoutBody, /Nombre del negocio obligatorio/i);
assert(!/próximamente|collection.enabled/i.test(checkoutBody));

const files = await fetch(`${base}/functions/v1/lead-file-upload-api?token=invalid`);
assert.equal(files.status, 503);
assert.match(await files.text(), /deshabilitada/i);

for (const site of [
  'https://simplia-leads-saas.gerencia-49f.workers.dev',
  'https://leads.simpliaconsulting.com',
]) {
  const response = await fetch(`${site}/checkout?smoke=${Date.now()}`, {
    headers: { 'cache-control': 'no-cache' },
  });
  assert.equal(response.status, 200);
  const html = await response.text();
  const entry = html.match(/src="([^"]+index-[^"]+\.js)"/)?.[1];
  assert(entry, `${site} has no app entry`);
  const entryCode = await (await fetch(new URL(entry, site))).text();
  assert.match(entryCode, /CheckoutPage-[A-Za-z0-9_-]+\.js/, `${site} checkout route is unavailable`);
  assert.doesNotMatch(entryCode, /CheckoutComingSoonPage/);
  const integrationsChunk = entryCode.match(/IntegrationsPage-[A-Za-z0-9_-]+\.js/)?.[0];
  assert(integrationsChunk, `${site} integrations route is unavailable`);
  const integrations = await (await fetch(`${site}/assets/${integrationsChunk}`)).text();
  assert.match(integrations, /Próximamente podrás configurar anticipos/);
  assert.doesNotMatch(integrations, /Métodos de pago que ofreces/);
  console.log(`${site}: checkout normal, Cobros en el chat próximamente`);
}

if (process.env.SUPABASE_SERVICE_ROLE) {
  const response = await fetch(`${base}/rest/v1/organization_payment_settings?select=enabled`, {
    headers: { apikey: process.env.SUPABASE_SERVICE_ROLE, authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE}` },
  });
  assert.equal(response.status, 200);
  assert((await response.json()).every((row) => row.enabled === false), 'chat Cobros has an enabled business');
}

if (process.env.N8N_API_KEY) {
  const response = await fetch('https://n8n-padre.simpliaconsulting.com/api/v1/workflows/AxLLw9gXslVlv4Mn', {
    headers: { 'X-N8N-API-KEY': process.env.N8N_API_KEY },
  });
  assert.equal(response.status, 200);
  const workflow = await response.json();
  const node = (name) => workflow.nodes.find((item) => item.name === name);
  assert.equal(node('PAYMENT_GATE').parameters.conditions.conditions[0].leftValue, '={{ false }}');
  assert(node('RENDER_PROMPT_FROM_DB').parameters.jsCode.includes('CHAT_COBROS_PAUSED_2026_10_12'));
}

console.log('SaaS checkout active; chat Cobros and lead file intake paused');
