// 2026-10-14: «¿qué venden?» → lista completa con nombre + precio; pregunta por un
// producto → su ficha completa (la descripción de la ficha nunca llegaba al
// modelo). Ejecuta el código real de BOT_BUILD_REQUEST de ambos workflows y el
// texto que se indexa por ficha en el RAG.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import createJiti from 'jiti';

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const lookup = (values, all = []) => (name) => ({ first: () => ({ json: values[name] ?? {} }), all: () => all });
const ITEMS = [
    { name: 'Seguro Vehicular', kind: 'producto', category: 'Seguros', price: 39.9, priceMax: null, currency: 'USD', note: null,
        description: 'Cubre choques, robo total y responsabilidad civil.', attributes: { deducible: '10 %' } },
    { name: 'Seguro Médico', kind: 'producto', category: 'Seguros', price: 45, priceMax: 120, currency: 'USD', note: 'mensual',
        description: 'Hospitalización, consultas y emergencias.', attributes: null },
    { name: 'Asesoría para elegir un seguro', kind: 'servicio', category: null, price: null, priceMax: null, currency: null,
        note: null, description: null, attributes: null },
];

for (const flow of ['citas', 'reuniones']) {
    const workflow = JSON.parse(readFileSync(new URL(`../../n8n/workflows/${flow}.json`, import.meta.url)));
    const code = workflow.nodes.find((node) => node.name === 'BOT_BUILD_REQUEST').parameters.jsCode;
    const turnFor = async (message, history = []) => {
        const result = await new AsyncFunction('$', code)(lookup({
            RENDER_PROMPT_FROM_DB: { compiled_prompt: 'PROMPT FIJO' },
            Variables: { openai_api_key_bot: 'k', organization_name: 'Prodeseg' },
            'Message & Date': { message },
            'Bring BRE bot version': { catalog_items: ITEMS },
            QUALIFICATION_RUNTIME_ADVANCE: { stage: 'off', action: 'disabled' },
        }, history));
        const messages = result[0].json.messages;
        const turn = messages[messages.length - 2];
        return turn.role === 'system' ? turn.content : '';
    };

    test(`${flow}: «¿qué venden?» lista todo con nombre y precio, sin descripciones`, async () => {
        const turn = await turnFor('¿Qué productos venden?');
        assert.match(turn, /LISTA DEL CATÁLOGO/);
        assert.match(turn, /• Seguro Vehicular — USD 39,90/);
        assert.match(turn, /• Seguro Médico — mensual USD 45 a USD 120/);
        assert.match(turn, /• Asesoría para elegir un seguro$/m, 'sin precio: solo el nombre');
        assert.match(turn, /Seguros:\n• Seguro Vehicular/, 'agrupado por categoría');
        assert.doesNotMatch(turn, /Hospitalización|choques/, 'la lista no lleva descripciones');
        assert.doesNotMatch(turn, /FICHA DEL PRODUCTO/);
    });

    test(`${flow}: preguntar por un producto trae su ficha completa`, async () => {
        const turn = await turnFor('¿qué incluye el seguro médico?');
        assert.match(turn, /FICHA DEL PRODUCTO[\s\S]*Nombre: Seguro Médico[\s\S]*Precio: mensual USD 45 a USD 120[\s\S]*Descripción: Hospitalización, consultas y emergencias\./);
        assert.doesNotMatch(turn, /Seguro Vehicular/, 'solo la ficha del producto preguntado');
        const typo = await turnFor('cuanto cuesta el vehicluar');
        assert.match(typo, /Nombre: Seguro Vehicular[\s\S]*deducible: 10 %/, 'tolera errores de escritura y muestra atributos');
        const none = await turnFor('¿tienen seguro para mascotas?');
        assert.doesNotMatch(none, /FICHA DEL PRODUCTO/, 'sin coincidencia no se inventa ficha');
    });

    test(`${flow}: «¿y cuánto cuesta?» usa el producto del mensaje anterior`, async () => {
        const turn = await turnFor('¿y cuánto cuesta?', [{ json: { message: { type: 'human', content: 'me interesa el seguro vehicular' } } }]);
        assert.match(turn, /Nombre: Seguro Vehicular/);
    });
}

test('la ficha indexada en el RAG lleva todo lo que escribió el negocio', async () => {
    const { buildCatalogItemChunkContent, buildCatalogItemChunkRows } = createJiti(import.meta.url)(
        '../../supabase/functions/_shared/catalog-item-chunks.ts');
    const content = buildCatalogItemChunkContent({ id: 'a', name: 'Seguro Médico', kind: 'producto', category: 'Seguros',
        description: 'Hospitalización y consultas.', price_amount: '45', price_amount_max: 120, price_currency: 'usd',
        price_note: 'mensual', attributes: { cobertura: 'nacional', vacio: '' } });
    assert.equal(content, 'Seguro Médico (Producto, Seguros)\nPrecio: mensual USD 45 a USD 120\nDescripción: Hospitalización y consultas.\ncobertura: nacional');
    const rows = await buildCatalogItemChunkRows('p', [{ id: 'a', name: 'X' }, { id: 'b', name: 'X' }], [[0.1], [0.2]]);
    assert.equal(rows.length, 1, 'dos fichas idénticas no chocan con unique (project_id, content_hash)');
    assert.equal(rows[0].source_kind, 'catalog_item');
    assert.equal(rows[0].embedding, '[0.1]');
});

for (const flow of ['citas', 'reuniones']) {
    const workflow = JSON.parse(readFileSync(new URL(`../../n8n/workflows/${flow}.json`, import.meta.url)));
    const parse = workflow.nodes.find((node) => node.name === 'BOT_PARSE_RESPONSE').parameters.jsCode;
    test(`${flow}: la lista del catálogo la envía el código aunque el modelo resuma el negocio`, async () => {
        const out = await new AsyncFunction('$input', '$', parse)(
            { first: () => ({ json: { choices: [{ message: { content: 'Prodeseg ofrece seguros individuales y corporativos.' } }] } }) },
            lookup({ Variables: { organization_name: 'Prodeseg' }, 'Message & Date': { message: '¿qué seguros tienen?' },
                'Bring BRE bot version': { catalog_items: ITEMS },
                QUALIFICATION_RUNTIME_ADVANCE: { stage: 'enforce', action: 'answer_catalog', fieldPrompt: 'pending',
                    field: { key: 'full_name', question: '¿Me comparte su nombre y apellido?' } } }));
        const text = out[0].json.output;
        assert.match(text, /^Estos son nuestros productos y servicios:\n\nSeguros:\n• Seguro Vehicular — USD 39,90/);
        assert.match(text, /• Asesoría para elegir un seguro/);
        assert.doesNotMatch(text, /corporativos/, 'se descarta el resumen del modelo');
        assert.match(text, /Si desea el detalle de alguno, pregúnteme por su nombre\.[\s\S]*🔒 Para continuar, aún necesito:\n• Su nombre y apellido$/);
    });
}

for (const flow of ['citas', 'reuniones']) {
    const workflow = JSON.parse(readFileSync(new URL(`../../n8n/workflows/${flow}.json`, import.meta.url)));
    const parse = workflow.nodes.find((node) => node.name === 'BOT_PARSE_RESPONSE').parameters.jsCode;
    test(`${flow}: con una pregunta pendiente el modelo no adelanta otra pregunta del árbol`, async () => {
        const out = await new AsyncFunction('$input', '$', parse)(
            { first: () => ({ json: { choices: [{ message: { content: 'El seguro médico cubre hospitalización y consultas.\n¿El seguro médico sería solo para usted o también para alguien más?\n• Para mí\n• Otro' } }] } }) },
            lookup({ Variables: { organization_name: 'Prodeseg' }, 'Message & Date': { message: '¿qué incluye el seguro médico?' },
                QUALIFICATION_RUNTIME_ADVANCE: { stage: 'enforce', action: 'answer_catalog',
                    question: { text: '¿Qué le gustaría proteger?', options: ['Vehicular', 'Médico'] } } }));
        assert.equal(out[0].json.output, 'El seguro médico cubre hospitalización y consultas.\n\nPara continuar: ¿Qué le gustaría proteger?\n• Vehicular\n• Médico');
    });
}
