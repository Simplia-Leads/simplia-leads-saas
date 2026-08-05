// Las descripciones de "cuándo usa el bot cada plantilla" existen porque el
// selector solo mostraba el nombre técnico y era imposible saber qué momento
// gobierna cada una. El 2026-08-04 eso costó una confusión real: se editó
// PLANTILLA_BIENVENIDA y el bot siguió usando PLANTILLA_BIENVENIDA_SIN_DATOS
// (la correcta para un lead sin datos), y pareció que el cambio no se aplicaba.
//
// Estos tests protegen lo que hace útil a esa tabla: que cubra las plantillas
// que de verdad existen en el prompt y que las que se confunden entre sí digan
// cosas distintas.
import assert from 'node:assert/strict';
import test from 'node:test';
import createJiti from 'jiti';

const jiti = createJiti(import.meta.url);
const { TEMPLATE_USAGE_HINTS } = jiti('../../src/features/sales-assistant/domain/botSettings.ts');

// Nombres tomados del prompt publicado real de un negocio de reuniones.
const EN_EL_PROMPT = [
    'PLANTILLA_AGRADECIMIENTO_LIMITADO', 'PLANTILLA_AGRADECIMIENTO_UTIL', 'PLANTILLA_BIENVENIDA',
    'PLANTILLA_BIENVENIDA_CON_DATOS', 'PLANTILLA_BIENVENIDA_FALTAN_DATOS', 'PLANTILLA_BIENVENIDA_SIN_DATOS',
    'PLANTILLA_CANCELACION_ABORTADA', 'PLANTILLA_CLIENTE_INTERESADO', 'PLANTILLA_CLIENTE_TIENE_DUDAS',
    'PLANTILLA_CONFIRMACION', 'PLANTILLA_CONFIRMACION_REUNION', 'PLANTILLA_CONSULTA_SIN_REUNIONES',
    'PLANTILLA_CONSULTA_UNA_REUNION', 'PLANTILLA_CONSULTA_VARIAS_REUNIONES', 'PLANTILLA_DATOS_CITA',
    'PLANTILLA_DATOS_REUNION', 'PLANTILLA_DATOS_REUNION_INCOMPLETOS', 'PLANTILLA_DIA_NO_HABIL',
    'PLANTILLA_EQUIVOCACION_CHAT', 'PLANTILLA_FECHA_PASADA', 'PLANTILLA_HORA_FUERA_DE_ATENCION',
    'PLANTILLA_HORA_NO_EN_PUNTO', 'PLANTILLA_HORA_OCUPADA', 'PLANTILLA_LENGUAJE_OFENSIVO_CIERRE',
    'PLANTILLA_LISTADO_REUNIONES_PARA_CANCELAR', 'PLANTILLA_LOPDP', 'PLANTILLA_MOSTRAR_HORARIOS',
    'PLANTILLA_NO_AGENDAR_HOY', 'PLANTILLA_NO_APLICA', 'PLANTILLA_NO_AYUDA', 'PLANTILLA_NO_INTERES',
    'PLANTILLA_NUMERO_OBLIGATORIO', 'PLANTILLA_PEDIR_UBICACION_REUNION',
];

test('toda plantilla del prompt real tiene descripción', () => {
    const faltan = EN_EL_PROMPT.filter((name) => !TEMPLATE_USAGE_HINTS[name]);
    assert.deepEqual(faltan, [], `sin descripción: ${faltan.join(', ')}`);
});

test('las cuatro plantillas de bienvenida se distinguen entre sí', () => {
    // Son las que causaron la confusión: si dos dijeran lo mismo, el selector
    // volvería a no ayudar a elegir.
    const bienvenidas = [
        'PLANTILLA_BIENVENIDA',
        'PLANTILLA_BIENVENIDA_CON_DATOS',
        'PLANTILLA_BIENVENIDA_SIN_DATOS',
        'PLANTILLA_BIENVENIDA_FALTAN_DATOS',
    ].map((name) => TEMPLATE_USAGE_HINTS[name]);
    assert.equal(new Set(bienvenidas).size, 4, 'hay descripciones repetidas entre las bienvenidas');
});

test('ninguna descripción está vacía ni repite el nombre técnico', () => {
    for (const [name, hint] of Object.entries(TEMPLATE_USAGE_HINTS)) {
        assert.ok(hint.trim().length >= 15, `descripción demasiado corta en ${name}`);
        assert.ok(!hint.includes('PLANTILLA_'), `${name} repite el nombre técnico en vez de explicar cuándo se usa`);
    }
});

test('las dos confirmaciones avisan de que disparan efectos, no solo texto', () => {
    // Editarlas mal rompe el agendamiento entero, así que la descripción debe
    // dejar claro que no son un mensaje cualquiera.
    assert.match(TEMPLATE_USAGE_HINTS.PLANTILLA_CONFIRMACION, /registro|etiqueta/i);
    assert.match(TEMPLATE_USAGE_HINTS.PLANTILLA_CONFIRMACION_REUNION, /Calendar|correo/i);
});
