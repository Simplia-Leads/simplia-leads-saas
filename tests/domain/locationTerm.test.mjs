/**
 * Singular del término de ubicación.
 *
 * Por qué existe: `bre.operational_objectives.location_term` guarda el PLURAL
 * ("sedes"), pero varias plantillas necesitan el singular. Al interpolar el
 * plural en esas frases, el cliente leía literalmente:
 *
 *   "Le esperamos el 2026-08-17 a las 10:00 en la sedes Sede Quito - La Vozandes."
 *   "Ahora puedo ayudarle a elegir la sedes y revisar una fecha..."
 *
 * Salió en la confirmación de una cita real durante las pruebas del 2026-08-14,
 * es decir, en el mensaje más visible de todo el flujo.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { locationTermSingular } = jiti("../../supabase/functions/_shared/location-term.ts");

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

test("plural de vocal + s", () => {
    // El caso real: `save_operational_objective` guarda "sedes" por defecto.
    assert.equal(locationTermSingular("sedes"), "sede");
    assert.equal(locationTermSingular("agencias"), "agencia");
    assert.equal(locationTermSingular("oficinas"), "oficina");
    assert.equal(locationTermSingular("clinicas"), "clínica");
});

test("plural de consonante + es", () => {
    // No se pueden deducir con una regla: "sucursales" es sucursal+es pero
    // "sedes" es sede+s, y ambas dejan consonante al quitar "es". Van por tabla.
    assert.equal(locationTermSingular("sucursales"), "sucursal");
    assert.equal(locationTermSingular("locales"), "local");
    assert.equal(locationTermSingular("puntos de atención"), "punto de atención");
});

test("un término ya singular no se toca", () => {
    assert.equal(locationTermSingular("sede"), "sede");
    assert.equal(locationTermSingular("consultorio"), "consultorio");
});

test("entradas vacías o raras no revientan", () => {
    assert.equal(locationTermSingular(""), "");
    assert.equal(locationTermSingular("   "), "");
    assert.equal(locationTermSingular(null), "");
    assert.equal(locationTermSingular(undefined), "");
    // Un término libre que no está en la tabla y no acaba en vocal se deja
    // como está: es preferible a inventar un singular incorrecto.
    assert.equal(locationTermSingular("s"), "s");
    assert.equal(locationTermSingular("kioscos"), "kiosco");
});

test("respeta mayúsculas y acentos", () => {
    assert.equal(locationTermSingular("Sedes"), "Sede");
    assert.equal(locationTermSingular("  sedes  "), "sede");
});
