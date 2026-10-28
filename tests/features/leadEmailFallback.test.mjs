import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { MARKER, patchWorkflow, targets } from '../../scripts/n8n_lead_email_fallback_2026-10-28.mjs';

// 2026-10-28: sin correo conectado la reserva perdía el correo que el cliente sí dio, porque el extractor
// lo lee de la confirmación y la plantilla de ese negocio no trae esa línea.
const load = (name) => JSON.parse(readFileSync(new URL(`../../n8n/workflows/${name}.json`, import.meta.url), 'utf8'));
const node = (workflow, name) => workflow.nodes.find((n) => n.name === name);

for (const target of targets) {
    test(`${target.name}: la consulta devuelve lead_email y la reserva lo usa solo si la confirmación no trae uno`, () => {
        const patched = patchWorkflow(structuredClone(load(target.name)), target);
        const query = node(patched, 'Does that appointment already exist?').parameters.query;
        assert.match(query, /as ya_tiene_cita,/);
        assert.match(query, /\) as lead_email\nfrom slot_capacity, slot_count;/);
        assert.match(query, new RegExp(`r\\.conversation_id = nullif\\(\\$${target.conversationParam}::text, ''\\)`), 'usa el parámetro de la conversación de este workflow');
        assert.match(query, /v\.field_key = 'email'/);
        const field = node(patched, 'create new appointment').parameters.fieldsUi.fieldValues.find((item) => item.fieldId === 'email');
        assert.equal(field.fieldValue,
            `={{ ${target.emailExpression} || $('Does that appointment already exist?').first().json.lead_email || null }}`);
        assert.equal(JSON.stringify(patchWorkflow(structuredClone(patched), target)), JSON.stringify(patched), 'idempotente');
        assert.ok(query.includes(MARKER));
    });
}

test('el parámetro de la conversación existe en la consulta de cada workflow', () => {
    for (const target of targets) {
        const params = node(load(target.name), 'Does that appointment already exist?').parameters.options.queryReplacement;
        assert.match(params, /conversation_id/, `${target.name}: la conversación va en queryReplacement`);
        const count = (params.match(/String\(/g) || []).length;
        assert.equal(count, target.conversationParam, `${target.name}: la conversación es el parámetro $${target.conversationParam}`);
    }
});
