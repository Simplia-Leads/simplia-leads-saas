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

    test(`${flow}: sin versión publicada el negocio igual recibe su plantilla de bienvenida`, () => {
        const advance = code('QUALIFICATION_RUNTIME_ADVANCE');
        assert.match(advance, /result\.stage === 'off' && !priorAssistant/);
        assert.match(workflow.nodes.find((node) => node.name === 'Resolve Business').parameters.query,
            /coalesce\(\(select stage from public\.qualification_runtime_rollouts[\s\S]*'enforce'\) as qualification_stage/);
    });
}

test('las respuestas con emojis eligen igual la opción', () => {
    const { matchQualifyingOptionKeys } = createJiti(import.meta.url)('../../src/domain/bre/qualifyingRuntime.ts');
    const question = { answerKind: 'single_choice', options: ['🚗 Vehicular', '🩺 Médico'].map((label, index) => ({
        optionKey: `o${index}`, label, displayOrder: index })) };
    assert.deepEqual(matchQualifyingOptionKeys(question, '🚗'), ['o0'], 'responder solo con el emoji de la opción');
    assert.deepEqual(matchQualifyingOptionKeys(question, '🚗 vehicular'), ['o0']);
    assert.deepEqual(matchQualifyingOptionKeys(question, 'medico'), ['o1']);
    assert.deepEqual(matchQualifyingOptionKeys(question, '2'), ['o1']);
});
