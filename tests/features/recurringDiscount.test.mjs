/**
 * Descuento recurrente (2026-10-26): misma regla que close_due_billing_periods()
 * en SQL. Ver supabase/functions/_shared/recurring-discount.ts.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { resolveRecurringDiscount } = jiti("../../supabase/functions/_shared/recurring-discount.ts");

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

test("SIMPLIA100 (total scope, no end) zeroes plan and extras", () => {
    const result = resolveRecurringDiscount(
        { code: "SIMPLIA100", recurring_plan_discount_percent: 100, recurring_discount_scope: "total" },
        "2026-11-12T18:57:19Z", 1099, 35.5,
    );
    assert.deepEqual(result, { code: "SIMPLIA100", percent: 100, scope: "total", listTotalUsd: 1134.5, discountAmountUsd: 1134.5, netBaseUsd: 0, netTotalUsd: 0 });
});

test("PRODESEG4 applies to periods starting before its end date and stops after", () => {
    const snapshot = { code: "PRODESEG4", recurring_plan_discount_percent: 100, recurring_discount_scope: "total", recurring_ends_at: "2027-02-26T00:00:00Z" };
    assert.equal(resolveRecurringDiscount(snapshot, "2027-02-17T21:48:20Z", 1099, 0).netTotalUsd, 0);
    const after = resolveRecurringDiscount(snapshot, "2027-03-17T21:48:20Z", 1099, 0);
    assert.equal(after.netTotalUsd, 1099);
    assert.equal(after.discountAmountUsd, 0);
    assert.equal(after.code, null);
});

test("FUNDADOR15 (base scope) discounts only the plan, never the extras", () => {
    const result = resolveRecurringDiscount(
        { code: "FUNDADOR15", recurring_plan_discount_percent: 15 },
        "2026-11-01T00:00:00Z", 549, 40,
    );
    assert.equal(result.scope, "base");
    assert.equal(result.discountAmountUsd, 82.35);
    assert.equal(result.netTotalUsd, 506.65);
});

test("no snapshot means no discount", () => {
    const result = resolveRecurringDiscount(null, "2026-11-01T00:00:00Z", 149, 0);
    assert.equal(result.discountAmountUsd, 0);
    assert.equal(result.netTotalUsd, 149);
});
