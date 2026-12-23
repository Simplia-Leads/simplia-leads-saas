/**
 * El nombre de su momento (decisión del dueño, 2026-12-22): `resolveMemberIdentityAt` y su copia exacta para Deno.
 *
 * Fija que una acción vieja siga con el nombre de entonces y una nueva con el de hoy, que el «desde siempre» del relleno
 * cubra todo el pasado, que sin historia se use el nombre de hoy, y que las pantallas fechadas lo usen.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (...parts) => readFileSync(path.join(root, ...parts), "utf8");
const jiti = createJiti(import.meta.url);
const frontend = jiti(path.join(root, "src", "domain", "team", "memberIdentity.ts"));
const backend = jiti(path.join(root, "supabase", "functions", "_shared", "member-identity.ts"));

const PAOLA = "user-paola";
const HISTORY = [
    // Llegan desordenadas a propósito.
    { userId: PAOLA, displayName: "Paola Ruiz", email: "paola@nuevo.test", validFrom: "2026-12-20T15:00:00Z", validTo: null },
    { userId: PAOLA, displayName: "Operador 2", email: "op2@viejo.test", validFrom: null, validTo: "2026-12-10T12:00:00Z" },
    { userId: PAOLA, displayName: "Paola", email: "op2@viejo.test", validFrom: "2026-12-10T12:00:00Z", validTo: "2026-12-20T15:00:00Z" },
];

test("la copia para Deno es idéntica", () => {
    assert.equal(read("src", "domain", "team", "memberIdentity.ts"), read("supabase", "functions", "_shared", "member-identity.ts"));
});

test("cada momento recibe el nombre que tenía la persona entonces", () => {
    for (const lib of [frontend, backend]) {
        const index = lib.indexMemberIdentityHistory(HISTORY);
        const at = (moment) => lib.resolveMemberIdentityAt(index, PAOLA, moment)?.displayName ?? null;
        assert.equal(at("2026-01-01T00:00:00Z"), "Operador 2", "antes del primer cambio: desde siempre");
        assert.equal(at("2026-12-10T11:59:59Z"), "Operador 2");
        assert.equal(at("2026-12-10T12:00:00Z"), "Paola", "el límite pertenece a la versión nueva");
        assert.equal(at("2026-12-19T00:00:00Z"), "Paola");
        assert.equal(at("2026-12-22T00:00:00Z"), "Paola Ruiz");
        assert.equal(at("no es una fecha"), "Paola Ruiz", "un momento ilegible usa el de hoy");
        assert.equal(lib.resolveMemberIdentityAt(index, PAOLA, "2026-12-15T00:00:00Z")?.email, "op2@viejo.test");
    }
});

test("sin historia, o de alguien que entró después, nunca inventa", () => {
    const index = frontend.indexMemberIdentityHistory(HISTORY);
    assert.equal(frontend.resolveMemberIdentityAt(index, "otra-persona", "2026-12-22T00:00:00Z"), null);
    assert.equal(frontend.resolveMemberIdentityAt(index, null, "2026-12-22T00:00:00Z"), null);
    assert.equal(frontend.memberNameAt(index, "otra-persona", "2026-12-22T00:00:00Z", "Nombre de hoy"), "Nombre de hoy");

    const late = frontend.indexMemberIdentityHistory([
        { userId: "nuevo", displayName: "Nuevo", email: "n@x.test", validFrom: "2026-12-22T00:00:00Z", validTo: null },
    ]);
    assert.equal(frontend.resolveMemberIdentityAt(late, "nuevo", "2026-01-01T00:00:00Z")?.displayName, "Nuevo");
});

test("cómo se nombra: el nombre, o lo que va antes de la @, nunca el correo entero", () => {
    assert.equal(frontend.memberIdentityLabel({ displayName: " Paola ", email: "p@x.test" }), "Paola");
    assert.equal(frontend.memberIdentityLabel({ displayName: null, email: "paola.ruiz@x.test" }), "paola.ruiz");
    assert.equal(frontend.memberIdentityLabel({ displayName: "", email: null }), null);
    assert.equal(frontend.memberIdentityLabel(null), null);
});

test("lo fechado usa el nombre de su momento", () => {
    const activity = read("src", "features", "settings", "ui", "sections", "ActivityLogSection.tsx");
    assert.match(activity, /listOrganizationMemberIdentityHistory/);
    assert.match(activity, /memberNameAt\(/);
    assert.match(activity, /event\.created_at/);

    const workflow = read("supabase", "functions", "lead-workflow-api", "index.ts");
    assert.match(workflow, /from "\.\.\/_shared\/member-identity\.ts"/);
    assert.match(workflow, /organization_member_identity_history/);
    assert.match(workflow, /nameAt\(row\.requester_user_id, row\.created_at\)/, "quien pidió, a la fecha de la solicitud");
    assert.match(workflow, /nameAt\(row\.decided_by, row\.decided_at\)/, "quien decidió, a la fecha de la decisión");

    const history = read("src", "features", "conversations", "components", "LeadHistoryTable.tsx");
    assert.match(history, /memberNameAt\(/, "el Historial de leads dice quién cerró con su nombre de entonces");
});
