import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { resolveRecurringDunning } = jiti("../../src/domain/billing/recurringDunning.ts");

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

// Espejo PURO de la política de morosidad/recordatorios que corren los crons SQL
// (notify_due_billing_periods / suspend_overdue_subscriptions). Config default de la
// migración 20260721120000: past_due_after_days=5, suspend_after_days=15, reminder_days=[0,3,7,12].
const CONFIG = { pastDueAfterDays: 5, suspendAfterDays: 15, reminderDays: [0, 3, 7, 12] };
const DAY = 86_400_000;
const at = (periodEnd, daysLater) => new Date(new Date(periodEnd).getTime() + daysLater * DAY);
const PERIOD_END = "2026-07-01T00:00:00.000Z";

test("un período pagado no recuerda ni suspende, sin importar la fecha", () => {
    const r = resolveRecurringDunning({ periodEnd: PERIOD_END, paymentStatus: "paid", now: at(PERIOD_END, 30) }, CONFIG);
    assert.equal(r.shouldRemind, false);
    assert.equal(r.subscriptionAction, "none");
});

test("un período condonado (waived) tampoco acciona", () => {
    const r = resolveRecurringDunning({ periodEnd: PERIOD_END, paymentStatus: "waived", now: at(PERIOD_END, 30) }, CONFIG);
    assert.equal(r.shouldRemind, false);
    assert.equal(r.subscriptionAction, "none");
});

test("día 0 (cierre): recuerda, aún no past_due", () => {
    const r = resolveRecurringDunning({ periodEnd: PERIOD_END, paymentStatus: "pending", now: at(PERIOD_END, 0) }, CONFIG);
    assert.equal(r.overdueDays, 0);
    assert.equal(r.shouldRemind, true);
    assert.equal(r.subscriptionAction, "none");
});

test("día 3: recuerda (está en reminder_days), aún no past_due", () => {
    const r = resolveRecurringDunning({ periodEnd: PERIOD_END, paymentStatus: "pending", now: at(PERIOD_END, 3) }, CONFIG);
    assert.equal(r.shouldRemind, true);
    assert.equal(r.subscriptionAction, "none");
});

test("día 2: NO recuerda (no está en reminder_days)", () => {
    const r = resolveRecurringDunning({ periodEnd: PERIOD_END, paymentStatus: "pending", now: at(PERIOD_END, 2) }, CONFIG);
    assert.equal(r.shouldRemind, false);
    assert.equal(r.subscriptionAction, "none");
});

test("día 5: past_due (>= past_due_after_days)", () => {
    const r = resolveRecurringDunning({ periodEnd: PERIOD_END, paymentStatus: "pending", now: at(PERIOD_END, 5) }, CONFIG);
    assert.equal(r.overdueDays, 5);
    assert.equal(r.subscriptionAction, "mark_past_due");
});

test("día 7: sigue past_due y recuerda", () => {
    const r = resolveRecurringDunning({ periodEnd: PERIOD_END, paymentStatus: "pending", now: at(PERIOD_END, 7) }, CONFIG);
    assert.equal(r.shouldRemind, true);
    assert.equal(r.subscriptionAction, "mark_past_due");
});

test("día 15: suspende (>= suspend_after_days)", () => {
    const r = resolveRecurringDunning({ periodEnd: PERIOD_END, paymentStatus: "pending", now: at(PERIOD_END, 15) }, CONFIG);
    assert.equal(r.overdueDays, 15);
    assert.equal(r.subscriptionAction, "suspend");
});

test("día 20: suspendido tiene prioridad sobre past_due", () => {
    const r = resolveRecurringDunning({ periodEnd: PERIOD_END, paymentStatus: "pending", now: at(PERIOD_END, 20) }, CONFIG);
    assert.equal(r.subscriptionAction, "suspend");
});

test("antes del cierre (now < periodEnd): nada", () => {
    const r = resolveRecurringDunning({ periodEnd: PERIOD_END, paymentStatus: "pending", now: at(PERIOD_END, -3) }, CONFIG);
    assert.equal(r.overdueDays, 0);
    assert.equal(r.shouldRemind, false);
    assert.equal(r.subscriptionAction, "none");
});

test("overdueDays cuenta días completos (fracción del día 3 sigue siendo día 3)", () => {
    const now = new Date(new Date(PERIOD_END).getTime() + 3 * DAY + DAY / 2); // 3.5 días
    const r = resolveRecurringDunning({ periodEnd: PERIOD_END, paymentStatus: "pending", now }, CONFIG);
    assert.equal(r.overdueDays, 3);
    assert.equal(r.shouldRemind, true);
});
