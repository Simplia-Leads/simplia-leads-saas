import assert from 'node:assert/strict';
import test from 'node:test';
import createJiti from 'jiti';

const { classifyGlobalConversationIntent, acceptsHumanHandoff } = createJiti(import.meta.url)(
    '../../supabase/functions/_shared/qualification-intent.ts');

test('saludos normales y errores comunes reciben bienvenida', () => {
    for (const text of ['hola', 'ola', 'buenas', 'Buenos días']) {
        assert.equal(classifyGlobalConversationIntent(text), 'greeting', text);
    }
    assert.equal(classifyGlobalConversationIntent('Hola, ¿qué venden?'), 'other');
});

test('pedir una persona es distinto de pedir asesoría comercial', () => {
    for (const text of ['quiero hablar con un asesor', 'quiero ahbalr con un asesor',
        'queiro ahbarr con alguien', 'y mi asesor?', 'necesito una persona']) {
        assert.equal(classifyGlobalConversationIntent(text), 'human_request', text);
    }
    assert.equal(classifyGlobalConversationIntent('quiero asesoría para cotizar'), 'other');
});

test('una duda ofrece seguimiento; la aceptación requiere una oferta vigente', () => {
    assert.equal(classifyGlobalConversationIntent('no entiendo'), 'human_doubt');
    assert.equal(acceptsHumanHandoff('sí'), true);
    assert.equal(acceptsHumanHandoff('claro, gracias'), true);
    assert.equal(acceptsHumanHandoff('no gracias'), false);
});

const { extractPersonName, looksLikeInformationRequest } = createJiti(import.meta.url)(
    '../../supabase/functions/_shared/qualification-intent.ts');

test('2026-10-13: un mensaje que no es un nombre nunca se guarda como nombre', () => {
    assert.equal(extractPersonName('quiero ifnoracion').name, null);
    assert.equal(extractPersonName('quiero información').name, null);
    assert.equal(extractPersonName('hola buenas').name, null);
    assert.equal(extractPersonName('¿qué seguros tienen?').name, null);
    assert.equal(extractPersonName('justin gomez').name, 'justin gomez');
    assert.equal(extractPersonName('Me llamo Ana Pérez').name, 'Ana Pérez');
    assert.equal(extractPersonName('María de la Cruz').name, 'María de la Cruz');
    assert.equal(extractPersonName('Justin').singleName, true);
});

test('2026-10-13: preguntas sin signo de interrogación cuentan como consulta', () => {
    for (const text of ['a cuanto esta el seguro vehicular', 'que es el seguro ese que dice de hoagr etc', '¿Cubre robo?', 'precio del seguro médico']) {
        assert.equal(looksLikeInformationRequest(text), true, text);
    }
    for (const text of ['vehicular', 'justin gomez', 'quiero hablar con un asesor', 'Quito']) {
        assert.equal(looksLikeInformationRequest(text), false, text);
    }
});

test('2026-10-13: «quiero información» es una consulta; «quiero cotizar» no', () => {
    assert.equal(looksLikeInformationRequest('quiero información'), true);
    assert.equal(looksLikeInformationRequest('quiero ifnoracion'), true);
    assert.equal(looksLikeInformationRequest('quiero cotizar'), false);
});

const { wantsAnotherBooking } = createJiti(import.meta.url)(
    '../../supabase/functions/_shared/qualification-intent.ts');

test('2026-10-14: después de agendar solo una nueva reserva reabre la calificación', () => {
    for (const text of ['quiero agendar otra reunión', 'necesito otra cita', 'quisiera una nueva reunión',
        'reservar otra para mi esposa', 'una cita para mi hijo también']) {
        assert.equal(wantsAnotherBooking(text), true, text);
    }
    for (const text of ['quiero cancelar mi reunión', '1', 'gracias', '¿a qué hora era mi reunión?',
        'quiero cambiar la otra reunión', 'reagendar mi cita', 'sí, confirmo']) {
        assert.equal(wantsAnotherBooking(text), false, text);
    }
});
