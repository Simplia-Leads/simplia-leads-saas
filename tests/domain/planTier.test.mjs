import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    isFeatureLockedForTier,
    resolvePlanTierFromAccessStatus,
} = jiti("../../src/domain/billing/planTier.ts");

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

test("isFeatureLockedForTier locks every trial-gated feature only for trial", () => {
    for (const feature of ["meta_ads_insights", "meta_capi", "website_channel", "assistant_config"]) {
        assert.equal(isFeatureLockedForTier("trial", feature), true);
        assert.equal(isFeatureLockedForTier("paid", feature), false);
    }
});

test("resolvePlanTierFromAccessStatus treats only trial_active as trial", () => {
    assert.equal(resolvePlanTierFromAccessStatus("trial_active"), "trial");
    for (const status of ["onboarding", "activation_pending", "payment_due", "payment_review", "active", "past_due", "suspended", "canceled"]) {
        assert.equal(resolvePlanTierFromAccessStatus(status), "paid");
    }
    assert.equal(resolvePlanTierFromAccessStatus(null), "paid");
    assert.equal(resolvePlanTierFromAccessStatus(undefined), "paid");
});
