import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { computeCheckoutCharges } = jiti("../../src/domain/billing/checkoutPricing.ts");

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

// "Opción B" fee + IVA (matches public.billing_settings): onboarding "single" = $800 + IVA, iva_rate = 0.15.
const SINGLE_FEE = { code: "single", amountUsd: 800, plusIva: true };
const TWO_PAYMENTS_FEE = { code: "two_payments", amountUsd: 450, plusIva: true };
const IVA = 0.15;

test("Starter monthly + single fee, no discount → subtotal 949 / IVA 120 / total 1069 (matches backfilled 'Test')", () => {
    const c = computeCheckoutCharges({ billingCycle: "monthly", monthlyPriceUsd: 149, onboardingFee: SINGLE_FEE, ivaRate: IVA });
    assert.equal(c.subscriptionAmountUsd, 149);
    assert.equal(c.onboardingTaxUsd, 120);
    assert.equal(c.subtotalUsd, 949);
    assert.equal(c.taxUsd, 120);
    assert.equal(c.totalUsd, 1069);
});

test("Growth monthly + single fee, no discount → subtotal 1349 / total 1469 (matches native 'Steve')", () => {
    const c = computeCheckoutCharges({ billingCycle: "monthly", monthlyPriceUsd: 549, onboardingFee: SINGLE_FEE, ivaRate: IVA });
    assert.equal(c.subtotalUsd, 1349);
    assert.equal(c.taxUsd, 120);
    assert.equal(c.totalUsd, 1469);
});

test("onboarding fee without IVA adds no tax", () => {
    const c = computeCheckoutCharges({ billingCycle: "monthly", monthlyPriceUsd: 149, onboardingFee: { code: "two_payments", amountUsd: 450, plusIva: false }, ivaRate: IVA });
    assert.equal(c.onboardingTaxUsd, 0);
    assert.equal(c.taxUsd, 0);
    assert.equal(c.subtotalUsd, 599);
    assert.equal(c.totalUsd, 599);
});

test("annual cycle derives annual price with the plan discount (Growth 10% → 5929.20 subscription)", () => {
    // 549 × 12 × 0.90 = 5929.20; + 800 onboarding, + 120 IVA
    const c = computeCheckoutCharges({ billingCycle: "annual", monthlyPriceUsd: 549, annualDiscountPercent: 10, onboardingFee: SINGLE_FEE, ivaRate: IVA });
    assert.equal(c.subscriptionAmountUsd, 5929.2);
    assert.equal(c.subtotalUsd, 6729.2);
    assert.equal(c.taxUsd, 120);
    assert.equal(c.totalUsd, 6849.2);
});

test("explicit annual price on the plan overrides the derived one", () => {
    const c = computeCheckoutCharges({ billingCycle: "annual", monthlyPriceUsd: 549, annualDiscountPercent: 10, annualPriceUsd: 5000, onboardingFee: SINGLE_FEE, ivaRate: IVA });
    assert.equal(c.subscriptionAmountUsd, 5000);
    assert.equal(c.totalUsd, 5920);
});

test("annualDiscountPercent is ignored on the monthly cycle", () => {
    const c = computeCheckoutCharges({ billingCycle: "monthly", monthlyPriceUsd: 549, annualDiscountPercent: 10, onboardingFee: SINGLE_FEE, ivaRate: IVA });
    assert.equal(c.subscriptionAmountUsd, 549);
});

test("percent discount on subscription reduces subtotal and total by the same amount", () => {
    // 20% of 549 = 109.80 off
    const c = computeCheckoutCharges({ billingCycle: "monthly", monthlyPriceUsd: 549, onboardingFee: SINGLE_FEE, ivaRate: IVA, discount: { discountType: "percent", value: 20, appliesTo: "subscription" } });
    assert.equal(c.discountAmountUsd, 109.8);
    assert.equal(c.subtotalUsd, 1349 - 109.8);
    assert.equal(c.totalUsd, 1469 - 109.8);
});

test("fixed discount on onboarding is capped at the onboarding amount", () => {
    const c = computeCheckoutCharges({ billingCycle: "monthly", monthlyPriceUsd: 149, onboardingFee: SINGLE_FEE, ivaRate: IVA, discount: { discountType: "fixed_amount", value: 1000, appliesTo: "onboarding" } });
    assert.equal(c.discountAmountUsd, 800); // min(base=800, value=1000)
    assert.equal(c.subtotalUsd, 149); // 949 - 800
});

test("discount clamp can break total = subtotal + tax (why the DB identity check lives only on tax_documents)", () => {
    // Starter monthly + single fee: subtotal base 949, tax 120, initial_total base 1069.
    // A fixed discount of 2000 on initial_total clamps to 1069 → total 0, but subtotal clamps to 0
    // independently while tax stays 120, so total (0) ≠ subtotal + tax (120).
    const c = computeCheckoutCharges({ billingCycle: "monthly", monthlyPriceUsd: 149, onboardingFee: SINGLE_FEE, ivaRate: IVA, discount: { discountType: "fixed_amount", value: 2000, appliesTo: "initial_total" } });
    assert.equal(c.discountAmountUsd, 1069);
    assert.equal(c.totalUsd, 0);
    assert.equal(c.subtotalUsd, 0);
    assert.equal(c.taxUsd, 120);
    assert.notEqual(c.totalUsd, c.subtotalUsd + c.taxUsd);
});

test("descuento fixed sobre suscripción mantiene total = subtotal + IVA", () => {
    const c = computeCheckoutCharges({ billingCycle: "monthly", monthlyPriceUsd: 549, onboardingFee: SINGLE_FEE, ivaRate: IVA, discount: { discountType: "fixed_amount", value: 100, appliesTo: "subscription" } });
    assert.equal(c.discountAmountUsd, 100);
    assert.equal(c.subtotalUsd, 1249); // 549 + 800 - 100
    assert.equal(c.taxUsd, 120);
    assert.equal(c.totalUsd, 1369); // 1249 + 120
});

test("descuento percent sobre onboarding", () => {
    const c = computeCheckoutCharges({ billingCycle: "monthly", monthlyPriceUsd: 149, onboardingFee: SINGLE_FEE, ivaRate: IVA, discount: { discountType: "percent", value: 50, appliesTo: "onboarding" } });
    assert.equal(c.discountAmountUsd, 400); // 50% de 800
    assert.equal(c.subtotalUsd, 549); // 149 + 800 - 400
    assert.equal(c.totalUsd, 669); // 549 + 120
});

test("descuento percent sobre initial_total (aplica a subtotal + IVA)", () => {
    const c = computeCheckoutCharges({ billingCycle: "monthly", monthlyPriceUsd: 149, onboardingFee: SINGLE_FEE, ivaRate: IVA, discount: { discountType: "percent", value: 10, appliesTo: "initial_total" } });
    assert.equal(c.discountAmountUsd, 106.9); // 10% de 1069
    assert.equal(c.totalUsd, 962.1);
    assert.equal(c.subtotalUsd, 842.1);
});

test("solo fee (monthlyPrice 0) sin IVA → total = fee", () => {
    const c = computeCheckoutCharges({ billingCycle: "monthly", monthlyPriceUsd: 0, onboardingFee: { code: "two_payments", amountUsd: 450, plusIva: false }, ivaRate: IVA });
    assert.equal(c.subscriptionAmountUsd, 0);
    assert.equal(c.taxUsd, 0);
    assert.equal(c.subtotalUsd, 450);
    assert.equal(c.totalUsd, 450);
});

test("anual con descuento del plan derivado + descuento sobre 'annual'", () => {
    const c = computeCheckoutCharges({ billingCycle: "annual", monthlyPriceUsd: 549, annualDiscountPercent: 10, onboardingFee: SINGLE_FEE, ivaRate: IVA, discount: { discountType: "percent", value: 10, appliesTo: "annual" } });
    assert.equal(c.subscriptionAmountUsd, 5929.2); // 549 * 12 * 0.9
    assert.equal(c.discountAmountUsd, 592.92); // 10% de 5929.2
    assert.equal(c.subtotalUsd, 6136.28); // 5929.2 + 800 - 592.92
    assert.equal(c.totalUsd, 6256.28); // 6136.28 + 120
});

test("promoción compuesta: onboarding 800→300 y 15% permanente en Starter mensual", () => {
    const c = computeCheckoutCharges({
        billingCycle: "monthly",
        monthlyPriceUsd: 149,
        onboardingFee: SINGLE_FEE,
        ivaRate: IVA,
        discount: {
            discountType: "fixed_amount",
            value: 0,
            appliesTo: "initial_total",
            onboardingPriceUsd: 300,
            recurringPlanDiscountPercent: 15,
        },
    });
    assert.equal(c.listSubscriptionAmountUsd, 149);
    assert.equal(c.subscriptionAmountUsd, 126.65);
    assert.equal(c.recurringDiscountAmountUsd, 22.35);
    assert.equal(c.listOnboardingAmountUsd, 800);
    assert.equal(c.onboardingAmountUsd, 300);
    assert.equal(c.onboardingDiscountAmountUsd, 500);
    assert.equal(c.taxUsd, 45); // IVA se recalcula sobre el precio promocional real, no sobre $800.
    assert.equal(c.discountAmountUsd, 522.35);
    assert.equal(c.totalUsd, 471.65);
});

test("promoción compuesta se suma al ahorro anual del plan sin descontar dos veces el onboarding", () => {
    const c = computeCheckoutCharges({
        billingCycle: "annual",
        monthlyPriceUsd: 549,
        annualDiscountPercent: 10,
        onboardingFee: SINGLE_FEE,
        ivaRate: IVA,
        discount: {
            discountType: "fixed_amount",
            value: 0,
            appliesTo: "initial_total",
            onboardingPriceUsd: 300,
            recurringPlanDiscountPercent: 15,
        },
    });
    assert.equal(c.listSubscriptionAmountUsd, 5929.2); // ya incluye el 10% anual del plan
    assert.equal(c.recurringDiscountAmountUsd, 889.38);
    assert.equal(c.subscriptionAmountUsd, 5039.82);
    assert.equal(c.onboardingAmountUsd, 300);
    assert.equal(c.taxUsd, 45);
    assert.equal(c.totalUsd, 5384.82);
});

// FUNDADOR15/FUNDADOR100 (docs/admin/CODIGOS_DESCUENTO_INTERNOS.md, 2026-11-26): dos
// modalidades de onboarding seleccionables, cada una con su propio monto por cuota —
// a diferencia de onboardingPriceUsd (un solo valor para la modalidad forzada).
const FUNDADOR_OVERRIDES = { single: 300, two_payments: 150 };

test("onboardingFeeOverrides cobra $300 en la modalidad single", () => {
    const c = computeCheckoutCharges({
        billingCycle: "monthly",
        monthlyPriceUsd: 149,
        onboardingFee: SINGLE_FEE,
        ivaRate: IVA,
        discount: { discountType: "fixed_amount", value: 0, appliesTo: "initial_total", recurringPlanDiscountPercent: 15, onboardingFeeOverrides: FUNDADOR_OVERRIDES },
    });
    assert.equal(c.subscriptionAmountUsd, 126.65);
    assert.equal(c.onboardingAmountUsd, 300);
    assert.equal(c.onboardingDiscountAmountUsd, 500);
    assert.equal(c.taxUsd, 45);
    assert.equal(c.totalUsd, 471.65); // primera mensualidad + onboarding completo en un pago
});

test("onboardingFeeOverrides cobra $150 por cuota en la modalidad two_payments (no $450)", () => {
    const c = computeCheckoutCharges({
        billingCycle: "monthly",
        monthlyPriceUsd: 149,
        onboardingFee: TWO_PAYMENTS_FEE,
        ivaRate: IVA,
        discount: { discountType: "fixed_amount", value: 0, appliesTo: "initial_total", recurringPlanDiscountPercent: 15, onboardingFeeOverrides: FUNDADOR_OVERRIDES },
    });
    assert.equal(c.subscriptionAmountUsd, 126.65);
    assert.equal(c.listOnboardingAmountUsd, 450);
    assert.equal(c.onboardingAmountUsd, 150); // la cuota, no el monto de lista de two_payments
    assert.equal(c.onboardingDiscountAmountUsd, 300);
    assert.equal(c.taxUsd, 22.5);
    assert.equal(c.totalUsd, 299.15); // primera mensualidad + 1ra cuota de onboarding; la 2da ($172.50) se cobra después, aparte
});

test("onboardingFeeOverrides gana sobre onboardingPriceUsd cuando ambos están presentes", () => {
    const c = computeCheckoutCharges({
        billingCycle: "monthly",
        monthlyPriceUsd: 149,
        onboardingFee: TWO_PAYMENTS_FEE,
        ivaRate: IVA,
        discount: { discountType: "fixed_amount", value: 0, appliesTo: "initial_total", onboardingPriceUsd: 999, onboardingFeeOverrides: FUNDADOR_OVERRIDES },
    });
    assert.equal(c.onboardingAmountUsd, 150);
});

test("sin entrada para el fee.code elegido, onboardingFeeOverrides cae a onboardingPriceUsd", () => {
    const c = computeCheckoutCharges({
        billingCycle: "monthly",
        monthlyPriceUsd: 149,
        onboardingFee: SINGLE_FEE,
        ivaRate: IVA,
        discount: { discountType: "fixed_amount", value: 0, appliesTo: "initial_total", onboardingPriceUsd: 700, onboardingFeeOverrides: { two_payments: 150 } },
    });
    assert.equal(c.onboardingAmountUsd, 700);
});
