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
