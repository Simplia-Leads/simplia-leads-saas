/**
 * Paridad entre src/domain/bre/catalog.ts (frontend) y
 * supabase/functions/_shared/catalog-summary.ts (Deno).
 *
 * Existen dos copias porque Deno no puede importar de `src/`. Si divergen, el
 * índice que la UI le enseña al negocio deja de ser el que acaba en el prompt
 * del bot — y como `computeChangedBlocks` compara contenido, una divergencia de
 * un solo carácter marca el bloque como cambiado en cada guardado.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontend = jiti("../../src/domain/bre/catalog.ts");
const backend = jiti("../../supabase/functions/_shared/catalog-summary.ts");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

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

const item = (overrides = {}) => ({ name: "Producto", kind: "producto", priceCurrency: "USD", ...overrides });

const FIXTURES = [
    { label: "vacío", items: [], docs: { documentCount: 0, chunkCount: 0 } },
    { label: "solo documentos", items: [], docs: { documentCount: 3, chunkCount: 120 } },
    {
        label: "mixto con precios",
        items: [
            item({ name: "Crédito Prendario", priceAmount: 50, priceNote: "desde" }),
            item({ name: "Crédito Automotriz", priceAmount: 1000, priceAmountMax: 20000 }),
            item({ name: "Avalúo de joyas", kind: "servicio", priceNote: "sin costo", priceCurrency: null }),
        ],
        docs: { documentCount: 2, chunkCount: 44 },
    },
    {
        label: "desborde de tope",
        items: Array.from({ length: 300 }, (_, index) => item({
            name: `Artículo de catálogo número ${index} con nombre largo`,
            priceAmount: 1000 + index,
            displayOrder: index,
        })),
        docs: { documentCount: 0, chunkCount: 0 },
    },
    {
        label: "nombres a truncar y fichas inactivas",
        items: [
            item({ name: "N".repeat(200) }),
            item({ name: "Inactivo", isActive: false }),
            item({ name: "Servicio con nota larguísima", kind: "servicio", priceNote: "P".repeat(120) }),
        ],
        docs: { documentCount: 1, chunkCount: 1 },
    },
];

for (const { label, items, docs } of FIXTURES) {
    test(`buildCatalogSummaryBlock paridad: ${label}`, () => {
        const a = frontend.buildCatalogSummaryBlock(items, docs);
        const b = backend.buildCatalogSummaryBlock(items, docs);
        assert.deepEqual(a, b);
    });

    test(`validateCatalogItems paridad: ${label}`, () => {
        assert.deepEqual(frontend.validateCatalogItems(items), backend.validateCatalogItems(items));
    });
}

const AMOUNTS = [0, 1, 99, 1000, 1234.5, 1234567.891, 0.1 + 0.2, 999999999];
for (const amount of AMOUNTS) {
    test(`formatCatalogAmount paridad: ${amount}`, () => {
        assert.equal(frontend.formatCatalogAmount(amount), backend.formatCatalogAmount(amount));
    });
}

test("las constantes públicas coinciden", () => {
    assert.equal(frontend.CATALOG_SUMMARY_TOKEN_CAP, backend.CATALOG_SUMMARY_TOKEN_CAP);
    assert.equal(frontend.CATALOG_NAME_MAX_CHARS, backend.CATALOG_NAME_MAX_CHARS);
    assert.equal(frontend.CATALOG_PRICE_NOTE_MAX_CHARS, backend.CATALOG_PRICE_NOTE_MAX_CHARS);
    assert.deepEqual(frontend.CATALOG_DEFAULT_LIMITS, backend.CATALOG_DEFAULT_LIMITS);
});

test("el espejo declara de dónde viene", () => {
    // Sin la nota de procedencia, la próxima persona edita una copia sin saber
    // que hay otra — que es exactamente cómo divergen estos pares.
    const mirror = readFileSync(path.join(root, "supabase/functions/_shared/catalog-summary.ts"), "utf8");
    assert.match(mirror, /ESPEJO EXACTO de src\/domain\/bre\/catalog\.ts/);
});
