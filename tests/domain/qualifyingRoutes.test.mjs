import assert from 'node:assert/strict';
import test from 'node:test';
import createJiti from 'jiti';

const { enumerateQualifyingRoutes } = createJiti(import.meta.url)(
    '../../src/domain/bre/qualifyingRoutes.ts');

const tree = {
    config: { enabled: true, maxQuestionsPerConversation: 1 },
    questions: [
        { nodeKey: 'tipo', question: '¿Qué seguro busca?', isRoot: true,
            isRequired: true, answerKind: 'single_choice', options: [
                { optionKey: 'auto', label: 'Auto', outcome: 'continue', nextQuestionKey: 'cobertura' },
                { optionKey: 'otro', label: 'Otro', outcome: 'handoff' },
            ] },
        { nodeKey: 'cobertura', question: '¿Qué cobertura?', isRoot: false,
            isRequired: true, answerKind: 'single_choice', options: [
                { optionKey: 'total', label: 'Total', outcome: 'qualify' },
                { optionKey: 'ninguna', label: 'Ninguna', outcome: 'disqualify' },
            ] },
    ],
};

test('la vista privada enumera solo las ramas conectadas y sus resultados', () => {
    const result = enumerateQualifyingRoutes(tree);
    assert.equal(result.truncated, false);
    assert.deepEqual(result.routes.map((route) => [route.steps.map((step) => step.answer), route.result]), [
        [['Auto', 'Total'], 'qualify'],
        [['Auto', 'Ninguna'], 'disqualify'],
        [['Otro'], 'handoff'],
    ]);
});

test('un ciclo heredado se muestra como derivación y no cuelga el simulador', () => {
    const cyclic = structuredClone(tree);
    cyclic.questions[1].options[0] = { optionKey: 'loop', label: 'Volver', outcome: 'continue', nextQuestionKey: 'tipo' };
    const result = enumerateQualifyingRoutes(cyclic);
    assert.equal(result.routes[0].result, 'handoff');
});
