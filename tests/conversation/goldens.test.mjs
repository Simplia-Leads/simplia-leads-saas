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

for (const flow of FLOWS) {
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
