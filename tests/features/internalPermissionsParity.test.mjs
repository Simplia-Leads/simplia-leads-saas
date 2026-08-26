/**
 * Paridad entre src/domain/auth/internalPermissions.ts (frontend) y
 * supabase/functions/_shared/internal-permissions.ts (Deno).
 *
 * Por qué importa: el gate REAL de cada acción admin_* vive en el backend
 * (requireCapability en internal-admin-api). Si las dos copias divergen, la
 * UI puede mostrar un botón que el backend rechaza, o — peor — ocultar un
 * botón mientras el backend igual permite la acción a un rol que no debería.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontend = jiti("../../src/domain/auth/internalPermissions.ts");
const backend = jiti("../../supabase/functions/_shared/internal-permissions.ts");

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

test("el catálogo de roles internos es idéntico en ambos lados", () => {
    assert.deepEqual(frontend.INTERNAL_ROLE_CODES, backend.INTERNAL_ROLE_CODES);
});

test("las etiquetas y descripciones de rol son idénticas en ambos lados", () => {
    assert.deepEqual(frontend.INTERNAL_ROLE_LABELS, backend.INTERNAL_ROLE_LABELS);
    assert.deepEqual(frontend.INTERNAL_ROLE_DESCRIPTIONS, backend.INTERNAL_ROLE_DESCRIPTIONS);
});

test("la matriz rol → capacidades es idéntica en ambos lados", () => {
    assert.deepEqual(frontend.ROLE_CAPABILITIES, backend.ROLE_CAPABILITIES);
});

const CAPABILITIES = [
    "manage_internal_staff",
    "view_audit_log",
    "manage_clients",
    "edit_clients_commercial",
    "manage_finance",
    "manage_plans",
    "manage_discounts",
    "manage_operations",
    "manage_support",
    "agent_support",
    "manage_marketing",
    "operate_marketing",
    "approve_marketing_campaign",
    "view_analytics",
    "approve_critical_action",
];

for (const role of frontend.INTERNAL_ROLE_CODES) {
    for (const capability of CAPABILITIES) {
        test(`hasInternalCapability paridad: ${role}/${capability}`, () => {
            assert.equal(
                frontend.hasInternalCapability([role], capability),
                backend.hasInternalCapability([role], capability),
            );
        });
    }
}
