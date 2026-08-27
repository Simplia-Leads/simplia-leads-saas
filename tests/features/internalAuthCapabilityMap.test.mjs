/**
 * Verifica la lógica pura de _shared/internal-auth.ts (Fase D) — el motor
 * genérico que las 4 Edge Functions existentes (organization-integrations-api,
 * payments-onboarding-api, support-api, provider-status-api) usan para
 * enganchar las capacidades finas del RBAC interno a sus acciones admin_*
 * ya existentes, sin tocar el gate grueso platform_admin.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { requireAnyInternalCapability, requireCapabilityForAction } = jiti("../../supabase/functions/_shared/internal-auth.ts");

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

test("platform_owner (todas las capacidades) nunca es rechazado por ninguna capacidad", () => {
    assert.doesNotThrow(() => requireAnyInternalCapability(["platform_owner"], ["manage_finance"]));
    assert.doesNotThrow(() => requireAnyInternalCapability(["platform_owner"], ["manage_operations"]));
    assert.doesNotThrow(() => requireAnyInternalCapability(["platform_owner"], ["agent_support"]));
});

test("un rol sin ninguna de las capacidades pedidas es rechazado", () => {
    assert.throws(() => requireAnyInternalCapability(["marketing_operator"], ["manage_finance"]), /no tiene permiso/);
});

test("basta con UNA de las capacidades del OR para pasar", () => {
    assert.doesNotThrow(() => requireAnyInternalCapability(["finance_admin"], ["manage_finance", "manage_operations"]));
    assert.doesNotThrow(() => requireAnyInternalCapability(["technical_admin"], ["manage_finance", "manage_operations"]));
});

test("sin roles activos, cualquier capacidad requerida se rechaza", () => {
    assert.throws(() => requireAnyInternalCapability([], ["view_analytics"]), /no tiene permiso/);
});

test("una lista de capacidades vacía nunca rechaza (sin restricción adicional)", () => {
    assert.doesNotThrow(() => requireAnyInternalCapability([], []));
    assert.doesNotThrow(() => requireAnyInternalCapability(["marketing_operator"], []));
});

test("requireCapabilityForAction no restringe una acción ausente del mapa", () => {
    assert.doesNotThrow(() => requireCapabilityForAction(["marketing_operator"], "some_unmapped_action", { admin_delete_organization: ["manage_clients"] }));
});

test("requireCapabilityForAction aplica la restricción de una acción SÍ presente en el mapa", () => {
    const map = { admin_delete_organization: ["manage_clients"] };
    assert.throws(() => requireCapabilityForAction(["support_agent"], "admin_delete_organization", map), /no tiene permiso/);
    assert.doesNotThrow(() => requireCapabilityForAction(["operations_admin"], "admin_delete_organization", map));
    assert.doesNotThrow(() => requireCapabilityForAction(["platform_owner"], "admin_delete_organization", map));
});

test("finance_admin puede leer y escribir Finanzas; un agente de soporte no puede ninguna de las dos", () => {
    const FINANCE_READ = ["manage_finance", "manage_plans", "manage_discounts", "view_analytics"];
    const FINANCE_WRITE = ["manage_finance", "manage_plans", "manage_discounts"];
    assert.doesNotThrow(() => requireAnyInternalCapability(["finance_admin"], FINANCE_READ));
    assert.doesNotThrow(() => requireAnyInternalCapability(["finance_admin"], FINANCE_WRITE));
    assert.throws(() => requireAnyInternalCapability(["support_agent"], FINANCE_READ));
    assert.throws(() => requireAnyInternalCapability(["support_agent"], FINANCE_WRITE));
});

test("auditor puede leer Finanzas/Clientes (view_analytics) pero nunca escribir", () => {
    const FINANCE_READ = ["manage_finance", "manage_plans", "manage_discounts", "view_analytics"];
    const FINANCE_WRITE = ["manage_finance", "manage_plans", "manage_discounts"];
    assert.doesNotThrow(() => requireAnyInternalCapability(["auditor"], FINANCE_READ));
    assert.throws(() => requireAnyInternalCapability(["auditor"], FINANCE_WRITE));
});

test("support_lead y support_agent comparten las acciones operativas de tickets", () => {
    const TICKET_ACTION = ["manage_support", "agent_support"];
    assert.doesNotThrow(() => requireAnyInternalCapability(["support_lead"], TICKET_ACTION));
    assert.doesNotThrow(() => requireAnyInternalCapability(["support_agent"], TICKET_ACTION));
    assert.throws(() => requireAnyInternalCapability(["support_agent"], ["manage_support"]), /no tiene permiso/);
});
