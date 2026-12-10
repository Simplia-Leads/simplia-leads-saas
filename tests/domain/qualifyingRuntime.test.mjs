import assert from "node:assert/strict";
import test from "node:test";
import createJiti from "jiti";

const { advanceQualifyingTurn } = createJiti(import.meta.url)("../../src/domain/bre/qualifyingRuntime.ts");

const tree = {
    config: { enabled: true, maxQuestionsPerConversation: 1 },
    questions: [
        {
            nodeKey: "tipo", question: "¿Qué seguro necesita?", isRoot: true,
            isRequired: true, answerKind: "single_choice", options: [
                { optionKey: "auto", label: "Auto", outcome: "continue", nextQuestionKey: "placa" },
                { optionKey: "otro", label: "Otro", outcome: "handoff" },
            ],
        },
        {
            nodeKey: "placa", question: "¿Qué cobertura necesita?", isRoot: false,
            isRequired: true, answerKind: "single_choice", options: [
                { optionKey: "total", label: "Cobertura total", outcome: "qualify" },
                { optionKey: "sin", label: "Sin cobertura", outcome: "disqualify" },
            ],
        },
    ],
};

test("una consulta informativa aislada no arranca P1", () => {
    assert.equal(advanceQualifyingTurn(tree, null, { text: "¿Venden seguro de auto?", intent: "information" }).action, "idle");
});

test("un interés comercial inicia P1 y sigue las flechas sin tope", () => {
    const p1 = advanceQualifyingTurn(tree, null, { text: "Quiero cotizar", intent: "advance" });
    assert.equal(p1.question.nodeKey, "tipo");
    const p2 = advanceQualifyingTurn(tree, p1.state, { text: "1", intent: "answer" });
    assert.equal(p2.question.nodeKey, "placa");
    const done = advanceQualifyingTurn(tree, p2.state, { text: "Cobertura total", intent: "answer" });
    assert.equal(done.action, "qualified");
    assert.equal(done.state.status, "qualified");
    assert.equal(advanceQualifyingTurn(tree, done.state, { text: "¿Qué cubre?", intent: "information" }).action, "answer_catalog");
    assert.equal(advanceQualifyingTurn(tree, done.state, { text: "Sí", intent: "advance" }).action, "idle");
});

test("una respuesta comercial que coincide con P1 se consume en el mismo turno", () => {
    const commercial = structuredClone(tree);
    commercial.questions[0].options = [
        { optionKey: "quote", label: "Quiero una cotización", outcome: "continue", nextQuestionKey: "placa" },
        { optionKey: "advice", label: "Quiero asesoría", outcome: "handoff" },
    ];
    const decision = advanceQualifyingTurn(commercial, null, { text: "Cotización", intent: "advance" });
    assert.equal(decision.action, "ask");
    assert.equal(decision.question.nodeKey, "placa");
    assert.deepEqual(decision.selectedOptionKeys, ["quote"]);
});

test("un inicio comercial vago no salta P1", () => {
    const decision = advanceQualifyingTurn(tree, null, { text: "Quiero avanzar", intent: "advance" });
    assert.equal(decision.action, "ask");
    assert.equal(decision.question.nodeKey, "tipo");
    assert.deepEqual(decision.selectedOptionKeys, []);
});

test("Otro deriva y ninguna salida antigua califica automáticamente", () => {
    const p1 = advanceQualifyingTurn(tree, null, { text: "Quiero cotizar", intent: "advance" });
    assert.equal(advanceQualifyingTurn(tree, p1.state, { text: "2", intent: "answer" }).action, "handoff");
    const legacy = structuredClone(tree);
    legacy.questions[0].options[1].outcome = "end_branch";
    assert.equal(advanceQualifyingTurn(legacy, p1.state, { text: "2", intent: "answer" }).action, "handoff");
});

test("respuesta inválida reformula una vez y luego deriva sin agenda", () => {
    const p1 = advanceQualifyingTurn(tree, null, { text: "Quiero cotizar", intent: "advance" });
    const retry = advanceQualifyingTurn(tree, p1.state, { text: "9", intent: "answer" });
    assert.equal(retry.action, "clarify");
    assert.equal(advanceQualifyingTurn(tree, retry.state, { text: "1 fuera de rango", intent: "answer" }).action, "handoff");
});

test("una pregunta de catálogo intercalada conserva el nodo pendiente", () => {
    const p1 = advanceQualifyingTurn(tree, null, { text: "Quiero cotizar", intent: "advance" });
    const info = advanceQualifyingTurn(tree, p1.state, { text: "¿Qué cubre?", intent: "information" });
    assert.equal(info.action, "answer_catalog");
    assert.deepEqual(info.state, p1.state);
});

test("la IA no puede seleccionar una opción inexistente", () => {
    const p1 = advanceQualifyingTurn(tree, null, { text: "Quiero cotizar", intent: "advance" });
    assert.equal(advanceQualifyingTurn(tree, p1.state, {
        text: "1", intent: "answer", selectedOptionKeys: ["inventada"],
    }).action, "clarify");
});

test("varias opciones con destinos incompatibles piden prioridad", () => {
    const multi = structuredClone(tree);
    multi.questions[0].answerKind = "multi_choice";
    const p1 = advanceQualifyingTurn(multi, null, { text: "Quiero cotizar", intent: "advance" });
    const priority = advanceQualifyingTurn(multi, p1.state, { text: "1, 2", intent: "answer" });
    assert.equal(priority.action, "ask_priority");
    assert.deepEqual(priority.state.pendingOptionKeys, ["auto", "otro"]);
    const p2 = advanceQualifyingTurn(multi, priority.state, { text: "1", intent: "answer" });
    assert.equal(p2.question.nodeKey, "placa");
});

test("una pregunta opcional sigue su salida explícita sin respuesta", () => {
    const optional = structuredClone(tree);
    optional.questions[0].isRequired = false;
    optional.questions[0].fallbackOutcome = "continue";
    optional.questions[0].fallbackQuestionKey = "placa";
    const p1 = advanceQualifyingTurn(optional, null, { text: "Quiero cotizar", intent: "advance" });
    assert.equal(advanceQualifyingTurn(optional, p1.state, { text: "no sé", intent: "answer" }).action, "clarify");
    assert.equal(advanceQualifyingTurn(optional, p1.state, { text: "prefiero no responder", intent: "answer" }).question.nodeKey, "placa");
});

test("un número suelto no completa una pregunta abierta", () => {
    const free = structuredClone(tree);
    free.questions = [{
        nodeKey: "necesidad", question: "Describa su necesidad", isRoot: true, isRequired: true,
        answerKind: "free_text", completionOutcome: "qualify", options: [],
    }];
    const p1 = advanceQualifyingTurn(free, null, { text: "Quiero cotizar", intent: "advance" });
    assert.equal(advanceQualifyingTurn(free, p1.state, { text: "1", intent: "answer" }).action, "clarify");
});

test("sin árbol se permite continuar con los datos de agenda", () => {
    const empty = { config: { enabled: false, maxQuestionsPerConversation: 1 }, questions: [] };
    assert.equal(advanceQualifyingTurn(empty, null, { text: "Agendar", intent: "advance" }).action, "bypass");
});

test("pedir una persona deriva desde cualquier pregunta sin elegir opción ni abrir agenda", () => {
    const first = advanceQualifyingTurn(tree, null, { text: "Quiero hablar con un asesor", intent: "human_request" });
    assert.equal(first.action, "handoff");
    assert.equal(first.state.status, "handoff");
    const p1 = advanceQualifyingTurn(tree, null, { text: "Quiero cotizar", intent: "advance" });
    const middle = advanceQualifyingTurn(tree, p1.state, { text: "Quiero hablar con alguien", intent: "human_request" });
    assert.equal(middle.action, "handoff");
    assert.equal(middle.state.nodeKey, null);
});

// 2026-10-13 (Prodeseg Test): typos, partial labels, numbers and ordinals must
// select the option without a model; ambiguous answers are left undecided.
const { matchQualifyingOptionKeys } = createJiti(import.meta.url)("../../src/domain/bre/qualifyingRuntime.ts");
const insurance = {
    nodeKey: "p1", question: "¿Qué le gustaría proteger?", isRoot: true, isRequired: true, answerKind: "single_choice",
    options: ["Vehicular", "Médico", "De Vida", "Hogar", "Accidentes Personales", "Otro"].map((label, index) => ({
        optionKey: `o${index}`, label, displayOrder: index, outcome: index === 0 ? "continue" : "handoff",
    })),
};

test("errores de escritura y etiquetas parciales eligen la opción correcta", () => {
    for (const [answer, key] of [["vehciul", "o0"], ["veicular", "o0"], ["vehiculo", "o0"], ["vehicul", "o0"],
        ["quiero el seguro vehicular por favor", "o0"], ["accidentes", "o4"], ["accidents personaes", "o4"],
        ["hoagr", "o3"], ["seguro de vida", "o2"], ["medica", "o1"], ["otros", "o5"]]) {
        assert.deepEqual(matchQualifyingOptionKeys(insurance, answer), [key], answer);
    }
});

test("números, «opción N» y ordinales eligen por posición", () => {
    for (const [answer, key] of [["2", "o1"], ["opción 2", "o1"], ["opcion2", "o1"], ["la 2", "o1"],
        ["#3", "o2"], ["la segunda", "o1"], ["el tercero", "o2"]]) {
        assert.deepEqual(matchQualifyingOptionKeys(insurance, answer), [key], answer);
    }
    assert.deepEqual(matchQualifyingOptionKeys(insurance, "9"), []);
});

test("respuestas ambiguas, negadas o ajenas quedan sin decidir (las resuelve el clasificador)", () => {
    for (const answer of ["carro", "apuestas", "no vehicular", "vida y hogar", "quiero info", "una"]) {
        assert.deepEqual(matchQualifyingOptionKeys(insurance, answer), [], answer);
    }
});

test("el motor avanza con un error de escritura en vez de pedir aclaración", () => {
    const tree = { config: { enabled: true, maxQuestionsPerConversation: 1 }, questions: [{ ...insurance, options: insurance.options.map((option) =>
        option.optionKey === "o0" ? { ...option, outcome: "qualify" } : option) }] };
    const started = advanceQualifyingTurn(tree, null, { text: "quiero cotizar", intent: "advance" });
    const decision = advanceQualifyingTurn(tree, started.state, { text: "vehciul", intent: "answer" });
    assert.equal(decision.action, "qualified");
    assert.deepEqual(decision.selectedOptionKeys, ["o0"]);
});

test("el motor registra el camino real del lead para los datos de ruta", () => {
    const pathTree = {
        config: { enabled: true, maxQuestionsPerConversation: 3 },
        questions: [
            {
                nodeKey: "p1", question: "¿Qué seguro necesita?", isRoot: true, isRequired: false,
                answerKind: "single_choice", fallbackOutcome: "continue", fallbackQuestionKey: "p3", options: [
                    { optionKey: "auto", label: "Auto", outcome: "continue", nextQuestionKey: "p2" },
                    { optionKey: "vida", label: "Vida", outcome: "qualify" },
                ],
            },
            {
                nodeKey: "p2", question: "¿Cuál es el modelo del vehículo?", isRoot: false, isRequired: true,
                answerKind: "free_text", completionOutcome: "qualify", options: [],
            },
            {
                nodeKey: "p3", question: "¿Para cuándo lo necesita?", isRoot: false, isRequired: true,
                answerKind: "single_choice", options: [
                    { optionKey: "ya", label: "Esta semana", outcome: "qualify" },
                    { optionKey: "luego", label: "Más adelante", outcome: "handoff" },
                ],
            },
        ],
    };
    const start = advanceQualifyingTurn(pathTree, null, { text: "quiero cotizar", intent: "advance" });
    assert.equal(start.state.path, undefined, "preguntar P1 todavía no es responderla");
    const auto = advanceQualifyingTurn(pathTree, start.state, { text: "1", intent: "answer" });
    assert.deepEqual(auto.state.path, [{ nodeKey: "p1", exit: "option", optionKeys: ["auto"], source: "code" }]);
    const modelo = advanceQualifyingTurn(pathTree, auto.state, { text: "Toyota Corolla 2020", intent: "answer" });
    assert.equal(modelo.state.status, "qualified");
    assert.deepEqual(modelo.state.path, [
        { nodeKey: "p1", exit: "option", optionKeys: ["auto"], source: "code" },
        { nodeKey: "p2", exit: "completion", optionKeys: [], source: "code" },
    ]);

    const skipped = advanceQualifyingTurn(pathTree, start.state, { text: "prefiero no responder", intent: "answer" });
    assert.equal(skipped.state.nodeKey, "p3");
    assert.deepEqual(skipped.state.path, [{ nodeKey: "p1", exit: "fallback", optionKeys: [] }]);

    // Una solicitud abierta antes de que existiera `path` sigue avanzando igual.
    const legacyState = { status: "active", nodeKey: "p3", attempts: 0, pendingOptionKeys: [], captures: {} };
    const legacy = advanceQualifyingTurn(pathTree, legacyState, { text: "esta semana", intent: "answer" });
    assert.equal(legacy.state.status, "qualified");
    assert.deepEqual(legacy.state.path, [{ nodeKey: "p3", exit: "option", optionKeys: ["ya"], source: "code" }]);
});

// GO_STRAIGHT_TO_BRANCH_2026_12_10: lo que solo una rama tiene lleva directo a ella; lo que está en dos se pregunta.
const { inferOptionToward, positionForQuestion } = createJiti(import.meta.url)("../../src/domain/bre/qualifyingRuntime.ts");
const branchTree = {
    config: { enabled: true, maxQuestionsPerConversation: 4 },
    questions: [
        { nodeKey: "p1", question: "¿Comprar o vender?", isRoot: true, isRequired: false, answerKind: "single_choice", options: [
            { optionKey: "comprar", label: "Comprar", outcome: "continue", nextQuestionKey: "p2" },
            { optionKey: "vender", label: "Vender", outcome: "continue", nextQuestionKey: "p3" },
        ] },
        { nodeKey: "p2", question: "¿Qué compra?", isRoot: false, isRequired: false, answerKind: "single_choice", options: [
            { optionKey: "papel", label: "Papel Comercial", outcome: "continue", nextQuestionKey: "monto" },
            { optionKey: "acc", label: "Acciones", outcome: "continue", nextQuestionKey: "monto" },
            { optionKey: "nota", label: "Notas de crédito", outcome: "handoff" },
        ] },
        { nodeKey: "p3", question: "¿Qué vende?", isRoot: false, isRequired: false, answerKind: "single_choice", options: [
            { optionKey: "acc2", label: "Acciones", outcome: "handoff" },
            { optionKey: "bono", label: "Bonos de proveedores", outcome: "qualify" },
        ] },
        { nodeKey: "monto", question: "¿Qué monto?", isRoot: false, isRequired: false, answerKind: "free_text", options: [], completionOutcome: "handoff" },
    ],
};
const p1 = branchTree.questions[0];

test("deduce solo la opción que es la única en llevar a lo que el cliente nombró", () => {
    assert.equal(inferOptionToward(branchTree, p1, "quiero papel comercial")?.optionKey, "comprar");
    assert.equal(inferOptionToward(branchTree, p1, "bonos de proveedores")?.optionKey, "vender");
    assert.equal(inferOptionToward(branchTree, p1, "acciones"), null, "Acciones está en las dos ramas");
    assert.equal(inferOptionToward(branchTree, p1, "no quiero papel comercial"), null, "una negación no deduce nada");
    assert.equal(inferOptionToward(branchTree, { ...p1, answerKind: "multi_choice" }, "papel comercial"), null);
});

test("una afirmación deduce y sigue bajando; lo que nombró sí puede ser la salida", () => {
    const direct = advanceQualifyingTurn(branchTree, null, { text: "quiero vender bonos de proveedores", intent: "advance" });
    assert.equal(direct.state.status, "qualified");
    assert.deepEqual(direct.state.path.map((step) => `${step.nodeKey}:${step.source}`), ["p1:code", "p3:mention"]);
    const inferred = advanceQualifyingTurn(branchTree, null, { text: "me interesan los bonos de proveedores", intent: "advance" });
    assert.deepEqual(inferred.state.path.map((step) => `${step.nodeKey}:${step.source}`), ["p1:inferred", "p3:mention"]);
});

test("una pregunta del cliente lo ubica, pero nunca toma una salida ni la opción de la pregunta en pantalla", () => {
    const asked = positionForQuestion(branchTree, null, "¿qué son las notas de crédito?");
    assert.equal(asked.state.nodeKey, "p2", "solo Comprar tiene notas de crédito");
    assert.deepEqual(asked.state.path.map((step) => `${step.nodeKey}:${step.source}`), ["p1:inferred"]);
    assert.equal(asked.state.status, "active", "Notas de crédito deriva: una pregunta no la elige");

    const onScreen = { status: "active", nodeKey: "p2", attempts: 0, pendingOptionKeys: [], captures: {}, path: [] };
    const same = positionForQuestion(branchTree, onScreen, "¿qué es el papel comercial?");
    assert.equal(same.state.nodeKey, "p2", "preguntar qué es una opción en pantalla no la elige");

    const ambiguous = positionForQuestion(branchTree, null, "¿cuánto pagan por las acciones?");
    assert.equal(ambiguous.state.nodeKey, "p1");
    assert.deepEqual(ambiguous.state.questionMentions, ["¿cuánto pagan por las acciones?"]);
    const sold = advanceQualifyingTurn(branchTree, ambiguous.state, { text: "Vender", intent: "answer", selectedOptionKeys: ["vender"] });
    assert.equal(sold.state.nodeKey, "p3", "Acciones de Vender deriva: lo preguntado nunca toma una salida");
});
