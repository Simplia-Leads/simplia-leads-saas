import assert from 'node:assert/strict';
import test from 'node:test';
import createJiti from 'jiti';

const { classifyGlobalConversationIntent, acceptsHumanHandoff, acceptsAdvanceOffer } = createJiti(import.meta.url)(
    '../../supabase/functions/_shared/qualification-intent.ts');

test('saludos normales y errores comunes reciben bienvenida', () => {
    for (const text of ['hola', 'ola', 'buenas', 'Buenos días']) {
        assert.equal(classifyGlobalConversationIntent(text), 'greeting', text);
    }
    assert.equal(classifyGlobalConversationIntent('Hola, ¿qué venden?'), 'other');
});

test('2026-10-23: una aceptación conversacional inicia P1 solo tras una oferta vigente', () => {
    for (const text of ['dale', 'a ver dale', 'bueno sí', 'pues adelante', 'entonces continuemos']) {
        assert.equal(acceptsAdvanceOffer(text), true, text);
    }
    for (const text of ['no', 'tal vez', 'a ver qué ofrecen', 'sí, pero no quiero']) {
        assert.equal(acceptsAdvanceOffer(text), false, text);
    }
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

test('2026-11-30: «sí claro» o «sí, avísele» aceptan la oferta de una persona; un «sí» con otra cosa no', () => {
    // El asistente pregunta «¿desea que le avise?» y el cliente contesta como habla. Hasta hoy solo
    // valía un «sí» pelado: «sí claro» no derivaba, el cliente creía que lo habían pasado con alguien y
    // nadie recibía el aviso.
    for (const text of ['sí claro', 'sí, avísele', 'sí por favor avísenme', 'claro que sí', 'ok, que me contacten',
        'sí, por favor', 'dale, gracias', 'por supuesto', 'si, avisele por favor', 'sí, que me llamen', 'listo, avísele']) {
        assert.equal(acceptsHumanHandoff(text), true, text);
    }
    // Un «sí» que responde OTRA cosa o que pospone no es aceptar: derivar ahí sacaría a un asesor de su
    // trabajo por nada.
    for (const text of ['sí, ¿cuánto cuesta?', 'sí pero mañana', 'no gracias', 'sí, el vehicular', 'sí luego',
        'no', 'todavía no', 'sí, más tarde', 'claro que no', 'sí, quiero agendar para el viernes a las 10',
        'sí, mi nombre es Ana Pérez']) {
        assert.equal(acceptsHumanHandoff(text), false, text);
    }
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

const { classifyFirstMessage } = createJiti(import.meta.url)(
    '../../supabase/functions/_shared/qualification-intent.ts');

test('2026-10-14: la bienvenida solo va cuando el primer mensaje no trae intención', () => {
    for (const text of ['hola', 'Holaaa', 'buenas tardes', 'info', 'quiero información', 'Hola, quisiera más información',
        'una consulta', '👋', '?', 'hola, ¿qué tal?', 'buenos días, necesito ayuda', 'hay alguien?']) {
        assert.equal(classifyFirstMessage(text), 'greeting', text);
    }
    for (const text of ['¿qué hacen?', 'hola, a qué se dedican', '¿Qué ofrecen?', 'quiénes son', 'qué servicios tienen',
        'buenas, ¿en qué me pueden ayudar?']) {
        assert.equal(classifyFirstMessage(text), 'about', text);
    }
    for (const text of ['quiero agendar una reunión', 'Hola, quisiera una cita', 'necesito reservar un turno',
        '¿puedo agendar para mañana?', 'quiero coordinar una reunión']) {
        assert.equal(classifyFirstMessage(text), 'booking', text);
    }
    for (const text of ['¿cuánto cuesta el seguro vehicular?', 'información del seguro médico', 'quiero un seguro para mi carro',
        '¿cuánto cuesta la cita?', 'qué seguros tienen', 'hola, ¿cubren hospitalización?']) {
        assert.equal(classifyFirstMessage(text), 'intent', text);
    }
});

const { looksLikeConfusion, parsePersonNameParts, wantsToDeclineField, normalizePhone } = createJiti(import.meta.url)(
    '../../supabase/functions/_shared/qualification-intent.ts');

test('2026-10-15: no entender una pregunta filtro no es elegir «Otro»', () => {
    for (const text of ['comoq ue es esto', 'pero apra que o que es esto', 'no entiendo', 'como?', '¿para qué es esto?', 'explícame']) {
        assert.equal(looksLikeConfusion(text), true, text);
    }
    for (const text of ['De vida', 'quiero el vehicular', 'para mi mama', '2']) assert.equal(looksLikeConfusion(text), false, text);
});

test('2026-10-15: el nombre por partes se entiende', () => {
    assert.deepEqual(parsePersonNameParts('jaime'), { full: null, first: 'Jaime', last: null });
    assert.deepEqual(parsePersonNameParts('cevalos es mi apellido'), { full: null, first: null, last: 'Cevalos' });
    assert.deepEqual(parsePersonNameParts('mi apellido es cevallos'), { full: null, first: null, last: 'Cevallos' });
    assert.equal(parsePersonNameParts('jaime cevallos').full, 'Jaime Cevallos');
    assert.equal(parsePersonNameParts('Me llamo Ana de la Cruz').full, 'Ana de la Cruz');
    assert.deepEqual(parsePersonNameParts('quiero información'), { full: null, first: null, last: null });
});

test('2026-10-15: teléfono por país del negocio y datos opcionales que se saltan', () => {
    for (const bad of ['0000000000', '09934234234', '098653123656', 'es para mi mama', 'no']) assert.equal(normalizePhone(bad, 'EC'), null, bad);
    assert.equal(normalizePhone('980267533', 'EC'), '0980267533');
    assert.equal(normalizePhone('0991234567', 'EC'), '0991234567');
    assert.equal(normalizePhone('+593 99 123 4567', 'EC'), '+593991234567');
    assert.equal(normalizePhone('+1 415 555 0101', 'EC'), '+14155550101');
    assert.equal(normalizePhone('612345678', 'ES'), '612345678', 'otros países: forma genérica');
    for (const text of ['no', 'no tengo', 'paso', 'después', 'prefiero no']) assert.equal(wantsToDeclineField(text), true, text);
    assert.equal(wantsToDeclineField('0991234567'), false);
});

test('2026-10-27: pedir agendar se reconoce aunque venga mal escrito (deshace una derivación)', () => {
    const { wantsToBook } = createJiti(import.meta.url)('../../supabase/functions/_shared/qualification-intent.ts');
    for (const text of ['agendar cita quiro', 'quiero ahendar cita', 'ya pues agedame', 'agendame porfa', 'quiero una cita']) {
        assert.equal(wantsToBook(text), true, text);
    }
    for (const text of ['orientacon', 'hola', 'que hacen?', 'Necesito orientación primero', 'gracias']) {
        assert.equal(wantsToBook(text), false, text);
    }
});

test('2026-10-28: un rechazo largo que nombra el dato también se salta (teléfono opcional)', () => {
    for (const text of ['Prefiero no dar mi número de teléfono.', 'ya te dije que prefiero no dar mi número', 'No quiero dar mi correo',
        'no voy a compartir mi celular', 'Entiendo, pero prefiero no dar mi teléfono']) {
        assert.equal(wantsToDeclineField(text), true, text);
    }
    for (const text of ['¿por qué piden mi teléfono?', '0991234567', 'no sé si tengo cita', 'quiero agendar para el viernes',
        'mi número es 0991234567', 'no quiero esa sede']) {
        assert.equal(wantsToDeclineField(text), false, text);
    }
});

test('2026-10-28: sin preguntas filtro, solo un «sí» o pedir agendar inicia los datos', () => {
    const { acceptsBookingConsent } = createJiti(import.meta.url)('../../supabase/functions/_shared/qualification-intent.ts');
    for (const text of ['sí', 'Si, claro', 'dale', 'claro, con gusto', 'ok', 'por favor', 'a ver, sí']) {
        assert.equal(acceptsBookingConsent(text), true, text);
    }
    for (const text of ['no', 'no gracias', 'sí, ¿y cuánto cuesta?', 'sí pero luego', 'Juan Pérez 0991234567',
        'qué seguros tienen', 'hola', 'quiero un seguro de vida para toda mi familia y mis hijos']) {
        assert.equal(acceptsBookingConsent(text), false, text);
    }
});
