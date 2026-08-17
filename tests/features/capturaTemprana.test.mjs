/**
 * El extractor de datos del lead que corre en cada mensaje.
 *
 * Lo que se juega aquí no es capturar mucho, es NO EQUIVOCARSE. Este dato acaba
 * en el contacto de Chatwoot, y de ahí sale en el dashboard, en Seguimiento, en
 * los correos y en la confirmación que lee el cliente. Un nombre inventado es
 * peor que ningún nombre: el tardío lo arregla `save data1` al confirmar, el
 * equivocado no lo arregla nadie.
 *
 * Por eso la mitad de estos casos comprueban que NO extrae.
 */
import test from "node:test";
import assert from "node:assert/strict";

const { compilarExtractor } = await import("../../scripts/n8n_add_captura_temprana.mjs");
const { extraerNombre, extraerCorreo, extraerCelular } = compilarExtractor();

// --- Nombre ------------------------------------------------------------------

test("captura el nombre con las formulas explicitas", () => {
    assert.equal(extraerNombre("Hola, me llamo Mariana Solis"), "Mariana Solis");
    assert.equal(extraerNombre("Mi nombre es Juan"), "Juan");
    assert.equal(extraerNombre("buenas, me llamo ana maria perez"), "ana maria perez");
});

test("NO confunde una procedencia con un nombre", () => {
    // El caso que motivo descartar "soy X": "soy de Quito" daria "de Quito".
    assert.equal(extraerNombre("soy de Quito"), null);
    assert.equal(extraerNombre("soy cliente desde hace anos"), null);
    assert.equal(extraerNombre("soy Mariana"), null, "'soy' se descarta a proposito, aunque aqui acertaria");
});

test("NO acepta como nombre algo que no lo parece", () => {
    assert.equal(extraerNombre("me llamo 123456"), null);
    assert.equal(extraerNombre("me llamo el dueno de la tienda de la esquina"), null, "demasiadas palabras");
    assert.equal(extraerNombre("me llamo de la forma que quieras"), null, "empieza por preposicion");
    assert.equal(extraerNombre("no me llamo"), null);
});

test("corta el nombre en la puntuacion, no se traga la frase", () => {
    assert.equal(extraerNombre("Me llamo Mariana Solis, quiero una cita"), "Mariana Solis");
    assert.equal(extraerNombre("mi nombre es Juan. Necesito informacion"), "Juan");
});

// --- Correo ------------------------------------------------------------------

test("captura el correo", () => {
    assert.equal(extraerCorreo("mi correo es ana.perez@ejemplo.com gracias"), "ana.perez@ejemplo.com");
    assert.equal(extraerCorreo("qa+run1@simplia.test"), "qa+run1@simplia.test");
});

test("no inventa correo donde no lo hay", () => {
    assert.equal(extraerCorreo("quiero una cita manana"), null);
    assert.equal(extraerCorreo("arroba no es un correo"), null);
});

// --- Celular -----------------------------------------------------------------

test("captura el celular cuando el texto lo presenta como tal", () => {
    assert.equal(extraerCelular("mi celular es 0991234567"), "0991234567");
    assert.equal(extraerCelular("Telefono: 099 123 4567"), "0991234567");
    assert.equal(extraerCelular("whatsapp 099-123-4567"), "0991234567");
});

test("un bloque largo de digitos suelto tambien vale", () => {
    assert.equal(extraerCelular("0991234567"), "0991234567");
});

test("NO confunde una fecha ni una hora con un telefono", () => {
    // Es el dato que mas se parece: el usuario escribe fechas continuamente.
    assert.equal(extraerCelular("quiero la cita el 2026-08-24"), null);
    assert.equal(extraerCelular("a las 10:00"), null);
    assert.equal(extraerCelular("el 24/08/2026 a las 9:30"), null);
});

test("NO confunde un importe con un telefono", () => {
    assert.equal(extraerCelular("mi presupuesto es 120000"), null, "6 digitos: demasiado corto para movil");
    assert.equal(extraerCelular("cuesta 45"), null);
});

/**
 * MEDIDO (2026-08-17, memoria/conversacion-larga turno 17): el bot volvio a
 * pedir el nombre. El caso empieza con "Buenas, habla Mariana Solis" y el
 * extractor solo aceptaba "me llamo" / "mi nombre es", asi que nunca lo
 * capturo, el atributo quedo vacio y a los 30 mensajes el nombre se salio de la
 * ventana de memoria.
 *
 * "habla X" es como se presenta media Latinoamerica por telefono. Los patrones
 * eran demasiado estrechos para el uso real.
 */
test("captura el nombre con 'habla X', que es como se presenta mucha gente", () => {
    assert.equal(extraerNombre("Buenas, habla Mariana Solis"), "Mariana Solis");
    assert.equal(extraerNombre("Hola, le habla Juan Perez"), "Juan Perez");
});

test("'habla' seguido de un idioma NO es un nombre", () => {
    // El riesgo obvio de aceptar "habla X".
    assert.equal(extraerNombre("habla espanol?"), null);
    assert.equal(extraerNombre("alguien habla ingles"), null);
    assert.equal(extraerNombre("se habla castellano aqui"), null);
});
