/**
 * Costo estimado del asistente (2026-10-26): fórmula parametrizable, rutas de
 * preguntas filtro y recomendaciones. Ver supabase/functions/_shared/bot-cost-estimate.ts.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const cost = jiti("../../supabase/functions/_shared/bot-cost-estimate.ts");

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

const option = (optionKey, outcome, nextQuestionKey = null) => ({ optionKey, label: optionKey, outcome, nextQuestionKey });
const question = (nodeKey, options, isRoot = false) => ({ nodeKey, question: nodeKey, isRoot, isRequired: true, answerKind: "single_choice", options });
const tree = {
    config: { enabled: true, maxQuestionsPerConversation: 4 },
    questions: [
        question("p1", [option("a", "continue", "p2"), option("b", "handoff")], true),
        question("p2", [option("vida", "qualify"), option("medico", "continue", "p3")]),
        question("p3", [option("yo", "qualify")]),
    ],
};

test("qualifying path lengths count questions to an agenda exit", () => {
    assert.deepEqual(cost.qualifyingPathLengths(tree), { shortest: 2, longest: 3 });
    assert.deepEqual(cost.qualifyingPathLengths({ ...tree, config: { ...tree.config, enabled: false } }), { shortest: 0, longest: 0 });
    assert.deepEqual(cost.qualifyingPathLengths(null), { shortest: 0, longest: 0 });
});

test("cost per lead is (short + long) / 2 × multiplier × cost per message", () => {
    const estimate = cost.estimateBotCost({ promptChars: 40000, hasCatalog: false, catalogItems: 0, tree });
    assert.equal(estimate.shortestMessages, 7);
    assert.equal(estimate.longestMessages, 9);
    const expected = ((7 + 9) / 2) * 1.5 * estimate.costPerMessageUsd;
    assert.ok(Math.abs(estimate.costPerLeadUsd - expected) < 1e-12);
    assert.ok(estimate.costPerMessageUsd > 0 && estimate.costPerMessageUsd < 0.05);
});

test("catalog and a bigger prompt make each message cost more", () => {
    const base = cost.estimateBotCost({ promptChars: 20000, hasCatalog: false, catalogItems: 0, tree: null });
    const withCatalog = cost.estimateBotCost({ promptChars: 20000, hasCatalog: true, catalogItems: 5, tree: null });
    const bigger = cost.estimateBotCost({ promptChars: 80000, hasCatalog: false, catalogItems: 0, tree: null });
    assert.ok(withCatalog.costPerMessageUsd > base.costPerMessageUsd);
    assert.ok(withCatalog.longestMessages > base.longestMessages);
    assert.ok(bigger.costPerMessageUsd > base.costPerMessageUsd);
});

test("pricing overrides apply only to valid numbers and update the result", () => {
    const pricing = cost.resolveBotCostPricing({ model: "otro-modelo", inputUsdPerMillion: 0.8, outputUsdPerMillion: "x", leadMultiplier: -1 });
    assert.equal(pricing.model, "otro-modelo");
    assert.equal(pricing.inputUsdPerMillion, 0.8);
    assert.equal(pricing.outputUsdPerMillion, cost.DEFAULT_BOT_COST_PRICING.outputUsdPerMillion);
    assert.equal(pricing.leadMultiplier, cost.DEFAULT_BOT_COST_PRICING.leadMultiplier);
    const input = { promptChars: 40000, hasCatalog: false, catalogItems: 0, tree: null };
    assert.ok(cost.estimateBotCost(input, pricing).costPerMessageUsd > cost.estimateBotCost(input).costPerMessageUsd);
});

test("recommendations follow what drives the cost", () => {
    const heavy = cost.estimateBotCost({ promptChars: 90000, hasCatalog: true, catalogItems: 50, tree: {
        config: { enabled: true, maxQuestionsPerConversation: 5 },
        questions: [
            question("q1", [option("x", "continue", "q2")], true),
            question("q2", [option("x", "continue", "q3")]),
            question("q3", [option("x", "continue", "q4")]),
            question("q4", [option("x", "qualify")]),
        ],
    } });
    assert.equal(heavy.recommendations.length, 3);
    const light = cost.estimateBotCost({ promptChars: 20000, hasCatalog: false, catalogItems: 0, tree: null });
    assert.equal(light.recommendations.length, 1);
    assert.match(light.recommendations[0], /liviana/);
});

test("exchange rates are overridable, USD stays 1 and invalid codes are ignored", () => {
    const pricing = cost.resolveBotCostPricing({ exchangeRates: { MXN: 20, usd: 5, EUR: -1, USD: 3 } });
    assert.equal(pricing.exchangeRates.MXN, 20);
    assert.equal(pricing.exchangeRates.USD, 1);
    assert.equal(pricing.exchangeRates.EUR, cost.DEFAULT_EXCHANGE_RATES.EUR);
    assert.equal(pricing.exchangeRates.usd, undefined);
    assert.equal(cost.estimateBotCost({ promptChars: 1000, hasCatalog: false, catalogItems: 0, tree: null }, pricing).exchangeRates.MXN, 20);
});
