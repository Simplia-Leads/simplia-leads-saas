// Conversaciones reales que fallaron, con sus mensajes literales. Regla: ningún fallo del bot se
// cierra sin su conversación aquí. Primero se comprueba que falla con el código anterior.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FLOWS, createConversation, loadFixture, models } from './simulator.mjs';

const prodeseg = loadFixture('real/prodeseg');
const test100 = loadFixture('real/test-100');
const test3 = loadFixture('real/test-3-leads-saas');

const extract = (text) => {
    const workflow = JSON.parse(readFileSync(new URL('../../n8n/workflows/reuniones.json', import.meta.url), 'utf8'));
    const source = workflow.nodes.find((node) => node.name === 'EXTRACT_CONFIRMATION_TEMPLATE').parameters.jsCode;
    const vars = { business_timezone: 'America/Guayaquil', scheduling_mode: 'no_email', conversation_id: 25 };
    const $ = (name) => ({ first: () => ({ json: name === 'Variables' ? vars : {} }), all: () => [], item: { json: {} } });
    const items = [{ json: { message: { type: 'ai', data: { content: text } } } }];
    return new Function('$', '$input', '$json', '$items', '$now', source)($, { all: () => items, first: () => items[0] }, {}, () => [], {})[0].json;
};

// Literal de la ejecución 93415 (testpayhone, sin correo, conversación 25): el cliente recibió «registrada» y no se guardó.
test('una reunión confirmada con la fecha en palabras se guarda, aunque el negocio no tenga correo', () => {
    const confirmed = extract('Listo, Valeria Ortiz. Su reunión ha sido registrada correctamente.\n📅 Reunión agendada:\njueves, 5 de noviembre de 2026 a las 10:30, hora de Quito, Ecuador\n📅 Para el equipo:\n2026-11-05 a las 10:30, hora del negocio\n• Identificación: no proporcionada\n• Edad: no proporcionada\n• Ciudad: Quito\n• alergias: no tengo alergias\n• Número celular: 0991234567\nInicio del evento: 2026-11-05T10:30:00-05:00\nFin del evento: 2026-11-05T11:00:00-05:00\nDescripcion: Reunión comercial para coordinar viaje a la Costa con presupuesto de 1500 dólares y pasaporte ecuatoriano.\n\nUn asesor le compartirá el enlace de la reunión antes de la hora.');
    assert.equal(confirmed.has_confirmation_block, true);
    assert.equal(confirmed.output.appointment_date, '2026-11-05');
    assert.equal(confirmed.output.appointment_time, '10:30');
    assert.equal(confirmed.output.full_name, 'Valeria Ortiz');
    assert.equal(extract('Su reunión ha sido registrada correctamente; si quiere cambiarla dígamelo.').has_confirmation_block, false,
        'hablar de la confirmación sin confirmar no reserva nada');
});

// El modelo lee todo el historial y puede repetir el producto anterior: manda lo que el cliente eligió.
const CONFIRMATIONS = {
    reuniones: 'Listo, Ana Pérez. Su reunión ha sido registrada correctamente.\n📅 Reunión agendada:\n2026-11-12 a las 10:00, hora de Quito, Ecuador\n📅 Para el equipo:\n2026-11-12 a las 10:00, hora del negocio\n• Producto de interés: Seguro Vehicular\n• Ciudad: Quito\n• Número celular: 0991234567\nInicio del evento: 2026-11-12T10:00:00-05:00\nFin del evento: 2026-11-12T10:30:00-05:00\nDescripcion: Reunión comercial.',
    citas: '✅ Hemos recibido todos sus datos, Ana Pérez, le agradecemos mucho.\n¡Su cita ha sido agendada con éxito!\nLe esperamos el jueves 12/11/2026 a las 10:00 en la sede Norte.\n• Producto de interés: Seguro Vehicular\n• Ciudad: Quito',
};
const productOf = (flow, product) => {
    const workflow = JSON.parse(readFileSync(new URL(`../../n8n/workflows/${flow}.json`, import.meta.url), 'utf8'));
    const source = workflow.nodes.find((node) => node.name === 'EXTRACT_CONFIRMATION_TEMPLATE').parameters.jsCode;
    const vars = { business_timezone: 'America/Guayaquil', scheduling_mode: 'no_email', conversation_id: 25,
        producto_valores: ['Seguro Vehicular', 'Seguro Médico'] };
    const $ = (name) => ({ first: () => ({ json: name === 'Variables' ? vars
        : name === 'QUALIFICATION_RUNTIME_ADVANCE' ? { product } : {} }), all: () => [], item: { json: {} } });
    const items = [{ json: { message: { type: 'ai', data: { content: CONFIRMATIONS[flow] } } } }];
    const result = new Function('$', '$input', '$json', '$items', '$now', source)($, { all: () => items, first: () => items[0] }, {}, () => [], {})[0].json;
    return result.output?.product ?? result.product ?? result.producto_interes;
};

const testpayhone = loadFixture('real/testpayhone');

for (const flow of FLOWS) {
    // Mapa de la conversación (2026-11-05): hallado recorriendo cada etapa con todo lo que un cliente escribe.
    test(`${flow}: PRODESEG, un «hola» en la Pregunta 2 no elige Seguro de Hogar`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.undecided });
        await conversation.send('Quiero una cotización');
        assert.equal(conversation.request.state.nodeKey, 'seguro_cotizacion');
        const after = await conversation.send('hola');
        assert.equal(conversation.request.status, 'active');
        assert.equal(after.nodeKey, 'seguro_cotizacion');
        assert.equal(after.captures.producto_interes, undefined);
        assert.match(after.text, /Con gusto seguimos/);
    });

    test(`${flow}: palabras comunes no eligen una opción por parecerse`, async () => {
        for (const message of ['quiero cambiar la hora', 'a esa hora no puedo']) {
            const conversation = createConversation({ fixture: prodeseg, flow, model: models.undecided });
            await conversation.send('Quiero una cotización');
            const after = await conversation.send(message);
            assert.equal(after.captures.producto_interes, undefined, message);
            assert.equal(conversation.request.status, 'active', message);
        }
        for (const message of ['otra cosa', 'es otra cosa', 'una cosa']) {
            const conversation = createConversation({ fixture: testpayhone, flow, model: models.undecided });
            await conversation.send('Quiero empezar con esto');
            const after = await conversation.send(message);
            assert.deepEqual(after.path, [], message);
            assert.equal(after.nodeKey, 'pregunta_1', message);
        }
    });

    test(`${flow}: «los dos» no elige la opción 2, y una opción de varias palabras no se elige por una sola en una frase larga`, async () => {
        const both = createConversation({ fixture: prodeseg, flow, model: models.undecided });
        await both.send('Quiero una cotización');
        const after = await both.send('los dos');
        assert.deepEqual(after.path.map((step) => step.nodeKey), ['intencion_principal']);
        const sentence = createConversation({ fixture: prodeseg, flow, model: models.undecided });
        await sentence.send('Quiero una cotización');
        const long = await sentence.send('ayer tuve un accidente con mi carro en la vía');
        assert.deepEqual(long.path.map((step) => step.nodeKey), ['intencion_principal'], 'lo decide el clasificador, no el parecido');
    });

    test(`${flow}: los errores de escritura de verdad se siguen entendiendo`, async () => {
        for (const [message, product] of [['vehciul', 'Seguro Vehicular'], ['veicular', 'Seguro Vehicular'],
            ['meidco', 'Seguro Médico'], ['hogra', 'Seguro de Hogar'], ['accidnetes', 'Seguro de Accidentes Personales']]) {
            const conversation = createConversation({ fixture: prodeseg, flow, model: models.none });
            await conversation.send('Quiero una cotización');
            const after = await conversation.send(message);
            assert.equal(after.captures.producto_interes, product, message);
        }
    });

    test(`${flow}: «persona» a secas pide una persona, no «Accidentes Personales»`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.undecided });
        await conversation.send('Quiero una cotización');
        const after = await conversation.send('persona');
        assert.equal(after.action, 'handoff');
        assert.equal(after.handoffReason, 'human_request');
        assert.equal(after.captures.producto_interes, undefined);
    });

    test(`${flow}: «para otra persona» es una respuesta, no pedir una persona`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.none });
        await conversation.send('Quiero cotizar un seguro médico');
        const after = await conversation.send('quiero para otra persona');
        assert.notEqual(conversation.request.status, 'handoff');
        assert.match(after.captures.necesidad_principal, /Seguro Médico para otra persona/);
    });

    test(`${flow}: una pregunta de texto libre no guarda como respuesta lo que no lo es`, async () => {
        for (const message of ['hola', 'gracias', 'ok', 'no gracias', 'no me interesa', 'después', 'quiero agendar una reunión',
            'no quiero un asesor', 'quiero cancelar mi cita']) {
            const conversation = createConversation({ fixture: testpayhone, flow, model: models.none });
            await conversation.send('costa');
            assert.equal(conversation.request.state.nodeKey, 'pregunta_2');
            const after = await conversation.send(message);
            assert.equal(after.nodeKey, 'pregunta_2', message);
            assert.deepEqual(after.path.map((step) => step.nodeKey), ['pregunta_1'], message);
            assert.equal(conversation.request.status, 'active', message);
        }
        const answered = createConversation({ fixture: testpayhone, flow, model: models.none });
        await answered.send('costa');
        assert.equal((await answered.send('1500 dólares')).nodeKey, 'pregunta_3', 'una respuesta real sí avanza');
        const yes = createConversation({ fixture: testpayhone, flow, model: models.none });
        await yes.send('costa');
        assert.equal((await yes.send('sí')).nodeKey, 'pregunta_3', '«sí» y «no» pueden ser la respuesta a una pregunta abierta');
    });

    test(`${flow}: «no quiero un asesor» no deriva ni avisa al equipo`, async () => {
        for (const message of ['no quiero un asesor', 'no necesito un asesor', 'no quiero hablar con una persona']) {
            for (const start of [[], ['hola'], ['Quiero empezar con esto']]) {
                const conversation = createConversation({ fixture: prodeseg, flow, model: models.undecided });
                for (const item of start) await conversation.send(item);
                const after = await conversation.send(message);
                assert.notEqual(conversation.request.status, 'handoff', `${start.join()} ${message}`);
                assert.notEqual(after.action, 'handoff', `${start.join()} ${message}`);
            }
        }
    });

    test(`${flow}: «quiero cancelar mi cita» no se lee como pedir una cita`, async () => {
        for (const start of [['Quiero empezar con esto'], ['quiero hablar con una persona'], ['Quiero cotizar un seguro vehicular']]) {
            const conversation = createConversation({ fixture: prodeseg, flow, model: models.undecided });
            for (const item of start) await conversation.send(item);
            const status = conversation.request.status;
            const after = await conversation.send('quiero cancelar mi cita');
            assert.equal(after.action, 'no_booking_to_manage', start.join());
            assert.equal(conversation.request.status, status, 'nada cambia de estado');
            assert.match(after.text, /No veo ninguna reserva/);
            assert.doesNotMatch(after.text, /ayudo a agendar/);
        }
    });

    test(`${flow}: lo que no es una respuesta nunca deriva ni gasta intentos`, async () => {
        for (const message of ['gracias', 'ok', 'sí', '👍', '.', 'listo', 'no me interesa', 'no gracias', 'después',
            'lo voy a pensar', 'no', 'muy caro', 'Ana Pérez', '0991234567', 'ana@correo.com', 'el jueves a las 10',
            'quiero cambiar la hora', 'no quiero un asesor']) {
            const conversation = createConversation({ fixture: prodeseg, flow, model: models.undecided });
            await conversation.send('Quiero empezar con esto');
            await conversation.send(message);
            await conversation.send(message);
            await conversation.send(message);
            assert.notEqual(conversation.request.status, 'handoff', message);
            assert.equal(conversation.request.state.attempts, 0, message);
        }
    });

    test(`${flow}: dos respuestas de verdad ajenas sí derivan`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.undecided });
        await conversation.send('Quiero empezar con esto');
        assert.equal((await conversation.send('asdfgh')).action, 'clarify');
        const after = await conversation.send('qwerty');
        assert.equal(after.action, 'handoff');
        assert.equal(after.handoffReason, 'no_match');
    });

    test(`${flow}: «no me interesa» cierra con la plantilla, sin derivar ni perder el lugar`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.none });
        await conversation.send('Quiero una cotización');
        const closed = await conversation.send('no me interesa');
        assert.equal(closed.action, 'declined_interest');
        assert.match(closed.text, /Apreciamos mucho su tiempo/);
        assert.doesNotMatch(closed.text, /\[nombre\]/);
        assert.equal(conversation.request.status, 'active');
        const back = await conversation.send('Seguro Vehicular');
        assert.equal(back.captures.producto_interes, 'Seguro Vehicular', 'si vuelve, sigue donde iba');
    });

    test(`${flow}: «lo voy a pensar» no insiste ni descarta`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.none });
        await conversation.send('Quiero una cotización');
        const later = await conversation.send('lo voy a pensar');
        assert.equal(later.action, 'postponed');
        assert.match(later.text, /Cuando guste/);
        assert.doesNotMatch(later.text, /¿/);
        assert.equal(conversation.request.state.nodeKey, 'seguro_cotizacion');
    });

    test(`${flow}: una queja o «tengo dudas» ofrece una persona, sin derivar sola`, async () => {
        for (const message of ['esto no sirve para nada', 'tengo dudas', 'necesito ayuda', 'pésimo servicio']) {
            const conversation = createConversation({ fixture: prodeseg, flow, model: models.none });
            await conversation.send('Quiero una cotización');
            const after = await conversation.send(message);
            assert.equal(after.action, 'offer_handoff', message);
            assert.equal(conversation.request.status, 'active', message);
        }
        const confused = createConversation({ fixture: prodeseg, flow, model: models.none });
        await confused.send('Quiero una cotización');
        assert.equal((await confused.send('no entiendo')).action, 'explain_question');
    });

    test(`${flow}: la opción con ese texto exacto gana sobre lo que parece`, async () => {
        const fixture = structuredClone(prodeseg);
        const root = fixture.tree.questions.find((item) => item.isRoot);
        root.options[1].label = 'No me interesa';
        root.options[1].outcome = 'qualify';
        root.options[1].nextQuestionKey = null;
        const conversation = createConversation({ fixture, flow, model: models.none });
        await conversation.send('Quiero empezar con esto');
        await conversation.send('no me interesa');
        assert.equal(conversation.request.status, 'qualified');
    });

    test(`${flow}: si la respuesta no encaja, va al destino que configuró el negocio`, async () => {
        const base = structuredClone(prodeseg);
        const root = base.tree.questions.find((item) => item.isRoot);
        root.isRequired = false;
        root.fallbackOutcome = 'continue';
        root.fallbackQuestionKey = 'seguro_cotizacion';
        const conversation = createConversation({ fixture: base, flow, model: models.undecided });
        await conversation.send('Quiero empezar con esto');
        await conversation.send('asdfgh');
        const moved = await conversation.send('qwerty');
        assert.equal(conversation.request.status, 'active');
        assert.equal(moved.nodeKey, 'seguro_cotizacion');
        const qualifying = structuredClone(prodeseg);
        const qualifyingRoot = qualifying.tree.questions.find((item) => item.isRoot);
        qualifyingRoot.isRequired = false;
        qualifyingRoot.fallbackOutcome = 'qualify';
        const second = createConversation({ fixture: qualifying, flow, model: models.undecided });
        await second.send('Quiero empezar con esto');
        await second.send('asdfgh');
        await second.send('qwerty');
        assert.equal(second.request.status, 'qualified');
        const required = structuredClone(base);
        required.tree.questions.find((item) => item.isRoot).isRequired = true;
        const blocked = createConversation({ fixture: required, flow, model: models.undecided });
        await blocked.send('Quiero empezar con esto');
        await blocked.send('asdfgh');
        await blocked.send('qwerty');
        assert.equal(blocked.request.status, 'handoff', 'una pregunta bloqueante no se salta');
    });

    test(`${flow}: la reserva guarda el producto que el cliente eligió, no el que redactó el modelo`, () => {
        assert.equal(productOf(flow, 'Seguro Médico'), 'Seguro Médico');
        assert.equal(productOf(flow, null), 'Seguro Vehicular', 'sin preguntas filtro sigue leyendo la confirmación');
    });

    test(`${flow}: conversación 8 de PRODESEG (2026-11-04), con el modelo eligiendo mal`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.adversarial('last') });

        // Antes: bienvenida genérica, ignorando el tema (§69).
        const first = await conversation.send('/start\nHola, estoy buscando un seguro');
        assert.equal(first.nodeKey, 'intencion_principal');
        assert.match(first.text, /¿Qué te gustaría hacer hoy\?/);
        assert.doesNotMatch(first.text, /Bienvenido/);
        // En vivo, gpt-4.1-mini leyó esta frase como una consulta y escribió su propia pregunta encima de P1.
        assert.equal(conversation.modelCalls, 0, 'una pregunta sin mostrar no llega al modelo');

        // Antes: el modelo eligió «Quiero asesoría» en una pregunta que el cliente nunca vio (§63).
        const medico = await conversation.send('Estoy buscando un seguro médico');
        assert.deepEqual(medico.path, []);
        assert.equal(medico.nodeKey, 'intencion_principal');
        assert.equal(medico.noted, true);
        assert.doesNotMatch(medico.text, /no logré identificar/, 'nombrar lo que busca no es una respuesta equivocada');

        // Antes: repetir el producto derivó a una persona.
        const again = await conversation.send('Seguro médico');
        assert.notEqual(conversation.request.status, 'handoff');
        assert.equal(again.nodeKey, 'intencion_principal');

        await conversation.send('Estoy buscando un seguro vehicular');
        assert.notEqual(conversation.request.status, 'handoff');

        // Antes: seguía derivado y el modelo inventaba «marca, modelo, año» y «una persona le contactará».
        const quote = await conversation.send('si, necesito una cotización para mi vehículo!');
        assert.equal(conversation.request.status, 'qualified', 'cotización + vehículo llegan a los datos sin volver a preguntar');
        assert.deepEqual(quote.path.map((step) => [step.nodeKey, step.optionKeys[0]]), [
            ['intencion_principal', 'cotizacion'], ['seguro_cotizacion', 'vehicular'],
        ]);
        assert.equal(quote.captures.producto_interes, 'Seguro Vehicular');
        assert(quote.fields.includes('placa_ramv_vehiculo'), 'pide los datos de la ruta vehicular');
        assert(!quote.fields.includes('edades_generos_asegurados'), 'y no los de la ruta médica');
    });

    // Mensajes literales de la segunda mitad de la conversación 8: el cliente cambió de vehicular a médico
    // y el asistente siguió pidiendo la placa.
    test(`${flow}: conversación 8 completa: cambiar de producto durante los datos cambia la ruta`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.undecided });
        await conversation.send('/start\nHola, estoy buscando un seguro');
        await conversation.send('Estoy buscando un seguro médico');
        await conversation.send('Seguro médico');
        await conversation.send('Estoy buscando un seguro vehicular');
        const quote = await conversation.send('si, necesito una cotización para mi vehículo!');
        assert.equal(quote.captures.producto_interes, 'Seguro Vehicular');
        assert(quote.fields.includes('placa_ramv_vehiculo'));

        const car = await conversation.send('Toyota, Corolla cross, 2024');
        assert.equal(conversation.request.status, 'qualified', 'describir el vehículo no cambia nada');
        assert.equal(car.captures.producto_interes, 'Seguro Vehicular');

        const change = await conversation.send('busco un seguro médico');
        assert.equal(change.routeChangedTo, 'Seguro Médico');
        assert.equal(change.action, 'ask');
        assert.equal(change.nodeKey, 'cobertura_medica', 'la ruta médica sí tiene una pregunta más');
        assert.match(change.text, /cambiamos a Seguro Médico/);
        assert.match(change.text, /¿Para quién buscas el seguro médico\?/);
        assert.deepEqual(change.path.map((step) => [step.nodeKey, step.optionKeys[0]]), [
            ['intencion_principal', 'cotizacion'], ['seguro_cotizacion', 'medico'],
        ]);
        assert.equal(change.captures.producto_interes, 'Seguro Médico');

        const booked = await conversation.send('Quiero agendar una cita');
        assert.equal(booked.nodeKey, 'cobertura_medica', 'pedir agendar no es cambiar de ruta');
        const same = await conversation.send('Seguro médico');
        assert.equal(same.routeChangedTo, undefined, 'nombrar lo que ya eligió no cambia nada');

        const answered = await conversation.send('Para mí');
        assert.equal(conversation.request.status, 'qualified');
        assert.equal(answered.captures.producto_interes, 'Seguro Médico');
        assert(!answered.fields.includes('placa_ramv_vehiculo'), 'ya no pide la placa');
        assert(!answered.fields.includes('valor_aproximado_vehiculo'), 'ni el valor del vehículo');
    });

    // Prodeseg Test, conversación 97 (2026-11-05, mensajes literales): sin esto el modelo respondía «una
    // persona de nuestro equipo estará disponible» y la solicitud seguía en `qualified`, sin ningún aviso.
    test(`${flow}: pedir una persona durante los datos deriva de verdad, y pedir agendar vuelve a los datos`, async () => {
        const fixture = loadFixture('real/prodeseg-test');
        const conversation = createConversation({ fixture, flow, model: models.undecided });
        await conversation.send('Quiero empezar');
        await conversation.send('1');
        await conversation.send('20000 dólares');
        await conversation.send('¿y el seguro médico qué cubre?');
        await conversation.send('Seguro médico');
        assert.equal(conversation.request.status, 'qualified');

        const person = await conversation.send('quiero hablar con una persona');
        assert.equal(conversation.request.status, 'handoff');
        assert.equal(person.action, 'handoff');
        assert.equal(person.handoffReason, 'human_request');
        assert.match(person.text, /Ya le avisé a nuestro equipo/);

        const doubt = await conversation.send('Seguro médico');
        assert.equal(conversation.request.status, 'handoff', 'nombrar una opción no deshace pedir una persona');
        assert.equal(doubt.action, 'answer_catalog');

        const resumed = await conversation.send('quiero agendar una reunión');
        assert.equal(conversation.request.status, 'qualified');
        assert.equal(resumed.action, 'ask_field', 'vuelve a los datos sin repetir ninguna pregunta');
        assert.equal(resumed.nodeKey, null);
        assert.equal(resumed.captures.producto_interes, 'Seguro Vehicular');
        assert.equal(conversation.request.state.handoffFromData, undefined);
    });

    test(`${flow}: PRODESEG, pedir una persona durante los datos conserva la ruta y tiene tope`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.undecided });
        await conversation.send('Quiero cotizar un seguro vehicular');
        for (let round = 0; round < 2; round += 1) {
            assert.equal((await conversation.send('quiero hablar con una persona')).action, 'handoff');
            const back = await conversation.send('quiero agendar una cita');
            assert.equal(back.action, 'ask_field');
            assert(back.fields.includes('placa_ramv_vehiculo'), 'la ruta sigue intacta');
        }
        assert.equal((await conversation.send('quiero hablar con una persona')).action, 'handoff');
        assert.equal((await conversation.send('quiero agendar una cita')).action, 'booking_unreachable');
    });

    test(`${flow}: PRODESEG, lo que no cambia de ruta durante los datos`, async () => {
        const toData = async () => {
            const conversation = createConversation({ fixture: prodeseg, flow, model: models.undecided });
            await conversation.send('Quiero cotizar un seguro vehicular');
            assert.equal(conversation.request.status, 'qualified');
            return conversation;
        };
        for (const message of ['Seguro médico', '¿y el seguro médico qué cubre?', 'no quiero el seguro médico',
            'Jorge Andrade', 'jorge@prodeseg.com', 'Quito', '0991234567', 'tuve un siniestro, necesito ayuda',
            'Quiero agendar una cita', 'quiero hablar con un asesor']) {
            const conversation = await toData();
            const after = await conversation.send(message);
            assert.equal(after.routeChangedTo, undefined, message);
            assert.equal(after.captures.producto_interes, 'Seguro Vehicular', message);
        }
    });

    test(`${flow}: PRODESEG, formas de cambiar de idea`, async () => {
        for (const message of ['ya no quiero el vehicular, mejor el médico', 'mejor el seguro médico',
            'prefiero el seguro médico', 'quiero un seguro médico', 'No, en realidad necesito un seguro médico']) {
            const conversation = createConversation({ fixture: prodeseg, flow, model: models.undecided });
            await conversation.send('Quiero cotizar un seguro vehicular');
            const after = await conversation.send(message);
            assert.equal(after.routeChangedTo, 'Seguro Médico', message);
            assert.equal(after.nodeKey, 'cobertura_medica', message);
        }
    });

    test(`${flow}: PRODESEG, cambiar de idea también en una pregunta y hacia una opción que deriva`, async () => {
        const inQuestion = createConversation({ fixture: prodeseg, flow, model: models.undecided });
        await inQuestion.send('Quiero cotizar un seguro médico');
        assert.equal(inQuestion.request.state.nodeKey, 'cobertura_medica');
        const vehicular = await inQuestion.send('mejor quiero un seguro vehicular');
        assert.equal(vehicular.routeChangedTo, 'Seguro Vehicular');
        assert.equal(inQuestion.request.status, 'qualified', 'vehicular no tiene más preguntas: pasa a los datos');
        assert(vehicular.fields.includes('placa_ramv_vehiculo'));

        const toPerson = createConversation({ fixture: prodeseg, flow, model: models.undecided });
        await toPerson.send('Quiero una cotización');
        const advice = await toPerson.send('mejor quiero asesoría');
        assert.equal(advice.routeChangedTo, 'Quiero asesoría');
        assert.equal(advice.nodeKey, 'seguro_asesoria');
        const handed = await toPerson.send('Seguro Médico');
        assert.equal(toPerson.request.status, 'handoff', 'esa opción deriva por configuración del negocio');
        assert.equal(handed.action, 'handoff');

        // Lo que ya dijo sigue valiendo en la ruta nueva: no se le pregunta otra vez.
        const named = createConversation({ fixture: prodeseg, flow, model: models.undecided });
        await named.send('Quiero cotizar un seguro vehicular');
        const asked = await named.send('mejor quiero asesoría');
        assert.equal(named.request.status, 'handoff', '«Seguro Vehicular» ya estaba dicho, y en asesoría esa opción deriva');
        assert.equal(asked.action, 'handoff');
    });

    test(`${flow}: PRODESEG, cambiar de idea tiene tope y nunca entra en bucle`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.undecided });
        await conversation.send('Quiero cotizar un seguro vehicular');
        assert.equal((await conversation.send('mejor el seguro de hogar')).routeChangedTo, 'Seguro de Hogar');
        assert.equal((await conversation.send('mejor el seguro de vida')).routeChangedTo, 'Seguro de Vida');
        const third = await conversation.send('mejor el seguro de hogar');
        assert.equal(third.routeChangedTo, undefined, 'dos cambios por conversación');
        assert.equal(third.captures.producto_interes, 'Seguro de Vida');
    });

    test(`${flow}: «Quiero cotizar un seguro médico» llega directo a la Pregunta 4 de PRODESEG`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.none });
        const direct = await conversation.send('Quiero cotizar un seguro médico');
        assert.equal(direct.nodeKey, 'cobertura_medica');
        assert.equal(direct.action, 'ask');
        assert.match(direct.text, /¿Para quién buscas el seguro médico\?/);
        assert.deepEqual(direct.path.map((step) => step.source), ['code', 'mention']);
    });

    test(`${flow}: PRODESEG, lo mencionado antes se usa al llegar a la pregunta`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.adversarial('first') });
        await conversation.send('hola');
        await conversation.send('Estoy buscando un seguro médico');
        const answered = await conversation.send('Quiero una cotización');
        assert.equal(answered.nodeKey, 'cobertura_medica', 'no vuelve a preguntar qué seguro');
        assert.equal(answered.captures.producto_interes, 'Seguro Médico');
    });

    test(`${flow}: PRODESEG, tras elegir asesoría, «Quiero agendar» no vuelve a la pregunta muerta (§72)`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.none });
        await conversation.send('Quiero asesoría');
        const dead = await conversation.send('Seguro Médico');
        assert.equal(dead.action, 'handoff');
        assert.equal(dead.handoffReason, 'configured_option');

        const resumed = await conversation.send('Quiero agendar una cita');
        assert.equal(resumed.action, 'offer_declined');
        assert.equal(resumed.nodeKey, 'intencion_principal', 'seguro_asesoria no llega a agenda en ninguna opción');
        assert.match(resumed.text, /Con gusto le ayudo a agendar/);
        assert.match(resumed.text, /Quiero una cotización/);
        assert.equal(resumed.captures.producto_interes, undefined, 'no queda la captura de la rama abandonada');

        // El «médico» que ya dijo no se vuelve a preguntar en la ruta que sí agenda.
        const quote = await conversation.send('Quiero una cotización');
        assert.equal(quote.nodeKey, 'cobertura_medica');
    });

    test(`${flow}: PRODESEG, «estoy buscando un seguro» no significa «No estoy seguro»`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.undecided });
        await conversation.send('Quiero asesoría');
        const after = await conversation.send('estoy buscando un seguro');
        assert.equal(after.nodeKey, 'seguro_asesoria');
        assert.deepEqual(after.path.map((step) => step.nodeKey), ['intencion_principal']);
        const exact = await conversation.send('No estoy seguro');
        assert.equal(exact.action, 'handoff', 'el texto exacto de la opción sí la elige');
    });

    test(`${flow}: conversación 7 de PRODESEG: «Quiero un seguro de auto» no elige por el cliente`, async () => {
        // Con la pregunta ya mostrada, un modelo que no está seguro no decide (keys [] / confianza baja).
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.undecided });
        await conversation.send('/start\nHola\nEsta es una prueba');
        const after = await conversation.send('Quiero un seguro de auto');
        assert.deepEqual(after.path, []);
        assert.equal(after.nodeKey, 'intencion_principal');
        // Y si el modelo adivina con la pregunta sin mostrar, se ignora.
        const unseen = createConversation({ fixture: prodeseg, flow, model: models.adversarial('first') });
        await unseen.send('hola');
        const guessed = await unseen.send('Quiero un seguro de auto');
        assert.deepEqual(guessed.path, []);
        assert.equal(guessed.nodeKey, 'intencion_principal');
    });

    test(`${flow}: Test 100: «Recibir notificaciones por correo» no agenda solo`, async () => {
        const conversation = createConversation({ fixture: test100, flow, model: models.adversarial('first') });
        const after = await conversation.send('Recibir notificaciones por correo electrónico');
        assert.equal(conversation.request.status, 'active');
        assert.deepEqual(after.path, []);
    });

    test(`${flow}: Test 100: un «2» a la bienvenida no deriva (conversación 11)`, async () => {
        const conversation = createConversation({ fixture: test100, flow, model: models.none });
        await conversation.send('hola');
        const after = await conversation.send('2');
        assert.equal(conversation.request.status, 'active');
        assert.equal(after.action, 'ask');
    });

    test(`${flow}: Test 100: tras derivar, «quiero agendar una cita» pasa a los datos (conversación 11, §72)`, async () => {
        const conversation = createConversation({ fixture: test100, flow, model: models.unavailable });
        await conversation.send('Necesito orientación primero');
        assert.equal(conversation.request.status, 'handoff');
        const after = await conversation.send('quiero agendar una cita');
        assert.equal(conversation.request.status, 'qualified');
        assert.equal(after.action, 'ask_field');
    });

    test(`${flow}: pedir una persona no se deshace con solo nombrar una opción`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.none });
        await conversation.send('Quiero una cotización');
        await conversation.send('Quiero hablar con un asesor');
        assert.equal(conversation.request.status, 'handoff');
        const after = await conversation.send('Seguro Vehicular');
        assert.equal(conversation.request.status, 'handoff');
        assert.equal(after.action, 'answer_catalog');
        assert.equal(after.bookingAvailable, true, 'el cliente puede seguir agendando si lo dice');
        const booking = await conversation.send('Quiero agendar una cita');
        assert.equal(conversation.request.status, 'qualified', 'pedir agendar sí lo retoma, y lo que nombró no se vuelve a preguntar');
        assert.equal(booking.action, 'ask_field');
        assert.equal(booking.captures?.producto_interes ?? conversation.request.state.captures.producto_interes, 'Seguro Vehicular');
    });

    // Mapa de la conversación, fase 2 (2026-11-05): que siempre siga lo más lógico.
    test(`${flow}: tras pedir una persona, un deseo claro retoma y no hace falta decir «agendar»`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.none });
        await conversation.send('Quiero empezar con esto');
        const handoff = await conversation.send('Quiero hablar con un asesor');
        assert.equal(handoff.action, 'handoff');
        assert.equal(handoff.bookingAvailable, true);
        assert.match(handoff.text, /Si prefiere agendar ahora mismo, dígamelo/);
        const back = await conversation.send('quiero un seguro médico');
        assert.equal(conversation.request.status, 'active', 'ya no está derivado');
        assert.equal(back.action, 'offer_declined');
        assert.equal(back.question.nodeKey, 'intencion_principal', 'nunca elige por el cliente: falta saber si cotiza');
        const quote = await conversation.send('una cotización');
        assert.equal(quote.nodeKey, 'cobertura_medica', 'y «seguro médico» no se vuelve a preguntar');
    });

    test(`${flow}: quien eligió asesoría y luego quiere cotizar sigue por la ruta que sí agenda`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.none });
        await conversation.send('Quiero empezar con esto');
        await conversation.send('Quiero asesoría');
        const handoff = await conversation.send('Seguro Vehicular');
        assert.equal(handoff.action, 'handoff');
        const back = await conversation.send('mejor quiero cotizar');
        assert.equal(conversation.request.status, 'qualified');
        assert.equal(conversation.request.state.captures.producto_interes, 'Seguro Vehicular', 'lo que ya dijo no se pregunta otra vez');
        assert.equal(back.action, 'ask_field');
    });

    test(`${flow}: pedir una persona durante los datos y querer otro producto cambia la ruta, no vuelve a la anterior`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.none });
        await conversation.send('Quiero cotizar un seguro vehicular');
        await conversation.send('quiero hablar con una persona');
        assert.equal(conversation.request.status, 'handoff');
        const back = await conversation.send('mejor quiero un seguro médico');
        assert.equal(back.nodeKey, 'cobertura_medica');
        assert.equal(conversation.request.state.captures.producto_interes, 'Seguro Médico');
    });

    test(`${flow}: si ninguna ruta lleva a agendar no se le ofrece, y una pregunta sobre otra opción no retoma`, async () => {
        const noPath = createConversation({ fixture: test100, flow, model: models.none });
        await noPath.send('Quiero empezar con esto');
        const handoff = await noPath.send('Necesito orientación primero');
        assert.equal(handoff.action, 'handoff');
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.none });
        await conversation.send('Quiero hablar con un asesor');
        const asks = await conversation.send('¿qué cubre el seguro médico?');
        assert.equal(conversation.request.status, 'handoff');
        assert.equal(asks.action, 'answer_catalog');
    });

    test(`${flow}: tras elegir una opción que descarta, puede elegir otra`, async () => {
        const fixture = loadFixture('synthetic/multi-choice');
        const reached = createConversation({ fixture, flow, model: models.none });
        await reached.send('Quiero empezar con esto');
        const rejected = await reached.send('Ninguno de estos');
        assert.equal(rejected.action, 'disqualified');
        const back = await reached.send('quiero ortodoncia');
        assert.equal(reached.request.status, 'active', 'no queda sin salida');
        assert.equal(back.nodeKey, 'frecuencia');
        const asked = createConversation({ fixture, flow, model: models.none });
        await asked.send('Quiero empezar con esto');
        await asked.send('Ninguno de estos');
        assert.equal((await asked.send('quiero agendar')).action, 'offer_declined');
        const noneLeft = createConversation({ fixture: loadFixture('synthetic/disqualify-and-dead-end'), flow, model: models.none });
        await noneLeft.send('Quiero empezar con esto');
        await noneLeft.send('Zona sur');
        assert.equal(noneLeft.request.status, 'disqualified');
        const unreachable = await noneLeft.send('quiero agendar');
        assert.equal(unreachable.action, 'answer_catalog', 'a un descartado no se le promete que alguien coordinará: nadie fue avisado');
    });

    test(`${flow}: después de reservar, solo otra reserva o pedir una persona abre una solicitud`, async () => {
        const booked = async () => {
            const conversation = createConversation({ fixture: prodeseg, flow, model: models.none });
            await conversation.send('Quiero cotizar un seguro vehicular');
            conversation.values.set('full_name', 'Ana Pérez').set('email', 'ana@correo.com').set('placa_ramv_vehiculo', 'ABC1234');
            conversation.book();
            return conversation;
        };
        for (const message of ['quiero cancelar mi cita', 'quiero cambiar la hora', '¿a qué hora es mi reunión?', 'gracias', 'ok',
            'ya tengo mi cita agendada', '¿qué cubre el seguro médico?', 'no me interesa', 'hola']) {
            const conversation = await booked();
            const after = await conversation.send(message);
            assert.equal(after.action, 'disabled', message);
            assert.equal(after.reason, 'booked', message);
            assert.equal(conversation.request.status, 'reserved', message);
        }
        for (const message of ['quiero agendar', 'quiero agendar otra reunión', 'quisiera una cita', 'también quiero cotizar un seguro médico', 'quiero un seguro médico']) {
            const conversation = await booked();
            const after = await conversation.send(message);
            assert.notEqual(after.action, 'disabled', message);
            assert.notEqual(conversation.request.status, 'reserved', message);
            assert.equal(after.reason, undefined, message);
            assert.equal(conversation.values.get('email'), 'ana@correo.com', `${message}: no repite nombre ni correo`);
            assert.equal(conversation.values.has('placa_ramv_vehiculo'), false, `${message}: la placa era de la otra reserva`);
        }
        const person = await booked();
        assert.equal((await person.send('quiero hablar con una persona')).action, 'handoff');
    });

    test(`${flow}: lo que el cliente da antes de tiempo no se le vuelve a pedir`, async () => {
        const allInOne = createConversation({ fixture: prodeseg, flow, model: models.none });
        const after = await allInOne.send('Soy Ana Pérez, 0991234567, ana@correo.com, quiero cotizar un seguro vehicular');
        assert.equal(allInOne.request.status, 'qualified', 'avanza todo lo posible con un solo mensaje');
        assert.equal(allInOne.request.state.captures.producto_interes, 'Seguro Vehicular');
        assert.ok(after.fields.length, 'lo que falta se sigue pidiendo');
        for (const key of ['full_name', 'phone', 'email']) assert.equal(after.fields.includes(key), false, `${key} ya lo dio`);
        const earlier = createConversation({ fixture: prodeseg, flow, model: models.none });
        await earlier.send('Quiero una cotización');
        const email = await earlier.send('ana@correo.com');
        assert.equal(email.action, 'clarify');
        assert.equal(email.messageKind, 'data_ahead');
        const later = await earlier.send('Seguro Vehicular');
        assert.equal(later.fields.includes('email'), false, 'lo dio antes de que se le pidiera');
        assert.ok(later.fields.includes('full_name'));
        const noField = createConversation({ fixture: { ...prodeseg, leadFields: [] }, flow, model: models.none });
        await noField.send('Quiero una cotización');
        await noField.send('ana@correo.com');
        assert.equal(noField.values.size, 0, 'un dato que el negocio no pide no se guarda');
        const open = createConversation({ fixture: testpayhone, flow, model: models.none });
        await open.send('costa');
        await open.send('0991234567');
        assert.equal(open.values.has('phone'), false, 'en una pregunta abierta es la respuesta, no un teléfono');
    });

    // Mapa de la conversación (2026-11-05): lo que apareció al revisar la primera versión de la corrección.
    test(`${flow}: «¿Cuántas personas?» se responde con un número, y «Describa su necesidad» no`, async () => {
        const fixture = loadFixture('real/prodeseg-test');
        const conversation = createConversation({ fixture, flow, model: models.none });
        await conversation.send('Quiero empezar con esto');
        await conversation.send('Médico');
        await conversation.send('Para mí y mi familia');
        assert.equal(conversation.request.state.nodeKey, 'pregunta_7');
        const after = await conversation.send('3');
        assert.equal(conversation.request.status, 'qualified', 'era la respuesta');
        assert.equal(after.action, 'ask_field');
        const open = createConversation({ fixture: loadFixture('synthetic/free-text-root'), flow, model: models.none });
        await open.send('Quiero empezar con esto');
        assert.equal((await open.send('3')).action, 'clarify', 'aquí es un número de opción escrito por error');
        assert.equal(open.request.state.nodeKey, 'necesidad');
    });

    test(`${flow}: una opción llamada «Persona natural» gana sobre pedir una persona`, async () => {
        const fixture = structuredClone(prodeseg);
        const root = fixture.tree.questions.find((item) => item.isRoot);
        root.options[0].label = 'Persona natural';
        root.options[1].label = 'Empresa';
        const conversation = createConversation({ fixture, flow, model: models.none });
        await conversation.send('Quiero empezar con esto');
        const after = await conversation.send('persona');
        assert.notEqual(conversation.request.status, 'handoff');
        assert.deepEqual(after.path.map((step) => step.optionKeys[0]), [root.options[0].optionKey]);
        const asks = createConversation({ fixture, flow, model: models.none });
        await asks.send('Quiero empezar con esto');
        assert.equal((await asks.send('quiero hablar con una persona')).action, 'handoff', 'una frase completa sí pide una persona');
    });

    test(`${flow}: lo que el cliente necesita no se confunde con una queja o una duda`, async () => {
        const open = createConversation({ fixture: loadFixture('synthetic/free-text-root'), flow, model: models.none });
        await open.send('Quiero empezar con esto');
        await open.send('mi sistema no funciona');
        assert.equal(open.request.state.nodeKey, 'tamano', '«mi sistema no funciona» era la respuesta');
        const help = createConversation({ fixture: prodeseg, flow, model: models.none });
        await help.send('Quiero una cotización');
        const after = await help.send('necesito ayuda con un seguro vehicular');
        assert.equal(after.captures.producto_interes, 'Seguro Vehicular');
        const topic = createConversation({ fixture: prodeseg, flow, model: models.none });
        await topic.send('Quiero una cotización');
        const doubt = await topic.send('tengo dudas sobre los deducibles');
        assert.equal(doubt.action, 'answer_catalog', 'se responde, sin ofrecer una persona ni gastar intentos');
        assert.equal(topic.request.state.attempts, 0);
    });

    test(`${flow}: «para mí» dicho al empezar no se vuelve a preguntar`, async () => {
        // QA por el chat, 2026-11-05, conversación 99 de Prodeseg Test: lo dijo en el primer mensaje y se lo preguntaron igual.
        const fixture = loadFixture('real/prodeseg-test');
        for (const text of ['quiero cotizar un seguro médico para mí', 'quiero cotizar un seguro médico para mi']) {
            assert.equal((await createConversation({ fixture, flow }).send(text)).nodeKey, 'pregunta_6', text);
        }
        // «para mi esposa» es otra persona, y la opción correcta la tiene que elegir el cliente.
        for (const text of ['quiero cotizar un seguro médico para mi esposa', 'quiero cotizar un seguro médico para mí y mi esposa',
            'no quiero un seguro médico para mí']) {
            assert.notEqual((await createConversation({ fixture, flow }).send(text)).nodeKey, 'pregunta_6', text);
        }
    });

    test(`${flow}: la oferta de una persona solo vale para el mensaje siguiente`, async () => {
        const accepted = createConversation({ fixture: prodeseg, flow, model: models.none });
        await accepted.send('Quiero una cotización');
        const offer = await accepted.send('esto no sirve para nada');
        assert.equal(offer.action, 'offer_handoff');
        assert.match(offer.text, /^Disculpe las molestias\./);
        assert.equal((await accepted.send('sí')).action, 'handoff');
        const declined = createConversation({ fixture: prodeseg, flow, model: models.none });
        await declined.send('Quiero una cotización');
        assert.match((await declined.send('tengo dudas')).text, /^Con gusto le ayudo a aclararlo\./);
        const no = await declined.send('no quiero');
        assert.equal(no.action, 'offer_declined', 'es rechazar la oferta, no decir que no le interesa');
        const later = createConversation({ fixture: prodeseg, flow, model: models.none });
        await later.send('Quiero una cotización');
        await later.send('tengo dudas');
        await later.send('Seguro Médico');
        await later.send('sí');
        assert.notEqual(later.request.status, 'handoff', 'un «sí» después ya contesta otra cosa');
    });

    // 2026-11-30: el cliente contesta la oferta como habla. Con «sí claro, avísenme» no se derivaba,
    // el cliente creía que lo habían pasado con alguien y nadie recibía el aviso. Se comprueba con y
    // sin preguntas filtro, porque el dueño preguntó justamente por el negocio que no tiene ninguna.
    test(`${flow}: «sí claro, avísenme» acepta la oferta de una persona, con o sin preguntas filtro`, async () => {
        for (const [name, fixture] of [['PRODESEG', prodeseg], ['Test 3 (sin preguntas filtro)', test3]]) {
            const conversation = createConversation({ fixture, flow, model: models.none });
            await conversation.send('Quiero una cotización');
            const offer = await conversation.send('tengo dudas');
            assert.equal(offer.action, 'offer_handoff', name);
            const after = await conversation.send('sí claro, avísenme');
            assert.equal(after.action, 'handoff', name);
            assert.equal(conversation.request.status, 'handoff', name);
            assert.equal(after.handoffReason, 'human_request', `${name}: pidió una persona, cuenta como tal`);
        }
    });

    test(`${flow}: repetir lo que ya eligió o insistir en agendar no gasta intentos`, async () => {
        const repeated = createConversation({ fixture: prodeseg, flow, model: models.none });
        await repeated.send('Quiero una cotización');
        for (let turn = 0; turn < 3; turn += 1) {
            const after = await repeated.send('quiero cotizar');
            assert.equal(after.action, 'clarify');
            assert.equal(after.messageKind, 'acknowledgement');
        }
        assert.equal(repeated.request.state.attempts, 0);
        const insists = createConversation({ fixture: prodeseg, flow, model: models.none });
        await insists.send('Quiero una cotización');
        for (let turn = 0; turn < 4; turn += 1) await insists.send('quiero agendar');
        assert.equal(insists.request.status, 'active', 'quien insiste en agendar no se deriva');
        assert.equal(insists.request.state.attempts, 0);
    });

    test(`${flow}: un número que no está en la lista no llega al modelo`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.none });
        await conversation.send('Quiero una cotización');
        assert.equal((await conversation.send('9')).action, 'clarify');
        assert.equal(conversation.request.state.attempts, 1);
    });

    test(`${flow}: «sí» y «no» eligen la opción que empieza con esa palabra`, async () => {
        const fixture = structuredClone(prodeseg);
        const root = fixture.tree.questions.find((item) => item.isRoot);
        root.options[0].label = 'Sí, quiero cotizar';
        root.options[1].label = 'No tengo seguro todavía';
        for (const [message, key] of [['sí', root.options[0].optionKey], ['no', root.options[1].optionKey]]) {
            const conversation = createConversation({ fixture, flow, model: models.none });
            await conversation.send('Quiero empezar con esto');
            const after = await conversation.send(message);
            assert.deepEqual(after.path.map((step) => step.optionKeys[0]), [key], message);
        }
    });

    test(`${flow}: en los datos, un saludo o un «gracias» no se guardan como dato ni piden texto al modelo`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.none });
        await conversation.send('Quiero cotizar un seguro vehicular');
        assert.equal(conversation.request.status, 'qualified');
        const thanks = await conversation.send('gracias');
        assert.equal(thanks.action, 'ask_field');
        assert.match(thanks.text, /^Con gusto\. Para continuar:/);
        assert.match((await conversation.send('hola')).text, /Con gusto seguimos/);
        assert.match((await conversation.send('quiero agendar')).text, /^Con gusto le ayudo a agendar\. Primero:/);
        assert.match((await conversation.send('no quiero un asesor')).text, /^De acuerdo, seguimos por aquí\./);
    });
}

// PRODESEG, conversación 19 (2026-11-17/18), mensajes literales: el vehículo nunca entró a su ruta.
const toMedicalData = async (flow) => {
    const conversation = createConversation({ fixture: prodeseg, flow, model: models.undecided });
    await conversation.send('Hola');
    await conversation.send('busco un seguro médico');
    await conversation.send('Quiero una cotización');
    const data = await conversation.send('Para mí y mi familia');
    assert.equal(data.action, 'ask_field');
    assert.equal(data.captures.producto_interes, 'Seguro Médico');
    return conversation;
};

for (const flow of FLOWS) {
    test(`${flow}: PRODESEG conv. 19, «estoy buscando» un seguro vehicular mientras da sus datos cambia de ruta`, async () => {
        const conversation = await toMedicalData(flow);
        const after = await conversation.send('Hola! estoy buscando un seguro vehicular');
        assert.equal(after.routeChangedTo, 'Seguro Vehicular');
        assert.equal(after.captures.producto_interes, 'Seguro Vehicular');
        assert.ok(after.fields.includes('placa_ramv_vehiculo'), 'pide los datos del vehículo');
    });

    test(`${flow}: PRODESEG conv. 19, tras agendar, pedir otro seguro abre su ruta sin repetir la primera pregunta`, async () => {
        const conversation = await toMedicalData(flow);
        conversation.book();
        const after = await conversation.send('hola, estoy buscando un seguro vehicular');
        assert.equal(after.action, 'ask_field', 'pasa directo a los datos del vehículo');
        assert.equal(after.captures.producto_interes, 'Seguro Vehicular');
        assert.ok(after.fields.includes('placa_ramv_vehiculo'));
        assert.ok(!after.fields.includes('edades_generos_asegurados'), 'los datos de la ruta médica no se piden');
        assert.deepEqual(after.path.map((step) => step.nodeKey), ['intencion_principal', 'seguro_cotizacion']);
    });

    // Con «Otras formas de decirlo» del negocio, las palabras literales de Jorge («carro») abren la ruta vehicular.
    const withAliases = structuredClone(prodeseg);
    withAliases.tree.questions.find((item) => item.nodeKey === 'seguro_cotizacion').options
        .find((option) => option.optionKey === 'vehicular').aliases = ['carro', 'auto', 'vehículo', 'moto', 'camioneta'];

    test(`${flow}: PRODESEG conv. 19 literal, «seguro para mi carro» con alias cambia a la ruta vehicular`, async () => {
        const conversation = createConversation({ fixture: withAliases, flow, model: models.undecided });
        await conversation.send('Hola');
        await conversation.send('busco un seguro médico');
        await conversation.send('Quiero una cotización');
        await conversation.send('Para mí y mi familia');
        const during = await conversation.send('Hola! estoy buscando un seguro para mi carro');
        assert.equal(during.routeChangedTo, 'Seguro Vehicular');
        assert.ok(during.fields.includes('placa_ramv_vehiculo'));
    });

    test(`${flow}: PRODESEG conv. 19 literal, tras agendar, «busco un seguro para mi carro» con alias pide los datos del vehículo`, async () => {
        const conversation = createConversation({ fixture: withAliases, flow, model: models.undecided });
        await conversation.send('Hola');
        await conversation.send('busco un seguro médico');
        await conversation.send('Quiero una cotización');
        await conversation.send('Para mí y mi familia');
        conversation.book();
        const after = await conversation.send('Hola, busco un seguro para mi carro');
        assert.equal(after.action, 'ask_field');
        assert.equal(after.captures.producto_interes, 'Seguro Vehicular');
        assert.ok(after.fields.includes('placa_ramv_vehiculo'));
    });

    test(`${flow}: un alias solo responde en el negocio que lo declaró`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.undecided });
        await conversation.send('Quiero una cotización');
        const plain = await conversation.send('carro');
        assert.equal(plain.captures.producto_interes, undefined, 'sin alias, «carro» no elige nada sin el modelo');
        const declared = createConversation({ fixture: withAliases, flow, model: models.none });
        await declared.send('Quiero una cotización');
        const chosen = await declared.send('carro');
        assert.equal(chosen.captures.producto_interes, 'Seguro Vehicular', 'con alias lo resuelve el código, sin modelo');
    });

    // «Pedir los datos en varios mensajes» (Jorge, punto 5): con más de 5 datos, primero los generales y después los de la ruta.
    test(`${flow}: con «varios mensajes», la ruta vehicular pide primero los 5 datos generales y después los 3 del vehículo`, async () => {
        const split = structuredClone(prodeseg);
        split.tree.config = { ...split.tree.config, splitLeadRequest: true };
        const conversation = createConversation({ fixture: split, flow, model: models.undecided });
        await conversation.send('Quiero una cotización');
        const first = await conversation.send('Seguro Vehicular');
        assert.equal(first.action, 'ask_field');
        assert.deepEqual(first.fields, ['full_name', 'phone', 'email', 'national_id', 'city']);
        assert.equal(first.remainingFields.length, 8);
        for (const key of first.fields) conversation.values.set(key, 'dato');
        const second = await conversation.send('¿qué más necesitan?');
        assert.deepEqual(second.fields, ['placa_ramv_vehiculo', 'cedula_propietario_vehiculo', 'valor_aproximado_vehiculo']);
    });

    test(`${flow}: con «varios mensajes», los grupos viejos del Plan 6 se ignoran; apagada, todo va en uno`, async () => {
        const old = structuredClone(prodeseg);
        old.tree.config = { ...old.tree.config, splitLeadRequest: true, leadMessageGroups: { national_id: 2, placa_ramv_vehiculo: 1 } };
        const conversation = createConversation({ fixture: old, flow, model: models.undecided });
        await conversation.send('Quiero una cotización');
        const first = await conversation.send('Seguro Vehicular');
        assert.deepEqual(first.fields, ['full_name', 'phone', 'email', 'national_id', 'city'], 'el reparto lo decide el código');
        const off = createConversation({ fixture: prodeseg, flow, model: models.undecided });
        await off.send('Quiero una cotización');
        const all = await off.send('Seguro Vehicular');
        assert.equal(all.fields.length, 8, 'sin la opción, los ocho datos de la ruta en un mensaje, como hoy');
    });

    // «Ofrecer contacto con un asesor sin agendar» (Jorge, punto 4), al pedir los datos.
    const withContactOffer = structuredClone(prodeseg);
    withContactOffer.tree.config = { ...withContactOffer.tree.config, offerContactEnabled: true, offerContactMoment: 'data' };

    test(`${flow}: con la oferta de contacto, se ofrece una vez al pedir los datos y «solo envíeme la cotización» deriva`, async () => {
        const conversation = createConversation({ fixture: withContactOffer, flow, model: models.undecided });
        await conversation.send('Quiero una cotización');
        const data = await conversation.send('Seguro Vehicular');
        assert.equal(data.action, 'ask_field');
        assert.match(data.text, /Si prefiere que un asesor le contacte sin agendar, dígamelo\.$/);
        const again = await conversation.send('ok');
        assert.ok(!(again.text ?? '').includes('sin agendar'), 'la oferta no se repite');
        const after = await conversation.send('Solo envíeme la cotización');
        assert.equal(after.action, 'handoff');
        assert.equal(after.status, 'handoff');
    });

    test(`${flow}: con la oferta de contacto, el mensaje literal de Jorge deriva en vez de insistir en la reunión`, async () => {
        const conversation = createConversation({ fixture: withContactOffer, flow, model: models.undecided });
        await conversation.send('Quiero una cotización');
        await conversation.send('Seguro Vehicular');
        const after = await conversation.send('no quiero reunión, quiero que me envíe una cotización');
        assert.equal(after.action, 'handoff');
    });

    test(`${flow}: sin la oferta de contacto, nada cambia: no se ofrece y «solo envíeme la cotización» no deriva`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.undecided });
        await conversation.send('Quiero una cotización');
        const data = await conversation.send('Seguro Vehicular');
        assert.ok(!data.text.includes('sin agendar'));
        const after = await conversation.send('Solo envíeme la cotización');
        assert.notEqual(after.action, 'handoff');
    });

    // «Pedir datos antes de pasar al equipo» en la rama de asesoría de PRODESEG (todas sus opciones derivan).
    test(`${flow}: asesoría con «Pedir datos antes de pasar al equipo» pide los datos generales y después deriva`, async () => {
        const withData = structuredClone(prodeseg);
        for (const option of withData.tree.questions.find((item) => item.nodeKey === 'seguro_asesoria').options) {
            option.collectDataBeforeHandoff = true;
        }
        const conversation = createConversation({ fixture: withData, flow, model: models.undecided });
        await conversation.send('Quiero asesoría');
        const data = await conversation.send('Seguro Vehicular');
        assert.equal(data.action, 'ask_field');
        assert.equal(data.handoffAfterData, true);
        assert.match(data.text, /^Perfecto\. Para que un asesor de nuestro equipo le contacte/);
        assert.ok(!data.fields.includes('placa_ramv_vehiculo'), 'los datos de la ruta de cotización no se piden en la de asesoría');
        for (const key of data.fields) conversation.values.set(key, 'dato');
        const handoff = await conversation.send('listo');
        assert.equal(handoff.action, 'handoff');
        assert.equal(handoff.status, 'handoff');
        assert.equal(handoff.handoffReason, 'configured_option', 'no es un pedido de persona: no se cobra');

        const direct = createConversation({ fixture: prodeseg, flow, model: models.undecided });
        await direct.send('Quiero asesoría');
        assert.equal((await direct.send('Seguro Vehicular')).action, 'handoff', 'sin la casilla, deriva directo como hoy');
    });

    // «Datos generales para pasar al equipo» (2026-11-19): la selección del equipo es propia, no la de la agenda.
    const withTeamData = (scopes) => {
        const fixture = structuredClone(prodeseg);
        for (const option of fixture.tree.questions.find((item) => item.nodeKey === 'seguro_asesoria').options) {
            option.collectDataBeforeHandoff = true;
        }
        for (const field of fixture.leadFields) {
            const key = field.fieldKey === 'custom' ? field.customKey : field.fieldKey;
            if (scopes[key]) field.generalScope = scopes[key];
        }
        return fixture;
    };

    test(`${flow}: asesoría con un grupo reducido para el equipo no pide correo ni ciudad, y la agenda sí`, async () => {
        const fixture = withTeamData({ email: 'booking', city: 'booking', national_id: 'booking' });
        const advice = createConversation({ fixture, flow, model: models.undecided });
        await advice.send('Quiero asesoría');
        const data = await advice.send('Seguro Vehicular');
        assert.equal(data.handoffAfterData, true);
        assert.deepEqual(data.fields, ['full_name', 'phone'], 'solo lo elegido para pasar al equipo');
        for (const key of data.fields) advice.values.set(key, 'dato');
        const handoff = await advice.send('listo');
        assert.equal(handoff.action, 'handoff');
        assert.equal(handoff.handoffReason, 'configured_option');

        const quote = createConversation({ fixture, flow, model: models.undecided });
        await quote.send('Quiero una cotización');
        const booking = await quote.send('Seguro Vehicular');
        assert.equal(booking.handoffAfterData, undefined);
        for (const key of ['full_name', 'email', 'city', 'national_id', 'placa_ramv_vehiculo']) {
            assert(booking.remainingFields.includes(key), `la agenda sigue pidiendo ${key}`);
        }
    });

    test(`${flow}: un dato solo del equipo no se pide al agendar`, async () => {
        const fixture = withTeamData({});
        fixture.leadFields.push({ fieldKey: 'custom', customKey: 'horario_llamada', label: 'Horario para llamarle',
            enabled: true, required: false, captureTiming: 'when_scheduling', valueType: 'text', conditionExitRefs: [], generalScope: 'handoff' });
        const quote = createConversation({ fixture, flow, model: models.undecided });
        await quote.send('Quiero una cotización');
        assert(!(await quote.send('Seguro Vehicular')).remainingFields.includes('horario_llamada'));
        const advice = createConversation({ fixture, flow, model: models.undecided });
        await advice.send('Quiero asesoría');
        assert((await advice.send('Seguro Vehicular')).remainingFields.includes('horario_llamada'));
    });

    test(`${flow}: el correo dado en la cotización se conserva al pasar a asesoría, aunque el equipo no lo pida`, async () => {
        const fixture = withTeamData({ email: 'booking', city: 'booking' });
        const conversation = createConversation({ fixture, flow, model: models.undecided });
        await conversation.send('Quiero una cotización');
        await conversation.send('Seguro Vehicular');
        conversation.values.set('email', 'cliente@example.com');
        conversation.values.set('placa_ramv_vehiculo', 'PBA-1234');
        const advice = await conversation.send('mejor quiero asesoría');
        assert.equal(advice.handoffAfterData, true, '«Seguro Vehicular» ya estaba dicho y en asesoría pide los datos del equipo');
        assert.equal(conversation.values.get('email'), 'cliente@example.com', 'un dato general no se olvida al cambiar de ruta');
        assert(!conversation.values.has('placa_ramv_vehiculo'), 'el dato de la ruta abandonada sí se olvida');
        assert(!advice.fields.includes('email'));
    });

    // Cada salida que pasa al equipo elige sus datos (2026-11-19, pedido del dueño sobre PRODESEG): en P1, «sin
    // respuesta clara» pide solo el celular; en P2, «Otro seguro» pide solo el nombre.
    const perExit = () => {
        const fixture = structuredClone(prodeseg);
        const p1 = fixture.tree.questions.find((item) => item.nodeKey === 'intencion_principal');
        Object.assign(p1, { isRequired: false, fallbackOutcome: 'handoff', fallbackCollectDataBeforeHandoff: true, fallbackHandoffFieldKeys: ['phone'] });
        const otro = fixture.tree.questions.find((item) => item.nodeKey === 'seguro_cotizacion').options.find((item) => item.optionKey === 'otro');
        Object.assign(otro, { collectDataBeforeHandoff: true, handoffFieldKeys: ['full_name'] });
        return fixture;
    };

    test(`${flow}: P1 sin respuesta clara pide solo el celular y después avisa al equipo`, async () => {
        const conversation = createConversation({ fixture: perExit(), flow, model: models.undecided });
        await conversation.send('Hola');
        await conversation.send('azul marino');
        assert.equal((await conversation.send('el perro ladra')).action, 'clarify');
        const data = await conversation.send('la luna es grande');
        assert.equal(data.action, 'ask_field');
        assert.equal(data.handoffAfterData, true);
        assert.deepEqual(data.fields, ['phone'], 'solo lo que eligió esa salida');
        assert.equal(conversation.request.state.handoffReason, 'no_match');
        conversation.values.set('phone', '0991234567');
        const handoff = await conversation.send('ya le pasé el número');
        assert.equal(handoff.action, 'handoff');
        assert.equal(handoff.handoffReason, 'no_match');
    });

    // Dueño, 2026-12-15: quien da sus datos y pasa al equipo también recibe el aviso de protección de datos, una sola vez.
    // Antes la derivación (`handoff` tras «Pedir datos antes de pasar al equipo») nunca lo llevaba si todo llegaba junto.
    test(`${flow}: P2 «Otro seguro» pide el nombre y la derivación lleva el aviso de protección de datos, una sola vez`, async () => {
        const conversation = createConversation({ fixture: perExit(), flow, model: models.undecided });
        await conversation.send('Quiero una cotización');
        const data = await conversation.send('Otro seguro');
        assert.equal(data.handoffAfterData, true);
        assert.notEqual(data.lopd, true, 'sin ningún dato todavía no hay aviso');
        conversation.values.set('full_name', 'Ana Pérez');
        const handoff = await conversation.send('me llamo Ana Pérez');
        assert.equal(handoff.action, 'handoff');
        assert.equal(handoff.lopdPending, true);
        assert.match(handoff.text, /^🔒 Al compartir sus datos, acepta que sean tratados[^\n]*\n\nGracias por contarnos\. Ya le avisé a nuestro equipo/);
        assert.equal(handoff.text.match(/protección de datos/gi).length, 1);
        const again = await conversation.send('gracias');
        assert.doesNotMatch(again.text ?? '', /protección de datos/i, 'ya salió: no se repite');
    });

    test(`${flow}: P2 «Otro seguro»: si el aviso ya salió con un dato anterior, la derivación no lo repite`, async () => {
        const conversation = createConversation({ fixture: perExit(), flow, model: models.undecided });
        await conversation.send('Quiero una cotización');
        await conversation.send('Otro seguro');
        // El cliente ya compartió un dato y el aviso ya salió en la respuesta que lo siguió.
        conversation.values.set('phone', '0991234567');
        const next = await conversation.send('mi celular es 0991234567');
        assert.notEqual(next.lopdPending, true, 'mientras falte un dato, el aviso va con la pregunta (lopd), no con la derivación');
        conversation.values.set('full_name', 'Ana Pérez');
        const handoff = await conversation.send('me llamo Ana Pérez');
        assert.equal(handoff.action, 'handoff');
        assert.notEqual(handoff.lopdPending, true);
        assert.doesNotMatch(handoff.text, /protección de datos/i);
    });

    test(`${flow}: P2 «Otro seguro» pide solo el nombre; sin la casilla deriva directo como siempre`, async () => {
        const conversation = createConversation({ fixture: perExit(), flow, model: models.undecided });
        await conversation.send('Quiero una cotización');
        const data = await conversation.send('Otro seguro');
        assert.equal(data.handoffAfterData, true);
        assert.deepEqual(data.fields, ['full_name']);
        assert.match(data.text, /^Perfecto\. Para que un asesor de nuestro equipo le contacte/);
        const direct = createConversation({ fixture: prodeseg, flow, model: models.undecided });
        await direct.send('Quiero una cotización');
        assert.equal((await direct.send('Otro seguro')).action, 'handoff');
    });

    test(`${flow}: PRODESEG conv. 19, «no quiero reunión» después de agendar no abre otra reserva`, async () => {
        const conversation = await toMedicalData(flow);
        conversation.book();
        const after = await conversation.send('no quiero reunión, quiero que me envíe una cotización');
        assert.equal(after.action, 'disabled');
    });
}

// Ir directo a la rama (2026-12-10, pedido del dueño por Metrovalores). Lo que el cliente dice que solo cabe
// en una rama la elige sola; lo que cabe en dos (Acciones, Notas de crédito) se pregunta, y lo dicho se guarda.
const metrovalores = loadFixture('real/metrovalores-casa-de-valores');
const steps = (reply) => reply.path.map((step) => `${step.nodeKey}=${step.optionKeys.join('+') || step.exit}:${step.source ?? 'code'}`);

for (const flow of FLOWS) {
    test(`${flow}: Metrovalores conv. 26, «invertir en papel comercial» va directo a la rama Comprar`, async () => {
        const conversation = createConversation({ fixture: metrovalores, flow, model: models.none });
        const direct = await conversation.send('Buen día, por favor quiero invertir en papel comercial AAA o AA+');
        assert.equal(direct.nodeKey, 'pregunta_6', 'pregunta el monto, no «¿comprar o vender?»');
        assert.deepEqual(steps(direct), ['pregunta_1=opcion_1:inferred', 'pregunta_5=opcion_1:mention']);
        assert.equal(conversation.modelCalls, 0);
    });

    test(`${flow}: Metrovalores conv. 25, «nota de crédito» cabe en las dos ramas: pregunta y no lo olvida`, async () => {
        const conversation = createConversation({ fixture: metrovalores, flow, model: models.none });
        assert.equal((await conversation.send('Hola buenas tardes !')).action, 'welcome');
        const asked = await conversation.send('Tengo una nota de crédito de $392 que me gustaría negociar');
        assert.equal(asked.nodeKey, 'pregunta_1');
        assert.deepEqual(asked.path, []);
        const sold = await conversation.send('Vender');
        assert.equal(sold.nodeKey, 'pregunta_10_2', 'no vuelve a preguntar qué instrumento');
        assert.deepEqual(steps(sold), ['pregunta_1=opcion_2:code', 'pregunta_8_2=opcion_2:mention']);
    });

    test(`${flow}: Metrovalores, con «¿comprar o vender?» en pantalla, «papel comercial» salta a su rama`, async () => {
        const conversation = createConversation({ fixture: metrovalores, flow, model: models.none });
        assert.equal((await conversation.send('Quiero acciones')).nodeKey, 'pregunta_1');
        const jumped = await conversation.send('Papel comercial');
        assert.equal(jumped.nodeKey, 'pregunta_6');
        assert.deepEqual(steps(jumped), ['pregunta_1=opcion_1:inferred', 'pregunta_5=opcion_1:mention']);
    });

    test(`${flow}: Metrovalores, «mejor quiero vender acciones» estando en Comprar cambia de rama`, async () => {
        const conversation = createConversation({ fixture: metrovalores, flow, model: models.none });
        assert.equal((await conversation.send('Quiero comprar')).nodeKey, 'pregunta_5');
        const changed = await conversation.send('Mejor quiero vender acciones');
        assert.equal(changed.nodeKey, 'pregunta_9_2', 'no toma «Acciones» como respuesta de la rama Comprar');
        assert.deepEqual(steps(changed), ['pregunta_1=opcion_2:code', 'pregunta_8_2=opcion_1:mention']);
    });

    test(`${flow}: Metrovalores, preguntar por un producto de una sola rama lo ubica en esa rama`, async () => {
        const conversation = createConversation({ fixture: metrovalores, flow, model: models.none });
        const answer = await conversation.send('¿Cuál es la rentabilidad del papel comercial?');
        assert.equal(answer.action, 'answer_catalog');
        assert.equal(answer.nodeKey, 'pregunta_6');
        assert.deepEqual(steps(answer), ['pregunta_1=opcion_1:inferred', 'pregunta_5=opcion_1:mention']);
    });

    test(`${flow}: Metrovalores, preguntar por algo de las dos ramas pregunta, y lo usa al responder`, async () => {
        const conversation = createConversation({ fixture: metrovalores, flow, model: models.none });
        const answer = await conversation.send('¿Cuánto pagan por las acciones?');
        assert.equal(answer.action, 'answer_catalog');
        assert.equal(answer.nodeKey, 'pregunta_1');
        const sold = await conversation.send('Vender');
        assert.equal(sold.nodeKey, 'pregunta_9_2', 'recuerda que preguntó por acciones');
    });

    test(`${flow}: Metrovalores, preguntar qué es una opción de la pregunta en pantalla no la elige`, async () => {
        const conversation = createConversation({ fixture: metrovalores, flow, model: models.none });
        assert.equal((await conversation.send('Quiero comprar')).nodeKey, 'pregunta_5');
        const answer = await conversation.send('¿Qué son las obligaciones?');
        assert.equal(answer.action, 'answer_catalog');
        assert.equal(answer.nodeKey, 'pregunta_5');
        assert.deepEqual(steps(answer), ['pregunta_1=opcion_1:code']);
    });

    test(`${flow}: Metrovalores, «papel comercial del mercado secundario» cabe en las dos ramas: pregunta`, async () => {
        const conversation = createConversation({ fixture: metrovalores, flow, model: models.none });
        const asked = await conversation.send('Quiero cotizar papel comercial del mercado secundario');
        assert.equal(asked.nodeKey, 'pregunta_1');
        assert.deepEqual(asked.path, []);
        const sold = await conversation.send('Vender');
        assert.equal(sold.nodeKey, 'pregunta_13');
    });
    // El aviso de protección de datos sale con el PRIMER dato que el cliente comparte (dueño, 2026-12-15), no al final:
    // antes solo salía al dar el nombre al inicio o al completar todos los datos, y quien daba un teléfono sin nombre
    // lo recibía recién al confirmar. Una sola vez por lead: la marca `_lopd_notified` es la misma de siempre.
    test(`${flow}: PRODESEG, el aviso de protección de datos sale con el primer dato y no se repite`, async () => {
        const conversation = createConversation({ fixture: prodeseg, flow, model: models.undecided });
        await conversation.send('Quiero una cotización');
        const asked = await conversation.send('Seguro Vehicular');
        assert.equal(asked.action, 'ask_field');
        assert.notEqual(asked.lopd, true, 'sin ningún dato compartido todavía no hay aviso');
        assert.doesNotMatch(asked.text, /protección de datos/i);
        conversation.values.set('phone', '0991234567');
        const first = await conversation.send('ese es mi número');
        assert.equal(first.action, 'ask_field');
        assert.equal(first.lopd, true, 'con el primer dato se avisa');
        assert.match(first.text, /Al compartir sus datos, acepta que sean tratados/);
        assert.equal(first.text.match(/protección de datos/gi).length, 1);
        conversation.values.set('full_name', 'Ana Pérez');
        const second = await conversation.send('me llamo Ana Pérez');
        assert.notEqual(second.lopd, true, 'una sola vez por lead');
        assert.doesNotMatch(second.text ?? '', /protección de datos/i);
    });
}

// Sedes, su horario y el SQL calificado v3 (2026-12-21, pedido literal del dueño). `sqls` lo calcula el simulador con la
// regla de dominio; la de Postgres se prueba con las mismas filas en tests/features/qualificationSqlV3.test.mjs.
const cityBranches = loadFixture('synthetic/city-branches');
const branchThenGold = loadFixture('synthetic/branch-then-gold');
const withTree = (fixture, change) => {
    const copy = structuredClone(fixture);
    change(copy.tree.questions);
    return copy;
};
const CONDADO = 'Centro comercial Condado Shopping';
{
    const flow = 'citas';
    const start = (fixture, model = models.none) => createConversation({ fixture, flow, model });

    test('citas: ciudad → sede → datos → cita, y el SQL sale con el primer dato', async () => {
        const conversation = start(cityBranches);
        const city = await conversation.send('Quiero agendar una cita');
        assert.match(city.text, /¿De qué ciudad nos escribe\?\n\n• Quito\n• Cuenca\n• Otra ciudad$/);
        const shown = await conversation.send('Quito');
        // Cada sede con sus datos, un dato por línea, como en el ejemplo del dueño.
        assert.match(shown.text, /¿En cuál de estas sedes desea agendar\?\n\n• Centro comercial Condado Shopping\nNombre: Centro comercial Condado Shopping\nUbicación: Av\. Inventada N10 y Calle Uno, Quito\nHorario de atención: Lunes - Viernes 10:00am - 07:00pm\nSábado 10:00am - 02:00pm\nDomingo no atendemos\n/);
        assert.match(shown.text, /\n\n• Quicentro Sur\n[^]*\n\n• San Luis Shopping\n/);
        const data = await conversation.send('2');
        assert.equal(data.action, 'ask_field');
        assert.equal(conversation.request.state.location.name, 'Quicentro Sur');
        assert.deepEqual(conversation.sqls, [], 'elegir la sede todavía no es un SQL');
        conversation.give('full_name', 'Ana Pérez');
        assert.deepEqual(conversation.sqls.map((item) => [item.rule, item.messageId, item.counts]), [['option_to_booking', 'm3', true]]);
        conversation.give('phone', '0990000000');
        conversation.book('2027-01-05', '10:00');
        assert.equal(conversation.sqls.length, 1);
    });

    for (const message of ['quiero una cita en centro comercial condado shopping', 'Quiero una cita en el condado', '¿puedo agendar en el Condado Shopping?']) {
        test(`citas: «${message}» salta directo a esa sede`, async () => {
            const conversation = start(cityBranches);
            const after = await conversation.send(message);
            assert.equal(after.action, 'ask_field', after.text);
            assert.equal(conversation.request.state.location.name, CONDADO);
            assert.deepEqual(after.path.map((step) => [step.nodeKey, step.source === 'inferred']), [['ciudad', true], ['sede_quito', false]]);
        });
    }

    test('citas: nombrar la sede en la segunda pregunta se salta la anterior aunque ya se haya mostrado', async () => {
        const conversation = start(cityBranches);
        await conversation.send('Quiero agendar una cita');
        const after = await conversation.send('en el mall del río');
        assert.equal(after.action, 'ask_field');
        assert.equal(conversation.request.state.location.name, 'Mall del Río');
    });

    test('citas: «¿dónde tienen agencias?» → «Quito» → sede', async () => {
        const conversation = start(cityBranches);
        const where = await conversation.send('¿dónde tienen agencias?');
        assert.equal(where.action, 'location_info');
        assert.match(where.text, /Quito: Centro comercial Condado Shopping, Quicentro Sur, San Luis Shopping\nCuenca: Mall del Río, Remigio Plaza\n\n¿De qué ciudad nos escribe\?/);
        const quito = await conversation.send('Quito');
        assert.equal(quito.nodeKey, 'sede_quito');
        await conversation.send('San Luis');
        assert.equal(conversation.request.state.location.name, 'San Luis Shopping');
        assert.equal(conversation.request.status, 'qualified');
    });

    test('citas: «¿tienen agencia en Cuenca?» muestra las de Cuenca y «¿qué horario tiene…?» el de esa sede', async () => {
        const conversation = start(cityBranches);
        const cuenca = await conversation.send('¿tienen agencia en Cuenca?');
        assert.match(cuenca.text, /En Cuenca contamos con estas sedes\.\n\n¿En cuál/);
        const hours = await conversation.send('¿qué horario tiene Remigio Plaza?');
        assert.match(hours.text, /^Horario de atención de Remigio Plaza:\nLunes - Viernes 09:00am - 05:00pm\n[^]*¿Desea agendar su cita en esta sede\?$/);
        assert.equal((await conversation.send('sí por favor')).action, 'ask_field');
        assert.equal(conversation.request.state.location.name, 'Remigio Plaza');
    });

    test('citas: una ciudad que el negocio no puso no se inventa: responde el asistente con sus preguntas frecuentes', async () => {
        const conversation = start(cityBranches, models.undecided);
        assert.equal((await conversation.send('¿tienen agencia en Otavalo?')).action, 'answer_catalog');
    });

    test('citas: una hora fuera del horario de la sede se dice sin modelo y ofrece horas de esa sede', async () => {
        const conversation = start(cityBranches);
        await conversation.send('quiero una cita en el Condado Shopping');
        conversation.give('full_name', 'Ana Pérez');
        conversation.give('phone', '0990000000');
        const late = await conversation.send('el martes a las 20:00');
        assert.equal(late.action, 'location_info');
        assert.match(late.text, /^Los martes atendemos en Centro comercial Condado Shopping de 10:00 a 19:00, así que a las 20:00 no es posible\. Ese día tengo libre: .*18:30\.\n\n¿Cuál le queda mejor\?$/);
        assert.match((await conversation.send('entonces el domingo')).text, /^Los domingos no atendemos en Centro comercial Condado Shopping\./);
        assert.equal((await conversation.send('el martes a las 18:00')).action, 'ask_field', 'dentro del horario sigue el camino normal, aunque «Reglas de tiempo» diga hasta las 17:00');
    });

    test('citas: sede → «¿tiene joyas de oro?» → cita conserva la sede', async () => {
        const conversation = start(branchThenGold);
        await conversation.send('Quiero agendar una cita');
        const gold = await conversation.send('Sede Norte');
        assert.equal(gold.nodeKey, 'oro');
        assert.equal((await conversation.send('sí')).action, 'ask_field');
        assert.equal(conversation.request.state.location.name, 'Sede Norte');
        conversation.give('phone', '0990000000');
        assert.deepEqual(conversation.sqls.map((item) => item.rule), ['option_to_booking']);
        // Cambiar de sede con los datos ya pedidos cambia la sede de la cita, sin otro SQL.
        await conversation.send('mejor Sede Valle');
        assert.equal(conversation.request.state.location.name, 'Sede Valle');
        assert.equal(conversation.sqls.length, 1);
    });

    test('citas: sin respuesta clara dos veces pasa al equipo con datos y NO es un SQL', async () => {
        const conversation = start(withTree(cityBranches, (questions) => { questions[0].isRequired = false; questions[0].fallbackCollectDataBeforeHandoff = true; }), models.undecided);
        await conversation.send('Quiero agendar una cita');
        await conversation.send('asdfgh');
        const data = await conversation.send('qwerty');
        assert.equal(data.handoffAfterData, true);
        conversation.give('full_name', 'Ana Pérez');
        conversation.give('phone', '0990000000');
        assert.equal((await conversation.send('listo')).action, 'handoff');
        assert.equal(conversation.request.state.exit.kind, 'fallback');
        assert.deepEqual(conversation.sqls, []);
    });

    test('citas: sin respuesta clara sigue a otra pregunta y ahí elige una opción válida: SÍ es un SQL', async () => {
        const conversation = start(withTree(branchThenGold, (questions) => { questions[0].isRequired = false; questions[0].fallbackOutcome = 'continue'; questions[0].fallbackQuestionKey = 'oro'; }), models.undecided);
        await conversation.send('Quiero agendar una cita');
        await conversation.send('asdfgh');
        assert.equal((await conversation.send('qwerty')).nodeKey, 'oro');
        await conversation.send('Solo tengo joyas de plata');
        assert.deepEqual(conversation.sqls, []);
        conversation.give('phone', '0990000000');
        assert.deepEqual(conversation.sqls.map((item) => item.rule), ['option_to_team_with_data']);
    });

    test('citas: «quiero hablar con una persona» al inicio no es un SQL', async () => {
        const conversation = start(cityBranches);
        const person = await conversation.send('quiero hablar con una persona');
        assert.equal(person.action, 'handoff');
        conversation.give('phone', '0990000000');
        assert.equal(conversation.request.state?.exit, undefined);
        assert.deepEqual(conversation.sqls, []);
    });

    test('citas: «Otra ciudad» pasa al equipo sin pedir datos: SQL de inmediato, con el mensaje que lo produjo', async () => {
        const conversation = start(cityBranches);
        await conversation.send('Quiero agendar una cita');
        assert.equal((await conversation.send('Otra ciudad')).action, 'handoff');
        assert.deepEqual(conversation.sqls.map((item) => [item.rule, item.messageId, item.answer]), [['option_to_team', 'm2', ['otra']]]);
    });

    test('citas: reagendar no es otro SQL', async () => {
        const conversation = start(cityBranches);
        await conversation.send('quiero una cita en el Condado Shopping');
        conversation.give('phone', '0990000000');
        conversation.book('2027-01-20', '11:00');
        for (const message of ['¿puedo mover mi cita para el jueves?', 'quiero reagendar mi cita', 'cambie mi cita para el viernes a las 15:00']) {
            assert.equal((await conversation.send(message)).reason, 'booked', message);
        }
        assert.equal(conversation.sqls.length, 1);
        // Y si con la cita todavía por venir vuelve a recorrer las preguntas, es el mismo caso.
        await conversation.send('quiero agendar otra cita');
        assert.equal(conversation.request.state.nodeKey, 'ciudad');
        await conversation.send('Quito');
        await conversation.send('Quicentro Sur');
        assert.deepEqual(conversation.sqls.map((item) => item.counts), [true, false]);
    });

    for (const message of ['Hola, quiero agendar una cita', 'el 10 de marzo a las 11:00', 'quisiera otra cita']) {
        test(`citas: vuelve en otro mes («${message}»), recorre las preguntas desde el inicio y es un segundo SQL`, async () => {
            const conversation = start(cityBranches, models.undecided);
            await conversation.send('quiero una cita en el Condado Shopping');
            conversation.give('phone', '0990000000');
            conversation.book('2027-01-05', '11:00');
            conversation.travelTo(new Date('2027-03-08T15:00:00Z'));
            const back = await conversation.send(message);
            assert.equal(back.nodeKey, 'ciudad', 'la primera pregunta, no la sede de la vez pasada');
            assert.equal(conversation.request.state.location, undefined);
            await conversation.send('Cuenca');
            await conversation.send('Mall del Río');
            assert.deepEqual(conversation.sqls.map((item) => [item.requestId, item.counts]), [[1, true], [2, true]]);
        });
    }

    test('citas: después de su cita, una pregunta la responde el asistente sin abrir nada', async () => {
        const conversation = start(cityBranches);
        await conversation.send('quiero una cita en el Condado Shopping');
        conversation.give('phone', '0990000000');
        conversation.book('2027-01-05', '11:00');
        conversation.travelTo(new Date('2027-03-08T15:00:00Z'));
        assert.equal((await conversation.send('¿cuánto cuesta un anillo de plata?')).reason, 'booked');
        assert.equal((await conversation.send('gracias por la atención')).reason, 'booked');
        assert.equal(conversation.sqls.length, 1);
    });

    test('citas: el equipo cerró el caso y vuelve a pedir una cita: solicitud nueva desde la primera pregunta', async () => {
        const conversation = start(cityBranches);
        await conversation.send('Quiero agendar una cita');
        await conversation.send('Otra ciudad');
        conversation.resolveByTeam();
        conversation.travelTo(new Date('2027-02-01T15:00:00Z'));
        const back = await conversation.send('quiero agendar una cita');
        assert.equal(back.nodeKey, 'ciudad');
        await conversation.send('Otra ciudad');
        assert.deepEqual(conversation.sqls.map((item) => item.counts), [true, true]);
    });

    test('citas: con el equipo todavía atendiéndolo, volver a las preguntas es el mismo caso', async () => {
        const conversation = start(cityBranches);
        await conversation.send('Quiero agendar una cita');
        await conversation.send('Otra ciudad');
        await conversation.send('quiero agendar una cita');
        await conversation.send('Quito');
        await conversation.send('Quicentro Sur');
        conversation.give('phone', '0990000000');
        assert.equal(conversation.sqls.filter((item) => item.counts).length, 1);
    });
}

// Correo y ciudad son obligatorios para la reunión (la invitación los necesita), no para pasar al equipo (dueño, 2026-12-21).
// La fila guardada los trae como obligatorios igual: antes el cliente que solo daba su nombre quedaba trabado.
const teamWithContactData = {
    business: 'Arquetipo asesoría', objective: 'meetings',
    tree: { config: { enabled: true, askAllQuestions: true, maxQuestionsPerConversation: 5 }, questions: [
        { nodeKey: 'que_busca', question: '¿Qué le gustaría hacer?', isRoot: true, isRequired: true, answerKind: 'single_choice', options: [
            { optionKey: 'reunion', label: 'Agendar una reunión', outcome: 'qualify', displayOrder: 1 },
            { optionKey: 'asesor', label: 'Recibir una asesoría', outcome: 'handoff', collectDataBeforeHandoff: true,
                handoffFieldKeys: ['full_name', 'email', 'city'], displayOrder: 2 }] }] },
    leadFields: [['full_name', 'Nombre completo'], ['email', 'Correo electrónico'], ['city', 'Ciudad']].map(([fieldKey, label]) => ({
        fieldKey, label, enabled: true, required: true, valueType: 'text', captureTiming: 'when_scheduling' })),
};
test('reuniones: hacia el equipo da solo su nombre: pasa al equipo y es un SQL', async () => {
    const conversation = createConversation({ fixture: teamWithContactData, flow: 'reuniones', model: models.none });
    await conversation.send('Quiero empezar con esto');
    const asked = await conversation.send('Recibir una asesoría');
    assert.deepEqual(asked.fields, ['full_name', 'email', 'city'], 'los tres se piden una vez');
    const after = await conversation.answerData({ full_name: 'Ana Pérez' });
    assert.equal(after.action, 'handoff');
    assert.deepEqual(conversation.sqls.map((item) => item.rule), ['option_to_team_with_data']);
    // Si después sí quiere la reunión, el correo y la ciudad que omitió vuelven a pedirse: la invitación los necesita.
    await conversation.send('quiero agendar una reunión');
    const meeting = await conversation.send('Agendar una reunión');
    assert.equal(meeting.action, 'ask_field');
    assert.deepEqual(meeting.fields, ['email', 'city']);
});
test('reuniones: hacia el equipo, el nombre sí sigue siendo obligatorio; hacia la reunión, los tres', async () => {
    const team = createConversation({ fixture: teamWithContactData, flow: 'reuniones', model: models.none });
    await team.send('Quiero empezar con esto');
    await team.send('Recibir una asesoría');
    const missing = await team.answerData({ email: 'ana@example.test' });
    assert.equal(missing.action, 'ask_field');
    assert.deepEqual(missing.fields, ['full_name']);
    const meeting = createConversation({ fixture: teamWithContactData, flow: 'reuniones', model: models.none });
    await meeting.send('Quiero empezar con esto');
    await meeting.send('Agendar una reunión');
    assert.deepEqual((await meeting.answerData({ full_name: 'Ana Pérez' })).fields, ['email', 'city']);
});

// Trato de tú o de usted (2026-12-21): el negocio lo elige y el nodo lo lee de la línea «TRATO AL
// CLIENTE» del prompt publicado. Un negocio que no eligió sigue en «usted», letra por letra.
for (const flow of FLOWS) {
    test(`${flow}: el negocio que eligió «tú» no recibe ni un «usted», y el que no eligió no cambia`, async () => {
        const open = async (addressForm) => {
            const conversation = createConversation({ fixture: prodeseg, flow, model: models.undecided, addressForm });
            return (await conversation.send('Quiero una cotización')).text;
        };
        const usted = await open('usted');
        const tu = await open('tu');
        assert.match(usted, /^Con gusto le ayudo\./, 'sin elegir, el asistente sigue hablando de usted');
        assert.match(tu, /^Con gusto te ayudo\./, 'elegido «tú», el saludo cambia y conserva la minúscula');
        assert.equal(usted.replace('le ayudo', 'te ayudo'), tu, 'solo cambia el trato, no el resto del mensaje');
    });
}
