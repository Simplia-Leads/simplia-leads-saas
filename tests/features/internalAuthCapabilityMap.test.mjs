/**
 * Verifica la lógica pura de _shared/internal-auth.ts (Fase D) — el motor
 * genérico que las 4 Edge Functions existentes (organization-integrations-api,
 * payments-onboarding-api, support-api, provider-status-api) usan para
 * enganchar las capacidades finas del RBAC interno a sus acciones admin_*
 * ya existentes, sin tocar el gate grueso platform_admin.
 *
 * Desde la extensión de break-glass (Fase F), `requireAnyInternalCapability`/
 * `requireCapabilityForAction` reciben CAPACIDADES EFECTIVAS ya resueltas
 * (roles + break-glass activo), no roles crudos — `resolveEffectiveCapabilities`
 * hace esa traducción contra la base; aquí se prueba con la traducción vía
 * `ROLE_CAPABILITIES` (la misma matriz), para no depender de Supabase.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { requireAnyInternalCapability, requireCapabilityForAction } = jiti("../../supabase/functions/_shared/internal-auth.ts");
const { ROLE_CAPABILITIES } = jiti("../../supabase/functions/_shared/internal-permissions.ts");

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

/** Capacidades efectivas de alguien con SOLO este rol activo (sin break-glass). */
const capsOf = (roleCode) => ROLE_CAPABILITIES[roleCode];

test("platform_owner (todas las capacidades) nunca es rechazado por ninguna capacidad", () => {
    assert.doesNotThrow(() => requireAnyInternalCapability(capsOf("platform_owner"), ["manage_finance"]));
    assert.doesNotThrow(() => requireAnyInternalCapability(capsOf("platform_owner"), ["manage_operations"]));
    assert.doesNotThrow(() => requireAnyInternalCapability(capsOf("platform_owner"), ["agent_support"]));
});

test("un rol sin ninguna de las capacidades pedidas es rechazado", () => {
    assert.throws(() => requireAnyInternalCapability(capsOf("marketing_operator"), ["manage_finance"]), /no tiene permiso/);
});

test("basta con UNA de las capacidades del OR para pasar", () => {
    assert.doesNotThrow(() => requireAnyInternalCapability(capsOf("finance_admin"), ["manage_finance", "manage_operations"]));
    assert.doesNotThrow(() => requireAnyInternalCapability(capsOf("technical_admin"), ["manage_finance", "manage_operations"]));
});

test("sin capacidades efectivas, cualquier capacidad requerida se rechaza", () => {
    assert.throws(() => requireAnyInternalCapability([], ["view_analytics"]), /no tiene permiso/);
});

test("una lista de capacidades vacía nunca rechaza (sin restricción adicional)", () => {
    assert.doesNotThrow(() => requireAnyInternalCapability([], []));
    assert.doesNotThrow(() => requireAnyInternalCapability(capsOf("marketing_operator"), []));
});

test("requireCapabilityForAction no restringe una acción ausente del mapa", () => {
    assert.doesNotThrow(() => requireCapabilityForAction(capsOf("marketing_operator"), "some_unmapped_action", { admin_delete_organization: ["manage_clients"] }));
});

test("requireCapabilityForAction aplica la restricción de una acción SÍ presente en el mapa", () => {
    const map = { admin_delete_organization: ["manage_clients"] };
    assert.throws(() => requireCapabilityForAction(capsOf("support_agent"), "admin_delete_organization", map), /no tiene permiso/);
    assert.doesNotThrow(() => requireCapabilityForAction(capsOf("operations_admin"), "admin_delete_organization", map));
    assert.doesNotThrow(() => requireCapabilityForAction(capsOf("platform_owner"), "admin_delete_organization", map));
});

test("finance_admin puede leer y escribir Finanzas; un agente de soporte no puede ninguna de las dos", () => {
    const FINANCE_READ = ["manage_finance", "manage_plans", "manage_discounts", "view_analytics"];
    const FINANCE_WRITE = ["manage_finance", "manage_plans", "manage_discounts"];
    assert.doesNotThrow(() => requireAnyInternalCapability(capsOf("finance_admin"), FINANCE_READ));
    assert.doesNotThrow(() => requireAnyInternalCapability(capsOf("finance_admin"), FINANCE_WRITE));
    assert.throws(() => requireAnyInternalCapability(capsOf("support_agent"), FINANCE_READ));
    assert.throws(() => requireAnyInternalCapability(capsOf("support_agent"), FINANCE_WRITE));
});

test("auditor puede leer Finanzas/Clientes (view_analytics) pero nunca escribir", () => {
    const FINANCE_READ = ["manage_finance", "manage_plans", "manage_discounts", "view_analytics"];
    const FINANCE_WRITE = ["manage_finance", "manage_plans", "manage_discounts"];
    assert.doesNotThrow(() => requireAnyInternalCapability(capsOf("auditor"), FINANCE_READ));
    assert.throws(() => requireAnyInternalCapability(capsOf("auditor"), FINANCE_WRITE));
});

test("support_lead y support_agent comparten las acciones operativas de tickets", () => {
    const TICKET_ACTION = ["manage_support", "agent_support"];
    assert.doesNotThrow(() => requireAnyInternalCapability(capsOf("support_lead"), TICKET_ACTION));
    assert.doesNotThrow(() => requireAnyInternalCapability(capsOf("support_agent"), TICKET_ACTION));
    assert.throws(() => requireAnyInternalCapability(capsOf("support_agent"), ["manage_support"]), /no tiene permiso/);
});

test("break-glass: una capacidad concedida por acceso de emergencia pasa el chequeo aunque el rol base no la tenga", () => {
    // Simula lo que resolveEffectiveCapabilities produciría para un
    // support_agent con un break-glass activo de manage_finance: la unión
    // de ambos conjuntos, no solo el del rol.
    const effectiveWithBreakGlass = [...capsOf("support_agent"), "manage_finance"];
    assert.doesNotThrow(() => requireAnyInternalCapability(effectiveWithBreakGlass, ["manage_finance"]));
    // Pero NUNCA para las capacidades de control del propio sistema — esas
    // ni siquiera pueden llegar aquí, porque break_glass_grants las excluye
    // por CHECK (ver 20260828130000_break_glass_grants.sql).
    assert.throws(() => requireAnyInternalCapability(capsOf("support_agent"), ["manage_internal_staff"]), /no tiene permiso/);
});
