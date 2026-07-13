import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { computeExtraLeads, formatUsageLabel } = jiti("../../src/features/admin/model/types.ts");
const { SUBSCRIPTION_STATUS_LABELS, REVIEW_STATUS_LABELS } = jiti("../../src/features/admin/model/statusLabels.ts");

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

test("usage label reads 'X de Y'", () => {
    assert.equal(formatUsageLabel({ currentPeriodQualifiedLeads: 37, includedQualifiedLeads: 150 }), "37 de 150");
});

test("extra leads never go negative", () => {
    assert.equal(computeExtraLeads({ currentPeriodQualifiedLeads: 10, includedQualifiedLeads: 20 }), 0);
    assert.equal(computeExtraLeads({ currentPeriodQualifiedLeads: 20, includedQualifiedLeads: 20 }), 0);
    assert.equal(computeExtraLeads({ currentPeriodQualifiedLeads: 33, includedQualifiedLeads: 20 }), 13);
});

test("every subscription status has a Spanish label", () => {
    for (const status of ["active", "past_due", "suspended", "canceled"]) {
        assert.equal(typeof SUBSCRIPTION_STATUS_LABELS[status], "string");
        assert.ok(SUBSCRIPTION_STATUS_LABELS[status].length > 0);
    }
});

test("every technical review status has a Spanish label", () => {
    for (const status of ["pending_review", "in_review", "approved", "rejected"]) {
        assert.equal(typeof REVIEW_STATUS_LABELS[status], "string");
        assert.ok(REVIEW_STATUS_LABELS[status].length > 0);
    }
});
