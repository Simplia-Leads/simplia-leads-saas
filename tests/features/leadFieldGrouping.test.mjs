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

test("«dos mensajes»: una versión sin la opción pide todo junto y valores extraños se ignoran", () => {
    assert.deepEqual(grouping.leadMessageSettings(undefined), { split: false, secondLead: grouping.DEFAULT_SECOND_MESSAGE_LEAD, groups: {} });
    assert.deepEqual(grouping.leadMessageSettings({ enabled: true, maxQuestionsPerConversation: 4 }).split, false);
    const settings = grouping.leadMessageSettings({ splitLeadRequest: true, secondMessageLead: "  ", leadMessageGroups: { phone: 1, placa: 2, edad: 3, x: "2" } });
    assert.deepEqual(settings, { split: true, secondLead: grouping.DEFAULT_SECOND_MESSAGE_LEAD, groups: { phone: 1, placa: 2 } });
});

test("«dos mensajes»: por defecto un dato de ruta va en el segundo, y el negocio puede moverlo", () => {
    const settings = grouping.leadMessageSettings({ splitLeadRequest: true, leadMessageGroups: { national_id: 2, placa: 1 } });
    assert.equal(grouping.leadMessageGroupOf(settings, "full_name", false), 1);
    assert.equal(grouping.leadMessageGroupOf(settings, "edades", true), 2);
    assert.equal(grouping.leadMessageGroupOf(settings, "national_id", false), 2);
    assert.equal(grouping.leadMessageGroupOf(settings, "placa", true), 1);
});

test("«dos mensajes»: se muestra el primer grupo con pendientes; sin pendientes del 1, el 2", () => {
    const fields = [{ key: "full_name", g: 1 }, { key: "placa", g: 2 }, { key: "phone", g: 1 }];
    const groupOf = (field) => field.g;
    assert.deepEqual(grouping.currentLeadMessage(fields, groupOf), { group: 1, fields: [fields[0], fields[2]] });
    assert.deepEqual(grouping.currentLeadMessage([fields[1]], groupOf), { group: 2, fields: [fields[1]] });
    assert.deepEqual(grouping.currentLeadMessage([], groupOf), { group: 2, fields: [] });
});

test("«dos mensajes»: el encabezado pone el producto, y sin producto vuelve al de siempre", () => {
    assert.equal(grouping.secondMessageLeadText(grouping.DEFAULT_SECOND_MESSAGE_LEAD, "Seguro Vehicular"), "Para cotizar su Seguro Vehicular, compártame:");
    assert.equal(grouping.secondMessageLeadText(grouping.DEFAULT_SECOND_MESSAGE_LEAD, "  "), null);
    assert.equal(grouping.secondMessageLeadText("Ahora, los datos de su póliza:", null), "Ahora, los datos de su póliza:");
});

test("each grouped value gets its own idempotency key", () => {
    assert.equal(grouping.leadFieldTurnMessageId("msg-9", "email"), "msg-9#email");
    assert.notEqual(grouping.leadFieldTurnMessageId("msg-9", "email"), grouping.leadFieldTurnMessageId("msg-9", "city"));
});
