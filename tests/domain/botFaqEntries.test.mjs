// El editor de FAQs de Asistente de Ventas no cambia el contrato con el backend: sigue
// guardando UN campo de texto. Lo que se comprueba aquí es que la conversión
// entre ese texto y los pares editables no pierda ni corrompa datos, incluida la
// forma "unida por comas" con la que el backend devuelve un array guardado.
import assert from 'node:assert/strict';
import test from 'node:test';
import createJiti from 'jiti';

const jiti = createJiti(import.meta.url);
const { parseFaqEntries, serializeFaqEntries, faqEntryIsComplete } = jiti('../../src/features/sales-assistant/domain/botSettings.ts');

test('lee el formato real del backend cuando une un array con comas', () => {
    const guardado = '¿Qué hace Simplia? Respuesta: consultoría en IA., ¿Qué automatiza? Respuesta: ventas, cobranzas y citas.';
    const entries = parseFaqEntries(guardado);
    assert.equal(entries.length, 2);
    assert.equal(entries[0].question, '¿Qué hace Simplia?');
    assert.equal(entries[0].answer, 'consultoría en IA.');
    // La respuesta lleva comas: no deben partir la FAQ en pedazos.
    assert.equal(entries[1].question, '¿Qué automatiza?');
    assert.equal(entries[1].answer, 'ventas, cobranzas y citas.');
});

test('lee el formato por líneas, que es el que entiende el compilador del prompt', () => {
    const entries = parseFaqEntries('¿Precio? Respuesta: desde $149.\n¿Horario? Respuesta: 09:00 a 18:00.');
    assert.equal(entries.length, 2);
    assert.equal(entries[1].answer, '09:00 a 18:00.');
});

test('acepta viñetas y "Respuesta" con mayúsculas o espacios raros', () => {
    const entries = parseFaqEntries('- ¿Envían a domicilio?   RESPUESTA :   Sí, a todo el país.');
    assert.deepEqual(entries, [{ question: '¿Envían a domicilio?', answer: 'Sí, a todo el país.' }]);
});

test('serializa una FAQ por línea: es lo único que el backend cuenta como varias', () => {
    const texto = serializeFaqEntries([
        { question: '¿Precio?', answer: 'desde $149.' },
        { question: '¿Horario?', answer: '09:00 a 18:00.' },
    ]);
    assert.equal(texto, '¿Precio? Respuesta: desde $149.\n¿Horario? Respuesta: 09:00 a 18:00.');
    assert.equal(texto.split('\n').length, 2);
});

test('ida y vuelta sin pérdida, incluso partiendo del formato con comas', () => {
    const original = '¿A? Respuesta: uno, dos y tres., ¿B? Respuesta: cuatro.';
    const entries = parseFaqEntries(original);
    assert.deepEqual(parseFaqEntries(serializeFaqEntries(entries)), entries);
});

test('descarta las filas a medio llenar al guardar', () => {
    const texto = serializeFaqEntries([
        { question: '¿Completa?', answer: 'sí.' },
        { question: '¿Sin respuesta?', answer: '   ' },
        { question: '', answer: 'sin pregunta' },
    ]);
    assert.equal(texto, '¿Completa? Respuesta: sí.');
});

test('faqEntryIsComplete exige pregunta y respuesta', () => {
    assert.equal(faqEntryIsComplete({ question: '¿A?', answer: 'b' }), true);
    assert.equal(faqEntryIsComplete({ question: '¿A?', answer: '  ' }), false);
    assert.equal(faqEntryIsComplete({ question: '', answer: 'b' }), false);
});

test('texto vacío no produce filas fantasma', () => {
    assert.deepEqual(parseFaqEntries(''), []);
    assert.deepEqual(parseFaqEntries('   \n  '), []);
    assert.equal(serializeFaqEntries([]), '');
});
