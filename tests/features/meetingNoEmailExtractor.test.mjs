import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { MARKER, NEW, OLD, patchWorkflow } from '../../scripts/n8n_meeting_no_email_extractor_2026-10-28.mjs';
import { NEW as LONG_DATE_NEW, OLD as LONG_DATE_OLD } from '../../scripts/n8n_meeting_confirmation_long_date_2026-11-05.mjs';

// Sin correo ni calendario conectados (modo `no_email`, §66) BOT_PARSE_RESPONSE quita «Plataforma» e
// «Invitación enviada a» de la confirmación, y el extractor las exigía: la reunión confirmada al
// cliente no se guardaba (VISIT360, 2026-10-28). Textos tomados de ejecuciones reales de n8n.
const withoutEmail = 'Listo, Valeria Ortiz. Su reunión ha sido registrada correctamente.\n📅 Reunión agendada:\n2026-10-29 a las 10:00, hora de Quito, Ecuador\n📅 Para el equipo:\n2026-10-29 a las 10:00, hora del negocio\n• Identificación: \n• Edad: \n• Ciudad: Quito\n• Número celular: 0991234567\nInicio del evento: 2026-10-29T10:00:00-05:00\nFin del evento: 2026-10-29T10:30:00-05:00\nDescripcion: Reunión comercial.\n\nUn asesor le compartirá el enlace de la reunión antes de la hora.';
const withGoogle = '✅ 📅 Listo, Ana Pérez. Su reunión ha sido registrada correctamente.  \n📅 Reunión agendada:  \n2026-10-29 a las 10:00, hora de Quito, Ecuador  \n📅 Para el equipo:  \n2026-10-29 a las 10:00, hora del negocio  \n• Ciudad: Quito  \n• Correo electrónico: soporte@simpliaconsulting.com  \n🎥 Plataforma: Google Meet  \n📩 Invitación enviada a: soporte@simpliaconsulting.com  \nInicio del evento: 2026-10-29T10:00:00-05:00  \nFin del evento: 2026-10-29T10:15:00-05:00  \nDescripcion: Reunión.';
const talkingAbout = 'Su reunión ha sido registrada correctamente; si quiere cambiarla dígamelo.';

const extractorOf = (workflow) => workflow.nodes.find((n) => n.name === 'EXTRACT_CONFIRMATION_TEMPLATE').parameters.jsCode;
// El inventario ya trae el parche desde que se desplegó: la versión «de antes» se reconstruye revirtiéndolo.
const original = JSON.parse(readFileSync(new URL('../../n8n/workflows/reuniones.json', import.meta.url), 'utf8'));
const extractorNode = original.nodes.find((n) => n.name === 'EXTRACT_CONFIRMATION_TEMPLATE');
// El parche del 2026-11-05 tocó la misma línea: se revierte primero, para llegar a la versión que este archivo prueba.
extractorNode.parameters.jsCode = extractorNode.parameters.jsCode.replace(LONG_DATE_NEW, () => LONG_DATE_OLD);
if (extractorNode.parameters.jsCode.includes(MARKER)) {
    assert.equal(extractorNode.parameters.jsCode.split(NEW).length, 2, 'el bloque parcheado no se encuentra una sola vez');
    extractorNode.parameters.jsCode = extractorNode.parameters.jsCode.replace(NEW, () => OLD);
}

const run = (text, source) => {
    const vars = { business_timezone: 'America/Guayaquil', scheduling_mode: 'real', conversation_id: 1 };
    const $ = (name) => ({ first: () => ({ json: name === 'Variables' ? vars : {} }), all: () => [], item: { json: {} } });
    const items = [{ json: { message: { type: 'ai', data: { content: text } } } }];
    const out = new Function('$', '$input', '$json', '$items', '$now', source)($, { all: () => items, first: () => items[0] }, {}, () => [], {});
    return out[0].json;
};

test('el parche se aplica una sola vez y deja JavaScript válido', () => {
    const patched = patchWorkflow(structuredClone(original));
    assert.ok(extractorOf(patched).includes(MARKER));
    assert.equal(extractorOf(patchWorkflow(structuredClone(patched))), extractorOf(patched), 'idempotente');
});

test('reunión confirmada sin correo ni calendario: se reconoce y se extraen nombre, fecha y hora', () => {
    const source = extractorOf(patchWorkflow(structuredClone(original)));
    const result = run(withoutEmail, source);
    assert.equal(result.has_confirmation_block, true);
    assert.equal(result.output.full_name, 'Valeria Ortiz');
    assert.equal(result.output.appointment_date, '2026-10-29');
    assert.equal(result.output.appointment_time, '10:00');
});

test('antes del parche esa confirmación no se reconocía (reproduce el fallo)', () => {
    assert.equal(run(withoutEmail, extractorOf(original)).has_confirmation_block, false);
});

test('con Google conectado nada cambia', () => {
    const before = run(withGoogle, extractorOf(original));
    const after = run(withGoogle, extractorOf(patchWorkflow(structuredClone(original))));
    assert.equal(after.has_confirmation_block, true);
    assert.deepEqual(after.output, before.output);
});

test('hablar de la confirmación sin confirmar no crea una reserva', () => {
    const source = extractorOf(patchWorkflow(structuredClone(original)));
    assert.equal(run(talkingAbout, source).has_confirmation_block, false);
    assert.equal(run('Para el 29 de octubre a las 10:00 tengo cupo. ¿Confirma?', source).has_confirmation_block, false);
});
