// 2026-10-14 — emoji policy for business-authored emojis, prompt-cache-friendly
// message order and the first-contact welcome when a business has no published
// version yet. Runs the real n8n node code from the versioned workflows.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import createJiti from 'jiti';

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const lookup = (values, all = []) => (name) => ({ first: () => ({ json: values[name] ?? {} }), all: () => all });

for (const flow of ['citas', 'reuniones']) {
    const workflow = JSON.parse(readFileSync(new URL(`../../n8n/workflows/${flow}.json`, import.meta.url)));
    const code = (name) => workflow.nodes.find((node) => node.name === name).parameters.jsCode;
    const chunk = async (output, emojiMode, extra = {}) => {
        const item = { output };
        const result = await new AsyncFunction('$json', '$', '$input', code('RESPONSE_CHUNKER_FINAL'))(item,
            lookup({ Variables: { emoji_mode: emojiMode }, ...extra }), { first: () => ({ json: item }), all: () => [{ json: item }] });
        return Object.values(result[0].json).filter(Boolean).join('\n---\n');
    };
    const options = '¿Qué le gustaría proteger?\n\n• 🚗 Vehicular\n• Médico\n• Hogar\n• Otro';

    test(`${flow}: "Sin emojis" quita todos, también los del negocio, sin romper las viñetas`, async () => {
        const out = await chunk(options, 'none');
        assert.doesNotMatch(out, /\p{Extended_Pictographic}/u);
        assert.match(out, /• Vehicular(?:\\n|\n)+• Médico/);
        assert(out.indexOf('¿Qué le gustaría proteger?') < out.indexOf('Vehicular'),
            'la pregunta va antes de sus opciones');
    });

    test(`${flow}: "Moderado" conserva los emojis del negocio y añade solo coherentes`, async () => {
        const out = await chunk(options, 'moderate');
        assert.match(out, /• 🚗 Vehicular/, 'el emoji del negocio se conserva');
        assert.match(out, /• 🩺 Médico/, 'se añade uno coherente a la opción sin emoji');
        assert.match(out, /• 🏠 Hogar/);
        assert.match(out, /• Otro$/m, 'sin tema claro no se inventa un emoji');
    });

    test(`${flow}: "Solo comercial" conserva los emojis del negocio y quita los demás fuera de lo comercial`, async () => {
        const prompt = 'Plantilla:\nPLANTILLA_X\n• 🚗 Vehicular';
        const out = await chunk('Le cuento sobre el seguro 😊\n\n• 🚗 Vehicular', 'commercial_only',
            { RENDER_PROMPT_FROM_DB: { compiled_prompt: prompt } });
        assert.match(out, /🚗 Vehicular/);
        assert.doesNotMatch(out, /😊/);
        const welcome = await chunk('Hola, bienvenido a Prodeseg.', 'commercial_only');
        assert.match(welcome, /\p{Extended_Pictographic}/u, 'la bienvenida sí lleva emoji');
    });

    test(`${flow}: el prompt fijo va primero y lo del turno al final (caché de OpenAI)`, async () => {
        const result = await new AsyncFunction('$', code('BOT_BUILD_REQUEST'))(lookup({
            RENDER_PROMPT_FROM_DB: { compiled_prompt: 'PROMPT FIJO DEL NEGOCIO' },
            Variables: { openai_api_key_bot: 'k', organization_name: 'Prodeseg' },
            'Message & Date': { message: '¿cuánto cuesta?' },
            RAG_SEARCH: { catalogo_relevante: 'Vehicular: 39,90' },
            QUALIFICATION_RUNTIME_ADVANCE: { stage: 'enforce', action: 'answer_catalog', status: 'handoff' },
        }, [{ json: { message: { type: 'human', content: 'hola' } } }, { json: { message: { type: 'ai', content: 'Bienvenido' } } }]));
        const messages = result[0].json.messages;
        assert.equal(messages[0].role, 'system');
        assert.match(messages[0].content, /^PROMPT FIJO DEL NEGOCIO\n\nREGLA DE IDENTIDAD/);
        assert.doesNotMatch(messages[0].content, /CATALOGO_RELEVANTE|se pasó a una persona/, 'nada variable en el prefijo cacheable');
        const turn = messages[messages.length - 2];
        assert.equal(turn.role, 'system');
        assert.match(turn.content, /CATALOGO_RELEVANTE[\s\S]*Vehicular: 39,90/);
        assert.match(turn.content, /se pasó a una persona del equipo/);
        assert.deepEqual(messages[messages.length - 1], { role: 'user', content: '¿cuánto cuesta?' });
    });

    test(`${flow}: el modelo no recibe el árbol durante enforce`, async () => {
        const compiled = [
            'IDENTIDAD DEL NEGOCIO',
            'PREGUNTAS FILTRO (ÁRBOL DE CALIFICACIÓN)',
            'P1: ¿Qué modalidad necesita?',
            '- Opción secreta A',
            '- Opción secreta B',
            'PROTECCIÓN DE DATOS PERSONALES',
            'No solicites datos sensibles.',
        ].join('\n');
        const result = await new AsyncFunction('$', code('BOT_BUILD_REQUEST'))(lookup({
            RENDER_PROMPT_FROM_DB: { compiled_prompt: compiled },
            Variables: { openai_api_key_bot: 'k', organization_name: 'Negocio' },
            'Message & Date': { message: 'Cuénteme más' },
            QUALIFICATION_RUNTIME_ADVANCE: {
                stage: 'enforce', action: 'answer_catalog', requestId: 'req-1', bookingAllowed: false,
            },
        }, []));
        const sent = result[0].json.messages.map((message) => message.content).join('\n');
        assert.match(sent, /IDENTIDAD DEL NEGOCIO/);
        assert.match(sent, /PROTECCIÓN DE DATOS PERSONALES/);
        assert.doesNotMatch(sent, /¿Qué modalidad necesita\?|Opción secreta A|Opción secreta B/);
    });

    // Literal de la prueba en PRODESEG real del 2026-11-06: «• Quiero asesoría 💡».
    test(`${flow}: el emoji del turno nunca queda pegado a la última opción`, async () => {
        // Con este largo, la lista cae en una burbuja que antes llevaba el emoji al final, en los dos flujos.
        const long = 'Prodeseg ofrece seguros individuales y corporativos para personas y empresas en Ecuador, con varias aseguradoras y planes que se adaptan a lo que cada cliente necesita para proteger a su familia, su vehículo, su hogar o su negocio frente a cualquier imprevisto que pueda ocurrir. Nuestro equipo acompaña cada caso de principio a fin para que usted sepa siempre en qué punto está su trámite y qué sigue después de cada paso.';
        const out = await chunk(`${long}\n\n${long}\n\nPara continuar: ¿Qué te gustaría hacer hoy?\n• Quiero una cotización\n• Quiero asesoría`, 'moderate');
        const bubbles = out.split('\n---\n').map((bubble) => bubble.replace(/\\n/g, '\n'));
        const lines = bubbles.at(-1).split('\n').map((line) => line.trim()).filter(Boolean);
        assert.deepEqual(lines.filter((line) => line.startsWith('•')), ['• Quiero una cotización', '• Quiero asesoría']);
        assert.match(lines[0], /^\p{Extended_Pictographic}/u, 'el emoji va al inicio de esa burbuja');
        assert.match(bubbles[1], /\p{Extended_Pictographic}️?$/u, 'sin lista, sigue alternando como antes');
        for (const text of [
            'Con gusto le ayudo con esto ahora mismo.\n\n¿Para quién es el seguro?\n• Para mí\n• Para otra persona',
            'Con gusto le ayudo con esto ahora mismo.\n\nEstas son sus reuniones:\n1. Lunes a las 10:00\n2. Martes a las 11:00',
            'Con gusto le ayudo con esto ahora mismo.\n\n• Para mí\n• Para otra persona',
        ]) {
            const bubble = (await chunk(text, 'moderate')).replace(/\\n/g, '\n');
            const options = bubble.split('\n').map((line) => line.trim()).filter((line) => /^(?:•|\d+\.)\s/.test(line));
            assert.equal(options.length, 2, 'la lista sigue completa');
            for (const option of options) assert.doesNotMatch(option, /\p{Extended_Pictographic}/u, `el emoji no va en la opción: ${option}`);
        }
    });

    const buildTurn = async (variables, { prompt = 'PROMPT FIJO', status = 'active', action = 'answer_catalog' } = {}) => {
        const result = await new AsyncFunction('$', code('BOT_BUILD_REQUEST'))(lookup({
            RENDER_PROMPT_FROM_DB: { compiled_prompt: prompt },
            Variables: { openai_api_key_bot: 'k', organization_name: 'Prodeseg', ...variables },
            'Message & Date': { message: '¿dónde están ubicados?' },
            QUALIFICATION_RUNTIME_ADVANCE: { stage: 'enforce', action, status },
        }, []));
        return result[0].json.messages;
    };
    const noun = flow === 'reuniones' ? 'reunión' : 'cita';

    // Literales de la comprobación con el modelo del 2026-11-06.
    test(`${flow}: si el modelo adelanta una pregunta, no quedan sueltas sus opciones ni sus ejemplos`, async () => {
        const parse = async (content) => {
            const input = { choices: [{ message: { content } }] };
            const context = { QUALIFICATION_RUNTIME_ADVANCE: { stage: 'enforce', action: 'answer_catalog', status: 'active', question: { text: '¿Qué te gustaría hacer hoy?', options: ['Quiero una cotización', 'Quiero asesoría'] } }, Variables: { organization_name: 'Prodeseg' } };
            const result = await new AsyncFunction('$', '$input', code('BOT_PARSE_RESPONSE')).call({ helpers: {} }, lookup(context), { first: () => ({ json: input }), all: () => [{ json: input }] });
            return result[0].json.output;
        };
        const cities = await parse('No tengo ese dato; el equipo se lo confirma. ¿Desde qué ciudad y país se conectará?\\n\\nEjemplos:\\n\\nQuito, Ecuador\\n\\nMadrid, España\\n\\nSi se encuentra en un país con varios husos horarios, incluya también el estado.');
        assert.doesNotMatch(cities, /Ejemplos|Quito|Madrid|husos/);
        assert.match(cities, /^No tengo ese dato; el equipo se lo confirma\.\n\nPara continuar: ¿Qué te gustaría hacer hoy\?/);
        const list = await parse('No tengo ese detalle aquí. ¿Para qué necesita el seguro?\n1. Protección para mí y mi familia\n2. Otro motivo');
        assert.doesNotMatch(list, /Protección|Otro motivo/);
        const escapedBreak = await parse('Le ayudo con eso\\n¿Qué necesita?\\n1. Algo');
        assert.doesNotMatch(escapedBreak, /Qué necesita|1\. Algo/);
        assert.match(escapedBreak, /^Le ayudo con eso/);
        assert.match(await parse('¿Cuánto cuesta? Desde 45 USD al mes.'), /^Desde 45 USD al mes\./, 'si no hay respuesta antes, no se corta lo que sigue');
        const farewell = await parse('⚠️ Parece que su consulta no corresponde a los servicios de Prodeseg.\\n¡Hasta pronto!\\n');
        assert.doesNotMatch(farewell, /Hasta pronto|⚠/, 'con un paso pendiente no se despide');
        assert.match(farewell, /^Parece que su consulta[\s\S]*Para continuar: ¿Qué te gustaría/);
        for (const literal of ['Prodeseg no tiene una dirección para compartir por aquí, pero una persona de nuestro equipo le confirmará ese dato.',
            '📍 Prodeseg no tiene una dirección específica para compartir por aquí, pero las reuniones son por Google Meet.',
            'Prodeseg Test no cuenta con una dirección física para compartir por aquí.']) {
            const fixed = await parse(literal);
            assert.match(fixed, /No tengo una dirección para compartir por aquí/);
            assert.doesNotMatch(fixed, /Prodeseg[^.]*no (?:tiene|cuenta)/);
        }
        assert.match(await parse('Cubrimos a quien no tiene una dirección fija en el país.'), /quien no tiene una dirección fija/, 'solo cuando habla del negocio y de compartirla');
    });

    test(`${flow}: la pregunta y sus opciones van juntas, sin líneas en blanco`, async () => {
        const bubble = (await chunk('Con gusto le cuento.\n\nPara continuar: ¿Qué te gustaría hacer ahora?\n• Quiero agendar una cita\n• Necesito orientación primero', 'moderate')).replace(/\\n/g, '\n');
        assert.match(bubble, /Para continuar: ¿Qué te gustaría hacer ahora\?\n• Quiero agendar una cita\n• Necesito orientación primero/);
    });

    test(`${flow}: no afirma coberturas ni condiciones que el negocio no dio`, async () => {
        const messages = await buildTurn({});
        const turn = messages[messages.length - 2].content;
        assert.match(turn, /productos, precios, coberturas, requisitos, plazos o condiciones/);
        assert.match(turn, /no des cifras aproximadas/);
        assert.match(turn, /aunque conozcas la respuesta general, no la des/, 'literal: «El seguro de vida generalmente cubre…», con la primera versión de esta regla');
        assert.match(turn, /Si preguntan algo que no tiene que ver con el negocio, no lo respondas/);
        assert.match(turn, /no digas que puede incluirlo/, 'literal: «pueden incluir coberturas relacionadas con maternidad»');
        assert.match(turn, /no expliques cómo suele funcionar en general/, 'literal: «El seguro de vida generalmente cubre…»');
        assert.match(turn, new RegExp(`el equipo se lo confirma en la ${noun}`));
        assert.match(turn, /CATALOGO_RELEVANTE/, 'lo que el negocio cargó sigue siendo la fuente');
        assert.match(turn, /No prometas que alguien lo contactará/);
        const handed = (await buildTurn({}, { status: 'handoff' })).at(-2).content;
        assert.doesNotMatch(handed, /No prometas que alguien lo contactará/, 'tras derivar, sí hay alguien que continuará');
        assert.match(handed, /el equipo se lo confirma cuando continúe con usted/);
    });

    if (flow === 'reuniones') {
        test('reuniones: la plataforma sale del calendario que el negocio tiene conectado', async () => {
            const turnOf = async (variables) => (await buildTurn(variables)).at(-2).content;
            const teams = await turnOf({ calendar_provider: 'microsoft', scheduling_mode: 'real' });
            assert.match(teams, /Las reuniones con el equipo son por Microsoft Teams/);
            assert.doesNotMatch(teams, /Google Meet/);
            const meet = await turnOf({ calendar_provider: 'google', scheduling_mode: 'real' });
            assert.match(meet, /Las reuniones con el equipo son por Google Meet/);
            assert.doesNotMatch(meet, /Microsoft Teams/);
            for (const mode of ['no_email', 'demo']) {
                const none = await turnOf({ calendar_provider: 'google', scheduling_mode: mode });
                assert.doesNotMatch(none, /Google Meet|Microsoft Teams|videollamada/, `${mode}: sin calendario no se sabe cómo será la reunión`);
            }
        });

        // Literal de la prueba en PRODESEG real del 2026-11-06: «Prodeseg no cuenta con sedes físicas para atención presencial».
        test('reuniones: usa lo que el negocio configuró y nunca afirma que no tiene oficinas', async () => {
            const turn = (await buildTurn({ calendar_provider: 'microsoft', scheduling_mode: 'real' })).at(-2).content;
            assert.match(turn, /responde primero con lo que digan el FAQ o la información del negocio/);
            assert.match(turn, /Si ahí no está, di que no tienes una dirección para compartir por aquí/);
            assert.match(turn, /Nunca afirmes que el negocio no tiene oficinas o sedes físicas/);
            assert.match(turn, /dilo en primera persona, nunca como que el negocio no tiene dirección/);
            assert.doesNotMatch(turn, /Las reuniones son virtuales/);
            // Literal de la comprobación con el modelo: «…por Microsoft Teams… Ejemplos: Quito, Ecuador / Madrid, España».
            assert.match(turn, /no uses PLANTILLA_PEDIR_UBICACION_REUNION/);
            const booking = (await buildTurn({ calendar_provider: 'microsoft', scheduling_mode: 'real' }, { action: 'ready_to_book' })).at(-2).content;
            assert.doesNotMatch(booking, /no uses PLANTILLA_PEDIR_UBICACION_REUNION/, 'al coordinar la hora, esa plantilla sí se usa');
        });

        test('reuniones: la regla de agenda de los prompts ya publicados no llega al modelo como un dato de la empresa', async () => {
            const prompt = 'CONTEXTO\n* Para reuniones no existen sedes físicas: la disponibilidad depende del calendario del negocio.\nDATOS';
            const fixed = (await buildTurn({}, { prompt }))[0].content;
            assert.doesNotMatch(fixed, /no existen sedes físicas/);
            assert.match(fixed, /Para agendar una reunión no se elige sede: la disponibilidad depende del calendario del negocio/);
        });
    }

    test(`${flow}: sin versión publicada el negocio igual recibe su plantilla de bienvenida`, () => {
        const advance = code('QUALIFICATION_RUNTIME_ADVANCE');
        assert.match(advance, /result\.stage === 'off' && !priorAssistant/);
        assert.match(workflow.nodes.find((node) => node.name === 'Resolve Business').parameters.query,
            /coalesce\(\(select stage from public\.qualification_runtime_rollouts[\s\S]*'enforce'\) as qualification_stage/);
    });
}

test('los prompts nuevos no presentan la regla de agenda como un dato de la empresa y prohíben inventar coberturas', () => {
    const compiler = readFileSync(new URL('../../supabase/functions/onboarding-bre-api/index.ts', import.meta.url), 'utf8');
    assert.doesNotMatch(compiler, /no existen sedes físicas/);
    assert.match(compiler, /Para agendar una reunión no se elige sede: la disponibilidad depende del calendario del negocio/);
    assert.match(compiler, /- Inventar coberturas, requisitos, plazos o condiciones/);
});

test('las respuestas con emojis eligen igual la opción', () => {
    const { matchQualifyingOptionKeys } = createJiti(import.meta.url)('../../src/domain/bre/qualifyingRuntime.ts');
    const question = { answerKind: 'single_choice', options: ['🚗 Vehicular', '🩺 Médico'].map((label, index) => ({
        optionKey: `o${index}`, label, displayOrder: index })) };
    assert.deepEqual(matchQualifyingOptionKeys(question, '🚗'), ['o0'], 'responder solo con el emoji de la opción');
    assert.deepEqual(matchQualifyingOptionKeys(question, '🚗 vehicular'), ['o0']);
    assert.deepEqual(matchQualifyingOptionKeys(question, 'medico'), ['o1']);
    assert.deepEqual(matchQualifyingOptionKeys(question, '2'), ['o1']);
});
