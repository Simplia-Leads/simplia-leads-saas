import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import createJiti from 'jiti';

// 2026-12-12: al conectar en pruebas dos negocios con fila `converted` en
// organization_trials (plan pagado, copiados sin secretos), `admin_save_chatwoot_credentials`
// respondió 400 «La API key temporal de OpenAI del bot es obligatoria para activar una cuenta demo».
// Causa: el handler trataba «existe una fila de prueba» como «está en prueba», y con esa misma
// pregunta decidía además arrancar la prueba (sync completo + start_organization_trial).
// Quién está en prueba lo decide una sola función: public.organization_plan_tier.

const { resolveOrgPlanTierOrThrow } = createJiti(import.meta.url)('../../supabase/functions/_shared/plan-tier.ts');

const fakeRpc = (result) => ({
    rpc: async (name, args) => {
        assert.equal(name, 'organization_plan_tier');
        assert.ok(args.p_organization_id);
        return result;
    },
});

test('el plan sale de organization_plan_tier; una prueba convertida es pagada', async () => {
    assert.equal(await resolveOrgPlanTierOrThrow(fakeRpc({ data: 'trial', error: null }), 'org-1'), 'trial');
    assert.equal(await resolveOrgPlanTierOrThrow(fakeRpc({ data: 'paid', error: null }), 'org-1'), 'paid');
    assert.equal(await resolveOrgPlanTierOrThrow(fakeRpc({ data: null, error: null }), 'org-1'), 'paid',
        'sin dato, pagado: la misma política que la función SQL');
});

test('si la RPC falla, lanza en vez de caer en «pagado»', async () => {
    await assert.rejects(
        resolveOrgPlanTierOrThrow(fakeRpc({ data: null, error: { message: 'timeout' } }), 'org-1'),
        /plan del negocio/,
        'activar un negocio en prueba como si pagara lo dejaría sin reloj de prueba',
    );
});

const source = readFileSync(new URL('../../supabase/functions/organization-integrations-api/index.ts', import.meta.url), 'utf8');
const start = source.indexOf('if (action === "admin_save_chatwoot_credentials")');
const end = source.indexOf('if (action === "', start + 10);
const handler = source.slice(start, end);

test('conectar Chatwoot decide «prueba» con el plan, nunca con la existencia de la fila', () => {
    assert.ok(start > 0 && end > start, 'el handler existe');
    assert.doesNotMatch(handler, /from\("organization_trials"\)/,
        'una fila `converted` es un negocio que ya paga: leer la tabla directo lo trataba como demo');
    assert.match(handler, /resolveOrgPlanTierOrThrow\(supabase, targetOrganizationId\)/);
});

test('la clave temporal del bot y el arranque de la prueba dependen de la misma decisión', () => {
    assert.match(handler, /else if \(isTrialActivation\)[\s\S]{0,400}obligatoria para activar una cuenta demo/);
    assert.match(handler, /if \(isTrialActivation\) \{[\s\S]{0,1200}syncAndStartTrial\(/);
    assert.match(handler, /dashboardActive: isTrialActivation \?/);
});
