import assert from "node:assert/strict";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const flow = jiti("../../src/domain/bre/qualifyingFlow.ts");
const conditions = jiti("../../src/domain/bre/leadFieldConditions.ts");
const runtime = jiti("../../src/domain/bre/qualifyingRuntime.ts");
const { validateQualifyingTree } = jiti("../../src/domain/bre/qualifyingTree.ts");

const opt = (optionKey, label, outcome, extra = {}) => ({ optionKey, label, outcome, ...extra });
const ref = (questionKey, optionKey) => ({ questionKey, exit: "option", optionKey });

const field = (fieldKey, label, extra = {}) => ({
    fieldKey, label, enabled: true, required: false, captureTiming: "when_scheduling", ...extra,
});

// Escenario §29 del pedido: P1 producto; Vehicular → P2 (valor) → agenda; Médico → P3; Vida → agenda.
const scenarioTree = () => ({
    config: { enabled: true, maxQuestionsPerConversation: 3, askAllQuestions: true },
    questions: [
        {
            nodeKey: "pregunta_1", question: "¿Qué producto o servicio te interesa?", isRoot: true, isRequired: false,
            answerKind: "single_choice", fallbackOutcome: "handoff", displayOrder: 0, options: [
                opt("opcion_1", "Seguro Vehicular", "continue", { nextQuestionKey: "pregunta_2", captureVariable: "producto_interes", captureValue: "Seguro Vehicular" }),
                opt("opcion_2", "Seguro Médico", "continue", { nextQuestionKey: "pregunta_3", captureVariable: "producto_interes", captureValue: "Seguro Médico" }),
                opt("opcion_3", "Seguro de Vida", "qualify", { captureVariable: "producto_interes", captureValue: "Seguro de Vida" }),
            ],
        },
        {
            nodeKey: "pregunta_2", question: "¿Por qué valor aproximado te gustaría asegurar tu vehículo?", isRoot: false, isRequired: false,
            answerKind: "single_choice", fallbackOutcome: "handoff", displayOrder: 1, options: [
                opt("opcion_1", "Menos de 20.000", "qualify"),
                opt("opcion_2", "Más de 20.000", "qualify"),
            ],
        },
        {
            nodeKey: "pregunta_3", question: "¿Para cuántas personas es el seguro?", isRoot: false, isRequired: false,
            answerKind: "single_choice", fallbackOutcome: "handoff", displayOrder: 2, options: [
                opt("opcion_1", "Solo para mí", "qualify"),
                opt("opcion_2", "Para mi familia", "handoff"),
            ],
        },
    ],
});

const generals = () => [
    field("full_name", "Nombre completo", { required: true }),
    field("email", "Correo electrónico", { required: true }),
    field("national_id", "Identificación", { enabled: false }),
];

test("§29: la placa se pide solo al final de la rama vehicular y los generales no se repiten", () => {
    const tree = scenarioTree();
    let fields = [...generals(), field("custom", "Placa del vehículo", { customKey: "dato_1", enabled: false })];
    for (const exit of flow.agendaExitsOfQuestion(tree, "pregunta_2")) {
        fields = flow.setLeadFieldOnExit(tree, fields, "custom:dato_1", exit.ref, true);
    }
    fields = flow.setLeadFieldOnExit(tree, fields, "custom:dato_1", ref("pregunta_2", "opcion_1"), true);

    const vehicular = flow.leadFieldsForExit(tree, fields, ref("pregunta_2", "opcion_1"));
    assert.deepEqual(vehicular.general.map((item) => item.label), ["Nombre completo", "Correo electrónico"]);
    assert.deepEqual(vehicular.route.map((item) => item.label), ["Placa del vehículo"]);

    const vida = flow.leadFieldsForExit(tree, fields, ref("pregunta_1", "opcion_3"));
    assert.deepEqual(vida.route, []);
    assert.equal(vida.general.length, 2);

    const medico = flow.leadFieldsForExit(tree, fields, ref("pregunta_3", "opcion_1"));
    assert.deepEqual(medico.route, []);

    const placa = fields.find((item) => item.customKey === "dato_1");
    assert.equal(placa.enabled, true);
    assert.equal(placa.captureTiming, "when_scheduling");
    assert.equal(placa.conditionExitRefs.length, 2, "la misma salida no se duplica");
});

test("el motor real pide los mismos datos que muestra el editor", () => {
    const tree = scenarioTree();
    let fields = [...generals(), field("custom", "Placa del vehículo", { customKey: "dato_1", enabled: false })];
    fields = flow.setLeadFieldOnExit(tree, fields, "custom:dato_1", ref("pregunta_2", "opcion_2"), true);

    const asked = (answers) => {
        let state = null;
        let decision = runtime.advanceQualifyingTurn(tree, null, { text: "quiero cotizar", intent: "advance" });
        state = decision.state;
        for (const answer of answers) {
            decision = runtime.advanceQualifyingTurn(tree, state, { text: answer, intent: "answer" });
            state = decision.state;
        }
        assert.equal(state.status, "qualified");
        return fields.filter((item) => item.enabled
            && conditions.leadFieldConditionMatches(item, state.captures, state.path)).map((item) => item.label);
    };
    assert.deepEqual(asked(["1", "2"]), ["Nombre completo", "Correo electrónico", "Placa del vehículo"]);
    assert.deepEqual(asked(["1", "1"]), ["Nombre completo", "Correo electrónico"]);
    assert.deepEqual(asked(["3"]), ["Nombre completo", "Correo electrónico"]);
});

test("condición antigua (forma real de PRODESEG) se convierte sin cambiar a quién se le pide", () => {
    const tree = scenarioTree();
    const legacy = field("custom", "Placa o RAMV del vehículo", {
        customKey: "dato_2", conditionCaptureVariable: "producto_interes", conditionValues: ["Seguro Vehicular"],
    });
    assert.deepEqual(flow.legacyConditionExitRefs(tree, legacy), [ref("pregunta_1", "opcion_1")]);

    const converted = flow.setLeadFieldOnExit(tree, [legacy], "custom:dato_2", ref("pregunta_1", "opcion_1"), true)[0];
    assert.equal(converted.conditionCaptureVariable, null);
    assert.deepEqual(converted.conditionValues, []);

    for (const exit of flow.listQualifyingExits(tree)) {
        for (const path of flow.pathsToExit(tree, exit.ref)) {
            assert.equal(
                conditions.leadFieldConditionMatches(converted, path.captures, path.steps),
                conditions.leadFieldConditionMatches(legacy, path.captures, path.steps),
                `salida ${exit.id}`,
            );
        }
    }
    // Abrir sin editar no reescribe: la vista legacy ya aparece bajo la rama vehicular.
    assert.deepEqual(flow.leadFieldsForExit(tree, [legacy], ref("pregunta_2", "opcion_1")).route.map((item) => item.label),
        ["Placa o RAMV del vehículo"]);
    assert.deepEqual(flow.leadFieldsForExit(tree, [legacy], ref("pregunta_1", "opcion_3")).route, []);
});

test("una condición antigua rota no se vuelve incondicional", () => {
    const tree = scenarioTree();
    const stale = field("custom", "Dato viejo", {
        customKey: "dato_9", conditionCaptureVariable: "producto_interes", conditionValues: ["Seguro de Mascotas"],
    });
    assert.equal(flow.legacyConditionExitRefs(tree, stale), null);
    assert.deepEqual(flow.exitRefsOfField(tree, stale), []);
});

test("un dato que solo llega por uno de dos caminos se marca como variable", () => {
    const tree = scenarioTree();
    // Médico también llega a P2: P2 queda compartida por dos ramas.
    tree.questions[0].options[1] = { ...tree.questions[0].options[1], nextQuestionKey: "pregunta_2" };
    let fields = [...generals(), field("custom", "Placa", { customKey: "dato_1", enabled: false })];
    fields = flow.setLeadFieldOnExit(tree, fields, "custom:dato_1", ref("pregunta_1", "opcion_1"), true);
    const exitData = flow.leadFieldsForExit(tree, fields, ref("pregunta_2", "opcion_1"));
    assert.deepEqual(exitData.route, []);
    assert.deepEqual(exitData.varies.map((item) => item.label), ["Placa"]);
});

test("quitar un dato de su última salida lo desactiva y conserva su definición", () => {
    const tree = scenarioTree();
    let fields = [field("custom", "Placa", { customKey: "dato_1", enabled: false })];
    fields = flow.setLeadFieldOnExit(tree, fields, "custom:dato_1", ref("pregunta_2", "opcion_1"), true);
    fields = flow.setLeadFieldOnExit(tree, fields, "custom:dato_1", ref("pregunta_2", "opcion_1"), false);
    assert.equal(fields[0].enabled, false);
    assert.equal(fields[0].label, "Placa");
    assert.equal(fields[0].customKey, "dato_1");
});

test("un dato general no se convierte en dato de ruta por error", () => {
    const tree = scenarioTree();
    const fields = flow.setLeadFieldOnExit(tree, generals(), "full_name", ref("pregunta_2", "opcion_1"), false);
    assert.deepEqual(fields, generals());
});

test("copiar datos entre salidas evita volver a marcarlos", () => {
    const tree = scenarioTree();
    let fields = [field("custom", "Placa", { customKey: "dato_1", enabled: false })];
    fields = flow.setLeadFieldOnExit(tree, fields, "custom:dato_1", ref("pregunta_2", "opcion_1"), true);
    fields = flow.copyExitLeadFields(tree, fields, ref("pregunta_2", "opcion_1"), ref("pregunta_2", "opcion_2"));
    assert.deepEqual(flow.leadFieldsForExit(tree, fields, ref("pregunta_2", "opcion_2")).route.map((item) => item.label), ["Placa"]);
});

test("crear una pregunta desde una respuesta la conecta y cancelar la deshace sin huérfanos", () => {
    const tree = scenarioTree();
    const origin = ref("pregunta_1", "opcion_3");
    const created = flow.createLinkedQuestion(tree, origin);
    assert.equal(created.questionKey, "pregunta_4");
    const link = created.tree.questions[0].options[2];
    assert.equal(link.outcome, "continue");
    assert.equal(link.nextQuestionKey, "pregunta_4");
    assert.equal(created.tree.questions.at(-1).displayOrder, 3, "numeración estable tras las existentes");

    // Dentro de la hija se crea otra (nieta) y luego se cancela la hija entera.
    const nested = flow.createLinkedQuestion(created.tree, ref("pregunta_4", "opcion_1"));
    const frame = { questionKey: "pregunta_4", slide: 3, origin, previous: created.previous, createdKeys: [nested.questionKey] };
    const cancelled = flow.cancelLinkedQuestion(nested.tree, [], frame);
    assert.deepEqual(cancelled.tree.questions.map((question) => question.nodeKey), ["pregunta_1", "pregunta_2", "pregunta_3"]);
    assert.equal(cancelled.tree.questions[0].options[2].outcome, "qualify");
    assert.equal(cancelled.tree.questions[0].options[2].nextQuestionKey, null);
    assert.deepEqual(validateQualifyingTree(cancelled.tree), []);
});

test("cancelar una pregunta que ya existía no borra nada", () => {
    const tree = scenarioTree();
    const frame = { questionKey: "pregunta_2", slide: 1, origin: null, previous: null, createdKeys: [] };
    assert.equal(flow.cancelLinkedQuestion(tree, [], frame).tree, tree);
});

test("borrar una pregunta referenciada re-apunta a la persona y limpia sus datos de ruta", () => {
    const tree = scenarioTree();
    let fields = [...generals(), field("custom", "Placa", { customKey: "dato_1", enabled: false })];
    fields = flow.setLeadFieldOnExit(tree, fields, "custom:dato_1", ref("pregunta_2", "opcion_1"), true);
    assert.deepEqual(flow.exitsPointingTo(tree, "pregunta_2").map((exit) => exit.label), ["Seguro Vehicular"]);
    const removed = flow.removeQuestionWithReplacement(tree, fields, "pregunta_2");
    assert.equal(removed.tree.questions[0].options[0].outcome, "handoff");
    assert.equal(removed.fields.find((item) => item.customKey === "dato_1").enabled, false);
    assert.deepEqual(validateQualifyingTree(removed.tree), []);
});

test("borrar la raíz pasa el inicio a la siguiente pregunta", () => {
    const removed = flow.removeQuestionWithReplacement(scenarioTree(), [], "pregunta_1");
    assert.equal(removed.tree.questions.filter((question) => question.isRoot).length, 1);
    assert.equal(removed.tree.questions.find((question) => question.isRoot).nodeKey, "pregunta_2");
});

test("el selector no ofrece destinos que formarían un bucle", () => {
    const tree = scenarioTree();
    assert.equal(flow.canLinkQuestion(tree, "pregunta_2", "pregunta_2"), false, "self-loop");
    assert.equal(flow.canLinkQuestion(tree, "pregunta_2", "pregunta_1"), false, "P1 ya llega a P2");
    assert.equal(flow.canLinkQuestion(tree, "pregunta_2", "pregunta_3"), true);
    assert.equal(flow.canLinkQuestion(tree, "pregunta_1", "pregunta_3"), true);
});

test("las salidas listan agenda, texto libre y sin respuesta en orden P1..Pn", () => {
    const tree = scenarioTree();
    const exits = flow.listQualifyingExits(tree);
    assert.deepEqual(exits.slice(0, 4).map((exit) => exit.label),
        ["Seguro Vehicular", "Seguro Médico", "Seguro de Vida", "Sin respuesta clara"]);
    assert.deepEqual(flow.agendaExitsOfQuestion(tree, "pregunta_1").map((exit) => exit.label), ["Seguro de Vida"]);
});

test("validaciones locales para «Guardar y volver»", () => {
    const blank = flow.newQualifyingQuestion(scenarioTree());
    assert.equal(blank.isRoot, false);
    assert.ok(flow.questionLocalErrors(blank).length >= 2);
    assert.deepEqual(flow.questionLocalErrors(scenarioTree().questions[1]), []);
});

test("la poda quita referencias a salidas que ya no existen", () => {
    const tree = scenarioTree();
    const fields = [field("custom", "Placa", { customKey: "dato_1", conditionExitRefs: [ref("pregunta_2", "opcion_9")] })];
    const pruned = flow.pruneFlowLeadFields(tree, fields);
    assert.equal(pruned[0].enabled, false);
    assert.deepEqual(pruned[0].conditionExitRefs, []);
});

await import("./qualifyingEditor.test.mjs");
