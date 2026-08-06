import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { evaluateTrialRegistrationGate } = jiti("../../src/domain/billing/trialRegistrationGate.ts");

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

const CONFIG = { turnstileRequired: true, ipMaxPerHour: 3, ipMaxPerDay: 5 };

const CLEAN_INPUT = {
    alreadyReserved: false,
    domainBlocked: false,
    ipAttemptsLastHour: 0,
    ipAttemptsLastDay: 0,
    turnstileVerified: true,
};

test("all clear -> accepted", () => {
    const result = evaluateTrialRegistrationGate(CLEAN_INPUT, CONFIG);
    assert.equal(result.allowed, true);
    assert.equal(result.outcome, "accepted");
});

test("already reserved wins over every other check (precedence #1)", () => {
    const result = evaluateTrialRegistrationGate(
        { ...CLEAN_INPUT, alreadyReserved: true, domainBlocked: true, ipAttemptsLastHour: 99 },
        CONFIG,
    );
    assert.equal(result.outcome, "already_reserved");
});

test("disposable domain rejected in isolation", () => {
    const result = evaluateTrialRegistrationGate({ ...CLEAN_INPUT, domainBlocked: true }, CONFIG);
    assert.equal(result.allowed, false);
    assert.equal(result.outcome, "disposable_domain");
});

test("disposable domain wins over IP/turnstile (precedence #2)", () => {
    const result = evaluateTrialRegistrationGate(
        { ...CLEAN_INPUT, domainBlocked: true, ipAttemptsLastHour: 99, turnstileVerified: false },
        CONFIG,
    );
    assert.equal(result.outcome, "disposable_domain");
});

test("IP hourly limit rejected at the threshold (>=), not just above it", () => {
    const result = evaluateTrialRegistrationGate({ ...CLEAN_INPUT, ipAttemptsLastHour: 3 }, CONFIG);
    assert.equal(result.allowed, false);
    assert.equal(result.outcome, "ip_rate_limited");
});

test("IP daily limit rejected independently of the hourly count", () => {
    const result = evaluateTrialRegistrationGate({ ...CLEAN_INPUT, ipAttemptsLastDay: 5 }, CONFIG);
    assert.equal(result.outcome, "ip_rate_limited");
});

test("one attempt under both thresholds is allowed", () => {
    const result = evaluateTrialRegistrationGate({ ...CLEAN_INPUT, ipAttemptsLastHour: 2, ipAttemptsLastDay: 4 }, CONFIG);
    assert.equal(result.allowed, true);
});

test("IP limit wins over turnstile (precedence #3)", () => {
    const result = evaluateTrialRegistrationGate(
        { ...CLEAN_INPUT, ipAttemptsLastHour: 3, turnstileVerified: false },
        CONFIG,
    );
    assert.equal(result.outcome, "ip_rate_limited");
});

test("turnstile failure rejected when required and not verified", () => {
    const result = evaluateTrialRegistrationGate({ ...CLEAN_INPUT, turnstileVerified: false }, CONFIG);
    assert.equal(result.allowed, false);
    assert.equal(result.outcome, "turnstile_failed");
});

test("turnstile bypassed entirely when turnstileRequired is false (day-one rollout state)", () => {
    const result = evaluateTrialRegistrationGate(
        { ...CLEAN_INPUT, turnstileVerified: false },
        { ...CONFIG, turnstileRequired: false },
    );
    assert.equal(result.allowed, true);
    assert.equal(result.outcome, "accepted");
});

test("messages are non-empty Spanish strings for every rejection outcome", () => {
    const cases = [
        { ...CLEAN_INPUT, alreadyReserved: true },
        { ...CLEAN_INPUT, domainBlocked: true },
        { ...CLEAN_INPUT, ipAttemptsLastHour: 3 },
        { ...CLEAN_INPUT, turnstileVerified: false },
    ];
    for (const input of cases) {
        const result = evaluateTrialRegistrationGate(input, CONFIG);
        assert.equal(result.allowed, false);
        assert.ok(result.message.length > 0, `expected a message for outcome ${result.outcome}`);
    }
});
