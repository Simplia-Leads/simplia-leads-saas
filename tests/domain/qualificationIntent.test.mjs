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
