/**
 * Paridad entre src/domain/products/assignableProducts.ts (frontend) y
 * supabase/functions/_shared/assignable-products.ts (Deno).
 *
 * Existen dos copias porque Deno no puede importar de `src/`. La divergencia es
 * peligrosa y silenciosa: el backend decide a qué asesor se asigna un lead y el
 * frontend decide qué leads le muestra. Si emparejan distinto, el lead queda
 * asignado a alguien que no lo ve en su cola — sin ningún error por medio.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontend = jiti("../../src/domain/products/assignableProducts.ts");
const backend = jiti("../../supabase/functions/_shared/assignable-products.ts");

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

const FIXTURES = {
    "catálogo y árbol": {
        catalogItems: [
            { name: "Seguro de Vehículo Todo Riesgo", category: "Vehiculos", isActive: true },
            { name: "SOAT", category: "Vehiculos", isActive: true },
            { name: "Plan de Salud Prepagada", category: "Vida y salud", isActive: true },
            { name: "Retirado", category: "Vehiculos", isActive: false },
        ],
        qualifyingCaptureValues: ["Seguro de Vehículo Todo Riesgo", "Algo solo del árbol"],
    },
    "solo catálogo": {
        catalogItems: [{ name: "Único", category: null }],
        qualifyingCaptureValues: [],
    },
    "solo árbol": {
        catalogItems: [],
        qualifyingCaptureValues: ["Plan A", "Plan B"],
    },
    "ninguno": { catalogItems: [], qualifyingCaptureValues: [] },
    "sucio": {
        catalogItems: [{ name: "  " }, { name: null }, { name: "Válido  con   espacios" }],
        qualifyingCaptureValues: ["", null, undefined, "  "],
    },
};

for (const [nombre, input] of Object.entries(FIXTURES)) {
    test(`deriveAssignableProducts paridad: ${nombre}`, () => {
        assert.deepEqual(frontend.deriveAssignableProducts(input), backend.deriveAssignableProducts(input));
    });

    test(`groupAssignableProductsByCategory paridad: ${nombre}`, () => {
        const products = frontend.deriveAssignableProducts(input);
        assert.deepEqual(
            frontend.groupAssignableProductsByCategory(products),
            backend.groupAssignableProductsByCategory(products),
        );
    });
}

const VALORES = [
    "Seguro de Vehículo Todo Riesgo",
    "seguro de vehiculo todo riesgo",
    "  SOAT  ",
    "no existe",
    "",
    null,
    undefined,
    "Ñandú & Cía.",
];

for (const valor of VALORES) {
    test(`foldProductValue paridad: ${JSON.stringify(valor)}`, () => {
        assert.equal(frontend.foldProductValue(valor), backend.foldProductValue(valor));
    });
}

test("resolveProductBucket paridad sobre todos los valores", () => {
    const products = frontend.deriveAssignableProducts(FIXTURES["catálogo y árbol"]);
    for (const valor of VALORES) {
        assert.equal(
            frontend.resolveProductBucket(valor, products),
            backend.resolveProductBucket(valor, products),
            `divergen en ${JSON.stringify(valor)}`,
        );
    }
});

test("las constantes coinciden", () => {
    assert.equal(frontend.UNASSIGNED_PRODUCT_VALUE, backend.UNASSIGNED_PRODUCT_VALUE);
    assert.equal(frontend.UNASSIGNED_PRODUCT_LABEL, backend.UNASSIGNED_PRODUCT_LABEL);
    assert.equal(frontend.UNCATEGORIZED_LABEL, backend.UNCATEGORIZED_LABEL);
});

test("el fold es el MISMO que usa canonicalizeProducto en n8n", () => {
    // Si el bot empareja distinto que la app, el lead se asigna a un producto
    // que la cola no sabe filtrar. Es la divergencia más cara posible aquí, y no
    // da ningún error: simplemente el asesor no ve su lead.
    const source = readFileSync(path.join(root, "scripts/n8n_fix_reuniones_producto_canonico.mjs"), "utf8");
    const match = source.match(/function foldForMatch\(value\)\s*\{([\s\S]*?)\n\}/);
    assert.ok(match, "no se encontró foldForMatch en el canonicalizador de n8n");

    // Se comparan los pasos, no el texto: n8n escribe el rango de diacríticos
    // escapado y con las barras DUPLICADAS, porque el helper viaja dentro de una
    // plantilla de JS que se inyecta en el nodo Code. Por eso el número de
    // barras no se fija: lo que importa es que sea el mismo rango.
    const pasos = match[1];
    assert.match(pasos, /normalize\("NFD"\)/);
    assert.match(pasos, /u0300-\\*u036f|̀-ͯ/);
    assert.match(pasos, /toLowerCase\(\)/);
    assert.match(pasos, /\[\^a-z0-9\]\+/);
    assert.match(pasos, /trim\(\)/);

    // Y la prueba que de verdad importa: mismo resultado sobre el caso medido
    // en producción.
    assert.equal(frontend.foldProductValue("Seguro de Vehículo Todo Riesgo"), "seguro de vehiculo todo riesgo");
});

test("el espejo declara de dónde viene", () => {
    const mirror = readFileSync(path.join(root, "supabase/functions/_shared/assignable-products.ts"), "utf8");
    assert.match(mirror, /ESPEJO EXACTO de src\/domain\/products\/assignableProducts\.ts/);
});

test("el espejo es el original con una cabecera, byte a byte", () => {
    // Si divergen aunque sea en un comentario, alguien editó uno solo.
    const original = readFileSync(path.join(root, "src/domain/products/assignableProducts.ts"), "utf8");
    const mirror = readFileSync(path.join(root, "supabase/functions/_shared/assignable-products.ts"), "utf8");
    assert.ok(mirror.endsWith(original), "el espejo no termina con el contenido exacto del original");
});
