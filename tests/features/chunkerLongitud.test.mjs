/**
 * El tope de longitud que corre DENTRO de RESPONSE_CHUNKER_FINAL, en los dos
 * workflows (D3 del plan).
 *
 * Se prueba aquí porque las dos invariantes que lo rodean no son negociables y
 * no las vigila nadie más: nunca se pierde texto, y nunca se superan las 5
 * partes. El tope, en cambio, SÍ es negociable — es un objetivo, porque la
 * salida sólo tiene part_1..part_5 y truncar está prohibido.
 */
import test from "node:test";
import assert from "node:assert/strict";

const { compilarReparto } = await import("../../scripts/n8n_fix_chunker.mjs");
const { cortarEnFrontera, repartirHastaElTope, LONGITUD_OBJETIVO } = compilarReparto();

const parrafo = (n) => Array.from({ length: n }, (_, i) => `Frase numero ${i + 1} del bloque.`).join(" ");

test("un texto por debajo del tope no se toca", () => {
    const corto = "Hola, ¿en qué puedo ayudarte?";
    assert.deepEqual(cortarEnFrontera(corto, LONGITUD_OBJETIVO), [corto, ""]);
});

test("cortar no pierde ni una palabra", () => {
    const largo = parrafo(40);
    const [cabeza, resto] = cortarEnFrontera(largo, LONGITUD_OBJETIVO);
    assert.ok(resto, "debería haber partido");
    // Reconstruido = original, salvo el espacio de la costura.
    assert.equal(`${cabeza} ${resto}`.replace(/\s+/g, " "), largo.replace(/\s+/g, " "));
});

test("corta en fin de frase, no a mitad de palabra", () => {
    const [cabeza] = cortarEnFrontera(parrafo(40), LONGITUD_OBJETIVO);
    assert.match(cabeza, /[.!?]$/);
});

test("prefiere la frontera de línea a la de frase", () => {
    // Una lista de viñetas no tiene puntos: debe partir por salto de línea y
    // dejar las viñetas enteras, nunca cortada una por la mitad.
    const viñetas = Array.from({ length: 14 }, (_, i) => `• Opcion numero ${i + 1} del catalogo`).join("\n");
    const [cabeza, resto] = cortarEnFrontera(viñetas, LONGITUD_OBJETIVO);
    assert.ok(resto, "debería haber partido");
    assert.ok(!cabeza.endsWith("Opcion"), "cortó a mitad de viñeta");
    for (const linea of `${cabeza}\n${resto}`.split("\n")) {
        assert.match(linea.trim(), /^• Opcion numero \d+ del catalogo$/);
    }
});

test("el reparto respeta el techo de 5 partes", () => {
    // Un bloque gigante: aunque siga pasándose del tope, jamás puede generar
    // un part_6, porque ese campo no existe en la salida.
    const gigante = parrafo(400);
    const partes = repartirHastaElTope([gigante], 5, LONGITUD_OBJETIVO);
    assert.ok(partes.length <= 5, `salieron ${partes.length} partes`);
});

test("no trunca: el texto repartido sigue completo", () => {
    const gigante = parrafo(120);
    const partes = repartirHastaElTope([gigante], 5, LONGITUD_OBJETIVO);
    const reconstruido = partes.join(" ").replace(/\s+/g, " ");
    assert.equal(reconstruido, gigante.replace(/\s+/g, " "));
});

test("con hueco de sobra, ninguna parte pasa del tope", () => {
    const partes = repartirHastaElTope([parrafo(30)], 5, LONGITUD_OBJETIVO);
    for (const parte of partes) assert.ok(parte.length <= LONGITUD_OBJETIVO, `parte de ${parte.length}`);
});

test("sin hueco libre no parte nada, aunque se pase del tope", () => {
    // Cinco partes ya ocupadas: la única alternativa sería truncar, y no se hace.
    const cinco = [parrafo(30), "a", "b", "c", "d"];
    const partes = repartirHastaElTope(cinco, 5, LONGITUD_OBJETIVO);
    assert.equal(partes.length, 5);
    assert.equal(partes[0], cinco[0]);
});

test("un texto sin ninguna frontera útil se deja largo en vez de romperse", () => {
    const sinEspacios = "x".repeat(900);
    assert.deepEqual(cortarEnFrontera(sinEspacios, LONGITUD_OBJETIVO), [sinEspacios, ""]);
    const partes = repartirHastaElTope([sinEspacios], 5, LONGITUD_OBJETIVO);
    assert.deepEqual(partes, [sinEspacios]);
});

test("el bloque de 659 caracteres que motivó esto cabe holgadamente", () => {
    // El caso medido en producción: 659 chars en 7 líneas salían como UN mensaje.
    const medido = Array.from({ length: 7 }, (_, i) => `Linea ${i + 1}: ${"texto ".repeat(15)}`).join("\n");
    assert.ok(medido.length > 600, `el caso de prueba debe parecerse al real (${medido.length})`);
    const partes = repartirHastaElTope([medido], 5, LONGITUD_OBJETIVO);
    assert.ok(partes.length > 1, "debería haberse repartido");
    for (const parte of partes) assert.ok(parte.length <= LONGITUD_OBJETIVO, `parte de ${parte.length}`);
});

// --- No cortar en medio de una información ----------------------------------
//
// Pedido explicito: "que no corte cosas importantes; si justo esta dando una
// info, que no la corte ahi". El tope por si solo no basta — corta en la mejor
// frontera disponible, y una frontera puede caer justo entre el nombre de un
// dato y su valor. Estos casos fijan que no.

test("no deja un encabezado colgado al final de un mensaje", () => {
    // Caso REPRODUCIDO: con el tope en 350, un párrafo de 300 seguido de
    // "Estas son nuestras sedes disponibles:" hace que la mejor frontera de
    // línea caiga JUSTO detrás del encabezado. El cliente recibía un mensaje
    // que terminaba anunciando algo que no llegaba hasta el mensaje siguiente.
    const intro = "a".repeat(300);
    const texto = `${intro}\nEstas son nuestras sedes disponibles:\n`
        + Array.from({ length: 6 }, (_, i) => `Sede ${i + 1}: avenida principal numero ${i + 1}, ciudad muy larga`).join("\n");
    const [cabeza] = cortarEnFrontera(texto, LONGITUD_OBJETIVO);
    assert.ok(
        !/:\s*$/.test(cabeza),
        `la cabeza acaba en un encabezado colgado: ${JSON.stringify(cabeza.slice(-50))}`,
    );
});

test("no separa el nombre de un dato de su valor", () => {
    const texto = "Le confirmo los datos de su cita.\n"
        + "Fecha: 2026-08-24\nHora: 08:30\nSede: Sede Quito - La Vozandes\n"
        + "Precio del tratamiento: 450 dolares\n"
        + "Recuerde llegar unos minutos antes para completar el registro sin prisas.";
    const [cabeza, resto] = cortarEnFrontera(texto, 120);
    if (resto) {
        // Ninguna de las dos mitades puede terminar o empezar partiendo un
        // "campo: valor" por la mitad.
        assert.ok(!/:\s*$/.test(cabeza), `corto tras los dos puntos: ${JSON.stringify(cabeza.slice(-40))}`);
    }
});

test("sigue partiendo cuando de verdad hace falta", () => {
    // La proteccion no puede convertirse en "no cortar nunca".
    const largo = Array.from({ length: 30 }, (_, i) => `Frase numero ${i + 1} con contenido suficiente.`).join(" ");
    const [, resto] = cortarEnFrontera(largo, LONGITUD_OBJETIVO);
    assert.ok(resto, "un texto largo sin encabezados debe seguir partiendose");
});
