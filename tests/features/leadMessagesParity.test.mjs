// «Pedir los datos en dos mensajes»: lo que muestra Ajustes (src/domain/bre/leadMessages.ts) debe ser
// lo que hace el runtime (supabase/functions/_shared/lead-field-grouping.ts). Si el grupo por defecto
// difiere, el negocio vería un dato en un mensaje y el asistente lo pediría en el otro.
import assert from "node:assert/strict";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontend = jiti("../../src/domain/bre/leadMessages.ts");
const runtime = jiti("../../supabase/functions/_shared/lead-field-grouping.ts");
const { hasLeadFieldCondition } = jiti("../../supabase/functions/_shared/lead-field-conditions.ts");

const fields = [
    { fieldKey: "full_name", customKey: null, conditionExitRefs: [] },
    { fieldKey: "custom", customKey: "placa", conditionExitRefs: [{ questionKey: "seguro", exit: "option", optionKey: "vehicular" }] },
    { fieldKey: "age", customKey: null, conditionCaptureVariable: "producto_interes", conditionValues: ["Seguro de Vida"] },
    { fieldKey: "phone", customKey: null },
];

test("mismo texto por defecto y mismo tope", () => {
    assert.equal(frontend.DEFAULT_SECOND_MESSAGE_LEAD, runtime.DEFAULT_SECOND_MESSAGE_LEAD);
    assert.equal(frontend.SECOND_MESSAGE_LEAD_MAX, runtime.SECOND_MESSAGE_LEAD_MAX);
});

test("el grupo que muestra Ajustes es el que aplica el runtime, con y sin elección del negocio", () => {
    const chosen = { full_name: 1, placa: 1, age: 2, phone: 2 };
    const overrides = frontend.leadMessageGroupOverrides(fields, chosen);
    assert.deepEqual(overrides, { placa: 1, phone: 2 }, "solo se guarda lo que se movió");
    const settings = runtime.leadMessageSettings({ splitLeadRequest: true, leadMessageGroups: overrides });
    for (const field of fields) {
        const key = frontend.leadMessageFieldKey(field);
        assert.equal(runtime.leadMessageGroupOf(settings, key, hasLeadFieldCondition(field)), chosen[key], key);
        const empty = runtime.leadMessageSettings({ splitLeadRequest: true });
        assert.equal(runtime.leadMessageGroupOf(empty, key, hasLeadFieldCondition(field)), frontend.defaultLeadMessageGroup(field), key);
    }
});
