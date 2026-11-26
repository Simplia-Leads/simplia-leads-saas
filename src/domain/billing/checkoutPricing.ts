/**
 * Checkout / initial-payment pricing — pure domain, no React/Supabase.
 *
 * Mirrors EXACTLY the arithmetic in the `createCheckoutIntent` action of the
 * `payments-onboarding-api` Edge Function (supabase/functions/payments-onboarding-api/index.ts).
 * That is the amount a business pays ONCE at `/checkout` before registering:
 * the first subscription charge + the onboarding fee (+ its IVA) − an optional discount.
 *
 * Kept here as the single tested source of truth for that math. Plan prices already
 * include IVA (15%); the checkout only adds IVA on the onboarding fee (`plus_iva`).
 *
 * ⚠️ Discount clamp asymmetry: `subtotal` and `total` are each independently clamped to
 * ≥ 0 (`Math.max(0, …)`). A discount large enough to drive one below zero (e.g. a
 * `fixed_amount` discount on `initial_total` exceeding the subtotal) makes
 * `total ≠ subtotal + tax`. This is why the DB hardening enforces the
 * `total = subtotal + tax` identity ONLY on `tax_documents` (the issued fiscal doc),
 * never on `checkout_intents` / `payment_intents`. See `computeCheckoutCharges` test
 * "discount clamp can break total = subtotal + tax".
 */

export type DiscountType = "percent" | "fixed_amount";
export type DiscountAppliesTo = "onboarding" | "subscription" | "annual" | "initial_total";
export type CheckoutBillingCycle = "monthly" | "annual";

export interface CheckoutDiscount {
  discountType: DiscountType;
  value: number;
  appliesTo: DiscountAppliesTo;
  /** Precio promocional final del onboarding, antes de IVA. Null/undefined conserva el precio normal. */
  onboardingPriceUsd?: number | null;
  /** Descuento permanente sobre la base del plan (no sobre excedentes). */
  recurringPlanDiscountPercent?: number;
  /** Override de monto por cuota de onboarding, por fee-option-code (ej. {"single": 300, "two_payments": 150}).
   * Cuando trae una entrada para `OnboardingFeeTerms.code`, gana sobre `onboardingPriceUsd`. */
  onboardingFeeOverrides?: Record<string, number> | null;
}

export interface OnboardingFeeTerms {
  /** fee_option_code (ej. "single", "two_payments"): clave de onboardingFeeOverrides. */
  code: string;
  amountUsd: number;
  plusIva: boolean;
}

export interface CheckoutPricingInput {
  billingCycle: CheckoutBillingCycle;
  monthlyPriceUsd: number;
  /** Plan's explicit annual price; when 0/undefined it is derived from the monthly price. */
  annualPriceUsd?: number;
  /** Plan's annual discount percent (0–100), applied only on the annual cycle. */
  annualDiscountPercent?: number;
  onboardingFee: OnboardingFeeTerms;
  /** IVA rate as a fraction, e.g. 0.15. Applied only to the onboarding fee when `plus_iva`. */
  ivaRate: number;
  discount?: CheckoutDiscount | null;
}

export interface CheckoutCharges {
  listSubscriptionAmountUsd: number;
  subscriptionAmountUsd: number;
  listOnboardingAmountUsd: number;
  onboardingAmountUsd: number;
  onboardingTaxUsd: number;
  recurringDiscountAmountUsd: number;
  onboardingDiscountAmountUsd: number;
  discountAmountUsd: number;
  subtotalUsd: number;
  taxUsd: number;
  totalUsd: number;
}

/** Round to cents — mirrors the Edge Function `money()` helper. */
const money = (value: number): number => Math.round(value * 100) / 100;

const asNumber = (value: number | undefined, fallback = 0): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

export function computeCheckoutCharges(input: CheckoutPricingInput): CheckoutCharges {
  const monthlyPrice = asNumber(input.monthlyPriceUsd);
  const annualDiscountPercent = input.billingCycle === "annual" ? asNumber(input.annualDiscountPercent) : 0;
  const derivedAnnual = money(monthlyPrice * 12 * (1 - annualDiscountPercent / 100));
  const annualPrice = asNumber(input.annualPriceUsd) || derivedAnnual;
  const listSubscriptionAmount = input.billingCycle === "annual" ? annualPrice : monthlyPrice;

  const recurringDiscountPercent = Math.min(
    100,
    Math.max(0, asNumber(input.discount?.recurringPlanDiscountPercent)),
  );
  const recurringDiscountAmount = money((listSubscriptionAmount * recurringDiscountPercent) / 100);
  const subscriptionAmount = money(listSubscriptionAmount - recurringDiscountAmount);

  const listOnboardingAmount = asNumber(input.onboardingFee.amountUsd);
  const feeOverrides = input.discount?.onboardingFeeOverrides;
  const feeOverrideForCode = feeOverrides && Object.prototype.hasOwnProperty.call(feeOverrides, input.onboardingFee.code)
    ? feeOverrides[input.onboardingFee.code]
    : undefined;
  const onboardingOverride = feeOverrideForCode !== undefined ? feeOverrideForCode : input.discount?.onboardingPriceUsd;
  const onboardingAmount = typeof onboardingOverride === "number" && Number.isFinite(onboardingOverride)
    ? money(Math.max(0, Math.min(listOnboardingAmount, onboardingOverride)))
    : listOnboardingAmount;
  const onboardingDiscountAmount = money(listOnboardingAmount - onboardingAmount);
  const onboardingTax = input.onboardingFee.plusIva ? money(onboardingAmount * asNumber(input.ivaRate)) : 0;

  let discountAmount = 0;
  if (input.discount) {
    const base =
      input.discount.appliesTo === "onboarding"
        ? onboardingAmount
        : input.discount.appliesTo === "subscription" || input.discount.appliesTo === "annual"
          ? subscriptionAmount
          : subscriptionAmount + onboardingAmount + onboardingTax;
    discountAmount =
      input.discount.discountType === "percent"
        ? money((base * asNumber(input.discount.value)) / 100)
        : money(Math.min(base, asNumber(input.discount.value)));
  }

  const total = money(Math.max(0, subscriptionAmount + onboardingAmount + onboardingTax - discountAmount));
  const subtotal = money(Math.max(0, subscriptionAmount + onboardingAmount - discountAmount));

  return {
    listSubscriptionAmountUsd: listSubscriptionAmount,
    subscriptionAmountUsd: subscriptionAmount,
    listOnboardingAmountUsd: listOnboardingAmount,
    onboardingAmountUsd: onboardingAmount,
    onboardingTaxUsd: onboardingTax,
    recurringDiscountAmountUsd: recurringDiscountAmount,
    onboardingDiscountAmountUsd: onboardingDiscountAmount,
    discountAmountUsd: money(recurringDiscountAmount + onboardingDiscountAmount + discountAmount),
    subtotalUsd: subtotal,
    taxUsd: onboardingTax,
    totalUsd: total,
  };
}
