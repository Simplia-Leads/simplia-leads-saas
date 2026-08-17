/**
 * Una viñeta sola no puede salir separada de la frase que la introduce (D10).
 *
 * MEDIDO (2026-08-16, Muebles Valencia): el cliente recibió "• Nombre y
 * Apellido" como mensaje propio, despegado de "necesitamos estos datos
 * iniciales:". Ese mensaje, solo, no significa nada.
 *
 * Se escapó al arreglo de §25 porque aquel unificó el criterio para que una
 * TANDA de viñetas viaje junta, y aquí la tanda es UNA sola viñeta: no había
 * nada que agrupar. Agrupar no bastaba; hacía falta decidir si el bloque se
 * sostiene solo.
 */
import test from "node:test";
import assert from "node:assert/strict";

const { compilarPegado } = await import("../../scripts/n8n_fix_vinieta_huerfana.mjs");
const { pegarVinietasHuerfanas, esSoloVinietas } = compilarPegado();

test("el caso real: la viñeta se pega a su frase introductoria", () => {
    const partes = [
        "Bienvenido a Muebles Valencia. Para coordinar una reunión útil, necesitamos estos datos iniciales:",
        "• Nombre y Apellido",
    ];
    const salida = pegarVinietasHuerfanas(partes);
    assert.equal(salida.length, 1, "deberían viajar juntas");
    assert.match(salida[0], /datos iniciales:\n• Nombre y Apellido/);
});

test("no se pierde texto al pegar", () => {
    const partes = ["Intro:", "• Uno", "Cierre"];
    const salida = pegarVinietasHuerfanas(partes);
    assert.equal(salida.join("\n").replace(/\s+/g, " "), partes.join("\n").replace(/\s+/g, " "));
});

test("una tanda larga de viñetas sigue siendo su propio mensaje", () => {
    // Ahí separar SÍ ayuda a leer: es el comportamiento que §25 buscaba.
    const larga = Array.from({ length: 9 }, (_, i) => `• Opcion numero ${i + 1} del catalogo`).join("\n");
    const salida = pegarVinietasHuerfanas(["Estas son las opciones:", larga]);
    assert.equal(salida.length, 2, "una lista larga no debe pegarse");
});

test("sin bloque anterior no hay nada a lo que pegar", () => {
    assert.deepEqual(pegarVinietasHuerfanas(["• Solo esto"]), ["• Solo esto"]);
});

test("un párrafo normal corto no se pega", () => {
    // Solo se pegan bloques que son ENTERAMENTE viñetas; si no, cualquier
    // frase corta se fusionaría y el troceo dejaría de servir.
    const salida = pegarVinietasHuerfanas(["Hola.", "¿En qué puedo ayudarle?"]);
    assert.equal(salida.length, 2);
});

test("esSoloVinietas distingue lista de prosa", () => {
    assert.equal(esSoloVinietas("• Uno\n• Dos"), true);
    assert.equal(esSoloVinietas("1. Uno\n2. Dos"), true);
    assert.equal(esSoloVinietas("Texto normal"), false);
    assert.equal(esSoloVinietas("• Uno\nTexto suelto"), false);
    assert.equal(esSoloVinietas(""), false);
});
