// Run with `node --env-file=.env scripts/qualification/smoke-prod.mjs`.
// Verifies only the paused public paths; does not create payments or files.
import assert from 'node:assert/strict';

const base = 'https://imfgvtcqisknzuyzhsur.supabase.co';
const anon = process.env.VITE_SUPABASE_ANON_KEY;
assert(anon, 'VITE_SUPABASE_ANON_KEY is required');
const payments = await fetch(`${base}/functions/v1/payments-onboarding-api`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: anon, authorization: `Bearer ${anon}` },
    body: JSON.stringify({ action: 'create_checkout_intent' }),
});
assert.equal(payments.status, 503);
assert.match(await payments.text(), /próximamente/i);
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
    const pausedChunk = entryCode.match(/CheckoutComingSoonPage-[A-Za-z0-9_-]+\.js/)?.[0];
    assert(pausedChunk, `${site} still routes to checkout payment UI`);
    const page = await (await fetch(`${site}/assets/${pausedChunk}`)).text();
    assert.match(page, /Pagos desde la app/);
    console.log(`${site}: checkout paused`);
}
console.log('payments and lead files: disabled');
