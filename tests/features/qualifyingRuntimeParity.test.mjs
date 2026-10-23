import assert from "node:assert/strict";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const browser = jiti("../../src/domain/bre/qualifyingRuntime.ts");
const server = jiti("../../supabase/functions/_shared/qualifying-runtime.ts");

const tree = {
    config: { enabled: true, maxQuestionsPerConversation: 1 },
    questions: [{
        nodeKey: "tipo", question: "¿Qué necesita?", isRoot: true, isRequired: true,
        answerKind: "single_choice", options: [
            { optionKey: "a", label: "Primero", outcome: "qualify" },
            { optionKey: "b", label: "Segundo", outcome: "handoff" },
        ],
    }],
};

test("el runtime de navegador y Edge decide igual", () => {
    const turns = [
        { text: "Quiero cotizar", intent: "advance" },
        { text: "9", intent: "answer" },
        { text: "1", intent: "answer" },
    ];
    let frontend = null;
    let backend = null;
    for (const turn of turns) {
        const left = browser.advanceQualifyingTurn(tree, frontend, turn);
        const right = server.advanceQualifyingTurn(tree, backend, turn);
        assert.deepEqual(left, right);
        frontend = left.state;
        backend = right.state;
    }
});

test("la primera respuesta consume solo una opción real de la P1 configurada", () => {
    const arbitraryTree = {
        config: { enabled: true, maxQuestionsPerConversation: 2 },
        questions: [{
            nodeKey: "modalidad", question: "¿Qué modalidad necesita?", isRoot: true, isRequired: true,
            answerKind: "single_choice", options: [
                { optionKey: "audit", label: "Auditoría técnica", outcome: "continue", nextQuestionKey: "urgencia" },
                { optionKey: "training", label: "Capacitación del equipo", outcome: "qualify" },
            ],
        }, {
            nodeKey: "urgencia", question: "¿Qué prioridad tiene?", isRoot: false, isRequired: true,
            answerKind: "single_choice", options: [
                { optionKey: "normal", label: "Planificada", outcome: "qualify" },
            ],
        }],
    };
    const turn = { text: "Necesito una auditoría técnica", intent: "advance", selectedOptionKeys: ["audit"] };
    const frontend = browser.advanceQualifyingTurn(arbitraryTree, null, turn);
    const backend = server.advanceQualifyingTurn(arbitraryTree, null, turn);
    assert.deepEqual(frontend, backend);
    assert.equal(frontend.action, "ask");
    assert.equal(frontend.question?.nodeKey, "urgencia");
    assert.deepEqual(frontend.selectedOptionKeys, ["audit"]);
});

test("un inicio sin opción válida no omite la P1", () => {
    const result = browser.advanceQualifyingTurn(tree, null,
        { text: "Quiero conocer más", intent: "advance", selectedOptionKeys: [] });
    assert.equal(result.action, "ask");
    assert.equal(result.question?.nodeKey, "tipo");
    assert.deepEqual(result.selectedOptionKeys, []);
});
