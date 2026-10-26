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

test("each grouped value gets its own idempotency key", () => {
    assert.equal(grouping.leadFieldTurnMessageId("msg-9", "email"), "msg-9#email");
    assert.notEqual(grouping.leadFieldTurnMessageId("msg-9", "email"), grouping.leadFieldTurnMessageId("msg-9", "city"));
});
