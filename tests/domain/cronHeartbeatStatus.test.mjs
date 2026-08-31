import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { computeCronHeartbeatStatus } = jiti("../../src/domain/ops/cronHeartbeatStatus.ts");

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

const NOW = new Date("2026-08-31T12:00:00.000Z").getTime();
const minutesAgo = (minutes) => new Date(NOW - minutes * 60_000).toISOString();

test("nunca corrió (sin last_started_at ni last_success_at) es never_run", () => {
    const status = computeCronHeartbeatStatus(
        { expected_interval_minutes: 5, last_started_at: null, last_success_at: null, consecutive_failures: 0 },
        NOW,
    );
    assert.equal(status, "never_run");
});

test("último éxito reciente y sin fallos consecutivos es ok", () => {
    const status = computeCronHeartbeatStatus(
        { expected_interval_minutes: 5, last_started_at: minutesAgo(2), last_success_at: minutesAgo(2), consecutive_failures: 0 },
        NOW,
    );
    assert.equal(status, "ok");
});

test("sin heartbeat exitoso hace más del triple del intervalo esperado es stale", () => {
    const status = computeCronHeartbeatStatus(
        { expected_interval_minutes: 5, last_started_at: minutesAgo(20), last_success_at: minutesAgo(20), consecutive_failures: 0 },
        NOW,
    );
    assert.equal(status, "stale");
});

test("exactamente en el límite (3x) todavía no es stale — la comparación es estrictamente mayor", () => {
    const status = computeCronHeartbeatStatus(
        { expected_interval_minutes: 5, last_started_at: minutesAgo(15), last_success_at: minutesAgo(15), consecutive_failures: 0 },
        NOW,
    );
    assert.equal(status, "ok");
});

test("3 o más fallos consecutivos es failing, incluso con éxito reciente", () => {
    const status = computeCronHeartbeatStatus(
        { expected_interval_minutes: 5, last_started_at: minutesAgo(1), last_success_at: minutesAgo(1), consecutive_failures: 3 },
        NOW,
    );
    assert.equal(status, "failing");
});

test("failing gana sobre stale cuando ambas condiciones se cumplen", () => {
    const status = computeCronHeartbeatStatus(
        { expected_interval_minutes: 5, last_started_at: minutesAgo(30), last_success_at: null, consecutive_failures: 5 },
        NOW,
    );
    assert.equal(status, "failing");
});

test("sin last_success_at pero con last_started_at reciente usa ese como referencia (job corriendo, aún no terminó)", () => {
    const status = computeCronHeartbeatStatus(
        { expected_interval_minutes: 5, last_started_at: minutesAgo(1), last_success_at: null, consecutive_failures: 0 },
        NOW,
    );
    assert.equal(status, "ok");
});
