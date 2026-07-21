import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { computePeriodCharges } = jiti("../../src/domain/billing/pricing.ts");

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

// Plan terms from the "Opción B" pricing model (IVA included, client pays
// their own OpenAI usage — never part of these charges).
const STARTER = { basePriceUsd: 149, includedLeads: 30, extraLeadPriceUsd: 4.5, includedWhatsappMessages: 200, extraWhatsappMessagePriceUsd: 0.05 };
const GROWTH = { basePriceUsd: 549, includedLeads: 150, extraLeadPriceUsd: 4, includedWhatsappMessages: 1200, extraWhatsappMessagePriceUsd: 0.04 };
const SCALE = { basePriceUsd: 1099, includedLeads: 350, extraLeadPriceUsd: 3.5, includedWhatsappMessages: 3000, extraWhatsappMessagePriceUsd: 0.035 };

test("usage below both quotas bills only the base price", () => {
    const charges = computePeriodCharges(STARTER, { qualifiedLeads: 12, whatsappMessages: 80 });
    assert.equal(charges.extraLeads, 0);
    assert.equal(charges.extraWhatsappMessages, 0);
    assert.equal(charges.totalUsd, 149);
});

test("usage exactly at both quotas bills only the base price", () => {
    const charges = computePeriodCharges(GROWTH, { qualifiedLeads: 150, whatsappMessages: 1200 });
    assert.equal(charges.extraLeads, 0);
    assert.equal(charges.extraWhatsappMessages, 0);
    assert.equal(charges.totalUsd, 549);
});

test("Growth with 160 SQLs bills 10 extras at $4.00", () => {
    const charges = computePeriodCharges(GROWTH, { qualifiedLeads: 160, whatsappMessages: 0 });
    assert.equal(charges.extraLeads, 10);
    assert.equal(charges.leadExtrasAmountUsd, 40);
    assert.equal(charges.totalUsd, 589);
});

test("Starter WhatsApp overage bills per message at $0.05", () => {
    const charges = computePeriodCharges(STARTER, { qualifiedLeads: 10, whatsappMessages: 350 });
    assert.equal(charges.extraWhatsappMessages, 150);
    assert.equal(charges.whatsappExtrasAmountUsd, 7.5);
    assert.equal(charges.totalUsd, 156.5);
});

test("combined SQL + WhatsApp overage adds both to the total", () => {
    // Scale: 400 SQLs → 50 × $3.50 = $175; 4000 msgs → 1000 × $0.035 = $35
    const charges = computePeriodCharges(SCALE, { qualifiedLeads: 400, whatsappMessages: 4000 });
    assert.equal(charges.leadExtrasAmountUsd, 175);
    assert.equal(charges.whatsappExtrasAmountUsd, 35);
    assert.equal(charges.totalUsd, 1309);
});

test("WhatsApp fractional cents are rounded to cents", () => {
    // 3 extra messages × $0.035 = $0.105 → $0.11 (banker-free simple rounding)
    const charges = computePeriodCharges(SCALE, { qualifiedLeads: 0, whatsappMessages: 3003 });
    assert.equal(charges.extraWhatsappMessages, 3);
    assert.equal(charges.whatsappExtrasAmountUsd, 0.11);
    assert.equal(charges.totalUsd, 1099.11);
});

test("negative or fractional usage is clamped safely", () => {
    const charges = computePeriodCharges(STARTER, { qualifiedLeads: -5, whatsappMessages: 25.9 });
    assert.equal(charges.qualifiedLeads, 0);
    assert.equal(charges.whatsappMessages, 25);
    assert.equal(charges.totalUsd, 149);
});

test("option B breakpoint sanity: Starter crosses Growth base at 119 SQLs (leads only)", () => {
    // Leads-only crossover: 149 + (x-30)×4.50 ≥ 549 ⇒ x ≥ 118.9. The doc's
    // "~108 SQLs" figure is lower because its calculator also adds the
    // WhatsApp overage that typically accompanies more SQLs.
    const starterAt118 = computePeriodCharges(STARTER, { qualifiedLeads: 118, whatsappMessages: 0 }).totalUsd;
    const starterAt119 = computePeriodCharges(STARTER, { qualifiedLeads: 119, whatsappMessages: 0 }).totalUsd;
    assert.ok(starterAt118 < 549, `Starter@118 (${starterAt118}) should beat Growth base`);
    assert.ok(starterAt119 >= 549, `Starter@119 (${starterAt119}) should reach Growth base`);
});

test("uso exactamente en la cuota → 0 excedentes, total = base", () => {
    const c = computePeriodCharges(STARTER, { qualifiedLeads: 30, whatsappMessages: 200 });
    assert.equal(c.extraLeads, 0);
    assert.equal(c.extraWhatsappMessages, 0);
    assert.equal(c.totalUsd, 149);
});

test("uso cero → total = base del plan", () => {
    assert.equal(computePeriodCharges(STARTER, { qualifiedLeads: 0, whatsappMessages: 0 }).totalUsd, 149);
});

test("excedente grande en leads y whatsapp (Growth)", () => {
    const GROWTH = { basePriceUsd: 549, includedLeads: 150, extraLeadPriceUsd: 4.0, includedWhatsappMessages: 1200, extraWhatsappMessagePriceUsd: 0.04 };
    const c = computePeriodCharges(GROWTH, { qualifiedLeads: 350, whatsappMessages: 2000 });
    assert.equal(c.extraLeads, 200);
    assert.equal(c.leadExtrasAmountUsd, 800); // 200 * 4.0
    assert.equal(c.extraWhatsappMessages, 800);
    assert.equal(c.whatsappExtrasAmountUsd, 32); // 800 * 0.04
    assert.equal(c.totalUsd, 1381); // 549 + 800 + 32
});

test("uso negativo/fraccional se clampa (floor + max 0)", () => {
    const c = computePeriodCharges(STARTER, { qualifiedLeads: -5, whatsappMessages: 250.9 });
    assert.equal(c.qualifiedLeads, 0);
    assert.equal(c.whatsappMessages, 250); // floor(250.9)
    assert.equal(c.extraLeads, 0);
    assert.equal(c.extraWhatsappMessages, 50); // 250 - 200
    assert.equal(c.whatsappExtrasAmountUsd, 2.5); // 50 * 0.05
    assert.equal(c.totalUsd, 151.5); // 149 + 2.5
});
