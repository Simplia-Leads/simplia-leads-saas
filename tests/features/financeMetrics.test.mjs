import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    monthlyEquivalentUsd,
    computeMrrArrSnapshot,
    computeRevenueTrend,
    computeReceivablesAging,
    computeSubscriptionDistribution,
    computeTrialFunnel,
    computeUsageAndDiscountImpact,
    computeTaxDocumentStatus,
} = jiti("../../supabase/functions/_shared/finance-metrics.ts");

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

// ---------------------------------------------------------------------
// monthlyEquivalentUsd
// ---------------------------------------------------------------------
test("monthlyEquivalentUsd: monthly cycle returns the price as-is", () => {
    const value = monthlyEquivalentUsd({ billingCycle: "monthly", monthlyPriceUsd: 499, annualPriceUsd: null, annualDiscountPercent: 0 });
    assert.equal(value, 499);
});

test("monthlyEquivalentUsd: annual with annualPriceUsd present uses it directly", () => {
    const value = monthlyEquivalentUsd({ billingCycle: "annual", monthlyPriceUsd: 499, annualPriceUsd: 4800, annualDiscountPercent: 20 });
    assert.equal(value, 400); // 4800 / 12, discount ignored on purpose
});

test("monthlyEquivalentUsd: annual without annualPriceUsd falls back to monthly*12*(1-discount/100)/12", () => {
    const value = monthlyEquivalentUsd({ billingCycle: "annual", monthlyPriceUsd: 500, annualPriceUsd: null, annualDiscountPercent: 10 });
    assert.equal(value, 450); // 500*12*0.9/12 = 450
});

test("monthlyEquivalentUsd: annualDiscountPercent 0 with no annualPriceUsd equals monthly*12/12", () => {
    const value = monthlyEquivalentUsd({ billingCycle: "annual", monthlyPriceUsd: 300, annualPriceUsd: null, annualDiscountPercent: 0 });
    assert.equal(value, 300);
});

// ---------------------------------------------------------------------
// computeMrrArrSnapshot
// ---------------------------------------------------------------------
test("computeMrrArrSnapshot: 0 subscriptions returns all zeros, no NaN/Infinity", () => {
    const snapshot = computeMrrArrSnapshot([]);
    assert.deepEqual(snapshot, {
        mrrUsd: 0,
        listMrrUsd: 0,
        recurringDiscountsUsd: 0,
        arrUsd: 0,
        activeOrganizationsCount: 0,
        monthlyCycleCount: 0,
        annualCycleCount: 0,
        averageRevenuePerAccountUsd: 0,
    });
});

test("computeMrrArrSnapshot: only non-active subscriptions produce MRR 0", () => {
    const subs = [
        { organizationId: "a", status: "past_due", billingCycle: "monthly", monthlyPriceUsd: 100, annualPriceUsd: null, annualDiscountPercent: 0 },
        { organizationId: "b", status: "suspended", billingCycle: "monthly", monthlyPriceUsd: 200, annualPriceUsd: null, annualDiscountPercent: 0 },
        { organizationId: "c", status: "canceled", billingCycle: "monthly", monthlyPriceUsd: 300, annualPriceUsd: null, annualDiscountPercent: 0 },
    ];
    assert.equal(computeMrrArrSnapshot(subs).mrrUsd, 0);
});

test("computeMrrArrSnapshot: mixes monthly and annual correctly and ARR = MRR*12", () => {
    const subs = [
        { organizationId: "a", status: "active", billingCycle: "monthly", monthlyPriceUsd: 100, annualPriceUsd: null, annualDiscountPercent: 0 },
        { organizationId: "b", status: "active", billingCycle: "annual", monthlyPriceUsd: 100, annualPriceUsd: 1200, annualDiscountPercent: 0 },
    ];
    const snapshot = computeMrrArrSnapshot(subs);
    assert.equal(snapshot.mrrUsd, 200); // 100 + (1200/12)
    assert.equal(snapshot.arrUsd, 2400);
    assert.equal(snapshot.monthlyCycleCount, 1);
    assert.equal(snapshot.annualCycleCount, 1);
});

test("computeMrrArrSnapshot: averageRevenuePerAccountUsd with one active org equals its own MRR", () => {
    const subs = [{ organizationId: "a", status: "active", billingCycle: "monthly", monthlyPriceUsd: 149, annualPriceUsd: null, annualDiscountPercent: 0 }];
    assert.equal(computeMrrArrSnapshot(subs).averageRevenuePerAccountUsd, 149);
});

// ---------------------------------------------------------------------
// computeRevenueTrend
// ---------------------------------------------------------------------
test("computeRevenueTrend: empty array returns empty array", () => {
    assert.deepEqual(computeRevenueTrend([]), []);
});

test("computeRevenueTrend: two periods in the same ISO week aggregate into one point", () => {
    const periods = [
        { periodEnd: "2026-08-17T10:00:00Z", basePriceUsd: 100, extrasAmountUsd: 10, whatsappExtrasAmountUsd: 5, totalAmountUsd: 115, paymentStatus: "paid" },
        { periodEnd: "2026-08-19T10:00:00Z", basePriceUsd: 200, extrasAmountUsd: 0, whatsappExtrasAmountUsd: 0, totalAmountUsd: 200, paymentStatus: "pending" },
    ];
    const points = computeRevenueTrend(periods);
    assert.equal(points.length, 1);
    assert.equal(points[0].totalBilledUsd, 315);
    assert.equal(points[0].totalCollectedUsd, 115); // only the paid one
    assert.equal(points[0].periodsClosedCount, 2);
});

test("computeRevenueTrend: periods in different ISO weeks produce two ascending points", () => {
    const periods = [
        { periodEnd: "2026-08-24T10:00:00Z", basePriceUsd: 50, extrasAmountUsd: 0, whatsappExtrasAmountUsd: 0, totalAmountUsd: 50, paymentStatus: "pending" },
        { periodEnd: "2026-08-10T10:00:00Z", basePriceUsd: 50, extrasAmountUsd: 0, whatsappExtrasAmountUsd: 0, totalAmountUsd: 50, paymentStatus: "pending" },
    ];
    const points = computeRevenueTrend(periods);
    assert.equal(points.length, 2);
    assert.ok(points[0].weekStart < points[1].weekStart);
});

test("computeRevenueTrend: range filters out periods outside it without creating empty buckets", () => {
    const periods = [
        { periodEnd: "2026-01-05T00:00:00Z", basePriceUsd: 10, extrasAmountUsd: 0, whatsappExtrasAmountUsd: 0, totalAmountUsd: 10, paymentStatus: "pending" },
        { periodEnd: "2026-08-05T00:00:00Z", basePriceUsd: 20, extrasAmountUsd: 0, whatsappExtrasAmountUsd: 0, totalAmountUsd: 20, paymentStatus: "pending" },
    ];
    const points = computeRevenueTrend(periods, { fromIso: "2026-06-01T00:00:00Z" });
    assert.equal(points.length, 1);
    assert.equal(points[0].totalBilledUsd, 20);
});

test("computeRevenueTrend: invalid periodEnd is discarded without throwing", () => {
    const points = computeRevenueTrend([
        { periodEnd: "not-a-date", basePriceUsd: 10, extrasAmountUsd: 0, whatsappExtrasAmountUsd: 0, totalAmountUsd: 10, paymentStatus: "pending" },
    ]);
    assert.deepEqual(points, []);
});

// ---------------------------------------------------------------------
// computeReceivablesAging
// ---------------------------------------------------------------------
const AGING_ASOF = "2026-09-03T00:00:00Z";

function agingPeriod(daysAgo, overrides = {}) {
    const periodEnd = new Date(new Date(AGING_ASOF).getTime() - daysAgo * 86_400_000).toISOString();
    return {
        id: `p-${daysAgo}`,
        organizationId: overrides.organizationId ?? "org-1",
        organizationName: overrides.organizationName ?? "Negocio Uno",
        periodEnd,
        totalAmountUsd: overrides.totalAmountUsd ?? 100,
        paymentStatus: overrides.paymentStatus ?? "pending",
    };
}

test("computeReceivablesAging: 0 pending periods leaves every bucket at 0", () => {
    const result = computeReceivablesAging([], AGING_ASOF);
    assert.equal(result.totalOutstandingUsd, 0);
    assert.equal(result.totalOutstandingCount, 0);
    assert.ok(result.buckets.every((bucket) => bucket.totalUsd === 0 && bucket.count === 0));
    assert.deepEqual(result.byOrganization, []);
});

test("computeReceivablesAging: exact bucket boundaries (7/8/15/16/30/31) land in the right bucket", () => {
    const boundaries = [
        [0, "0-7 días"], [7, "0-7 días"],
        [8, "8-15 días"], [15, "8-15 días"],
        [16, "16-30 días"], [30, "16-30 días"],
        [31, "31-60 días"], [60, "31-60 días"],
        [61, "61+ días"],
    ];
    for (const [days, expectedLabel] of boundaries) {
        const result = computeReceivablesAging([agingPeriod(days, { organizationId: `o-${days}` })], AGING_ASOF);
        const hitBucket = result.buckets.find((bucket) => bucket.count === 1);
        assert.equal(hitBucket.label, expectedLabel, `day ${days} should land in ${expectedLabel}`);
    }
});

test("computeReceivablesAging: paid/waived periods are excluded even if old", () => {
    const result = computeReceivablesAging([
        agingPeriod(90, { paymentStatus: "paid" }),
        agingPeriod(90, { paymentStatus: "waived", organizationId: "org-2" }),
    ], AGING_ASOF);
    assert.equal(result.totalOutstandingCount, 0);
});

test("computeReceivablesAging: two pending periods for the same org sum into one row", () => {
    const result = computeReceivablesAging([
        agingPeriod(10, { organizationId: "org-x", totalAmountUsd: 100 }),
        agingPeriod(20, { organizationId: "org-x", totalAmountUsd: 50 }),
    ], AGING_ASOF);
    assert.equal(result.byOrganization.length, 1);
    assert.equal(result.byOrganization[0].totalOutstandingUsd, 150);
    assert.equal(result.byOrganization[0].periodsCount, 2);
});

// ---------------------------------------------------------------------
// computeSubscriptionDistribution
// ---------------------------------------------------------------------
test("computeSubscriptionDistribution: 0 subscriptions returns the 4 status keys at 0", () => {
    const result = computeSubscriptionDistribution([]);
    assert.deepEqual(result.byStatus, { active: 0, past_due: 0, suspended: 0, canceled: 0 });
    assert.deepEqual(result.byPlan, []);
    assert.deepEqual(result.topByMrr, []);
});

test("computeSubscriptionDistribution: topN larger than active count returns all without duplicating", () => {
    const subs = [
        { organizationId: "a", organizationName: "A", status: "active", billingCycle: "monthly", monthlyPriceUsd: 100, annualPriceUsd: null, annualDiscountPercent: 0, planCode: "starter", planName: "Starter" },
    ];
    const result = computeSubscriptionDistribution(subs, 10);
    assert.equal(result.topByMrr.length, 1);
});

test("computeSubscriptionDistribution: mrrUsd ties resolve deterministically by organization name", () => {
    const subs = [
        { organizationId: "b", organizationName: "Zeta", status: "active", billingCycle: "monthly", monthlyPriceUsd: 100, annualPriceUsd: null, annualDiscountPercent: 0, planCode: "starter", planName: "Starter" },
        { organizationId: "a", organizationName: "Alfa", status: "active", billingCycle: "monthly", monthlyPriceUsd: 100, annualPriceUsd: null, annualDiscountPercent: 0, planCode: "starter", planName: "Starter" },
    ];
    const result = computeSubscriptionDistribution(subs, 10);
    assert.deepEqual(result.topByMrr.map((row) => row.organizationName), ["Alfa", "Zeta"]);
});

// ---------------------------------------------------------------------
// computeTrialFunnel
// ---------------------------------------------------------------------
test("computeTrialFunnel: 0 trials yields conversionRate null, never 0%", () => {
    const result = computeTrialFunnel([]);
    assert.equal(result.conversionRate, null);
    assert.equal(result.totalTrials, 0);
});

test("computeTrialFunnel: only converted yields conversionRate 1", () => {
    const result = computeTrialFunnel([{ status: "converted" }, { status: "converted" }]);
    assert.equal(result.conversionRate, 1);
});

test("computeTrialFunnel: only expired yields conversionRate 0", () => {
    const result = computeTrialFunnel([{ status: "expired" }]);
    assert.equal(result.conversionRate, 0);
});

test("computeTrialFunnel: intermediate statuses do not affect the conversion rate", () => {
    const result = computeTrialFunnel([
        { status: "onboarding" }, { status: "trial_active" }, { status: "payment_review" },
        { status: "converted" }, { status: "expired" },
    ]);
    assert.equal(result.conversionRate, 0.5);
    assert.equal(result.totalTrials, 5);
});

// ---------------------------------------------------------------------
// computeUsageAndDiscountImpact
// ---------------------------------------------------------------------
test("computeUsageAndDiscountImpact: totalIncluded 0 never divides by zero", () => {
    const result = computeUsageAndDiscountImpact(
        [{ includedQualifiedLeads: 0, qualifiedLeadsCount: 0, extraLeads: 0, extrasAmountUsd: 0, includedWhatsappMessages: 0, whatsappMessagesCount: 0, extraWhatsappMessages: 0, whatsappExtrasAmountUsd: 0 }],
        [],
        [],
    );
    assert.equal(result.leads.utilizationPercent, 0);
    assert.equal(result.whatsapp.utilizationPercent, 0);
});

test("computeUsageAndDiscountImpact: snapshot without amountUsd does not count as a discount", () => {
    const result = computeUsageAndDiscountImpact([], [{ organizationId: "a", discountCode: null, discountLabel: null, amountUsd: 0 }], []);
    assert.equal(result.totalInitialDiscountUsd, 0);
    assert.equal(result.organizationsWithDiscountCount, 0);
});

test("computeUsageAndDiscountImpact: maxRedemptions null yields utilizationPercent null", () => {
    const result = computeUsageAndDiscountImpact([], [], [{ id: "d1", code: "PROMO", label: "Promo", isActive: true, redeemedCount: 5, maxRedemptions: null }]);
    assert.equal(result.catalog[0].utilizationPercent, null);
});

test("computeUsageAndDiscountImpact: redeemedCount equal to maxRedemptions is exactly 100%", () => {
    const result = computeUsageAndDiscountImpact([], [], [{ id: "d1", code: "PROMO", label: "Promo", isActive: true, redeemedCount: 10, maxRedemptions: 10 }]);
    assert.equal(result.catalog[0].utilizationPercent, 100);
});

// ---------------------------------------------------------------------
// computeTaxDocumentStatus
// ---------------------------------------------------------------------
test("computeTaxDocumentStatus: 0 documents yields oldestPendingIssueAt null", () => {
    const result = computeTaxDocumentStatus([]);
    assert.equal(result.oldestPendingIssueAt, null);
    assert.equal(result.totalPendingIssueCount, 0);
});

test("computeTaxDocumentStatus: all issued yields totalPendingIssueCount 0", () => {
    const result = computeTaxDocumentStatus([
        { status: "issued", documentType: "invoice", totalUsd: 100, createdAt: "2026-08-01T00:00:00Z" },
        { status: "sent", documentType: "invoice", totalUsd: 100, createdAt: "2026-08-02T00:00:00Z" },
    ]);
    assert.equal(result.totalPendingIssueCount, 0);
    assert.equal(result.counts.issued, 1);
    assert.equal(result.counts.sent, 1);
});

test("computeTaxDocumentStatus: non-numeric totalUsd does not break the sum", () => {
    const result = computeTaxDocumentStatus([
        { status: "pending_issue", documentType: "invoice", totalUsd: Number.NaN, createdAt: "2026-08-01T00:00:00Z" },
    ]);
    assert.equal(result.totalPendingIssueUsd, 0);
    assert.equal(result.totalPendingIssueCount, 1);
});

test("computeMrrArrSnapshot: recurring discounts make MRR net and are reported apart", () => {
    const sub = (organizationId, recurringDiscountPercent) => ({
        organizationId, status: "active", billingCycle: "monthly", monthlyPriceUsd: 1099,
        annualPriceUsd: null, annualDiscountPercent: 0, recurringDiscountPercent,
    });
    const snapshot = computeMrrArrSnapshot([sub("simplia100", 100), sub("fundador15", 15), sub("full", 0)]);
    assert.equal(snapshot.listMrrUsd, 3297);
    assert.equal(snapshot.mrrUsd, 0 + 934.15 + 1099);
    assert.equal(snapshot.recurringDiscountsUsd, 1099 + 164.85);
    assert.equal(snapshot.arrUsd, Math.round(snapshot.mrrUsd * 12 * 100) / 100);
});
