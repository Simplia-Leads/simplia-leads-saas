import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    RECURRING_DUNNING_V2,
    resolveRecurringDunning,
} = jiti("../../src/domain/billing/recurringDunning.ts");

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

const DAY = 86_400_000;
const DUE = "2026-08-01T05:00:00.000Z"; // 00:00 en America/Guayaquil.
const at = (days) => new Date(new Date(DUE).getTime() + days * DAY);

test("la política oficial v2 queda fijada en D-7/D-3/D-1 y D+1/D+3/D+5", () => {
    assert.deepEqual(RECURRING_DUNNING_V2.preventiveDaysBefore, [7, 3, 1]);
    assert.deepEqual(RECURRING_DUNNING_V2.collectionDaysAfter, [1, 3, 5]);
    assert.equal(RECURRING_DUNNING_V2.pastDueAfterDays, 1);
    assert.equal(RECURRING_DUNNING_V2.suspendAfterDays, 8);
});

for (const [days, eventCode, templateCode] of [
    [-7, "upcoming_d7", "COB-01"],
    [-3, "upcoming_d3", "COB-02"],
    [-1, "upcoming_d1", "COB-03"],
    [0, "due_d0", "COB-04"],
    [1, "overdue_d1", "COB-05"],
    [3, "overdue_d3", "COB-06"],
    [5, "overdue_d5", "COB-07"],
    [8, "suspended_d8", "COB-08"],
]) {
    test(`D${days >= 0 ? "+" : ""}${days} resuelve ${templateCode}`, () => {
        const result = resolveRecurringDunning({
            periodEnd: DUE,
            paymentStatus: "pending",
            now: at(days),
        });
        assert.equal(result.daysFromDue, days);
        assert.equal(result.eventCode, eventCode);
        assert.equal(result.templateCode, templateCode);
        assert.equal(result.shouldNotify, true);
    });
}

test("D+1 marca past_due y D+8 suspende", () => {
    assert.equal(resolveRecurringDunning({ periodEnd: DUE, paymentStatus: "pending", now: at(1) }).subscriptionAction, "mark_past_due");
    assert.equal(resolveRecurringDunning({ periodEnd: DUE, paymentStatus: "pending", now: at(8) }).subscriptionAction, "suspend");
});

test("D+15 y D+30 crean hitos internos sin correo al cliente", () => {
    const d15 = resolveRecurringDunning({ periodEnd: DUE, paymentStatus: "pending", now: at(15) });
    const d30 = resolveRecurringDunning({ periodEnd: DUE, paymentStatus: "pending", now: at(30) });
    assert.equal(d15.eventCode, "case_d15");
    assert.equal(d15.shouldNotify, false);
    assert.equal(d30.eventCode, "case_d30");
    assert.equal(d30.shouldNotify, false);
});

test("paid y waived detienen correo, reintento y transición", () => {
    for (const paymentStatus of ["paid", "waived"]) {
        const result = resolveRecurringDunning({
            periodEnd: DUE,
            paymentStatus,
            now: at(30),
            paymentRail: "payphone_tokenized",
            cardFailureClass: "soft",
        });
        assert.equal(result.stage, "settled");
        assert.equal(result.shouldNotify, false);
        assert.equal(result.eligibleForCardRetry, false);
        assert.equal(result.subscriptionAction, "none");
    }
});

test("un hold pausa correo, suspensión y reintento sin reiniciar el calendario", () => {
    const result = resolveRecurringDunning({
        periodEnd: DUE,
        paymentStatus: "pending",
        now: at(8),
        isOnHold: true,
        paymentRail: "payphone_tokenized",
        cardFailureClass: "soft",
    });
    assert.equal(result.daysFromDue, 8);
    assert.equal(result.shouldNotify, false);
    assert.equal(result.subscriptionAction, "none");
    assert.equal(result.eligibleForCardRetry, false);
});

test("solo un rechazo blando tokenizado habilita reintento D+1/D+3/D+5", () => {
    for (const day of [1, 3, 5]) {
        const soft = resolveRecurringDunning({
            periodEnd: DUE,
            paymentStatus: "pending",
            now: at(day),
            paymentRail: "payphone_tokenized",
            cardFailureClass: "soft",
        });
        assert.equal(soft.eligibleForCardRetry, true);
    }

    for (const failure of ["hard", "unknown"]) {
        const result = resolveRecurringDunning({
            periodEnd: DUE,
            paymentStatus: "pending",
            now: at(1),
            paymentRail: "payphone_tokenized",
            cardFailureClass: failure,
        });
        assert.equal(result.eligibleForCardRetry, false);
    }
});

test("los días se calculan por fecha local de Ecuador, no por fracciones UTC", () => {
    const beforeLocalMidnight = "2026-08-02T04:59:59.000Z";
    const afterLocalMidnight = "2026-08-02T05:00:00.000Z";
    assert.equal(resolveRecurringDunning({ periodEnd: DUE, paymentStatus: "pending", now: beforeLocalMidnight }).daysFromDue, 0);
    assert.equal(resolveRecurringDunning({ periodEnd: DUE, paymentStatus: "pending", now: afterLocalMidnight }).daysFromDue, 1);
});
