/**
 * Paridad entre src/domain/bre/qualifyingTree.ts (frontend) y
 * supabase/functions/_shared/qualifying-tree.ts (Deno).
 *
 * Existen dos copias porque Deno no puede importar de `src/`. La divergencia
 * peligrosa es asimétrica: si el frontend valida MENOS que el backend, el
 * negocio ve un árbol "guardado" que la Edge Function rechaza; si valida MÁS,
 * la UI bloquea configuraciones perfectamente válidas. Y si el render difiere,
 * el árbol que se le muestra al negocio no es el que recorre el bot.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontend = jiti("../../src/domain/bre/qualifyingTree.ts");
const backend = jiti("../../supabase/functions/_shared/qualifying-tree.ts");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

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

const opt = (overrides = {}) => ({ optionKey: "op", label: "Opción", outcome: "end_branch", ...overrides });

const valido = () => ({
    config: { enabled: true, maxQuestionsPerConversation: 3 },
    questions: [
        {
            nodeKey: "tipo", question: "¿Qué tipo de crédito le interesa?", isRoot: true, isRequired: true,
            answerKind: "single_choice", displayOrder: 0,
            options: [
                opt({ optionKey: "prendario", label: "Prendario", outcome: "continue", nextQuestionKey: "prenda",
                      captureVariable: "producto_interes", captureValue: "Crédito Prendario" }),
                opt({ optionKey: "auto", label: "Automotriz", outcome: "end_branch",
                      captureVariable: "producto_interes", captureValue: "Crédito Automotriz" }),
            ],
        },
        {
            nodeKey: "prenda", question: "¿Qué tipo de prenda va a dejar?", isRoot: false, isRequired: false,
            answerKind: "single_choice", displayOrder: 1,
            options: [
                opt({ optionKey: "joyas", label: "Joyas de oro", outcome: "end_branch" }),
                opt({ optionKey: "electro", label: "Electrodomésticos", outcome: "disqualify" }),
            ],
        },
    ],
});

const conCiclo = () => {
    const tree = valido();
    tree.questions[1].options[0] = opt({ optionKey: "joyas", label: "Joyas de oro", outcome: "continue", nextQuestionKey: "tipo" });
    return tree;
};

const conHuerfano = () => {
    const tree = valido();
    tree.questions.push({
        nodeKey: "suelta", question: "¿Pregunta desconectada?", isRoot: false, isRequired: false,
        answerKind: "free_text", displayOrder: 5, options: [],
    });
    return tree;
};

const abierto = () => ({
    config: { enabled: true, maxQuestionsPerConversation: 2 },
    questions: [
        {
            nodeKey: "necesidad", question: "¿Qué necesitas resolver?", isRoot: true, isRequired: true,
            answerKind: "free_text", captureVariable: "necesidad_principal", nextQuestionKey: "urgencia",
            displayOrder: 0, options: [],
        },
        {
            nodeKey: "urgencia", question: "¿Para cuándo lo necesitas?", isRoot: false, isRequired: false,
            answerKind: "single_choice", displayOrder: 1,
            options: [opt({ optionKey: "ya", label: "Cuanto antes" }), opt({ optionKey: "mes", label: "Este mes" })],
        },
    ],
});

const roto = () => {
    const tree = valido();
    tree.questions[0].options[0].nextQuestionKey = "inexistente";
    tree.questions[1].options = [opt({ optionKey: "solo", label: "Única" })];
    tree.questions[0].isRoot = false;
    return tree;
};

const FIXTURES = [
    ["desactivado", frontend.emptyQualifyingTree()],
    ["válido", valido()],
    ["con ciclo", conCiclo()],
    ["con huérfano", conHuerfano()],
    ["pregunta abierta encadenada", abierto()],
    ["roto de varias formas", roto()],
    ["activado y vacío", { config: { enabled: true, maxQuestionsPerConversation: 3 }, questions: [] }],
];

for (const [label, tree] of FIXTURES) {
    test(`validateQualifyingTree paridad: ${label}`, () => {
        assert.deepEqual(frontend.validateQualifyingTree(tree), backend.validateQualifyingTree(tree));
    });

    test(`buildQualifyingTreeBlock paridad: ${label}`, () => {
        assert.equal(frontend.buildQualifyingTreeBlock(tree), backend.buildQualifyingTreeBlock(tree));
    });

    test(`orden y profundidad paridad: ${label}`, () => {
        assert.deepEqual(
            frontend.orderQualifyingQuestions(tree.questions).map((q) => q.nodeKey),
            backend.orderQualifyingQuestions(tree.questions).map((q) => q.nodeKey),
        );
        assert.equal(frontend.qualifyingTreeDepth(tree.questions), backend.qualifyingTreeDepth(tree.questions));
        assert.deepEqual(frontend.findQualifyingCycles(tree.questions), backend.findQualifyingCycles(tree.questions));
    });
}

const SLUGS = ["¿Qué tipo de crédito le interesa?", "  ", "Ñandú & Cía.", "A".repeat(80)];
for (const value of SLUGS) {
    test(`slugifyNodeKey paridad: ${JSON.stringify(value.slice(0, 20))}`, () => {
        assert.equal(frontend.slugifyNodeKey(value), backend.slugifyNodeKey(value));
    });
}

test("las constantes y la lista blanca de capturas coinciden", () => {
    assert.equal(frontend.QUALIFYING_MAX_DEPTH, backend.QUALIFYING_MAX_DEPTH);
    assert.equal(frontend.QUALIFYING_MAX_NODES, backend.QUALIFYING_MAX_NODES);
    assert.equal(frontend.QUALIFYING_MIN_OPTIONS, backend.QUALIFYING_MIN_OPTIONS);
    assert.equal(frontend.QUALIFYING_MAX_OPTIONS, backend.QUALIFYING_MAX_OPTIONS);
    // La lista blanca es también un contrato con el prompt y con n8n: solo
    // admite variables que el prompt ya declara.
    assert.deepEqual(
        [...frontend.QUALIFYING_CAPTURE_VARIABLES],
        [...backend.QUALIFYING_CAPTURE_VARIABLES],
    );
});

test("el espejo declara de dónde viene", () => {
    const mirror = readFileSync(path.join(root, "supabase/functions/_shared/qualifying-tree.ts"), "utf8");
    assert.match(mirror, /ESPEJO EXACTO de src\/domain\/bre\/qualifyingTree\.ts/);
});

// Sedes, producto y migración (2026-12-20): sus pruebas viven aparte y se registran aquí.
await import("./qualifyingLocationsParity.test.mjs");
// SQL calificado v3: la regla en sus tres copias y su registro en Postgres.
await import("./qualificationSqlV3.test.mjs");
// Pantallas de «Qué preguntar antes» (2026-12-21).
await import("./qualifyingScreens.test.mjs");
