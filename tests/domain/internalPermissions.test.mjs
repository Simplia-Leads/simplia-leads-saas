import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    INTERNAL_ROLE_CODES,
    hasInternalCapability,
    internalRoleLabel,
    internalRoleDescription,
    ROLE_CAPABILITIES,
} = jiti("../../src/domain/auth/internalPermissions.ts");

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

test("hay exactamente los 11 roles del documento de especificación", () => {
    assert.equal(INTERNAL_ROLE_CODES.length, 11);
    assert.deepEqual([...INTERNAL_ROLE_CODES].sort(), [
        "auditor",
        "finance_admin",
        "marketing_admin",
        "marketing_operator",
        "operations_admin",
        "platform_owner",
        "sales_onboarding_admin",
        "security_admin",
        "support_agent",
        "support_lead",
        "technical_admin",
    ]);
});

test("cada rol interno tiene etiqueta y descripción en español, sin slug crudo", () => {
    INTERNAL_ROLE_CODES.forEach((role) => {
        const label = internalRoleLabel(role);
        assert.notEqual(label, role, `${role} muestra el slug crudo`);
        assert.ok(!label.includes("_"), `${role} muestra guiones bajos`);
        assert.ok(internalRoleDescription(role).length > 15, `${role} no tiene descripción útil`);
    });
    assert.equal(internalRoleLabel(null), "Sin rol");
    assert.equal(internalRoleDescription(null), "");
    assert.equal(internalRoleLabel("rol_inventado"), "rol_inventado");
});

test("platform_owner tiene todas las capacidades que existen", () => {
    const allCapabilities = new Set(Object.values(ROLE_CAPABILITIES).flat());
    for (const capability of allCapabilities) {
        assert.equal(hasInternalCapability(["platform_owner"], capability), true, `platform_owner debería tener ${capability}`);
    }
});

test("un agente de soporte solo puede atender tickets, nada financiero ni de seguridad", () => {
    assert.equal(hasInternalCapability(["support_agent"], "agent_support"), true);
    assert.equal(hasInternalCapability(["support_agent"], "manage_finance"), false);
    assert.equal(hasInternalCapability(["support_agent"], "manage_internal_staff"), false);
    assert.equal(hasInternalCapability(["support_agent"], "view_audit_log"), false);
});

test("security_admin gestiona personal y ve auditoría, pero no finanzas ni operación", () => {
    assert.equal(hasInternalCapability(["security_admin"], "manage_internal_staff"), true);
    assert.equal(hasInternalCapability(["security_admin"], "view_audit_log"), true);
    assert.equal(hasInternalCapability(["security_admin"], "manage_finance"), false);
    assert.equal(hasInternalCapability(["security_admin"], "manage_operations"), false);
});

test("un usuario con varios roles suma las capacidades de todos", () => {
    assert.equal(hasInternalCapability(["support_agent", "marketing_operator"], "agent_support"), true);
    assert.equal(hasInternalCapability(["support_agent", "marketing_operator"], "operate_marketing"), true);
    assert.equal(hasInternalCapability(["support_agent", "marketing_operator"], "manage_marketing"), false);
});

test("sin roles activos no hay ninguna capacidad", () => {
    assert.equal(hasInternalCapability([], "view_analytics"), false);
    assert.equal(hasInternalCapability(null, "view_analytics"), false);
    assert.equal(hasInternalCapability(undefined, "view_analytics"), false);
});

test("un código de rol desconocido no otorga ninguna capacidad", () => {
    assert.equal(hasInternalCapability(["rol_inventado"], "view_analytics"), false);
});
