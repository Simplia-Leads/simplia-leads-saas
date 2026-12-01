/**
 * Repartir los «Leads por atender» de un asesor que deja de recibir leads (decisión del dueño, 2026-12-01).
 *
 * El dueño pidió cuatro formas: todo a uno, parejo entre varios («la app solita calcula cuánto va a cuántos»),
 * cantidades a mano («en total eran 100 y pone 50, 40 y 10») y aleatorio. La vista previa sale de este módulo; el
 * servidor vuelve a validar (`approve_lead_availability_request`, vigilado en leadAvailabilityRequests.test.mjs).
 */
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const {
    buildRedistributionPlan,
    describeRedistributionCandidate,
    formatRedistributionPreview,
    splitEvenly,
    validateRedistributionPlan,
} = jiti("../../src/domain/assignment/redistribution.ts");

const LEAVING = "u-leaving";

test("parejo: el resto va a los primeros, que son los más recomendados", () => {
    assert.deepEqual(splitEvenly(100, ["a", "b", "c"]), [
        { userId: "a", count: 34 }, { userId: "b", count: 33 }, { userId: "c", count: 33 },
    ]);
    assert.deepEqual(splitEvenly(2, ["a", "b", "c"]).map((t) => t.count), [1, 1, 0]);
    assert.deepEqual(splitEvenly(5, []), []);
});

test("todo a un asesor", () => {
    const plan = buildRedistributionPlan("one", 12, ["a", "b"]);
    assert.deepEqual(plan, { mode: "one", targets: [{ userId: "a", count: 12 }] });
    assert.equal(validateRedistributionPlan(plan, 12, LEAVING), null);
});

test("cantidades a mano: 100 → 50 / 40 / 10 vale; si no suman, se dice cuánto falta", () => {
    const ok = buildRedistributionPlan("manual", 100, ["a", "b", "c"], { a: 50, b: 40, c: 10 });
    assert.equal(validateRedistributionPlan(ok, 100, LEAVING), null);
    const short = buildRedistributionPlan("manual", 100, ["a", "b"], { a: 50, b: 40 });
    assert.match(validateRedistributionPlan(short, 100, LEAVING), /suman 90 y hay 100/);
    const negative = { mode: "manual", targets: [{ userId: "a", count: 110 }, { userId: "b", count: -10 }] };
    assert.match(validateRedistributionPlan(negative, 100, LEAVING), /sin negativos/);
});

test("aleatorio no necesita cantidades, ni siquiera asesores (entonces son todos los disponibles)", () => {
    assert.equal(validateRedistributionPlan(buildRedistributionPlan("random", 40, []), 40, LEAVING), null);
    assert.deepEqual(buildRedistributionPlan("random", 40, ["a"]).targets, [{ userId: "a", count: 0 }]);
});

test("nadie recibe sus propios leads, nadie aparece dos veces, y sin asesores no hay reparto", () => {
    assert.match(validateRedistributionPlan({ mode: "one", targets: [{ userId: LEAVING, count: 3 }] }, 3, LEAVING), /misma persona/);
    assert.match(validateRedistributionPlan({ mode: "even", targets: [{ userId: "a", count: 1 }, { userId: "a", count: 1 }] }, 2, LEAVING), /dos veces/);
    assert.match(validateRedistributionPlan(buildRedistributionPlan("even", 3, []), 3, LEAVING), /al menos un asesor/);
});

test("sin leads por atender, cualquier plan vale: solo queda Ausente", () => {
    assert.equal(validateRedistributionPlan(buildRedistributionPlan("even", 0, []), 0, LEAVING), null);
});

test("la recomendación se explica en palabras y la vista previa omite a quien no recibe nada", () => {
    const base = { userId: "a", name: "Ana", products: [], weight: 1, openLeads: 2, covers: 0, sharedProducts: 0, generalist: true };
    assert.equal(describeRedistributionCandidate({ ...base, covers: 3, generalist: false, products: ["SOAT"] }), "Cubre el producto de 3 leads · 2 abiertos");
    assert.equal(describeRedistributionCandidate(base), "Generalista · 2 abiertos");
    assert.equal(describeRedistributionCandidate({ ...base, openLeads: 1, sharedProducts: 1, generalist: false }), "Atiende productos parecidos · 1 abierto");
    const names = { a: "Ana", b: "Luis", c: "Marta" };
    assert.equal(
        formatRedistributionPreview([{ userId: "a", count: 34 }, { userId: "b", count: 0 }, { userId: "c", count: 33 }], (id) => names[id]),
        "Ana: 34 · Marta: 33",
    );
});
