/**
 * El normalizador de producto que corre DENTRO del nodo
 * EXTRACT_CONFIRMATION_TEMPLATE de reuniones.
 *
 * Existe porque el fallo que corrige no lo veía ningún gate: el código vive en
 * n8n, `verify:n8n` solo comprueba que esté aplicado, y el síntoma era una
 * columna con prosa en vez de un valor — nada que reviente. Reuniones aliasaba
 * `product: descripcion`, así que en Ciudaris se guardó "Reunión virtual para
 * conocer detalles sobre el proyecto Proyecto Vista Alameda - Surco" en la
 * columna que existe para filtrar por producto.
 *
 * Se prueba la lógica, no el despliegue: el script exporta los helpers y aquí
 * se compilan con los valores canónicos reales de un negocio de reuniones.
 */
import test from "node:test";
import assert from "node:assert/strict";

const { compilarCanonicalizador } = await import("../../scripts/n8n_fix_reuniones_producto_canonico.mjs");

// Los tres valores que bre.qualifying_options tiene configurados de verdad para
// el negocio de reuniones de prueba (Test 5).
const VALORES = [
    "Proyecto Vista Alameda - Surco",
    "Proyecto Torre Central - Jesus Maria",
    "Oficinas boutique - San Isidro",
];

const canonicalizar = compilarCanonicalizador(VALORES);
const sinArbol = compilarCanonicalizador([]);

test("copia literal: se devuelve el valor canónico tal cual", () => {
    assert.equal(canonicalizar("Proyecto Vista Alameda - Surco", ""), "Proyecto Vista Alameda - Surco");
});

test("la comparación ignora mayúsculas, tildes y puntuación", () => {
    assert.equal(canonicalizar("proyecto vista alameda surco", ""), "Proyecto Vista Alameda - Surco");
    assert.equal(canonicalizar("Proyecto Torre Central - Jesús María", ""), "Proyecto Torre Central - Jesus Maria");
});

test("el canónico se rescata de dentro de la prosa del modelo", () => {
    // Este es literalmente el valor que se guardó en producción.
    const prosa = "Reunión virtual para conocer detalles sobre el proyecto Proyecto Vista Alameda - Surco";
    assert.equal(canonicalizar(prosa, ""), "Proyecto Vista Alameda - Surco");
});

test("si falta la etiqueta, se acepta el único canónico presente en la confirmación", () => {
    const texto = "Su reunión ha sido registrada correctamente. Hablaremos de Oficinas boutique - San Isidro.";
    assert.equal(canonicalizar(null, texto), "Oficinas boutique - San Isidro");
});

test("con dos canónicos en el texto devuelve null en vez de adivinar", () => {
    // Guardar el equivocado es peor que no guardar: la columna se usa para
    // filtrar y un valor plausible pero falso no se detecta nunca.
    const texto = "Le interesan Proyecto Vista Alameda - Surco y Oficinas boutique - San Isidro";
    assert.equal(canonicalizar(null, texto), null);
});

test("sin etiqueta y sin ningún canónico devuelve null, nunca la descripción", () => {
    assert.equal(canonicalizar(null, "Su reunión ha sido registrada correctamente."), null);
    assert.equal(canonicalizar("   ", ""), null);
});

test("un negocio sin árbol de opciones conserva su texto libre", () => {
    // Sin lista canónica no hay contra qué normalizar: se respeta lo que diga
    // la etiqueta. Lo que no puede volver a pasar es que llegue `descripcion`.
    assert.equal(sinArbol("Consultoria a medida", ""), "Consultoria a medida");
    assert.equal(sinArbol(null, "texto sin etiqueta"), null);
});
