/**
 * Datos del lead en un solo mensaje (2026-10-26): pregunta agrupada sin
 * «opcional», correo/teléfono sin modelo y lectura estricta de la extracción.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const grouping = jiti("../../supabase/functions/_shared/lead-field-grouping.ts");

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

test("grouped question lists every field and never says optional", () => {
    const question = grouping.groupedLeadFieldsQuestion(["Nombre y apellido", "Correo electrónico", "Placa o RAMV del vehículo"]);
    assert.equal(question, "Para continuar, compártame por favor:\n• Nombre y apellido\n• Correo electrónico\n• Placa o RAMV del vehículo");
    assert.equal(/opcional/i.test(question), false);
});

test("customer-facing labels are friendly for standard fields", () => {
    assert.equal(grouping.groupedLeadFieldLabel("full_name", "nombre completo"), "Nombre y apellido");
    assert.equal(grouping.groupedLeadFieldLabel("custom", "placa o RAMV"), "Placa o RAMV");
});

test("email and phone are read without the model, phone outside the email", () => {
    const fields = [{ key: "email" }, { key: "phone" }, { key: "city" }];
    const values = grouping.extractDeterministicLeadValues(fields, "Soy Ana Pérez, ana.perez@gmail.com. Mi número 0991234567, Quito");
    assert.equal(values.email, "ana.perez@gmail.com");
    assert.equal(values.phone, "0991234567");
    assert.equal(values.city, undefined, "la ciudad la resuelve el modelo");
    assert.deepEqual(grouping.extractDeterministicLeadValues([{ key: "city" }], "ana@x.com 0991234567"), {});
});

test("model extraction accepts only requested keys and non-empty text", () => {
    const raw = '```json\n{"full_name":"Ana Pérez","city":"Quito","age":34,"email":null,"extra":"x"}\n```';
    assert.deepEqual(grouping.parseLeadExtraction(raw, ["full_name", "city", "age", "email"]), {
        full_name: "Ana Pérez", city: "Quito", age: "34",
    });
    assert.deepEqual(grouping.parseLeadExtraction("no es json", ["city"]), {});
    assert.deepEqual(grouping.parseLeadExtraction("[1,2]", ["city"]), {});
});

// «Pedir los datos en varios mensajes» (2026-11-19): el reparto lo decide el código, con tope de 5.
const field = (key, route = false) => ({ key, route });
const PRODESEG_GENERAL = ["full_name", "phone", "email", "national_id", "city"].map((key) => field(key));
const chunkKeys = (list, split = true) => grouping.leadMessageChunks(list, split, (item) => item.route).map((chunk) => chunk.map((item) => item.key));

test("«varios mensajes»: apagada o con 5 o menos, un solo mensaje en el orden de siempre", () => {
    assert.equal(grouping.LEAD_MESSAGE_MAX_FIELDS, 5);
    assert.equal(grouping.splitsLeadRequest(undefined), false);
    assert.equal(grouping.splitsLeadRequest({ splitLeadRequest: true, leadMessageGroups: { phone: 2 }, secondMessageLead: "x" }), true);
    const eight = [...PRODESEG_GENERAL, field("placa", true), field("cedula_propietario", true), field("valor", true)];
    assert.deepEqual(chunkKeys(eight, false), [eight.map((item) => item.key)]);
    assert.deepEqual(chunkKeys([field("placa", true), ...PRODESEG_GENERAL.slice(0, 3)]), [["placa", "full_name", "phone", "email"]]);
    assert.deepEqual(chunkKeys([]), []);
});

test("«varios mensajes»: las rutas de PRODESEG quedan como en la prueba en vivo", () => {
    const vehicular = [...PRODESEG_GENERAL, field("placa", true), field("cedula_propietario", true), field("valor", true)];
    assert.deepEqual(chunkKeys(vehicular), [["full_name", "phone", "email", "national_id", "city"], ["placa", "cedula_propietario", "valor"]]);
    const medico = [...PRODESEG_GENERAL, field("fecha_nacimiento", true)];
    assert.deepEqual(chunkKeys(medico), [["full_name", "phone", "email", "national_id", "city"], ["fecha_nacimiento"]]);
    assert.deepEqual(chunkKeys(PRODESEG_GENERAL), [["full_name", "phone", "email", "national_id", "city"]]);
});

test("«varios mensajes»: muchos datos se reparten en tandas parejas, primero los generales", () => {
    const eleven = Array.from({ length: 11 }, (_, index) => field(`g${index}`));
    assert.deepEqual(chunkKeys(eleven).map((chunk) => chunk.length), [4, 4, 3]);
    const mixed = [field("r1", true), field("g1"), field("g2"), field("r2", true), field("g3"), field("g4")];
    assert.deepEqual(chunkKeys(mixed), [["g1", "g2", "g3", "g4"], ["r1", "r2"]], "los generales van primero aunque la ruta esté antes en la lista");
    for (const chunk of chunkKeys(Array.from({ length: 17 }, (_, index) => field(`g${index}`)))) assert.ok(chunk.length <= 5);
});

test("«varios mensajes»: encabezados automáticos, sin «cotizar», y con el producto solo si es uno", () => {
    const heading = (input) => grouping.leadChunkHeading({ afterCapture: false, overlapsPrevious: false, routeOnly: false, product: null, ...input });
    assert.equal(heading({}), undefined, "la primera tanda usa el encabezado de siempre");
    assert.equal(heading({ afterCapture: true, overlapsPrevious: true }), grouping.AFTER_CAPTURE_LEAD);
    assert.equal(heading({ afterCapture: true, routeOnly: true, product: "Seguro Vehicular" }), "Gracias. Ahora, para su Seguro Vehicular, compártame:");
    assert.equal(heading({ afterCapture: true }), "Gracias. Ahora, compártame por favor:");
    assert.equal(heading({ afterCapture: true, routeOnly: true, product: "Seguro Médico, Seguro de Vida" }), "Gracias. Ahora, compártame por favor:");
    assert.equal(heading({ routeOnly: true, product: "Seguro Vehicular" }), "Para su Seguro Vehicular, compártame:");
    for (const text of [heading({ afterCapture: true, routeOnly: true, product: "X" }), heading({ routeOnly: true, product: "X" })]) {
        assert.ok(!/cotizar/i.test(text));
    }
});

test("each grouped value gets its own idempotency key", () => {
    assert.equal(grouping.leadFieldTurnMessageId("msg-9", "email"), "msg-9#email");
    assert.notEqual(grouping.leadFieldTurnMessageId("msg-9", "email"), grouping.leadFieldTurnMessageId("msg-9", "city"));
});
