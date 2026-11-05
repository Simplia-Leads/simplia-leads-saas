// Conversaciones reales que fallaron, con sus mensajes literales. Regla: ningún fallo del bot se
// cierra sin su conversación aquí. Primero se comprueba que falla con el código anterior.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FLOWS, createConversation, loadFixture, models } from './simulator.mjs';

const prodeseg = loadFixture('real/prodeseg');
const test100 = loadFixture('real/test-100');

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

for (const flow of FLOWS) {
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
        await toPerson.send('Quiero cotizar un seguro vehicular');
        const advice = await toPerson.send('mejor quiero asesoría');
        assert.equal(advice.routeChangedTo, 'Quiero asesoría');
        assert.equal(advice.nodeKey, 'seguro_asesoria');
        const handed = await toPerson.send('Seguro Médico');
        assert.equal(toPerson.request.status, 'handoff', 'esa opción deriva por configuración del negocio');
        assert.equal(handed.action, 'handoff');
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
        const booking = await conversation.send('Quiero agendar una cita');
        assert.equal(booking.action, 'offer_declined', 'pedir agendar sí lo retoma');
    });
}
