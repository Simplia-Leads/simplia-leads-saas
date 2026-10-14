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
    const parse = (content, runtime) => new AsyncFunction('$input', '$', nodes.get('BOT_PARSE_RESPONSE').parameters.jsCode)(
        { first: () => ({ json: { choices: [{ message: { content } }] } }) },
        lookup({ Variables: { organization_name: 'Prodeseg Test' }, QUALIFICATION_RUNTIME_ADVANCE: runtime }),
    ).then((items) => items[0].json.output);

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
        assert.match(code, /const MODEL = 'gpt-4\.1-mini';/);
        assert.doesNotMatch(code, /o3-mini/);
        assert.match(code, /REGLA DE IDENTIDAD/);
        assert.match(code, /identityRule \}\];/);
        new AsyncFunction(code);
    });

    test(`${flow}: etiquetas desde el estado del motor, sin retroceso y sin tocar etiquetas humanas`, async () => {
        const matcher = nodes.get('PIPELINE_STAGE_MATCHER').parameters.jsCode;
        const run = (runtime, labels, matcherStage = 'solicita_informacion') => new AsyncFunction('$input', '$json', '$', 'items', matcher)(
            {}, {}, lookup({
                'Bring BRE bot version': { matcher_code: `return { pipeline_stage: '${matcherStage}', matched_template: null };` },
                QUALIFICATION_RUNTIME_ADVANCE: runtime,
                Webhook: { body: { conversation: { labels } } },
            }), [],
        ).then((items) => items[0].json);
        const handoff = await run({ stage: 'enforce', action: 'handoff', status: 'handoff' }, ['solicita_informacion'], 'cita_agendada');
        assert.deepEqual(handoff.labels_override, ['tiene_dudas', 'interesado'],
            'el texto de derivación nunca debe etiquetarse como cita agendada');
        const later = await run({ stage: 'enforce', action: 'answer_catalog', status: 'handoff' }, ['tiene_dudas', 'interesado']);
        assert.deepEqual(later.labels_override, ['tiene_dudas', 'interesado']);
        const noDowngrade = await run({ stage: 'enforce', action: 'ask' }, ['interesado']);
        assert.equal(noDowngrade.pipeline_stage, 'interesado');
        const human = await run({ stage: 'enforce', action: 'ask' }, ['seguimiento_humano', 'solicita_informacion']);
        assert.deepEqual(human.labels_override, ['solicita_informacion', 'seguimiento_humano']);
        const notBooked = await run({ stage: 'enforce', action: 'answer_catalog', status: 'qualified' }, ['interesado'], 'cita_agendada');
        assert.equal(notBooked.pipeline_stage, 'interesado',
            '"¿coordinamos una reunión?" no es una cita: solo los nodos de reserva ponen cita_agendada');
        const booked = await run({ stage: 'enforce', action: 'ask' }, ['cita_agendada', 'interesado']);
        assert.deepEqual(booked.labels_override, ['cita_agendada', 'interesado']);
        const welcome = await run({ stage: 'enforce', action: 'welcome_field' }, []);
        assert.equal(welcome.pipeline_stage, 'bienvenida');
        const off = await run({ stage: 'off' }, [], 'interesado');
        assert.equal(off.pipeline_stage, 'interesado');
        assert.equal(off.labels_override, undefined, 'negocios sin motor conservan el matcher');
        assert.match(nodes.get('label lead').parameters.jsonBody, /labels_override/);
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
    assert.equal(email.link, 'https://leads.simpliaconsulting.com/?tab=chats&conversation=12');
    assert.match(email.subject, /Justin Gómez quiere hablar con una persona – Prodeseg Test \(conversación 12\)/);
    for (const step of ['Conversaciones', 'escriba 12', 'Historial de mensajes', 'Ver historial', 'Seguimiento manual']) {
        assert(email.text.includes(step), `falta el paso: ${step}`);
    }
    assert.match(email.text, /Vehicular/);
    assert.match(email.html, /Abrir la conversación/);
});
