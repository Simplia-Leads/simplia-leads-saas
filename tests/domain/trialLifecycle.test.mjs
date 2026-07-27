import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { hasOperationalDashboardAccess, resolveTrialLifecycle } = jiti("../../src/domain/billing/trialLifecycle.ts");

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

const CONFIG = { onboardingHours: 168, trialHours: 120, paymentGraceHours: 25 };
const START = "2026-07-01T00:00:00.000Z";
const hoursAfter = (hours) => new Date(new Date(START).getTime() + hours * 3_600_000);

test("onboarding remains available before 168 hours", () => {
    const result = resolveTrialLifecycle({ now: hoursAfter(167), onboardingStartedAt: START }, CONFIG);
    assert.equal(result.status, "onboarding");
    assert.equal(result.accessAllowed, true);
    assert.equal(result.cleanupEligible, false);
});

test("onboarding is blocked and cleanup eligible at exactly 168 hours", () => {
    const result = resolveTrialLifecycle({ now: hoursAfter(168), onboardingStartedAt: START }, CONFIG);
    assert.equal(result.status, "onboarding");
    assert.equal(result.accessAllowed, false);
    assert.equal(result.cleanupEligible, true);
    assert.equal(result.remainingMs, 0);
});

test("activation pending pauses onboarding expiry", () => {
    const result = resolveTrialLifecycle({
        now: hoursAfter(400),
        onboardingStartedAt: START,
        activationRequestedAt: hoursAfter(100),
    }, CONFIG);
    assert.equal(result.status, "activation_pending");
    assert.equal(result.accessAllowed, true);
    assert.equal(result.cleanupEligible, false);
});

test("activation pending never presents the dashboard as active", () => {
    assert.equal(hasOperationalDashboardAccess({
        status: "activation_pending",
        accessAllowed: true,
    }), false);
});

test("only an active trial or paid operational state presents the dashboard as active", () => {
    assert.equal(hasOperationalDashboardAccess({ status: "trial_active", accessAllowed: true }), true);
    assert.equal(hasOperationalDashboardAccess({ status: "active", accessAllowed: true }), true);
    assert.equal(hasOperationalDashboardAccess({ status: "past_due", accessAllowed: true }), true);
    assert.equal(hasOperationalDashboardAccess({ status: "trial_active", accessAllowed: false }), false);
});

test("trial remains active before 120 hours", () => {
    const result = resolveTrialLifecycle({
        now: hoursAfter(119),
        trialStartedAt: START,
    }, CONFIG);
    assert.equal(result.status, "trial_active");
    assert.equal(result.accessAllowed, true);
});

test("trial blocks at exactly 120 hours and opens 25 hour payment grace", () => {
    const result = resolveTrialLifecycle({
        now: hoursAfter(120),
        trialStartedAt: START,
    }, CONFIG);
    assert.equal(result.status, "payment_due");
    assert.equal(result.accessAllowed, false);
    assert.equal(result.remainingMs, 25 * 3_600_000);
});

test("payment review pauses cleanup after grace", () => {
    const result = resolveTrialLifecycle({
        now: hoursAfter(200),
        trialStartedAt: START,
        paymentUnderReview: true,
    }, CONFIG);
    assert.equal(result.status, "payment_review");
    assert.equal(result.cleanupEligible, false);
});

test("an early payment review does not cut the active trial short", () => {
    const result = resolveTrialLifecycle({
        now: hoursAfter(20),
        trialStartedAt: START,
        paymentUnderReview: true,
    }, CONFIG);
    assert.equal(result.status, "trial_active");
    assert.equal(result.accessAllowed, true);
    assert.equal(result.cleanupEligible, false);
});

test("an early approved payment converts immediately to active", () => {
    const result = resolveTrialLifecycle({
        now: hoursAfter(20),
        trialStartedAt: START,
        converted: true,
    }, CONFIG);
    assert.equal(result.status, "active");
    assert.equal(result.accessAllowed, true);
    assert.equal(result.cleanupEligible, false);
});

test("a rejected payment can open a fresh 25 hour grace", () => {
    const rejectionTime = hoursAfter(160);
    const result = resolveTrialLifecycle({
        now: rejectionTime,
        trialStartedAt: START,
        paymentGraceEndsAt: hoursAfter(185),
        paymentUnderReview: false,
    }, CONFIG);
    assert.equal(result.status, "payment_due");
    assert.equal(result.remainingMs, 25 * 3_600_000);
    assert.equal(result.cleanupEligible, false);
});

test("an administrative onboarding extension replaces the original 168 hour limit", () => {
    const result = resolveTrialLifecycle({
        now: hoursAfter(180),
        onboardingStartedAt: START,
        onboardingDueAt: hoursAfter(192),
    }, CONFIG);
    assert.equal(result.status, "onboarding");
    assert.equal(result.accessAllowed, true);
    assert.equal(result.remainingMs, 12 * 3_600_000);
});

test("trial is cleanup eligible at exactly 145 hours", () => {
    const result = resolveTrialLifecycle({
        now: hoursAfter(145),
        trialStartedAt: START,
    }, CONFIG);
    assert.equal(result.status, "payment_due");
    assert.equal(result.cleanupEligible, true);
});
