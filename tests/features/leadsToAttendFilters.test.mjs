/**
 * Guarda de los filtros de «Leads para atender» y de las cubetas de «Dónde se quedan los leads».
 *
 * De dónde viene: en Prodeseg Test, «Ana Pérez» aparecía varias veces en la lista y parecía una fila
 * duplicada. No lo era: comprobado en la base, ese nombre de prueba tiene ONCE conversaciones distintas
 * (29, 46, 75, 81, 82, 84, 93, 111, 112, 114, 115), y la tarjeta mostraba solo el nombre. La lista NO debe
 * deduplicar por nombre —cada conversación es un trabajo pendiente aparte— así que lo que se arregla es
 * poder distinguirlas: el ID a la vista y una búsqueda que lo encuentre.
 */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(here, "..", "..", "src") } });
const {
    EMPTY_LEAD_ATTEND_FILTERS,
    filterLeadsToAttend,
    hasLeadAttendFilters,
    leadAttendPriorityLevel,
    questionDropoffCount,
    qualificationStatusLabel,
} = jiti("../../src/domain/lead/leadCard.ts");
const { ADVISOR_SCOPE_ALL, ADVISOR_SCOPE_UNASSIGNED } = jiti("../../src/domain/followup/advisorScope.ts");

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

const NOW = Date.parse("2026-11-26T18:00:00Z");
const hoursAgo = (hours) => new Date(NOW - hours * 3_600_000).toISOString();

// Las conversaciones de «Ana Pérez» que seguían vivas en los últimos 30 días, más otra persona.
const PAOLO = "user-paolo";
const LUCAS = "user-lucas";
const leads = [
    { conversationId: "115", reason: "asked_for_person", priority: 1, waitingSince: hoursAgo(2), product: "Vehicular", leadName: "Ana Pérez", contact: "0995657852", missingFields: [], appointmentDate: null, appointmentTime: null, assignedUserId: PAOLO, assignedUserName: "Paolo" },
    { conversationId: "114", reason: "handed_off", priority: 3, waitingSince: hoursAgo(30), product: null, leadName: "Ana Pérez", contact: null, missingFields: [], appointmentDate: null, appointmentTime: null, assignedUserId: LUCAS, assignedUserName: "Lucas" },
    { conversationId: "112", reason: "asked_for_person", priority: 1, waitingSince: hoursAgo(80), product: null, leadName: "Ana Pérez", contact: "0995657852", missingFields: [], appointmentDate: null, appointmentTime: null, assignedUserId: null, assignedUserName: null },
    { conversationId: "93", reason: "data_missing", priority: 2, waitingSince: hoursAgo(200), product: "Hogar", leadName: "Luis Torres", contact: null, missingFields: ["city"], appointmentDate: null, appointmentTime: null, assignedUserId: PAOLO, assignedUserName: "Paolo" },
];

const filter = (overrides) => filterLeadsToAttend(leads, { ...EMPTY_LEAD_ATTEND_FILTERS, ...overrides }, (lead) => lead.leadName || "", NOW);

test("sin filtros no se pierde ni se deduplica nada: 3 conversaciones de Ana Pérez son 3 trabajos", () => {
    const result = filter({});
    assert.equal(result.length, 4);
    assert.deepEqual(result.filter((lead) => lead.leadName === "Ana Pérez").map((lead) => lead.conversationId), ["115", "114", "112"]);
});

test("buscar el número de la conversación deja exactamente una", () => {
    assert.deepEqual(filter({ search: "115" }).map((lead) => lead.conversationId), ["115"]);
});

test("buscar «#115» y «ID 115» encuentra lo mismo, porque así se muestra en pantalla", () => {
    assert.deepEqual(filter({ search: "#115" }).map((lead) => lead.conversationId), ["115"]);
    assert.deepEqual(filter({ search: "ID 115" }).map((lead) => lead.conversationId), ["115"]);
});

test("la búsqueda no distingue mayúsculas y también mira contacto y producto", () => {
    assert.equal(filter({ search: "ana pérez" }).length, 3);
    assert.deepEqual(filter({ search: "0995657852" }).map((lead) => lead.conversationId), ["115", "112"]);
    assert.deepEqual(filter({ search: "hogar" }).map((lead) => lead.conversationId), ["93"]);
});

test("el filtro de motivo deja solo ese motivo", () => {
    assert.deepEqual(filter({ reason: "asked_for_person" }).map((lead) => lead.conversationId), ["115", "112"]);
    assert.deepEqual(filter({ reason: "booked" }), []);
});

test("el filtro de espera es antigüedad, no rango de calendario", () => {
    assert.deepEqual(filter({ waitingAtLeastHours: 24 }).map((lead) => lead.conversationId), ["114", "112", "93"]);
    assert.deepEqual(filter({ waitingAtLeastHours: 168 }).map((lead) => lead.conversationId), ["93"]);
});

test("los filtros se combinan", () => {
    assert.deepEqual(
        filter({ reason: "asked_for_person", waitingAtLeastHours: 24 }).map((lead) => lead.conversationId),
        ["112"],
    );
});

// Desde 2026-12-01 la lista vive en Conversaciones y la ve todo el equipo: las pastillas de asesor son una
// vista, no un permiso. «Todos» nunca esconde un lead, tampoco uno sin asesor.
test("las pastillas de asesor filtran por el asesor asignado y «Todos» no esconde nada", () => {
    assert.equal(filter({ advisor: ADVISOR_SCOPE_ALL }).length, 4);
    assert.deepEqual(filter({ advisor: PAOLO }).map((lead) => lead.conversationId), ["115", "93"]);
    assert.deepEqual(filter({ advisor: LUCAS }).map((lead) => lead.conversationId), ["114"]);
    assert.deepEqual(filter({ advisor: ADVISOR_SCOPE_UNASSIGNED }).map((lead) => lead.conversationId), ["112"]);
});

test("un lead que llega sin asesor (base sin la migración nueva) cuenta como «Sin asignar»", () => {
    const legacy = [{ ...leads[0], assignedUserId: undefined, assignedUserName: undefined }];
    const scoped = (advisor) => filterLeadsToAttend(legacy, { ...EMPTY_LEAD_ATTEND_FILTERS, advisor }, () => "", NOW);
    assert.equal(scoped(ADVISOR_SCOPE_UNASSIGNED).length, 1);
    assert.equal(scoped(PAOLO).length, 0);
});

test("«solo sin responder» esconde los que una persona ya respondió desde que entraron a la lista", () => {
    const answered = leads.map((lead) => (lead.conversationId === "115" ? { ...lead, lastHumanReplyAt: hoursAgo(1) } : lead));
    const result = filterLeadsToAttend(answered, { ...EMPTY_LEAD_ATTEND_FILTERS, onlyUnanswered: true }, () => "", NOW);
    assert.deepEqual(result.map((lead) => lead.conversationId), ["114", "112", "93"]);
    assert.equal(hasLeadAttendFilters({ ...EMPTY_LEAD_ATTEND_FILTERS, onlyUnanswered: true }), true);
});

test("el asesor se combina con los demás filtros", () => {
    assert.deepEqual(filter({ advisor: PAOLO, reason: "asked_for_person" }).map((lead) => lead.conversationId), ["115"]);
});

test("la prioridad es el orden de la lista en palabras: Alta, Media o Baja", () => {
    // 0 asistente falló · 1 pidió una persona · 2 datos · 3 derivado · 4 fuera de horario · 5 pospuso · 6 cita
    assert.deepEqual([0, 1].map(leadAttendPriorityLevel), ["Alta", "Alta"]);
    assert.deepEqual([2, 3].map(leadAttendPriorityLevel), ["Media", "Media"]);
    assert.deepEqual([4, 5, 6].map(leadAttendPriorityLevel), ["Baja", "Baja", "Baja"]);
});

test("hasLeadAttendFilters solo es verdadero cuando el usuario filtró algo", () => {
    assert.equal(hasLeadAttendFilters(EMPTY_LEAD_ATTEND_FILTERS), false);
    assert.equal(hasLeadAttendFilters({ ...EMPTY_LEAD_ATTEND_FILTERS, search: "   " }), false);
    assert.equal(hasLeadAttendFilters({ ...EMPTY_LEAD_ATTEND_FILTERS, search: "ana" }), true);
    assert.equal(hasLeadAttendFilters({ ...EMPTY_LEAD_ATTEND_FILTERS, reason: "booked" }), true);
    assert.equal(hasLeadAttendFilters({ ...EMPTY_LEAD_ATTEND_FILTERS, waitingAtLeastHours: 1 }), true);
});

// Los tres números de cada pregunta tienen que leer la propiedad que les toca: una confusión aquí
// mandaría al detalle una cubeta distinta de la que dice el botón.
test("cada cubeta lee su propio número", () => {
    const row = { nodeKey: "pregunta_1", question: "¿Qué necesitas?", reached: 18, stuck: 3, handedOff: 1 };
    assert.equal(questionDropoffCount(row, "reached"), 18);
    assert.equal(questionDropoffCount(row, "stuck"), 3);
    assert.equal(questionDropoffCount(row, "handed_off"), 1);
});

test("la etapa se muestra en palabras del negocio y un valor nuevo no rompe la lista", () => {
    assert.equal(qualificationStatusLabel("active"), "Respondiendo preguntas");
    assert.equal(qualificationStatusLabel("handoff"), "Pasó a una persona");
    assert.equal(qualificationStatusLabel("bypass"), "Calificó, sin agendar");
    assert.equal(qualificationStatusLabel("algo_nuevo"), "algo_nuevo");
});
