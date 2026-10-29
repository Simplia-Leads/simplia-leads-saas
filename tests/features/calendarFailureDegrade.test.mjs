import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { MARKER, patchWorkflow } from '../../scripts/n8n_calendar_failure_degrade_2026-10-28.mjs';

// 2026-10-28: con la suscripción de Microsoft vencida (Test 4) `Create an event` devolvía 404, la ejecución se
// cortaba y la reserva no se guardaba aunque el cliente ya tenía la confirmación. Ahora el nodo no es fatal.
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
const original = JSON.parse(readFileSync(new URL('../../n8n/workflows/reuniones.json', import.meta.url), 'utf8'));
const node = (workflow, name) => workflow.nodes.find((n) => n.name === name);
const patched = patchWorkflow(structuredClone(original));
const code = node(patched, 'Create an event').parameters.jsCode;

const variables = (extra = {}) => ({
    scheduling_mode: 'real', calendar_provider: 'microsoft', organization_id: 'org-1', project_id: 'proj-1', conversation_id: 77,
    url_chatwoot: 'https://chatwoot.test/api/v1/accounts/1/', chatwoot_api_token: 'token', bot_runtime_secret: 'secret',
    microsoft_tenant_id: 't', microsoft_client_id: 'c', microsoft_client_secret: 's', microsoft_refresh_token: 'r', ...extra,
});
const extracted = { output: { business_timezone: 'America/Guayaquil', start_event: '2026-11-12T10:00:00', end_event: '2026-11-12T10:30:00',
    titulo_reunion: 'Reunión con Ana', descripcion: 'x', correo: 'ana@example.com', NombreCompleto: 'Ana' } };

const run = async (httpRequest, vars = variables()) => {
    const $ = (name) => ({ first: () => ({ json: name === 'Variables' ? vars : extracted }) });
    return new AsyncFunction('$', code).call({ helpers: { httpRequest } }, $);
};

test('el parche se aplica una sola vez y deja JavaScript válido', () => {
    assert.ok(code.includes(MARKER));
    assert.equal(JSON.stringify(patchWorkflow(structuredClone(patched))), JSON.stringify(patched), 'idempotente');
    const metadata = node(patched, 'create new appointment').parameters.fieldsUi.fieldValues.find((item) => item.fieldId === 'metadata').fieldValue;
    assert.match(metadata, /calendar_error: \$\('Create an event'\)\.first\(\)\.json\.calendar_error \|\| undefined/);
});

test('si el proveedor falla: evento vacío, aviso al cliente, nota privada y registro del fallo', async () => {
    const calls = [];
    const httpRequest = async (request) => {
        calls.push(request);
        if (/login\.microsoftonline\.com/.test(request.url)) throw new Error('Request failed with status code 404');
        return {};
    };
    const out = await run(httpRequest);
    assert.equal(out[0].json.simulated, true);
    assert.match(out[0].json.calendar_error, /404/);
    assert.equal(out[0].json.id, null);
    assert.equal(out[0].json.hangoutLink, '');
    const chat = calls.filter((c) => /conversations\/77\/messages/.test(c.url)).map((c) => JSON.parse(c.body));
    assert.equal(chat.length, 2);
    assert.equal(chat[0].private, false);
    assert.match(chat[0].content, /un asesor le compartirá el enlace/);
    assert.equal(chat[1].private, true);
    assert.match(chat[1].content, /La reunión SÍ quedó registrada/);
    assert.match(chat[1].content, /Integraciones/);
    const record = calls.find((c) => /qualification-runtime-api/.test(c.url));
    assert.equal(record.headers['x-bot-runtime-secret'], 'secret');
    const body = JSON.parse(record.body);
    assert.deepEqual([body.action, body.provider, body.organizationId, body.conversationId], ['record_calendar_failure', 'microsoft', 'org-1', '77']);
});

test('los avisos nunca rompen el guardado: si Chatwoot y el registro también fallan, igual se devuelve el evento vacío', async () => {
    const out = await run(async () => { throw new Error('sin red'); });
    assert.equal(out[0].json.simulated, true);
    assert.match(out[0].json.calendar_error, /sin red/);
});

test('si el proveedor funciona, el evento se crea como siempre y no se avisa nada', async () => {
    const calls = [];
    const httpRequest = async (request) => {
        calls.push(request);
        if (/login\.microsoftonline\.com/.test(request.url)) return { access_token: 'abc' };
        return { id: 'evt-1', webLink: 'https://outlook/evt', onlineMeeting: { joinUrl: 'https://teams/join' }, organizer: { emailAddress: { address: 'dueno@negocio.com' } } };
    };
    const out = await run(httpRequest);
    assert.equal(out[0].json.id, 'evt-1');
    assert.equal(out[0].json.hangoutLink, 'https://teams/join');
    assert.equal(out[0].json.calendar_error, undefined);
    assert.equal(calls.filter((c) => /conversations|qualification-runtime-api/.test(c.url)).length, 0, 'sin avisos');
});

test('sin correo ni calendario conectados (no_email) el nodo ni lo intenta', async () => {
    let called = 0;
    const out = await run(async () => { called += 1; return {}; }, variables({ scheduling_mode: 'no_email' }));
    assert.equal(out[0].json.simulated, true);
    assert.equal(called, 0);
});
