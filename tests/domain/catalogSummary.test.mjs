/**
 * Índice del catálogo que va DENTRO del prompt.
 *
 * Lo crítico aquí es que sea determinista y acotado:
 * - determinista, porque `computeChangedBlocks` decide qué bloques cambiaron
 *   comparando contenido: si el índice variara entre ejecuciones, cada guardado
 *   en Ajustes diría "el catálogo cambió" y todos los diffs de publicación
 *   quedarían inservibles. Por eso el formato de números es fijo y NO usa
 *   `toLocaleString` (que depende del ICU del runtime: el mismo catálogo daría
 *   texto distinto en el navegador y en Deno).
 * - acotado, porque el detalle vive en el RAG; el prompt solo lleva el índice.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    buildCatalogSummaryBlock,
    validateCatalogItems,
    formatCatalogPrice,
    formatCatalogAmount,
    estimateTokens,
    CATALOG_SUMMARY_TOKEN_CAP,
} = jiti("../../src/domain/bre/catalog.ts");

const test = (name, fn) => {
    try {
        fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

const item = (overrides = {}) => ({
    name: "Producto", kind: "producto", priceCurrency: "USD", ...overrides,
});

test("sin fichas ni documentos no hay bloque", () => {
    assert.equal(buildCatalogSummaryBlock([], { documentCount: 0, chunkCount: 0 }), null);
});

test("agrupa en PRODUCTOS y SERVICIOS", () => {
    const block = buildCatalogSummaryBlock([
        item({ name: "Crédito Automotriz", kind: "producto", priceAmount: 1000, priceAmountMax: 20000 }),
        item({ name: "Avalúo de joyas", kind: "servicio", priceNote: "sin costo", priceCurrency: null }),
    ]);
    assert.match(block.content, /PRODUCTOS\n- Crédito Automotriz — USD 1\.000 a USD 20\.000/);
    assert.match(block.content, /SERVICIOS\n- Avalúo de joyas — sin costo/);
    assert.equal(block.metadata.itemCount, 2);
    assert.equal(block.metadata.truncated, false);
});

test("la cabecera prohíbe inventar precios y explica de dónde sale el detalle", () => {
    const block = buildCatalogSummaryBlock([item({ name: "Algo" })]);
    assert.match(block.content, /índice COMPLETO/);
    assert.match(block.content, /CATALOGO_RELEVANTE/);
    assert.match(block.content, /Nunca inventes precio, plazo ni condición\./);
});

test("nunca incluye descripciones: para eso está el RAG", () => {
    const block = buildCatalogSummaryBlock([
        item({ name: "Crédito", description: "Una descripción larguísima que jamás debe entrar en el prompt." }),
    ]);
    assert.doesNotMatch(block.content, /larguísima/);
});

test("respeta el tope de tokens y avisa de cuántos faltan", () => {
    const many = Array.from({ length: 400 }, (_, index) => item({
        name: `Vehículo modelo numero ${index} de la gama completa`,
        priceAmount: 10000 + index,
        displayOrder: index,
    }));
    const block = buildCatalogSummaryBlock(many);

    assert.ok(
        block.metadata.estimatedTokens <= CATALOG_SUMMARY_TOKEN_CAP + estimateTokens("… y 400 más. Los detalles llegan en CATALOGO_RELEVANTE.") + 8,
        `El índice se pasó del tope: ${block.metadata.estimatedTokens} tokens estimados.`,
    );
    assert.equal(block.metadata.truncated, true);
    assert.ok(block.metadata.shownCount < 400);
    assert.match(block.content, /… y \d+ más\. Los detalles llegan en CATALOGO_RELEVANTE\./);
});

test("es determinista: mismo catálogo, mismo texto", () => {
    const items = [
        item({ name: "Beta", displayOrder: 1, priceAmount: 1234.5 }),
        item({ name: "Alfa", displayOrder: 0, priceAmount: 99 }),
    ];
    const primero = buildCatalogSummaryBlock(items).content;
    const segundo = buildCatalogSummaryBlock([...items].reverse()).content;
    assert.equal(primero, segundo, "el orden de entrada no puede cambiar el bloque");
});

test("formato de números fijo, independiente del locale del runtime", () => {
    // Los importes con decimales se muestran con dos, como el dinero; los
    // enteros no arrastran ",00" para no ensuciar el índice.
    assert.equal(formatCatalogAmount(1000), "1.000");
    assert.equal(formatCatalogAmount(99), "99");
    assert.equal(formatCatalogAmount(1234567.5), "1.234.567,50");
    // Y el error de coma flotante se redondea antes de formatear.
    assert.equal(formatCatalogAmount(0.1 + 0.2), "0,30");
});

test("precios: valor, rango, nota y combinaciones", () => {
    assert.equal(formatCatalogPrice(item({ priceAmount: 50, priceNote: "desde" })), "desde USD 50");
    assert.equal(formatCatalogPrice(item({ priceAmount: 50 })), "USD 50");
    assert.equal(formatCatalogPrice(item({ priceAmount: 50, priceAmountMax: 100 })), "USD 50 a USD 100");
    assert.equal(formatCatalogPrice(item({ priceNote: "consultar", priceAmount: null })), "consultar");
    assert.equal(formatCatalogPrice(item({ priceAmount: null })), "");
});

test("cuenta documentos indexados sin nombrar los archivos", () => {
    const block = buildCatalogSummaryBlock([item({ name: "Algo" })], { documentCount: 6, chunkCount: 412 });
    assert.match(block.content, /Documentos indexados: 6 archivos, 412 fragmentos\./);
    const uno = buildCatalogSummaryBlock([item({ name: "Algo" })], { documentCount: 1, chunkCount: 1 });
    assert.match(uno.content, /1 archivo, 1 fragmento\./);
});

test("con solo documentos también hay bloque", () => {
    const block = buildCatalogSummaryBlock([], { documentCount: 2, chunkCount: 30 });
    assert.ok(block);
    assert.equal(block.metadata.itemCount, 0);
});

test("las fichas inactivas no entran", () => {
    const block = buildCatalogSummaryBlock([
        item({ name: "Vigente" }),
        item({ name: "Retirado", isActive: false }),
    ]);
    assert.match(block.content, /Vigente/);
    assert.doesNotMatch(block.content, /Retirado/);
});

test("validación: nombre, duplicados, moneda y rangos", () => {
    assert.deepEqual(validateCatalogItems([item({ name: "Ok", priceAmount: 10 })]), []);

    assert.ok(validateCatalogItems([item({ name: "A" })]).some((e) => /entre 2 y 120/.test(e)));
    assert.ok(
        validateCatalogItems([item({ name: "Repe" }), item({ name: "repe" })])
            .some((e) => /está repetido/.test(e)),
    );
    assert.ok(
        validateCatalogItems([item({ name: "Rango", priceAmountMax: 10 })])
            .some((e) => /hace falta el valor mínimo/.test(e)),
    );
    assert.ok(
        validateCatalogItems([item({ name: "Rango", priceAmount: 100, priceAmountMax: 10 })])
            .some((e) => /no puede ser menor/.test(e)),
    );
    assert.ok(
        validateCatalogItems([item({ name: "SinMoneda", priceAmount: 10, priceCurrency: null })])
            .some((e) => /elige la moneda/.test(e)),
    );
});
