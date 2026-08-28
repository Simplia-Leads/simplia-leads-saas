import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { actionLabel, knownOrganizationActionCodes, ORGANIZATION_ACTION_LABELS } = jiti("../../src/domain/audit/organizationActionLabels.ts");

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

test("cada acción conocida tiene una etiqueta en español, sin guiones bajos", () => {
    knownOrganizationActionCodes().forEach((action) => {
        const label = actionLabel(action);
        assert.notEqual(label, action, `${action} devuelve el código crudo`);
        assert.ok(!label.includes("_"), `${action} muestra guiones bajos: ${label}`);
    });
});

test("una acción desconocida devuelve el código tal cual (nunca undefined ni vacío)", () => {
    assert.equal(actionLabel("accion_que_no_existe"), "accion_que_no_existe");
});

test("hay al menos las 16 acciones instrumentadas en la fase 1", () => {
    assert.ok(knownOrganizationActionCodes().length >= 16);
    assert.ok(Object.prototype.hasOwnProperty.call(ORGANIZATION_ACTION_LABELS, "save_chatwoot_credentials"));
    assert.ok(Object.prototype.hasOwnProperty.call(ORGANIZATION_ACTION_LABELS, "confirm_recurring_payphone_payment"));
});
