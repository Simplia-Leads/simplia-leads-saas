// 2026-10-13 — Prodeseg Test findings: identity ("asistente virtual"),
// inconsistent welcomes, labels flipping, handoff muting the chat and an
// unclear handoff email. Exercises the real n8n node code from the versioned
// workflows plus the pure email builder.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import createJiti from 'jiti';

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const FORBIDDEN = /asistente virtual|chat ?bot|\bbot\b|inteligencia artificial|agente virtual/i;

const load = (flow) => {
    const workflow = JSON.parse(readFileSync(new URL(`../../n8n/workflows/${flow}.json`, import.meta.url)));
    return new Map(workflow.nodes.map((node) => [node.name, node]));
};
const lookup = (values) => (name) => ({ first: () => ({ json: values[name] ?? {} }), all: () => [] });

for (const flow of ['citas', 'reuniones']) {
    const nodes = load(flow);
    const directReply = (runtime) => new AsyncFunction('$input', '$', nodes.get('QUALIFICATION_DIRECT_REPLY').parameters.jsCode)(
        { first: () => ({ json: runtime }) },
        lookup({ Variables: { organization_name: 'Prodeseg Test' } }),
    ).then((items) => items[0].json.output);
    const parse = (content, runtime, message = '') => new AsyncFunction('$input', '$', nodes.get('BOT_PARSE_RESPONSE').parameters.jsCode)(
        { first: () => ({ json: { choices: [{ message: { content } }] } }) },
        lookup({ Variables: { organization_name: 'Prodeseg Test' },
            QUALIFICATION_RUNTIME_ADVANCE: runtime, 'Message & Date': { message } }),
    ).then((items) => items[0].json.output);

    test(`${flow}: con una pregunta pendiente, ninguna pregunta del modelo compite con ella (PRODESEG, 2026-11-04)`, async () => {
        const question = { nodeKey: 'p1', text: '¿Qué te gustaría hacer hoy?', options: ['Quiero una cotización', 'Quiero asesoría'] };
        const runtime = { stage: 'enforce', action: 'answer_catalog', requestId: 'r', question };
        const out = await parse('¡Perfecto! Para orientarle mejor, ¿podría indicarme qué tipo de seguro busca? Cubrimos vehículos y salud. ¿Cuál opción prefiere?', runtime);
        assert.doesNotMatch(out, /podría indicarme|Cuál opción/);
        assert.match(out, /Cubrimos vehículos y salud\./);
        assert.match(out, /Para continuar: ¿Qué te gustaría hacer hoy\?\n• Quiero una cotización\n• Quiero asesoría$/);
        const onlyQuestions = await parse('¿Qué tipo de seguro busca?', runtime);
        assert.match(onlyQuestions, /^Con gusto le ayudo con eso\.\n\nPara continuar:/, 'si solo escribió preguntas, queda el texto de respaldo');
    });

    test(`${flow}: la bienvenida es una sola plantilla, en usted y sin "asistente virtual"`, async () => {
        const welcome = await directReply({ action: 'welcome_field', field: {
            key: 'full_name', question: 'Para atenderle mejor, ¿me comparte su nombre y apellido?' } });
        assert.match(welcome, /^👋 ¡Hola! Bienvenido a Prodeseg Test\. Soy el asistente de Prodeseg Test/);
        assert.match(welcome, /¿me comparte su nombre y apellido\?/);
        assert.doesNotMatch(welcome, FORBIDDEN);
        assert.doesNotMatch(welcome, /Para continuar, aún necesito/);
        for (const action of ['welcome', 'welcome_repeat', 'offer_handoff', 'handoff', 'handoff_pending', 'disqualified', 'clarify']) {
            const text = await directReply({ action, question: { text: '¿Qué le gustaría proteger?', options: ['Vehicular'] } });
            assert.doesNotMatch(text, FORBIDDEN, action);
            assert.doesNotMatch(text, /\b(te ayudo|tu caso|contigo|cuéntame|quieres)\b/i, `${action} debe usar usted`);
        }
    });

    test(`${flow}: «no me interesa» usa la plantilla del negocio, y lo demás no reprocha (2026-11-05)`, async () => {
        const BS = String.fromCharCode(92);
        // Forma literal del prompt publicado.
        const prompt = `28. PLANTILLA_NO_INTERES\nCuándo se activa: x\n\nPlantilla:\nPLANTILLA_NO_INTERES\n⚠️ Apreciamos mucho su tiempo [nombre].${BS}n\nSi en otra ocasión desea conocer más sobre nuestros servicios, será un placer atenderle.${BS}n\nProdeseg siempre estará a su disposición.${BS}n\n\n\n29. PLANTILLA_NO_AYUDA\nzzz`;
        const withPrompt = (runtime) => new AsyncFunction('$input', '$', nodes.get('QUALIFICATION_DIRECT_REPLY').parameters.jsCode)(
            { first: () => ({ json: runtime }) },
            lookup({ Variables: { organization_name: 'Prodeseg' }, RENDER_PROMPT_FROM_DB: { compiled_prompt: prompt } }),
        ).then((items) => items[0].json.output);
        assert.equal(await withPrompt({ action: 'declined_interest', leadName: 'ana' }),
            'Apreciamos mucho su tiempo Ana.\n\nSi en otra ocasión desea conocer más sobre nuestros servicios, será un placer atenderle.\n\nProdeseg siempre estará a su disposición.');
        assert.match(await withPrompt({ action: 'declined_interest' }), /^Apreciamos mucho su tiempo\.\n\nSi en otra/, 'sin nombre no deja un hueco');
        assert.match(await directReply({ action: 'declined_interest' }), /^Apreciamos mucho su tiempo\. Si en otra/, 'sin plantilla, el texto de respaldo');
        const later = await directReply({ action: 'postponed' });
        assert.match(later, /Cuando guste/);
        assert.doesNotMatch(later, /¿|\?/, 'no insiste');
        const question = { text: '¿Qué le gustaría proteger?', options: ['Vehicular', 'Hogar'] };
        assert.equal(await directReply({ action: 'no_booking_to_manage', question }),
            'No veo ninguna reserva registrada en esta conversación.\n\n¿Qué le gustaría proteger?\n• Vehicular\n• Hogar');
        assert.match(await directReply({ action: 'no_booking_to_manage', field: { question: '¿Me comparte su correo?' } }), /\n\n¿Me comparte su correo\?$/);
        assert.match(await directReply({ action: 'no_booking_to_manage' }), /\n\n¿Desea agendar una o tiene alguna consulta\?$/);
        for (const [messageKind, opening] of [['greeting', /^¡Hola! 😊 Con gusto seguimos\./], ['acknowledgement', /^Con gusto\. Para continuar:/],
            ['data_ahead', /^Gracias\. Primero, para orientarle mejor:/], ['declines_person', /^De acuerdo, seguimos por aquí\./],
            ['booking', /^Con gusto le ayudo a agendar\. Primero:/]]) {
            const text = await directReply({ action: 'clarify', messageKind, question });
            assert.match(text, opening, messageKind);
            assert.doesNotMatch(text, /Disculpe|no logré/, `${messageKind}: no es una respuesta equivocada`);
            assert.match(await directReply({ action: 'ask_field', messageKind, field: { question: '¿Su correo?' } }), opening, messageKind);
        }
        assert.match(await directReply({ action: 'clarify', question: { text: '¿Qué necesita?', options: [], answerKind: 'free_text' } }), /no logré entender su respuesta/,
            'una pregunta abierta no tiene opciones que nombrar');
        assert.match(await directReply({ action: 'offer_handoff', reason: 'complaint' }), /^Disculpe las molestias\./);
        assert.match(await directReply({ action: 'offer_handoff', reason: 'doubt' }), /^Con gusto le ayudo a aclararlo\./);
    });

    test(`${flow}: la bienvenida es la plantilla del negocio, para todos los negocios`, async () => {
        const BS = String.fromCharCode(92);
        const body = '👋 Bienvenido a Coriesgos.\n\nPara brindarle información detallada, necesitamos los siguientes datos:\n\n• Nombre y Apellido';
        const prompt = '2. PLANTILLA_BIENVENIDA\nCuándo se activa: x\n\nPlantilla:\nPLANTILLA_BIENVENIDA\n'
            + body.split('\n\n').join(BS + 'n\n') + BS + 'n\n\n\n3. PLANTILLA_BIENVENIDA_FALTAN_DATOS\nzzz';
        const values = { Variables: { organization_name: 'Test 3' }, RENDER_PROMPT_FROM_DB: { compiled_prompt: prompt } };
        const reply = async (runtime) => (await new AsyncFunction('$input', '$', nodes.get('QUALIFICATION_DIRECT_REPLY').parameters.jsCode)(
            { first: () => ({ json: runtime }) }, lookup(values)))[0].json.output;
        assert.equal(await reply({ stage: 'off', action: 'welcome' }), body, 'sin motor: la plantilla tal cual');
        assert.equal(await reply({ stage: 'enforce', action: 'welcome_field', field: { question: '¿Me comparte su nombre?' } }),
            '👋 Bienvenido a Coriesgos.\n\n¿Me comparte su nombre?', 'con motor: saludo de la plantilla + el dato del motor');
        const answered = (await new AsyncFunction('$input', '$', nodes.get('BOT_PARSE_RESPONSE').parameters.jsCode)(
            { first: () => ({ json: { choices: [{ message: { content: 'Cuesta 39,90 USD. ¿Le gustaría agendar?' } }] } }) },
            lookup({ ...values, QUALIFICATION_RUNTIME_ADVANCE: { stage: 'off', action: 'welcome_answer' } })))[0].json.output;
        assert.equal(answered, '👋 Bienvenido a Coriesgos.\n\nCuesta 39,90 USD.\n\nPara brindarle información detallada, necesitamos los siguientes datos:\n\n• Nombre y Apellido');
        const advance = nodes.get('QUALIFICATION_RUNTIME_ADVANCE').parameters.jsCode;
        const offRun = async (message, memory) => (await new AsyncFunction('$', advance)((name) => ({
            first: () => ({ json: name === 'Variables' ? { qualification_stage: 'off' } : { message } }),
            all: () => memory.map((type) => ({ json: { message: { type } } })),
        })))[0].json;
        assert.deepEqual(await offRun('hola', []), { stage: 'off', action: 'welcome', firstContact: true, firstKind: 'greeting', bookingAllowed: null, direct: true });
        assert.equal((await offRun('¿cuánto cuesta?', [])).action, 'disabled', 'pregunta concreta: sin bienvenida');
        assert.equal((await offRun('¿qué hacen?', [])).action, 'welcome_answer');
        assert.equal((await offRun('quiero agendar una reunión', [])).action, 'disabled');
        assert.equal((await offRun('hola', ['human', 'ai'])).action, 'disabled', 'solo el primer mensaje');
    });

    test(`${flow}: tras capturar el nombre saluda por el nombre antes de P1`, async () => {
        const text = await directReply({ action: 'ask', greetName: 'justin gomez',
            question: { text: '¿Qué le gustaría proteger?', options: ['Vehicular', 'Hogar'] } });
        assert.match(text, /^Mucho gusto, Justin\./);
        assert.match(text, /• Vehicular\n• Hogar/);
    });

    test(`${flow}: el saneador quita la identidad de bot que escriba el modelo`, async () => {
        const out = await parse('Hola, soy un chatbot. Como asistente virtual de Prodeseg, uno de nuestros agentes le llamará.', {});
        assert.doesNotMatch(out, FORBIDDEN);
        assert.match(out, /una persona de nuestro equipo/);
        assert.match(await parse('Trabajamos con agentes de seguros certificados.', {}), /agentes de seguros/,
            '"agente de seguros" es vocabulario legítimo');
    });

    test(`${flow}: nombre pendiente → respuesta + recordatorio determinista; primer contacto → bienvenida`, async () => {
        const field = { key: 'full_name', label: 'nombre completo', question: 'Para atenderle mejor, ¿me comparte su nombre y apellido?' };
        const pending = await parse('Ofrecemos seguros vehiculares, médicos y de hogar.',
            { stage: 'enforce', action: 'answer_catalog', fieldPrompt: 'pending', field });
        assert.match(pending, /de hogar\.\n\n🔒 Para continuar, aún necesito:\n• Su nombre y apellido$/);
        const first = await parse('Ofrecemos seguros vehiculares.', { stage: 'enforce', action: 'welcome_answer', fieldPrompt: 'ask', field });
        assert.match(first, /^👋 ¡Hola! Bienvenido a Prodeseg Test\./);
        assert.match(first, /¿me comparte su nombre y apellido\?$/);
        assert.doesNotMatch(first, /aún necesito/);
        const offer = await parse('Cuesta 39,90 USD al mes. ¿Le gustaría que coordinemos una reunión con un asesor? 😊',
            { stage: 'enforce', action: 'answer_catalog', fieldPrompt: 'ask', field });
        assert.doesNotMatch(offer, /coordinemos/, 'la oferta del modelo no compite con la pregunta del sistema');
        assert.match(offer, /39,90 USD al mes\.\n\nPara atenderle mejor/);
        const duplicated = await parse('🔒 ¡Gracias por compartir su información!\\n\nPara continuar, aún necesito:\\n\n• Su nombre y apellido\\n\nCuando tenga esa información, compártala por aquí.',
            { stage: 'enforce', action: 'answer_catalog', fieldPrompt: 'pending', field });
        assert.equal(duplicated.match(/aún necesito/g).length, 1, 'el recordatorio aparece una sola vez');
        assert.match(duplicated, /^Con gusto le ayudo con eso\.\n\n🔒 Para continuar, aún necesito:\n• Su nombre y apellido$/);
        const handedOff = await parse('Cubre incendio y robo. ¿Desea que le ayude a agendar una reunión?',
            { stage: 'enforce', action: 'answer_catalog', status: 'handoff' });
        assert.equal(handedOff, 'Cubre incendio y robo.');
    });

    test(`${flow}: gpt-4.1-mini y regla de identidad para todos los negocios`, () => {
        const code = nodes.get('BOT_BUILD_REQUEST').parameters.jsCode;
        assert.match(code, /const DEFAULT_MODEL = 'gpt-4\.1-mini';/);
        assert.match(code, /botModel/, 'el modelo lo decide el runtime (billing_settings.bot_model)');
        assert.match(code, /\/\^gpt-6\/i\.test\(MODEL\) \? 'none' : 'low'/, 'gpt-6-luna no admite minimal y acierta igual con none');
        assert.doesNotMatch(code, /o3-mini/);
        assert.match(code, /REGLA DE IDENTIDAD/);
        assert.match(code, /const stableSystem = modelPrompt \+ identityRule;/);
        assert.match(code, /RUNTIME_TREE_BOUNDARY_2026_10_23/);
        new AsyncFunction(code);
    });

    test(`${flow}: el turno dice qué pasó y la política deja una sola etiqueta (ONE_LABEL_2026_12_08)`, async () => {
        const { decideBotLabels } = createJiti(import.meta.url)('../../supabase/functions/_shared/label-policy.ts');
        const matcher = nodes.get('PIPELINE_STAGE_MATCHER').parameters.jsCode;
        assert.match(matcher, /ONE_LABEL_2026_12_08/);
        assert.doesNotMatch(matcher, /labels_override/, 'n8n ya no arma la lista de etiquetas: la decide apply_bot_labels');
        // Lo mismo que hace qualification-runtime-api: la intención del turno contra las etiquetas vivas.
        const run = (runtime, labels, matcherStage = 'solicita_informacion') => new AsyncFunction('$input', '$json', '$', 'items', matcher)(
            {}, {}, lookup({
                'Bring BRE bot version': { matcher_code: `return { pipeline_stage: '${matcherStage}', matched_template: null };` },
                QUALIFICATION_RUNTIME_ADVANCE: runtime,
                Webhook: { body: { conversation: { labels } } },
            }), [],
        ).then((items) => ({ ...items[0].json, labels: decideBotLabels({ current: labels, intent: items[0].json.label_intent }).labels }));
        const handoff = await run({ stage: 'enforce', action: 'handoff', status: 'handoff', handoffReason: 'human_request' },
            ['solicita_informacion'], 'cita_agendada');
        assert.deepEqual(handoff.labels, ['tiene_dudas'], 'el texto de derivación nunca debe etiquetarse como cita agendada');
        assert.equal(handoff.pipeline_stage, 'tiene_dudas');
        // Lo decidió el árbol del negocio: gestion_humana. Ninguna derivación suma interesado (SQL v2 cobra reservas).
        const noMatch = await run({ stage: 'enforce', action: 'handoff', status: 'handoff', handoffReason: 'no_match' },
            ['solicita_informacion']);
        assert.deepEqual(noMatch.labels, ['gestion_humana']);
        const configured = await run({ stage: 'enforce', action: 'handoff', status: 'handoff', handoffReason: 'configured_option' },
            ['interesado']);
        assert.deepEqual(configured.labels, ['gestion_humana']);
        assert.equal(configured.pipeline_stage, 'gestion_humana');
        const repeatRequest = await run({ stage: 'enforce', action: 'handoff_pending', status: 'handoff' }, ['tiene_dudas']);
        assert.deepEqual(repeatRequest.labels, ['tiene_dudas'], 'volvió a pedir una persona: sigue en la bandeja');
        const later = await run({ stage: 'enforce', action: 'answer_catalog', status: 'handoff' }, ['tiene_dudas', 'interesado']);
        assert.deepEqual(later.labels, ['tiene_dudas'], 'la pareja vieja queda en una sola etiqueta');
        const sentToListado = await run({ stage: 'enforce', action: 'answer_catalog', status: 'handoff' }, ['solicita_informacion']);
        assert.deepEqual(sentToListado.labels, ['solicita_informacion'],
            'un administrador lo mandó al Listado: un turno con la solicitud aún derivada no lo devuelve a la bandeja');
        const noDowngrade = await run({ stage: 'enforce', action: 'ask' }, ['interesado']);
        assert.deepEqual(noDowngrade.labels, ['interesado'], 'la etiqueta no retrocede');
        assert.equal(noDowngrade.pipeline_stage, 'solicita_informacion', 'pipeline_stage es la etapa de este turno');
        const human = await run({ stage: 'enforce', action: 'ask' }, ['seguimiento_humano', 'solicita_informacion']);
        assert.deepEqual(human.labels, ['seguimiento_humano'], 'en la Cola: el asistente responde pero no la cambia');
        const notBooked = await run({ stage: 'enforce', action: 'answer_catalog', status: 'qualified' }, ['interesado'], 'cita_agendada');
        assert.equal(notBooked.pipeline_stage, 'interesado',
            '"¿coordinamos una reunión?" no es una cita: solo los nodos de reserva ponen cita_agendada');
        const booked = await run({ stage: 'enforce', action: 'ask' }, ['cita_agendada', 'interesado']);
        assert.deepEqual(booked.labels, ['cita_agendada']);
        const welcome = await run({ stage: 'enforce', action: 'welcome_field' }, []);
        assert.equal(welcome.pipeline_stage, 'bienvenida');
        assert.deepEqual(welcome.labels, ['bienvenida']);
        const afterHours = await run({ stage: 'enforce', action: 'ask' }, ['fuera_de_horario']);
        assert.deepEqual(afterHours.labels, ['solicita_informacion'], 'al volver a responder, la etiqueta del asistente reemplaza fuera_de_horario');
        // 2026-10-14: the same rules apply to businesses without the engine.
        const off = await run({ stage: 'off', action: 'disabled' }, [], 'interesado');
        assert.equal(off.pipeline_stage, 'interesado');
        assert.deepEqual(off.labels, ['interesado']);
        assert.equal(off.runtime_override, false, 'sin motor, el correo heredado de dudas sigue igual');
        const offConfirmText = await run({ stage: 'off', action: 'disabled' }, ['interesado'], 'cita_agendada');
        assert.deepEqual(offConfirmText.labels, ['interesado'], 'el texto de confirmación no basta: cita_agendada solo tras la reserva real');
        const offDoubts = await run({ stage: 'off', action: 'disabled' }, ['solicita_informacion'], 'tiene_dudas');
        assert.deepEqual(offDoubts.labels, ['tiene_dudas']);
        assert.equal(offDoubts.pipeline_stage, 'tiene_dudas', 'have doubts? y TEAM_HANDOFF_GUARD lo siguen leyendo');
        const offBack = await run({ stage: 'off', action: 'disabled' }, ['tiene_dudas', 'interesado'], 'solicita_informacion');
        assert.deepEqual(offBack.labels, ['tiene_dudas'], 'sin retroceso');
        const offNoAplica = await run({ stage: 'off', action: 'disabled' }, ['interesado'], 'desinteresado');
        assert.deepEqual(offNoAplica.labels, ['desinteresado']);
        // 2026-11-05: quien dice que no le interesa queda desinteresado, en cualquier etapa anterior a una persona.
        for (const [status, labels] of [['active', ['solicita_informacion']], ['qualified', ['interesado']]]) {
            const declined = await run({ stage: 'enforce', action: 'declined_interest', status }, labels);
            assert.equal(declined.pipeline_stage, 'desinteresado', status);
            assert.deepEqual(declined.labels, ['desinteresado'], status);
        }
        const declinedAfterPerson = await run({ stage: 'enforce', action: 'declined_interest', status: 'handoff' }, ['tiene_dudas', 'interesado']);
        assert.deepEqual(declinedAfterPerson.labels, ['tiene_dudas'], 'ya hay una persona avisada');
        const postponed = await run({ stage: 'enforce', action: 'postponed', status: 'qualified' }, ['interesado']);
        assert.deepEqual(postponed.labels, ['interesado'], 'dejarlo para después no descarta a nadie');
        const comesBack = await run({ stage: 'enforce', action: 'ask_field', status: 'qualified' }, ['desinteresado']);
        assert.deepEqual(comesBack.labels, ['interesado'], 'si vuelve y califica, la etiqueta avanza');
        const offBackToInterest = await run({ stage: 'off', action: 'disabled' }, ['desinteresado'], 'interesado');
        assert.deepEqual(offBackToInterest.labels, ['interesado']);
        const offWelcome = await run({ stage: 'off', action: 'welcome' }, [], 'solicita_informacion');
        assert.deepEqual(offWelcome.labels, ['bienvenida']);
        const keepHuman = await run({ stage: 'off', action: 'disabled' }, ['seguimiento_humano', 'interesado'], 'solicita_informacion');
        assert.deepEqual(keepHuman.labels, ['seguimiento_humano']);

        // Ningún nodo escribe etiquetas directo en Chatwoot: todos mandan una intención a apply_bot_labels.
        const nodeList = JSON.parse(readFileSync(new URL(`../../n8n/workflows/${flow}.json`, import.meta.url)));
        const outgoing = (name, index) => (nodeList.connections[name]?.main?.[index] || []).map((edge) => edge.node);
        assert.deepEqual(nodeList.nodes.filter((node) => /\/labels\s*$/.test(String(node.parameters?.url ?? ''))).map((node) => node.name), [],
            `${flow}: un nodo escribe la lista de etiquetas por su cuenta`);
        const intentOf = (name) => {
            const parameters = nodes.get(name).parameters;
            assert.match(parameters.url, /functions\/v1\/qualification-runtime-api$/, name);
            assert.equal(parameters.headerParameters.parameters[0].name, 'x-bot-runtime-secret', name);
            assert.match(parameters.jsonBody, /action: 'apply_bot_labels'/, name);
            assert.doesNotMatch(parameters.jsonBody, /interesado/, `${name}: nunca agrega interesado`);
            return parameters.jsonBody.match(/intent: (.*) \}\) \}\}$/)[1];
        };
        for (const name of ['label "CITA AGENDADA"', 'label "Cita Agendada"1', 'label "CITA AGENDADA" prueba']) {
            assert.equal(intentOf(name), "{ kind: 'booked' }", name);
        }
        assert.equal(intentOf("label 'solicita_informacion'"), "{ kind: 'cancelled' }");
        assert.equal(intentOf('label lead'), "($json.label_intent || { kind: 'ensure' })");
        for (const name of ['Label "desinteesado"', 'Label "desinteesado"1']) {
            assert.equal(intentOf(name), "{ kind: 'turn', stage: 'solicita_informacion' }", `${flow}: una imagen no es desinterés`);
        }
        assert(outgoing('TRIAL_PERSIST_GATE', 1).includes('label "CITA AGENDADA" prueba'),
            `${flow}: una reunión/cita de prueba gratuita también queda agendada`);
        assert(outgoing('delete scheduled appointment fields', 0).includes("label 'solicita_informacion'"),
            `${flow}: cancelar quita cita_agendada`);
        const storedProduct = nodes.get('Is there a stored poduct?').parameters.conditions;
        assert.equal(storedProduct.combinator, 'and');
        assert(storedProduct.conditions.some((item) => /includes\('cita_agendada'\)/.test(item.leftValue)),
            `${flow}: un producto detectado temprano no es una cita agendada`);
        const chunk = async (output) => {
            const item = { output };
            const result = await new AsyncFunction('$json', '$', '$input', nodes.get('RESPONSE_CHUNKER_FINAL').parameters.jsCode)(item,
                lookup({ Variables: { emoji_mode: 'moderate' } }), { first: () => ({ json: item }), all: () => [{ json: item }] });
            return Object.values(result[0].json).filter(Boolean);
        };
        const welcomeParts = await chunk('👋 ¡Hola! Bienvenido a Prodeseg Test. Soy el asistente de Prodeseg Test y con gusto le ayudo.\n\nPara atenderle mejor, ¿me comparte su nombre y apellido?');
        assert(welcomeParts.some((part) => part.includes('Para atenderle mejor, ¿me comparte su nombre y apellido?')),
            `${flow}: la pregunta del nombre no se parte en «¿»`);
        const reminderParts = await chunk('Ofrecemos seguros vehiculares.\n\n🔒 Para continuar, aún necesito:\n• Su nombre y apellido');
        assert(reminderParts.some((part) => part.startsWith('🔒 Para continuar, aún necesito:')),
            `${flow}: el recordatorio va en su propia burbuja con su candado`);
        assert.match(nodes.get('have doubts?').parameters.conditions.conditions[0].leftValue, /runtime_override/,
            'el correo heredado de dudas no debe duplicar el aviso del despachador');
    });
}

test('el correo de derivación explica cómo encontrar la conversación y activar Seguimiento manual', () => {
    const { buildHandoffEmail } = createJiti(import.meta.url)('../../supabase/functions/_shared/handoff-email.ts');
    const email = buildHandoffEmail({
        businessName: 'Prodeseg Test', conversationId: '12', dashboardUrl: 'https://leads.simpliaconsulting.com',
        leadName: 'Justin Gómez', contact: null, product: 'Seguro Vehicular',
        reason: 'Pidió hablar con una persona del equipo.',
        answers: [{ question: '¿Qué le gustaría proteger?', answer: 'Vehicular' }],
    });
    // Desde 2026-12-01 abre «Leads por atender», la bandeja del asesor, y explica las tres salidas al historial.
    assert.equal(email.link, 'https://leads.simpliaconsulting.com/?tab=chats&view=atender&conversation=12');
    assert.match(email.subject, /Justin Gómez quiere hablar con una persona – Prodeseg Test \(conversación 12\)/);
    for (const step of ['Conversaciones', 'Leads por atender', 'escriba 12', 'Ver historial de conversación', 'Seguimiento manual',
        'Cita agendada', 'Venta exitosa', 'Enviar al historial']) {
        assert(email.text.includes(step), `falta el paso: ${step}`);
    }
    assert.match(email.text, /Vehicular/);
    assert.match(email.html, /Ver datos del lead/);
});

// 2026-10-14 (QA en vivo, ronda 2): pregunta pendiente duplicada y anuncio de
// «preguntas rápidas» después de terminar las preguntas filtro.
for (const flow of ['citas', 'reuniones']) {
    const nodes = load(flow);
    const parse = (content, runtime, message = '') => new AsyncFunction('$input', '$', nodes.get('BOT_PARSE_RESPONSE').parameters.jsCode)(
        { first: () => ({ json: { choices: [{ message: { content } }] } }) },
        lookup({ Variables: { organization_name: 'Prodeseg Test' },
            QUALIFICATION_RUNTIME_ADVANCE: runtime, 'Message & Date': { message } }),
    ).then((items) => items[0].json.output);

    test(`${flow}: la pregunta pendiente sale una sola vez aunque el modelo la repita`, async () => {
        const question = { text: '¿El seguro médico sería solo para ti o también para alguien más?', options: ['Para mí', 'Otro'] };
        const output = await parse('El seguro médico cubre consultas y hospitalización.\n🛡️ ¿El seguro médico sería solo para ti o también para alguien más?\n• Para mí\n• Otro',
            { stage: 'enforce', action: 'answer_catalog', question });
        assert.equal(output.match(/sería solo para ti/g).length, 1, output);
        assert.match(output, /^El seguro médico cubre consultas y hospitalización\.\n\nPara continuar: ¿El seguro médico/);
        const plain = await parse('El seguro médico cubre consultas.', { stage: 'enforce', action: 'answer_catalog', question });
        assert.match(plain, /Para continuar: ¿El seguro médico sería solo para ti[^\n]*\n• Para mí\n• Otro$/);
    });

    test(`${flow}: con las preguntas filtro respondidas no se anuncian «preguntas rápidas»`, async () => {
        const output = await parse('✅ Perfecto, Ana Pérez. Ya tengo sus datos iniciales.\nAhora puedo hacerle unas preguntas rápidas para que la reunión sea más útil y luego revisar horarios disponibles.\n¿Qué día le conviene?',
            { stage: 'enforce', action: 'ready_to_book', bookingAllowed: true });
        assert.doesNotMatch(output, /preguntas/);
        assert.match(output, /Ya tengo sus datos iniciales\.\n¿Qué día le conviene\?$/);
        const other = await parse('Ahora puedo hacerle unas preguntas rápidas.', { stage: 'enforce', action: 'answer_catalog' });
        assert.match(other, /preguntas rápidas/, 'solo se filtra en ready_to_book');
    });

    test(`${flow}: todo turno no terminal conserva un siguiente paso comercial`, async () => {
        const objective = flow === 'citas' ? 'appointments' : 'meetings';
        const noun = flow === 'citas' ? 'cita' : 'reunión';
        const expectedCta = new RegExp(`¿Desea que avancemos para coordinar una ${noun}\\?$`);
        const open = await parse('Ayudamos a empresas a encontrar la opción adecuada.', {
            stage: 'enforce', action: 'answer_catalog', requestId: 'req-open',
            status: 'active', objective,
        });
        assert.match(open, expectedCta, 'una respuesta libre dentro del motor no puede cerrar el turno');

        const withoutPublishedTree = await parse('Con gusto le explico cómo funciona.', {
            stage: 'off', action: 'disabled', objective,
        });
        assert.match(withoutPublishedTree, expectedCta,
            'el contrato también cubre negocios sin árbol publicado y no depende del tipo de consulta');

        const booking = await parse('Ya tengo la información necesaria.', {
            stage: 'enforce', action: 'ready_to_book', status: 'qualified', objective,
        });
        assert.match(booking, new RegExp(`¿Desea que revisemos los horarios disponibles para coordinar una ${noun}\\?$`),
            'si ya calificó, la continuación debe avanzar a horarios');

        // QA por el chat, 2026-11-05: tras listar los horarios preguntaba «¿Desea que revisemos los horarios disponibles?».
        const withSlots = await parse('📅 Viernes 06/11/2026\n• 09:00\n• 10:00\n📅 Lunes 09/11/2026\n• 09:00\nSi prefiere otro día u hora, dígamelo y lo reviso.', {
            stage: 'enforce', action: 'ready_to_book', status: 'qualified', objective,
        });
        assert.match(withSlots, new RegExp(`¿Cuál horario prefiere para su ${noun}\\?$`));
        assert.doesNotMatch(withSlots, /revisemos los horarios/);

        const alreadyContinues = await parse('Perfecto. ¿Qué opción prefiere?', {
            stage: 'off', action: 'disabled', objective,
        });
        assert.equal(alreadyContinues.match(/¿/g).length, 1, 'no duplica un siguiente paso existente');

        const handedOff = await parse('Nuestro equipo puede explicarle las alternativas.', {
            stage: 'enforce', action: 'answer_catalog', requestId: 'req-human',
            status: 'handoff', objective,
        });
        assert.doesNotMatch(handedOff, /Desea que avancemos/,
            'una conversación ya derivada a una persona no recibe otro CTA');

        const declined = await parse('Entendido, quedamos atentos.', {
            stage: 'off', action: 'disabled', objective,
        }, 'No gracias, ahora no');
        assert.doesNotMatch(declined, /Desea que avancemos/,
            'no insiste en el mismo turno cuando el visitante rechaza avanzar');
    });

    // 2026-10-27 (VISIT360 Ecuador en vivo): el CTA salía en cada pregunta filtro
    // porque la pregunta no era lo último de la respuesta.
    test(`${flow}: no se ofrece agendar mientras el asistente está preguntando algo`, async () => {
        const objective = flow === 'citas' ? 'appointments' : 'meetings';
        const asking = await parse('Gracias por compartir su presupuesto de 500 dólares.\nPara continuar, ¿podría indicarme qué tipo de pasaporte tiene? Esto es importante para ofrecerle opciones de viaje adecuadas.', {
            stage: 'off', action: 'disabled', reason: 'no_published_snapshot', objective,
        });
        assert.doesNotMatch(asking, /Desea que avancemos/, 'una pregunta filtro ya es el siguiente paso');
        const withHint = await parse('Perfecto, ¿a qué región de Ecuador le gustaría viajar? Puede ser la Costa, la Sierra o la Amazonía.', {
            stage: 'off', action: 'disabled', objective,
        });
        assert.doesNotMatch(withHint, /Desea que avancemos/);
    });

    test(`${flow}: con una cita/reunión ya confirmada no se vuelve a ofrecer agendar`, async () => {
        const objective = flow === 'citas' ? 'appointments' : 'meetings';
        const noun = flow === 'citas' ? 'cita' : 'reunión';
        const withMemory = (memory) => (name) => ({
            first: () => ({ json: ({ Variables: { organization_name: 'Prodeseg Test' },
                QUALIFICATION_RUNTIME_ADVANCE: { stage: 'off', action: 'disabled', objective }, 'Message & Date': { message: 'gracias' } })[name] ?? {} }),
            all: () => name === 'BOT_LOAD_MEMORY' ? memory.map((content) => ({ json: { message: { type: 'ai', data: { content } } } })) : [],
        });
        const run = (memory) => new AsyncFunction('$input', '$', nodes.get('BOT_PARSE_RESPONSE').parameters.jsCode)(
            { first: () => ({ json: { choices: [{ message: { content: 'Con gusto, quedamos atentos.' } }] } }) },
            withMemory(memory),
        ).then((items) => items[0].json.output);
        const confirmation = flow === 'citas' ? '¡Su cita ha sido agendada con éxito!' : 'Listo, Ana. Su reunión ha sido registrada correctamente.';
        assert.doesNotMatch(await run([confirmation]), /Desea que avancemos/, 'ya hay una reserva vigente');
        const cancelled = flow === 'citas' ? 'Listo Ana. La cita seleccionada quedó marcada para cancelación.' : 'Listo Ana. La reunión seleccionada quedó marcada para cancelación.';
        assert.match(await run([cancelled, confirmation]), new RegExp(`¿Desea que avancemos para coordinar una ${noun}\\?$`),
            'si la última novedad es una cancelación, vuelve a ofrecer agendar');
        assert.match(await run([]), new RegExp(`¿Desea que avancemos para coordinar una ${noun}\\?$`), 'sin reserva sí lo ofrece');
    });
}

// 2026-10-14: cancelar una REUNIÓN nunca borraba nada (el detector solo conocía «citas»).
for (const flow of ['citas', 'reuniones']) {
    const nodes = load(flow);
    const detect = (content) => new AsyncFunction('$input', 'items', nodes.get('EXTRACT_TEMPLATE_LIST_OF_MEETINGS_TO_CANCEL').parameters.jsCode)(
        { all: () => [] }, [{ json: { message: { data: { content }, type: 'ai' } } }],
    ).then((items) => items[0].json);

    test(`${flow}: el listado para cancelar se detecta en citas y en reuniones`, async () => {
        const meeting = await detect('📅 Claro, Laura. Estas son sus reuniones agendadas:\n1. Reunión comercial\n   📅 Fecha: jueves, 15 de octubre de 2026\n   🕒 Hora: 11:00\n\n¿Cuál desea cancelar o reprogramar?\nResponda únicamente con el número.');
        assert.equal(meeting.has_confirmation_block, true);
        assert.equal(meeting.listed_appointments_count, 1);
        const appointment = await detect('Estas son sus citas agendadas:\n1. Sede Norte\nFecha: 15/10\nHora: 10:00\n¿Cuál desea eliminar o cancelar?');
        assert.equal(appointment.has_confirmation_block, true);
        const unrelated = await detect('Tenemos reuniones disponibles el jueves. ¿Le gustaría agendar?');
        assert.equal(unrelated.has_confirmation_block, false);
    });
}

// 2026-10-14 (conversación 41): horarios libres reales y cierre parafraseado del listado.
for (const flow of ['citas', 'reuniones']) {
    const nodes = load(flow);
    test(`${flow}: el listado se detecta aunque el modelo parafrasee el cierre`, async () => {
        const out = await new AsyncFunction('$input', 'items', nodes.get('EXTRACT_TEMPLATE_LIST_OF_MEETINGS_TO_CANCEL').parameters.jsCode)(
            { all: () => [] }, [{ json: { message: { data: { content: '📅 Estas son sus reuniones agendadas:\n1. Reunión comercial\n   Fecha: jueves, 15 de octubre de 2026\n   Hora: 09:00\n\nPor favor, indique el número de la reunión que desea cancelar.' }, type: 'ai' } } }]);
        assert.equal(out[0].json.has_confirmation_block, true);
    });
    test(`${flow}: el modelo recibe los horarios libres reales calculados por el sistema`, () => {
        const code = nodes.get('BOT_BUILD_REQUEST').parameters.jsCode;
        assert.match(code, /FREE_SLOTS_2026_10_14/);
        assert.match(code, /qualifiedLine,\n  branchLine,\n  freeSlotsLine,\n  windowLine,\n  firstDirectLine,\n/, '2026-10-28: la ventana de 30 días va justo tras la lista corta');
        assert.match(code, /un «sí» sin hora no basta/);
    });
}

// 2026-10-14: la bienvenida NO es obligatoria; solo para una apertura sin tema.
{
    const { classifyFirstMessage } = createJiti(import.meta.url)('../../supabase/functions/_shared/qualification-intent.ts');
    const PHRASES = ['hola', 'Holaaa', 'buenas tardes', 'info', 'quiero información', 'una consulta', '👋', '?',
        'hay alguien?', '¿qué hacen?', 'a qué se dedican', 'qué servicios tienen', 'quiénes son',
        'quiero agendar una reunión', 'quisiera una cita', 'necesito reservar un turno', '¿puedo agendar mañana?',
        '¿cuánto cuesta el seguro vehicular?', 'información del seguro médico', 'quiero un seguro para mi carro',
        '¿cuánto cuesta la cita?', 'qué seguros tienen', 'me llamo Ana Pérez', 'hola, ¿cubren hospitalización?',
        'buenas, quisiera más información', 'coordinar una reunión', 'Buenos días 😊', 'gracias', 'quiero cotizar', 'ok', '/start',
        '/start hola', '/start Hola, estoy buscando un seguro', '/start quiero agendar una reunión',
        'quiero cancelar mi cita', 'quiero cambiar la hora de mi reunión', 'necesito reagendar', 'no quiero cancelar la cita, quiero agendar',
        'cancelar', 'quiero agendar otra cita y cancelar la anterior', 'cancelar mi seguro actual'];
    for (const flow of ['citas', 'reuniones']) {
        const nodes = load(flow);
        const advance = nodes.get('QUALIFICATION_RUNTIME_ADVANCE').parameters.jsCode;
        const source = advance.slice(advance.indexOf('function classifyFirstMessage'), advance.indexOf('// FIRST_KIND_2026_10_14 end'));
        const n8nClassify = new Function(source + '\nreturn classifyFirstMessage;')();
        test(`${flow}: el clasificador de n8n es idéntico al del runtime`, () => {
            for (const text of PHRASES) assert.equal(n8nClassify(text), classifyFirstMessage(text), text);
        });
        const reply = (runtime) => new AsyncFunction('$input', '$', nodes.get('QUALIFICATION_DIRECT_REPLY').parameters.jsCode)(
            { first: () => ({ json: runtime }) }, lookup({ Variables: { organization_name: 'Prodeseg Test' } }),
        ).then((items) => items[0].json.output);
        test(`${flow}: «/start» de Telegram es una apertura con bienvenida`, () => {
            assert.equal(n8nClassify('/start'), 'greeting');
            assert.equal(n8nClassify('/start hola'), 'greeting');
            assert.equal(n8nClassify('/start estoy buscando un seguro'), 'intent', 'lo que viene detrás de /start es el mensaje');
        });
        test(`${flow}: la pregunta filtro se muestra con ¿? y opciones con mayúscula (2026-10-27)`, async () => {
            const question = { text: 'A donde quieres viajar', options: ['Costa', 'sierra', 'amazonia'] };
            const asked = await reply({ action: 'ask', firstContact: false, question });
            assert.equal(asked, '¿A donde quieres viajar?\n\n• Costa\n• Sierra\n• Amazonia');
            const greeted = await new AsyncFunction('$input', '$', nodes.get('QUALIFICATION_DIRECT_REPLY').parameters.jsCode)(
                { first: () => ({ json: { action: 'clarify', firstContact: false, question } }) },
                lookup({ Variables: { organization_name: 'Prodeseg Test' }, 'Message & Date': { message: 'hola' } }),
            ).then((items) => items[0].json.output);
            assert.match(greeted, /^¡Hola! 😊 Con gusto seguimos\.\n\n¿A donde quieres viajar\?/, 'un «hola» a mitad de la pregunta no es una respuesta inválida');
            assert.doesNotMatch(greeted, /no logré identificar/);
            const kept = await reply({ action: 'ask', firstContact: false, question: { text: '¿Qué le gustaría proteger?', options: ['Vehicular'] } });
            assert.match(kept, /^¿Qué le gustaría proteger\?/, 'una pregunta bien escrita no se toca');
        });
        test(`${flow}: P1 solo lleva bienvenida si el primer mensaje era una apertura`, async () => {
            const question = { text: '¿Qué le gustaría proteger?', options: ['Vehicular', 'Hogar'] };
            assert.match(await reply({ action: 'ask', firstContact: true, firstKind: 'greeting', question }), /^👋 ¡Hola! Bienvenido a Prodeseg Test/);
            const booking = await reply({ action: 'ask', firstContact: true, firstKind: 'booking', question });
            assert.match(booking, /^Con gusto le ayudo a agendar\.\n\n¿Qué le gustaría proteger\?/);
            assert.doesNotMatch(booking, /Bienvenido/);
            const field = await reply({ action: 'ask_field', firstContact: true, firstKind: 'booking',
                field: { key: 'full_name', question: 'Para atenderle mejor, ¿me comparte su nombre y apellido?' } });
            assert.equal(field, 'Con gusto le ayudo a agendar.\n\nPara atenderle mejor, ¿me comparte su nombre y apellido?');
            const later = await reply({ action: 'ask', firstContact: false, firstKind: null, question });
            assert.match(later, /^¿Qué le gustaría proteger\?/, 'fuera del primer mensaje no hay saludo');
        });
        test(`${flow}: si el primer mensaje traía intención se retira la bienvenida que copie el modelo`, async () => {
            const BS = String.fromCharCode(92);
            const prompt = 'Plantilla:\nPLANTILLA_BIENVENIDA\n👋 Bienvenido a Prodeseg.' + BS + 'n\n\n\n3. PLANTILLA_X';
            const out = await new AsyncFunction('$input', '$', nodes.get('BOT_PARSE_RESPONSE').parameters.jsCode)(
                { first: () => ({ json: { choices: [{ message: { content: '👋 Bienvenido a Prodeseg.\n\nEl seguro vehicular cuesta 39,90 USD al mes.' } }] } }) },
                lookup({ Variables: { organization_name: 'Prodeseg' }, RENDER_PROMPT_FROM_DB: { compiled_prompt: prompt },
                    QUALIFICATION_RUNTIME_ADVANCE: { stage: 'off', action: 'disabled', firstContact: true, firstKind: 'intent' } }));
            const noun = flow === 'citas' ? 'cita' : 'reunión';
            assert.equal(out[0].json.output, 'El seguro vehicular cuesta 39,90 USD al mes.\n\n'
                + `¿Desea que avancemos para coordinar una ${noun}?`);
        });
    }
}

// 2026-10-27 (VISIT360 Ecuador en vivo): el modelo dijo que el viernes 10:00 no estaba libre
// aunque sí lo estaba, pidió «¿confirmo?» y con «se» volvió a ofrecer horarios. La elección
// se resuelve en código contra los horarios libres reales.
for (const flow of ['citas', 'reuniones']) {
    const nodes = load(flow);
    const code = nodes.get('BOT_BUILD_REQUEST').parameters.jsCode;
    const start = code.indexOf('// BOOKING_DIRECT_2026_10_27');
    const end = code.indexOf("const noWaitLine");
    const block = code.slice(start, end);
    const days = [
        { date: '2026-10-28', label: 'miércoles 28/10/2026', slots: ['09:00', '09:30', '10:00', '10:30'] },
        { date: '2026-10-30', label: 'viernes 30/10/2026', slots: ['09:00', '09:30', '10:00', '10:30', '15:00'] },
    ];
    const ai = (content) => ({ message: { type: 'ai', data: { content } } });
    const human = (content) => ({ message: { type: 'human', data: { content } } });
    const resolve = (message, history = [], knownFields = { ciudad: 'Quito' }) => new Function(
        'runtime', 'freeSlotDays', 'slotWindowDays', 'slotWindowSize', 'currentMessage', 'currentPlain', 'lastAssistantText', 'history',
        block + '\nreturn chosenSlotLine;',
    )({ objective: flow === 'citas' ? 'appointments' : 'meetings', knownFields, missingFields: [], freeSlots: { timezone: 'America/Guayaquil', days } },
        days, days, 0, message, message.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase(),
        [...history].reverse().find((item) => item.message.type === 'ai')?.message.data.content || '', history);

    test(`${flow}: una hora libre que pide el cliente se agenda directo, sin «¿Confirmo?»`, () => {
        assert(start > 0 && end > start, 'bloque del resolutor presente');
        const line = resolve('puede el vienres a las 10?');
        assert.match(line, /^EL CLIENTE ELIGIÓ el viernes 30\/10\/2026 a las 10:00 .*ESTÁ LIBRE/);
        assert.match(line, /plantilla de confirmación completa/);
        assert.match(line, /no preguntes «¿Confirmo…\?»/);
    });
    test(`${flow}: el día se reconoce con dos letras mal escritas, sin confundir palabras comunes`, () => {
        assert.match(resolve('para el ienres a las 10 porfa'), /viernes 30\/10\/2026 a las 10:00 .*ESTÁ LIBRE/);
        assert.equal(resolve('tienes a las 10?'), '', '«tienes» no es «viernes»');
    });
    test(`${flow}: pedir agendar tras una derivación responde «Con gusto le ayudo a agendar»`, async () => {
        const out = await new AsyncFunction('$input', '$', nodes.get('QUALIFICATION_DIRECT_REPLY').parameters.jsCode)(
            { first: () => ({ json: { action: 'offer_declined', reason: 'booking_requested',
                question: { text: '¿Qué te gustaría hacer ahora?', options: ['Quiero agendar una cita'] } } }) },
            lookup({ Variables: { organization_name: 'Prodeseg' } }),
        ).then((items) => items[0].json.output);
        assert.match(out, /^Con gusto le ayudo a agendar\.\n\n¿Qué te gustaría hacer ahora\?\n• Quiero agendar una cita$/);
    });
    if (flow === 'reuniones') {
        test('reuniones: sin enlace, la confirmación es corta y dice que un asesor enviará el enlace', async () => {
            const item = { output: 'Listo, Luis Gomez. Su reunión ha sido registrada correctamente.\n📅 Reunión agendada:\n2026-10-30 a las 10:30, hora de Quito, Ecuador\n📅 Para el equipo:\n2026-10-30 a las 10:30, hora del negocio\n• Ciudad: Quito\nInicio del evento: 2026-10-30T10:30:00-05:00\nFin del evento: 2026-10-30T11:00:00-05:00\nDescripcion: Reunión comercial\nUn asesor le compartirá el enlace de la reunión antes de la hora.' };
            const result = await new AsyncFunction('$json', '$', '$input', nodes.get('RESPONSE_CHUNKER_FINAL').parameters.jsCode)(item,
                lookup({ Variables: { emoji_mode: 'moderate' } }), { first: () => ({ json: item }), all: () => [{ json: item }] });
            const text = Object.values(result[0].json).filter(Boolean).join('\n');
            assert.match(text, /¡Listo, Luis! Ya tenemos sus datos y su reunión quedó registrada para el viernes 30\/10\/2026 a las 10:30 \(hora de Quito, Ecuador\)\./);
            assert.match(text, /Un asesor le compartirá el enlace de la reunión antes de la hora\./);
            assert.doesNotMatch(text, /Para el equipo|Inicio del evento|Fin del evento|Descripcion/);
        });
    }
    test(`${flow}: una hora ocupada recibe las horas libres reales más cercanas`, () => {
        assert.match(resolve('el viernes a las 11'), /NO está libre.*10:00, 10:30/);
    });
    test(`${flow}: solo la hora toma el día que acababa de ofrecer el asistente`, () => {
        const history = [ai('Le puedo ofrecer estas opciones para el viernes 30/10/2026:\n• 09:00\n• 10:30')];
        assert.match(resolve('si 10:30', history), /viernes 30\/10\/2026 a las 10:30 .*ESTÁ LIBRE/);
    });
    test(`${flow}: «se» o «ya te dije» recuperan la elección anterior`, () => {
        const history = [
            ai('Le puedo ofrecer estas opciones para el viernes 30/10/2026:\n• 09:00\n• 10:30'),
            human('si 10:30'),
            ai('Para el viernes 30/10/2026 a las 10:30, con los datos Justin, ¿confirmo su reunión?'),
        ];
        assert.match(resolve('se', history), /viernes 30\/10\/2026 a las 10:30 .*ESTÁ LIBRE/);
        assert.match(resolve('ya te dije pues', history), /viernes 30\/10\/2026 a las 10:30/);
        assert.equal(resolve('gracias'), '', 'sin día ni hora no se decide nada');
    });
}

// 2026-10-15: auditoría de las pruebas en vivo (explicar la pregunta, LOPD una vez, transición, spam, cancelar).
for (const flow of ['citas', 'reuniones']) {
    const nodes = load(flow);
    const BS = String.fromCharCode(92);
    const prompt = '1. PLANTILLA_LOPDP\nCuándo se activa: x\n\nPlantilla:\nPLANTILLA_LOPDP\n🔒 ¡Recuerde [nombre]! Al registrar sus datos acepta la LOPDP.' + BS + 'n\n\n\nFLUJO';
    const reply = (runtime) => new AsyncFunction('$input', '$', nodes.get('QUALIFICATION_DIRECT_REPLY').parameters.jsCode)(
        { first: () => ({ json: runtime }) },
        lookup({ Variables: { organization_name: 'Prodeseg Test' }, RENDER_PROMPT_FROM_DB: { compiled_prompt: prompt } }),
    ).then((items) => items[0].json.output);
    test(`${flow}: no entender la pregunta recibe una explicación con las opciones`, async () => {
        const text = await reply({ action: 'explain_question', objective: 'meetings',
            question: { text: '¿Qué le gustaría proteger?', options: ['Vehicular', 'Otro'] } });
        assert.match(text, /^Claro, le explico/);
        assert.match(text, /¿Qué le gustaría proteger\?\n\n• Vehicular\n• Otro$/);
    });
    test(`${flow}: la LOPD sale una vez tras el nombre y la transición antes de pedir datos`, async () => {
        const first = await reply({ action: 'ask', greetName: 'jaime cevallos', lopd: true,
            question: { text: '¿Qué le gustaría proteger?', options: ['Vehicular'] } });
        assert.match(first, /^Mucho gusto, Jaime\.\n\n🔒 ¡Recuerde Jaime! Al registrar sus datos acepta la LOPDP\.\n\n¿Qué le gustaría proteger\?/);
        const later = await reply({ action: 'ask', greetName: 'jaime cevallos', lopd: false, question: { text: '¿P1?', options: [] } });
        assert.doesNotMatch(later, /LOPDP/);
        const data = await reply({ action: 'ask_field', transition: true, objective: 'meetings', product: 'Seguro de Vida',
            field: { key: 'phone', question: '¿A qué número le podemos contactar?' } });
        assert.equal(data, 'Perfecto. Para coordinar su reunión con un asesor sobre Seguro de Vida, necesito algunos datos.\n\n¿A qué número le podemos contactar?');
        const partial = await reply({ action: 'ask_field', prompt: 'Gracias, Jaime. ¿Me comparte también su apellido?',
            field: { key: 'full_name', question: 'Para atenderle mejor, ¿me comparte su nombre y apellido?' } });
        assert.equal(partial, 'Gracias, Jaime. ¿Me comparte también su apellido?', 'sin el pedido duplicado');
    });
    test(`${flow}: la LOPD sale en la respuesta que sigue a los datos y nunca dos veces (2026-10-27)`, async () => {
        const parse = (content, runtime, memory = []) => new AsyncFunction('$input', '$', nodes.get('BOT_PARSE_RESPONSE').parameters.jsCode)(
            { first: () => ({ json: { choices: [{ message: { content } }] } }) },
            (name) => ({
                first: () => ({ json: ({ Variables: { organization_name: 'Prodeseg' }, RENDER_PROMPT_FROM_DB: { compiled_prompt: prompt },
                    QUALIFICATION_RUNTIME_ADVANCE: runtime, 'Message & Date': { message: 'x' } })[name] ?? {} }),
                all: () => name === 'BOT_LOAD_MEMORY' ? memory.map((content) => ({ json: { message: { type: 'ai', data: { content } } } })) : [],
            }),
        ).then((items) => items[0].json.output);
        const slots = 'Tengo estos horarios disponibles:\n📅 Martes 27/10/2026\n• 15:00\n¿Cuál prefiere?';
        const afterData = await parse(slots, { stage: 'enforce', action: 'ready_to_book', lopdPending: true, knownFields: { nombre: 'Justin Gomezcoello' } });
        assert.match(afterData, /^🔒 ¡Recuerde Justin! Al registrar sus datos acepta la LOPDP\.\n\nTengo estos horarios/);
        const again = await parse(slots, { stage: 'enforce', action: 'ready_to_book', lopdPending: true, knownFields: { nombre: 'Justin' } },
            ['🔒 ¡Recuerde Justin! Al registrar sus datos acepta la LOPDP.']);
        assert.doesNotMatch(again, /LOPDP/, 'ya se envió: no se repite');
        const offAsks = await parse('Para dejar todo listo, compártame su nombre completo y su correo.', { stage: 'off', action: 'disabled' });
        assert.match(offAsks, /^🔒 ¡Recuerde! Al registrar sus datos acepta la LOPDP\.\n\nPara dejar todo listo/, 'sin motor, va al pedir datos');
    });
    test(`${flow}: la confirmación de la reserva avisa de revisar spam y lleva la LOPD si faltaba`, async () => {
        const out = await new AsyncFunction('$input', '$', nodes.get('BOT_PARSE_RESPONSE').parameters.jsCode)(
            { first: () => ({ json: { choices: [{ message: { content: '✅ 📅 Listo, Ana. Su reunión ha sido registrada correctamente.\n📩 Invitación enviada a: ana@yahoo.com' } }] } }) },
            lookup({ Variables: { organization_name: 'Prodeseg' }, RENDER_PROMPT_FROM_DB: { compiled_prompt: prompt },
                QUALIFICATION_RUNTIME_ADVANCE: { stage: 'enforce', action: 'ready_to_book', lopdPending: true } }));
        const text = out[0].json.output;
        assert.match(text, /^🔒 ¡Recuerde! Al registrar sus datos acepta la LOPDP\.\n\n✅ 📅 Listo, Ana/);
        assert.match(text, /revise Spam o Correo no deseado/);
    });
    test(`${flow}: cancelar baja la cita del asistente a «interesado», una sola etiqueta`, () => {
        const { decideBotLabels } = createJiti(import.meta.url)('../../supabase/functions/_shared/label-policy.ts');
        const body = nodes.get("label 'solicita_informacion'").parameters.jsonBody;
        assert.match(body, /intent: { kind: 'cancelled' }/);
        assert.deepEqual(decideBotLabels({ current: ['cita_agendada', 'interesado'], intent: { kind: 'cancelled' } }).labels, ['interesado']);
        assert.equal(decideBotLabels({ current: ['tiene_dudas'], intent: { kind: 'cancelled' } }).changed, false,
            'en manos del equipo: cancelar no lo saca de la bandeja');
    });
    // 2026-10-16 (QA en vivo): el modelo pedía el nombre además del sistema, y el
    // recorte de la confirmación de reunión borraba el aviso de spam.
    test(`${flow}: con un dato pendiente, el pedido del modelo se retira y solo queda el del sistema`, async () => {
        const out = await new AsyncFunction('$input', '$', nodes.get('BOT_PARSE_RESPONSE').parameters.jsCode)(
            { first: () => ({ json: { choices: [{ message: { content: 'No necesita desplazarse: las reuniones son virtuales. ¿Me podría compartir su nombre y apellido? 😊' } }] } }) },
            lookup({ Variables: { organization_name: 'Prodeseg' }, RENDER_PROMPT_FROM_DB: { compiled_prompt: prompt },
                QUALIFICATION_RUNTIME_ADVANCE: { stage: 'enforce', action: 'answer_catalog',
                    field: { key: 'full_name', question: 'Para atenderle mejor, ¿me comparte su nombre y apellido?' } } }));
        const text = out[0].json.output;
        assert.equal((text.match(/nombre y apellido/g) || []).length, 1, text);
        assert.match(text, /^No necesita desplazarse: las reuniones son virtuales\./);
    });
    // 2026-10-19 (QA en vivo, conversación 72): el listado para cancelar lo arma el código y
    // el detector de n8n lo reconoce, así que «1» (o «sí» con una sola reserva) la cancela.
    test(`${flow}: «quiero cancelar» lista en código las reservas de la conversación y el detector lo reconoce`, async () => {
        const noun = flow === 'reuniones' ? 'reuniones' : 'citas';
        const rows = [
            { conversation_id: '72', appointment_date: '2026-10-20', appointment_time: '11:00:00', product: 'Seguro Vehicular', agency: 'Matriz' },
            { conversation_id: '99', appointment_date: '2026-10-21', appointment_time: '09:00:00', product: 'Otro cliente' },
        ];
        const $ = (name) => name === 'Bring records of all appointments already scheduled from the current date onwards'
            ? { first: () => ({ json: rows[0] }), all: () => rows.map((json) => ({ json })) }
            : lookup({ Variables: { organization_name: 'Prodeseg', conversation_id: 72 },
                'Message & Date': { message: 'quiero cancelar mi reunión' },
                RENDER_PROMPT_FROM_DB: { compiled_prompt: prompt },
                QUALIFICATION_RUNTIME_ADVANCE: { stage: 'off', action: 'disabled', reason: 'booked' } })(name);
        const out = await new AsyncFunction('$input', '$', nodes.get('BOT_PARSE_RESPONSE').parameters.jsCode)(
            { first: () => ({ json: { choices: [{ message: { content: 'Claro, ¿me indica su nombre o correo?' } }] } }) }, $);
        const text = out[0].json.output;
        assert.match(text, new RegExp(`^📅 Estas son sus ${noun} agendadas:\\n\\n1\\. `));
        assert.match(text, /martes, 20 de octubre de 2026/);
        assert.match(text, /🕒 Hora: 11:00/);
        assert.doesNotMatch(text, /Otro cliente|nombre o correo/, 'solo las reservas de esta conversación');
        assert.match(text, /Responda únicamente con el número/);
        const detected = await new AsyncFunction('$input', '$', 'items', nodes.get('EXTRACT_TEMPLATE_LIST_OF_MEETINGS_TO_CANCEL').parameters.jsCode)(
            { all: () => [{ json: { message: { type: 'ai', data: { content: text } } } }] }, lookup({}),
            [{ json: { message: { type: 'ai', data: { content: text } } } }]);
        assert.equal(detected[0].json.has_confirmation_block, true, 'el detector de n8n reconoce el listado');
        const yes = new RegExp(nodes.get('Does it contain only one number?').parameters.conditions.conditions[0].rightValue);
        assert.ok(yes.test('1') && yes.test('sí') && yes.test('Sí, cancélela'));
        assert.ok(!yes.test('sí quiero agendar otra'));
    });
    test(`${flow}: «quiero cancelar» sin reservas deja la respuesta del modelo`, async () => {
        const $ = (name) => name === 'Bring records of all appointments already scheduled from the current date onwards'
            ? { first: () => ({ json: {} }), all: () => [] }
            : lookup({ Variables: { organization_name: 'Prodeseg', conversation_id: 72 },
                'Message & Date': { message: 'quiero cancelar mi reunión' },
                QUALIFICATION_RUNTIME_ADVANCE: { stage: 'off', action: 'disabled' } })(name);
        const out = await new AsyncFunction('$input', '$', nodes.get('BOT_PARSE_RESPONSE').parameters.jsCode)(
            { first: () => ({ json: { choices: [{ message: { content: 'No tiene reuniones agendadas.' } }] } }) }, $);
        assert.match(out[0].json.output, /No tiene reuniones agendadas/);
    });
    if (flow === 'reuniones') test('reuniones: la confirmación conserva el aviso de spam y la LOPD', async () => {
        // A full meeting confirmation: only this shape triggers the chunker's whitelist trimming.
        const item = { output: ['✅ 📅 Listo, Ana. Su reunión ha sido registrada correctamente.', '📆 Reunión agendada:',
            '2026-10-19 a las 09:30, hora de Quito, Ecuador', '🎥 Plataforma: Google Meet', '📩 Invitación enviada a: ana@yahoo.com', '',
            'Para el equipo:', 'Inicio del evento: 2026-10-19T09:30', 'Fin del evento: 2026-10-19T09:45', 'Descripción: Seguro de Vida', '',
            '📬 Si no ve el correo, revise Spam o Correo no deseado y márquelo como "No es spam".'].join('\n') };
        const result = await new AsyncFunction('$json', '$', '$input', nodes.get('RESPONSE_CHUNKER_FINAL').parameters.jsCode)(item,
            lookup({ Variables: { emoji_mode: 'moderate', calendar_provider: 'google' } }), { first: () => ({ json: item }), all: () => [{ json: item }] });
        const sent = Object.values(result[0].json).filter(Boolean).join('\n');
        assert.match(sent, /No es spam/);
        assert.doesNotMatch(sent, /Para el equipo/, 'el bloque interno sigue fuera');
    });
}
