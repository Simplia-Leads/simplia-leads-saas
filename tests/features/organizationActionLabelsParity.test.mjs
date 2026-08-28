/**
 * Paridad entre src/domain/audit/organizationActionLabels.ts (frontend) y
 * supabase/functions/_shared/organization-action-labels.ts (Deno no importa
 * de src/). Mismo patrón que internalPermissionsParity.test.mjs.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontend = jiti("../../src/domain/audit/organizationActionLabels.ts");
const backend = jiti("../../supabase/functions/_shared/organization-action-labels.ts");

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

test("el catálogo de etiquetas es idéntico en ambos lados", () => {
    assert.deepEqual(frontend.ORGANIZATION_ACTION_LABELS, backend.ORGANIZATION_ACTION_LABELS);
});

test("knownOrganizationActionCodes devuelve las mismas claves en ambos lados", () => {
    assert.deepEqual([...frontend.knownOrganizationActionCodes()].sort(), [...backend.knownOrganizationActionCodes()].sort());
});

for (const action of frontend.knownOrganizationActionCodes()) {
    test(`actionLabel paridad: ${action}`, () => {
        assert.equal(frontend.actionLabel(action), backend.actionLabel(action));
    });
}
