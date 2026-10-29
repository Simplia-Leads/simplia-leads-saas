import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import createJiti from 'jiti';

// 2026-10-28: el correo y el calendario son opcionales, así que el negocio puede desconectarlos desde la app.
// La clave de OpenAI del bot NO: sin ella el asistente no funciona.
const { PROVIDER_SECRET_KEYS, providersAfterDisconnect, resolveSchedulingMode } = createJiti(import.meta.url)(
    '../../supabase/functions/_shared/scheduling-integration.ts');

test('desconectar un proveedor borra solo sus claves y jamás la de OpenAI', () => {
    assert.deepEqual(PROVIDER_SECRET_KEYS.google, ['google_calendar_client_id', 'google_calendar_client_secret', 'google_oauth_refresh_token']);
    assert.deepEqual(PROVIDER_SECRET_KEYS.microsoft, ['microsoft_client_id', 'microsoft_client_secret', 'microsoft_tenant_id', 'microsoft_oauth_refresh_token']);
    const all = [...PROVIDER_SECRET_KEYS.google, ...PROVIDER_SECRET_KEYS.microsoft];
    assert.equal(new Set(all).size, all.length, 'ninguna clave pertenece a los dos proveedores');
    assert.ok(all.every((key) => !/openai/i.test(key)), 'nunca la clave de OpenAI');
    assert.ok(PROVIDER_SECRET_KEYS.google.every((key) => !key.startsWith('microsoft_')) && PROVIDER_SECRET_KEYS.microsoft.every((key) => !key.startsWith('google_')));
});

test('al desconectar uno, el otro pasa a ser el activo solo si sigue conectado', () => {
    const both = { emailProvider: 'google', calendarProvider: 'google' };
    assert.deepEqual(providersAfterDisconnect(both, 'google', true), { emailProvider: 'microsoft', calendarProvider: 'microsoft' });
    assert.deepEqual(providersAfterDisconnect(both, 'google', false), both, 'sin otro conectado se conserva (queda sin correo)');
    assert.deepEqual(providersAfterDisconnect({ emailProvider: 'google', calendarProvider: 'microsoft' }, 'google', true),
        { emailProvider: 'microsoft', calendarProvider: 'microsoft' });
    assert.deepEqual(providersAfterDisconnect({ emailProvider: 'microsoft', calendarProvider: 'google' }, 'google', true),
        { emailProvider: 'microsoft', calendarProvider: 'microsoft' });
    assert.deepEqual(providersAfterDisconnect({ emailProvider: 'microsoft', calendarProvider: 'microsoft' }, 'google', true),
        { emailProvider: 'microsoft', calendarProvider: 'microsoft' }, 'desconectar el que no está activo no cambia nada');
});

test('sin ningún proveedor conectado el negocio pasa a agendar en modo «sin correo»', () => {
    const none = { googleCalendarConfigured: false, microsoftConfigured: false, emailProvider: 'google', calendarProvider: 'google' };
    assert.equal(resolveSchedulingMode('paid', none, 'meetings'), 'no_email');
    assert.equal(resolveSchedulingMode('paid', none, 'appointments'), 'no_email');
    const connected = { ...none, googleCalendarConfigured: true };
    assert.equal(resolveSchedulingMode('paid', connected, 'meetings'), 'real');
});

test('la acción existe en el backend y no toca la clave del bot ni exige correo para operar', () => {
    const source = readFileSync(new URL('../../supabase/functions/organization-integrations-api/index.ts', import.meta.url), 'utf8');
    const start = source.indexOf('if (action === "disconnect_email_calendar_provider")');
    assert.ok(start > 0, 'acción presente');
    const block = source.slice(start, source.indexOf('if (action === "save_pending_telegram")'));
    assert.match(block, /requireOrgAdmin\(profile\)/, 'solo el administrador del negocio');
    assert.match(block, /PROVIDER_SECRET_KEYS\[provider\]/);
    assert.match(block, /delete_organization_secret/);
    assert.doesNotMatch(block, /openai_api_key/);
    assert.match(block, /status: "disconnected"/);
    assert.match(block, /calendar_failure/);
});
