// «Sinónimos» de una respuesta: la frase de ejemplo que ve el negocio en el editor. src/domain/bre/qualifyingAliases.ts
import assert from "node:assert/strict";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { aliasCountLabel, aliasExampleSentence, cleanAliases } = jiti("../../src/domain/bre/qualifyingAliases.ts");

test("la frase dice con las palabras del negocio qué entiende el asistente", () => {
    assert.equal(aliasExampleSentence("Seguro Vehicular", ["carro"]),
        "Si el cliente escribe «carro», el asistente lo entiende como «Seguro Vehicular».");
    assert.equal(aliasExampleSentence("Seguro Vehicular", ["carro", " auto "]),
        "Si el cliente escribe «carro» o «auto», el asistente lo entiende como «Seguro Vehicular».");
    assert.equal(aliasExampleSentence("Seguro Vehicular", ["carro", "auto", "vehículo", "moto", "camioneta"]),
        "Si el cliente escribe «carro», «auto» o «vehículo» (y 2 más), el asistente lo entiende como «Seguro Vehicular».");
});

test("sin sinónimos o sin nombre no hay frase; los vacíos y repetidos no cuentan", () => {
    assert.equal(aliasExampleSentence("Seguro Vehicular", []), null);
    assert.equal(aliasExampleSentence("Seguro Vehicular", ["", "  "]), null);
    assert.equal(aliasExampleSentence("  ", ["carro"]), null);
    assert.deepEqual(cleanAliases(["carro", "carro", " auto", ""]), ["carro", "auto"]);
    assert.equal(aliasCountLabel(["carro", "auto", ""]), "2/12");
});
