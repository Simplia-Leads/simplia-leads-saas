/**
 * Productos asignables: la lista se DERIVA del catálogo y del árbol, nunca se
 * guarda. Estos tests fijan las tres decisiones que sostienen esa elección:
 *
 * 1. Los cuatro escenarios de configuración (catálogo+árbol / solo catálogo /
 *    solo árbol / ninguno) funcionan sin ramas especiales.
 * 2. Emparejar es tolerante a tildes, mayúsculas y espacios — porque el bot
 *    guarda lo que el modelo escribió, no el valor del catálogo.
 * 3. Un producto que ya no existe cae a "Sin producto", NO desaparece: si
 *    desapareciera, el lead quedaría invisible para todos.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    UNASSIGNED_PRODUCT_VALUE,
    UNCATEGORIZED_LABEL,
    deriveAssignableProducts,
    foldProductValue,
    groupAssignableProductsByCategory,
    productBucketLabel,
    resolveProductBucket,
} = jiti("../../src/domain/products/assignableProducts.ts");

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

const CATALOGO = [
    { name: "Seguro de Vehículo Todo Riesgo", category: "Vehiculos", isActive: true },
    { name: "SOAT", category: "Vehiculos", isActive: true },
    { name: "Plan de Salud Prepagada", category: "Vida y salud", isActive: true },
];

// --- Los cuatro escenarios de configuración -------------------------------

test("catálogo y árbol se unen en una sola lista", () => {
    const products = deriveAssignableProducts({
        catalogItems: CATALOGO,
        qualifyingCaptureValues: ["Algo solo del árbol"],
    });
    assert.deepEqual(products.map((p) => p.value).sort(), [
        "Algo solo del árbol", "Plan de Salud Prepagada", "SOAT", "Seguro de Vehículo Todo Riesgo",
    ].sort());
});

test("un negocio solo con catálogo tiene productos asignables", () => {
    const products = deriveAssignableProducts({ catalogItems: CATALOGO, qualifyingCaptureValues: [] });
    assert.equal(products.length, 3);
});

test("un negocio solo con árbol tiene productos asignables", () => {
    const products = deriveAssignableProducts({ catalogItems: [], qualifyingCaptureValues: ["Plan A", "Plan B"] });
    assert.deepEqual(products.map((p) => p.value), ["Plan A", "Plan B"]);
});

test("un negocio sin catálogo ni árbol no tiene productos, y eso es válido", () => {
    // Sin esto no habría "sin preguntas filtro ni catálogo": todo lead cae a la
    // bandeja del admin, que es el comportamiento previo a esta función.
    assert.deepEqual(deriveAssignableProducts({}), []);
    assert.deepEqual(deriveAssignableProducts({ catalogItems: [], qualifyingCaptureValues: [] }), []);
    assert.equal(resolveProductBucket("lo que sea", []), UNASSIGNED_PRODUCT_VALUE);
});

// --- Emparejamiento tolerante ---------------------------------------------

test("emparejar ignora tildes, mayúsculas y espacios de más", () => {
    // El bot guarda lo que escribió el modelo. Medido en producción: escribió
    // "seguro de vehiculo todo riesgo" con la ficha llamada
    // "Seguro de Vehículo Todo Riesgo".
    assert.equal(
        foldProductValue("Seguro de Vehículo Todo Riesgo"),
        foldProductValue("seguro de  vehiculo   todo riesgo"),
    );
});

test("resolver devuelve el valor CANÓNICO, no lo que guardó el bot", () => {
    // Es la razón de ser de la función: si devolviera lo del atributo, el filtro
    // de la cola no casaría nunca con la adscripción del asesor.
    const products = deriveAssignableProducts({ catalogItems: CATALOGO });
    assert.equal(resolveProductBucket("seguro de vehiculo todo riesgo", products), "Seguro de Vehículo Todo Riesgo");
});

test("un producto que ya no existe cae a Sin producto, no desaparece", () => {
    const products = deriveAssignableProducts({ catalogItems: CATALOGO });
    assert.equal(resolveProductBucket("Producto que el negocio borró", products), UNASSIGNED_PRODUCT_VALUE);
});

test("sin producto o vacío también cae a Sin producto", () => {
    const products = deriveAssignableProducts({ catalogItems: CATALOGO });
    for (const value of [null, undefined, "", "   "]) {
        assert.equal(resolveProductBucket(value, products), UNASSIGNED_PRODUCT_VALUE);
    }
});

// --- Deduplicación y grafía ------------------------------------------------

test("el mismo producto en las dos fuentes aparece una vez, con la grafía del catálogo", () => {
    // El negocio ve el nombre de la ficha al editar; que el valor guardado
    // coincida con ese es lo que hace reconocible la lista.
    const products = deriveAssignableProducts({
        catalogItems: [{ name: "Seguro de Vehículo Todo Riesgo", category: "Vehiculos" }],
        qualifyingCaptureValues: ["seguro de vehiculo todo riesgo"],
    });
    assert.equal(products.length, 1);
    assert.equal(products[0].value, "Seguro de Vehículo Todo Riesgo");
    assert.deepEqual(products[0].sources, ["catalog", "qualifying"]);
});

test("una ficha desactivada no es asignable", () => {
    const products = deriveAssignableProducts({
        catalogItems: [...CATALOGO, { name: "Retirado", category: "Vehiculos", isActive: false }],
    });
    assert.ok(!products.some((p) => p.value === "Retirado"));
});

test("una ficha sin isActive cuenta como activa", () => {
    // Las filas viejas del catálogo no traían el campo; desaparecerían de la
    // lista sin este criterio.
    const products = deriveAssignableProducts({ catalogItems: [{ name: "Antigua", category: null }] });
    assert.equal(products.length, 1);
});

test("valores vacíos o solo espacios no ensucian la lista", () => {
    const products = deriveAssignableProducts({
        catalogItems: [{ name: "  " }, { name: null }],
        qualifyingCaptureValues: ["", "   ", null, undefined],
    });
    assert.deepEqual(products, []);
});

// --- Agrupación ------------------------------------------------------------

test("agrupa por categoría y deja Sin categoría al final", () => {
    // Los que no tienen categoría vienen del árbol; quedan como bloque visible
    // para que el negocio note que le falta categorizarlos.
    const products = deriveAssignableProducts({
        catalogItems: CATALOGO,
        qualifyingCaptureValues: ["Algo solo del árbol"],
    });
    const groups = groupAssignableProductsByCategory(products);
    assert.deepEqual(groups.map((g) => g.label), ["Vehiculos", "Vida y salud", UNCATEGORIZED_LABEL]);
    assert.equal(groups.at(-1).category, null);
});

test("la etiqueta del bucket resuelve el sentinela", () => {
    // La UI nunca debe mostrar "__sin_producto__".
    assert.equal(productBucketLabel(UNASSIGNED_PRODUCT_VALUE), "Sin producto");
    assert.equal(productBucketLabel("SOAT"), "SOAT");
});

test("el orden es estable: dos derivaciones dan lo mismo", () => {
    // La lista alimenta selectores y comparaciones; un orden inestable haría
    // parpadear la UI y ensuciaría cualquier diff.
    const input = { catalogItems: CATALOGO, qualifyingCaptureValues: ["Zeta", "Alfa"] };
    assert.deepEqual(deriveAssignableProducts(input), deriveAssignableProducts(input));
});
