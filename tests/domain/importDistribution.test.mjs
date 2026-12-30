// Carga masiva: a quién va cada lead (decisión del dueño, 2026-12-29). La regla del asistente: menor (abiertos + 1)/peso,
// contando lo que ya recibió en esta carga; si empatan, al azar entre ellos.
import assert from "node:assert/strict";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    assignImportRows,
    describeImportDistribution,
    importDistributionGroup,
    importDistributionProblem,
    planImportDistribution,
    summarizeImportDistribution,
} = jiti("../../src/domain/assignment/importDistribution.ts");

const candidate = (userId, openLeads = 0, weight = 1) => ({ userId, name: userId.toUpperCase(), weight, openLeads });
const counts = (plan) => plan.reduce((map, id) => ({ ...map, [id]: (map[id] ?? 0) + 1 }), {});

test("parejo: con la misma carga, nadie recibe más de uno de diferencia", () => {
    const plan = planImportDistribution(33, [candidate("a"), candidate("b"), candidate("c")]);
    assert.equal(plan.length, 33);
    assert.deepEqual(Object.values(counts(plan)).sort(), [11, 11, 11]);
    const uneven = counts(planImportDistribution(10, [candidate("a"), candidate("b"), candidate("c")]));
    assert.ok(Math.max(...Object.values(uneven)) - Math.min(...Object.values(uneven)) <= 1);
});

test("cuenta los leads abiertos de hoy: el que tiene menos recibe primero", () => {
    const plan = planImportDistribution(4, [candidate("a", 5), candidate("b", 1)]);
    assert.deepEqual(counts(plan), { b: 4 });
    const later = counts(planImportDistribution(10, [candidate("a", 5), candidate("b", 1)]));
    assert.deepEqual(later, { a: 3, b: 7 });
});

test("el peso: con peso 2 recibe el doble", () => {
    const plan = counts(planImportDistribution(30, [candidate("a", 0, 2), candidate("b", 0, 1)]));
    assert.deepEqual(plan, { a: 20, b: 10 });
});

test("los empates se deciden al azar solo entre los que empatan", () => {
    const always = (value) => () => value;
    assert.deepEqual(planImportDistribution(1, [candidate("a"), candidate("b")], always(0)), ["a"]);
    assert.deepEqual(planImportDistribution(1, [candidate("a"), candidate("b")], always(0.99)), ["b"]);
    // «c» tiene más carga: el azar nunca lo elige mientras «a» y «b» empaten por debajo.
    assert.deepEqual(planImportDistribution(2, [candidate("a"), candidate("b"), candidate("c", 9)], always(0.99)).sort(), ["a", "b"]);
});

test("sin candidatos, o sin peso, no hay plan; a una persona van todos", () => {
    assert.deepEqual(planImportDistribution(5, []), []);
    assert.deepEqual(planImportDistribution(5, [candidate("a", 0, 0)]), []);
    assert.deepEqual(planImportDistribution(0, [candidate("a")]), []);
    assert.deepEqual(assignImportRows(3, { kind: "advisor", userId: "u1" }, []), ["u1", "u1", "u1"]);
    assert.deepEqual(assignImportRows(3, { kind: "advisor", userId: "" }, []), []);
    assert.equal(assignImportRows(4, { kind: "team" }, [candidate("a"), candidate("b")]).length, 4);
});

test("repartir entre el equipo es como el asistente sin producto: primero los generalistas, y si no hay, todos", () => {
    const specialist = { ...candidate("s", 0), products: ["Seguro vehicular"] };
    const generalist = { ...candidate("g", 3), products: [] };
    const legacy = candidate("l", 9); // sin `products`: generalista
    const team = importDistributionGroup({ kind: "team" }, [specialist, generalist, legacy]);
    assert.deepEqual(team.candidates.map((item) => item.userId), ["g", "l"]);
    assert.equal(team.specialistsLeftOut, 1);
    // El especialista tiene 0 abiertos y aun así no recibe: sus productos son exclusivos.
    assert.deepEqual(counts(assignImportRows(5, { kind: "team" }, team.candidates)), { g: 5 });

    const onlySpecialists = importDistributionGroup({ kind: "team" }, [specialist, { ...candidate("t"), products: ["Hogar"] }]);
    assert.deepEqual(onlySpecialists.candidates.map((item) => item.userId), ["s", "t"], "sin generalistas, todos");
    assert.equal(onlySpecialists.specialistsLeftOut, 0);

    // Por producto el servidor ya filtró: el grupo no se toca.
    const byProduct = importDistributionGroup({ kind: "product", product: "Hogar" }, [specialist]);
    assert.deepEqual(byProduct, { candidates: [specialist], specialistsLeftOut: 0 });
    assert.deepEqual(importDistributionGroup({ kind: "team" }, []), { candidates: [], specialistsLeftOut: 0 });
});

test("lo que se le dice a la persona antes de importar", () => {
    const names = new Map([["a", "Operador 1"], ["b", "Operador 2"]]);
    const shares = summarizeImportDistribution(["b", "a", "b"], names);
    assert.deepEqual(shares, [{ userId: "b", name: "Operador 2", count: 2 }, { userId: "a", name: "Operador 1", count: 1 }]);
    assert.equal(describeImportDistribution(shares), "Operador 2: 2 · Operador 1: 1");
    assert.equal(importDistributionProblem({ kind: "advisor", userId: "" }, []), "Elige a qué asesor van los leads.");
    assert.equal(importDistributionProblem({ kind: "advisor", userId: "a" }, []), null);
    assert.equal(importDistributionProblem({ kind: "product", product: " " }, [candidate("a")]), "Elige el producto.");
    assert.match(importDistributionProblem({ kind: "product", product: "Seguro" }, []), /Nadie del equipo disponible tiene este producto/);
    assert.match(importDistributionProblem({ kind: "team" }, []), /No hay asesores disponibles/);
    assert.equal(importDistributionProblem({ kind: "team" }, [candidate("a")]), null);
});
