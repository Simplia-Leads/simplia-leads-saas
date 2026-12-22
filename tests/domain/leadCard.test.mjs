// La ficha del lead: lo que el asistente recopiló y qué pasó, tal como lo ve el negocio.
import assert from "node:assert/strict";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { buildLeadCard, LEAD_HISTORY_OUTCOME_LABEL, parseLeadHistoryOutcome, describeLeadToAttend, dropoffShare, formatWaitingTime, isSignificantDropoff } = jiti("../../src/domain/lead/leadCard.ts");
const { collectQualifyingWarnings } = jiti("../../src/domain/bre/qualifyingWarnings.ts");

const questions = [
    { nodeKey: "p1", question: "¿Qué te gustaría hacer?", answerKind: "single_choice", options: [{ optionKey: "cot", label: "Quiero una cotización" }, { optionKey: "ase", label: "Quiero asesoría" }] },
    { nodeKey: "p2", question: "¿Qué seguro?", answerKind: "single_choice", options: [{ optionKey: "veh", label: "Seguro Vehicular" }, { optionKey: "hog", label: "Seguro de Hogar" }] },
    { nodeKey: "p3", question: "¿Cuántas personas?", answerKind: "free_text", captureVariable: null, options: [] },
];
const base = {
    status: "qualified", objective: "meetings", openedAt: "2026-11-05T10:00:00Z", closedAt: null, bookedAt: null,
    state: { nodeKey: null, path: [{ nodeKey: "p1", optionKeys: ["cot"] }, { nodeKey: "p2", optionKeys: ["veh"] }], captures: { producto_interes: "Seguro Vehicular" }, handoffReason: null },
    questions,
    fields: [
        { key: "full_name", label: "Nombre completo", required: true, applies: true },
        { key: "placa", label: "Placa", required: true, applies: true },
        { key: "phone", label: "Teléfono", required: false, applies: true },
        { key: "edad", label: "Edad", required: true, applies: false },
    ],
    skippedFields: [], missingFields: ["Placa"],
    values: [{ key: "full_name", value: "Ana Pérez", source: "chat", receivedAt: "2026-11-05T10:03:00Z" }],
    turns: [
        { action: "ask", nodeBefore: null, nodeAfter: "p1", optionKeys: [], response: null, at: "2026-11-05T10:00:00Z" },
        { action: "ask", nodeBefore: "p1", nodeAfter: "p2", optionKeys: ["cot"], response: "cotizar", at: "2026-11-05T10:01:00Z" },
        { action: "qualified", nodeBefore: "p2", nodeAfter: null, optionKeys: ["veh"], response: "vehicular", at: "2026-11-05T10:02:00Z" },
    ],
    notice: null, appointments: [],
};

test("la ficha dice qué quiere, qué respondió, qué dio y qué falta", () => {
    const card = buildLeadCard(base);
    assert.equal(card.product, "Seguro Vehicular");
    assert.deepEqual(card.answers, [
        { question: "¿Qué te gustaría hacer?", answer: "Quiero una cotización" },
        { question: "¿Qué seguro?", answer: "Seguro Vehicular" },
    ]);
    assert.deepEqual(card.fields.map((field) => [field.label, field.state]), [
        ["Nombre completo", "received"], ["Placa", "missing"], ["Teléfono", "optional"],
    ], "un dato de otra ruta no se muestra como faltante");
    assert.deepEqual(card.missing, ["Placa"]);
    assert.equal(card.statusLabel, "Faltan datos para agendar");
});

test("una respuesta abierta se muestra, y lo que dio de otra ruta no se pierde", () => {
    const card = buildLeadCard({
        ...base,
        state: { ...base.state, path: [{ nodeKey: "p3", exit: "completion", optionKeys: [] }] },
        turns: [{ action: "qualified", nodeBefore: "p3", nodeAfter: null, optionKeys: [], response: "3 personas", at: "2026-11-05T10:02:00Z" }],
        values: [...base.values, { key: "edad", value: "40", source: "chat", receivedAt: "2026-11-05T10:04:00Z" }],
    });
    assert.deepEqual(card.answers, [{ question: "¿Cuántas personas?", answer: "3 personas" }]);
    assert.deepEqual(card.fields.find((field) => field.key === "edad"), { key: "edad", label: "Edad", value: "40", state: "received" });
});

test("cada etapa se dice en palabras del negocio", () => {
    const status = (changes, lastAction) => buildLeadCard({ ...base, ...changes,
        turns: lastAction ? [...base.turns, { action: lastAction, nodeBefore: null, nodeAfter: null, optionKeys: [], response: null, at: "2026-11-05T11:00:00Z" }] : base.turns }).statusLabel;
    assert.equal(status({ status: "qualified", missingFields: [] }), "Datos completos, sin agendar");
    assert.equal(status({ status: "reserved" }), "Agendó");
    assert.equal(status({ status: "disqualified" }), "Descartado por su respuesta");
    assert.equal(status({ status: "handoff", state: { ...base.state, handoffReason: "human_request" } }), "Pidió hablar con una persona");
    assert.equal(status({ status: "handoff", state: { ...base.state, handoffReason: "configured_option" } }), "Pasó a una persona");
    assert.equal(status({ status: "active", state: { ...base.state, nodeKey: "p2" } }), "Respondiendo preguntas");
    assert.equal(status({}, "declined_interest"), "Dijo que no le interesa");
    assert.equal(status({}, "postponed"), "Lo dejó para después");
});

test("el recorrido cuenta lo que pasó, en orden y sin nombres internos", () => {
    const card = buildLeadCard({
        ...base,
        status: "reserved",
        notice: { status: "sent", createdAt: "2026-11-05T10:05:00Z", sentAt: "2026-11-05T10:06:00Z" },
        appointments: [{ date: "2026-11-12", time: "10:00:00", status: "cancelled", product: "Seguro Vehicular", createdAt: "2026-11-05T10:10:00Z", updatedAt: "2026-11-05T12:00:00Z" }],
    });
    const labels = card.events.map((event) => event.label);
    assert.deepEqual(labels, [
        "Se le hizo una pregunta",
        "Eligió: Quiero una cotización",
        "Eligió: Seguro Vehicular",
        "Dio nombre completo",
        "Se avisó al equipo por correo",
        "Agendó para el 2026-11-12 a las 10:00",
        "Canceló la del 2026-11-12 a las 10:00",
    ]);
    for (const label of labels) assert.doesNotMatch(label, /[a-z]+_[a-z]+|handoff|qualified/);
});

test("si no había a quién avisar, se dice", () => {
    const card = buildLeadCard({ ...base, notice: { status: "no_recipient", createdAt: "2026-11-05T10:05:00Z", sentAt: null } });
    assert.ok(card.events.some((event) => /No había a quién avisar/.test(event.label)));
});

test("la lista dice qué hacer con cada lead", () => {
    const lead = { conversationId: "1", waitingSince: "2026-11-05T10:00:00Z", product: null, leadName: null, contact: null, missingFields: [], appointmentDate: null, appointmentTime: null };
    assert.match(describeLeadToAttend({ ...lead, reason: "data_missing", missingFields: ["Placa", "Cédula"] }), /Le falta: Placa, Cédula/);
    assert.match(describeLeadToAttend({ ...lead, reason: "booked", appointmentDate: "2026-11-12", appointmentTime: "10:00:00" }), /2026-11-12 a las 10:00/);
    assert.match(describeLeadToAttend({ ...lead, reason: "asked_for_person" }), /esperando/);
});

test("el tiempo de espera se lee de un vistazo", () => {
    const now = Date.parse("2026-11-05T12:00:00Z");
    assert.equal(formatWaitingTime("2026-11-05T12:00:00Z", now), "Ahora");
    assert.equal(formatWaitingTime("2026-11-05T11:30:00Z", now), "Hace 30 min");
    assert.equal(formatWaitingTime("2026-11-05T09:00:00Z", now), "Hace 3 h");
    assert.equal(formatWaitingTime("2026-11-04T09:00:00Z", now), "Hace 1 día");
    assert.equal(formatWaitingTime("2026-11-01T09:00:00Z", now), "Hace 4 días");
});

test("una pregunta solo se resalta con volumen suficiente", () => {
    const row = (reached, stuck, handedOff) => ({ nodeKey: "p", question: "¿?", reached, stuck, handedOff });
    assert.equal(dropoffShare(row(0, 0, 0)), 0);
    assert.equal(dropoffShare(row(10, 3, 2)), 0.5);
    assert.equal(isSignificantDropoff(row(10, 3, 2)), true);
    assert.equal(isSignificantDropoff(row(2, 2, 0)), false, 'dos leads no dicen nada');
    assert.equal(isSignificantDropoff(row(10, 1, 1)), false);
});

test("el editor avisa si una opción deriva sin pedir datos o se queda sin los datos que las demás piden", () => {
    const option = (optionKey, label, outcome) => ({ optionKey, label, outcome, nextQuestionKey: null, displayOrder: 0, captureVariable: null, captureValue: null });
    const tree = {
        config: { enabled: true, maxQuestionsPerConversation: 3 },
        questions: [{
            nodeKey: "p1", question: "¿Qué seguro?", isRoot: true, isRequired: false, answerKind: "single_choice",
            options: [option("veh", "Vehicular", "qualify"), option("hog", "Hogar", "qualify"), option("otro", "Otro", "handoff")],
        }],
    };
    const fields = [{ enabled: true, label: "Placa", conditionExitRefs: [{ questionKey: "p1", exit: "option", optionKey: "veh" }] }];
    const warnings = collectQualifyingWarnings(tree, fields);
    const handoff = warnings.find((warning) => warning.id === "handoff-without-data:p1");
    assert.match(handoff.message, /"Otro" pasa a una persona sin pedir datos/);
    const missing = warnings.find((warning) => warning.id === "option-without-route-data:p1");
    assert.match(missing.message, /"Hogar" no pide datos propios/);
    assert.equal(collectQualifyingWarnings(tree).some((warning) => warning.id.startsWith("option-without-route-data")), false, "si ninguna pide datos propios, no hay nada que comparar");
    const complete = [...fields, { enabled: true, label: "Dirección", conditionExitRefs: [{ questionKey: "p1", exit: "option", optionKey: "hog" }] }];
    assert.equal(collectQualifyingWarnings(tree, complete).some((warning) => warning.id.startsWith("option-without-route-data")), false);
});
