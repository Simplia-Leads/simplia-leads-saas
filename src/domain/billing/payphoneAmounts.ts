// Espejo PURO del constructor de montos PayPhone del Edge Function
// (supabase/functions/payments-onboarding-api/index.ts :: toCents + payphoneAmounts).
//
// Los montos de PayPhone van en CENTAVOS. La Cajita/Botón exige que
// amount === amountWithoutTax + amountWithTax + tax. Enviamos el total completo
// como "sin impuesto" (amountWithoutTax = total, tax = 0) porque el desglose
// fiscal real (subtotal/IVA) vive en tax_documents, no en el cobro a PayPhone.
//
// Nota de paridad: si cambia payphoneAmounts/toCents en el Edge Function,
// actualizar este espejo y su test (tests/domain/payphone.test.mjs).

export interface PayphoneAmounts {
    amount: number;
    amountWithoutTax: number;
    amountWithTax: number;
    tax: number;
}

const asNumber = (value: unknown, fallback = 0): number => {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : fallback;
};

export const toCents = (usd: unknown): number => Math.round(asNumber(usd) * 100);

export const payphoneAmounts = (totalUsd: unknown): PayphoneAmounts => {
    const totalCents = toCents(totalUsd);
    return { amount: totalCents, amountWithoutTax: totalCents, amountWithTax: 0, tax: 0 };
};

// Invariante que PayPhone exige: el total declarado cuadra con el desglose.
export const amountsAreConsistent = (a: PayphoneAmounts): boolean =>
    a.amount === a.amountWithoutTax + a.amountWithTax + a.tax;
