/**
 * Operación → tiempo de respuesta del asesor y «Desempeño por responsable» (fase 3 del rediseño, 2026-12-01).
 *
 * Decisiones que fija este test:
 *   · El promedio general sale de la fila 'total' de la base (todas las muestras), nunca del promedio de los
 *     promedios por asesor.
 *   · Sin muestras no hay tiempo: «Sin datos», nunca «0 s».
 *   · La fila del asistente lleva el nombre del negocio.
 *   · «Sin asignar» nunca se esconde si tiene leads, y un exmiembro sin datos no ensucia la tabla.
 */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(here, "..", "..", "src") } });
const {
    answeredShare,
    buildAssistantPerformance,
    mapTeamPerformanceRows,
    splitTeamPerformance,
    teamMemberLabel,
} = jiti("../../src/domain/dashboard/teamPerformance.ts");
const { formatDuration } = jiti("../../src/domain/dashboard/durations.ts");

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

// Lo que devuelve la RPC (forma real, valores sintéticos).
const raw = [
    { scope: "total", user_id: null, member_name: null, assigned: "5", answered: "3", unanswered: "2", avg_response_seconds: 600, response_samples: "3", actions: "9", appointments: "2", sales: "1" },
    { scope: "member", user_id: "u1", member_name: "Paolo", member_role: "operator", member_status: "active", assigned: 4, answered: 3, unanswered: 1, avg_response_seconds: 600, response_samples: 3, actions: 7, appointments: 2, sales: 1 },
    { scope: "member", user_id: "u2", member_name: "lucas@negocio.com", member_role: "operator", member_status: "active", assigned: 0, answered: 0, unanswered: 0, avg_response_seconds: null, response_samples: 0, actions: 2, appointments: 0, sales: 0 },
    { scope: "member", user_id: "u3", member_name: "Ex", member_role: "operator", member_status: "inactive", assigned: 0, answered: 0, unanswered: 0, avg_response_seconds: null, response_samples: 0, actions: 0, appointments: 0, sales: 0 },
    { scope: "unassigned", user_id: null, assigned: 1, answered: 0, unanswered: 1, avg_response_seconds: null, response_samples: 0, actions: 0, appointments: 0, sales: 0 },
];

test("las filas de la base se leen con números, aunque lleguen como texto", () => {
    const [total] = mapTeamPerformanceRows(raw);
    assert.equal(total.assigned, 5);
    assert.equal(total.avgResponseSeconds, 600);
    assert.equal(total.sales, 1);
});

test("el total y «Sin asignar» se separan de los miembros, y un exmiembro sin datos no aparece", () => {
    const split = splitTeamPerformance(mapTeamPerformanceRows(raw));
    assert.equal(split.total.assigned, 5);
    assert.equal(split.unassigned.assigned, 1);
    assert.deepEqual(split.members.map((row) => row.userId), ["u1", "u2"]);
});

test("«Sin asignar» sin leads no se muestra", () => {
    const rows = mapTeamPerformanceRows(raw.map((row) => (row.scope === "unassigned" ? { ...row, assigned: 0 } : row)));
    assert.equal(splitTeamPerformance(rows).unassigned, null);
});

test("primero quien tiene más leads sin responder, porque ahí hay que actuar", () => {
    const rows = mapTeamPerformanceRows([
        { scope: "member", user_id: "a", member_name: "Ana", assigned: 10, unanswered: 0, actions: 0 },
        { scope: "member", user_id: "b", member_name: "Beto", assigned: 2, unanswered: 2, actions: 0 },
    ]);
    assert.deepEqual(splitTeamPerformance(rows).members.map((row) => row.name), ["Beto", "Ana"]);
});

test("sin muestras no hay tiempo: nulo, que la tarjeta dice «Sin datos»", () => {
    const [, , lucas] = mapTeamPerformanceRows(raw);
    assert.equal(lucas.avgResponseSeconds, null);
    assert.equal(formatDuration(600), "10 min");
});

test("el porcentaje de respondidos no se inventa sin asignados", () => {
    assert.equal(answeredShare({ assigned: 4, answered: 3 }), 75);
    assert.equal(answeredShare({ assigned: 0, answered: 0 }), null);
});

test("los nombres nunca salen en blanco ni con el correo entero", () => {
    assert.equal(teamMemberLabel({ scope: "member", name: "lucas@negocio.com" }), "lucas");
    assert.equal(teamMemberLabel({ scope: "member", name: "  " }), "Miembro sin nombre");
    assert.equal(teamMemberLabel({ scope: "unassigned", name: null }), "Sin asignar");
});

test("la fila del asistente lleva el nombre del negocio y su conversión", () => {
    assert.deepEqual(buildAssistantPerformance({ businessName: "Coriesgos", leads: 40, unanswered: 3, appointments: 10 }),
        { name: "Asistente · Coriesgos", leads: 40, unanswered: 3, appointments: 10, conversion: 25 });
    assert.equal(buildAssistantPerformance({ businessName: null, leads: 0, unanswered: 0, appointments: 0 }).conversion, null);
    assert.equal(buildAssistantPerformance({ businessName: "", leads: 1, unanswered: 0, appointments: 0 }).name, "Asistente");
});
