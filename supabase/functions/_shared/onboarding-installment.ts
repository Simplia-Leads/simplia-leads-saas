// Segunda cuota del onboarding («2 pagos: inicio + entrega de MVP»): si aplica y de cuánto es.
//
// Es una función pura: el monto sale SIEMPRE de la foto de la opción que el negocio eligió al pagar
// (`checkout_intents.onboarding_fee_snapshot`, ya con el precio real de cada cuota, incluidos los
// descuentos de código), nunca de lo que mande el navegador ni del precio de lista actual.

type UnknownRecord = Record<string, unknown>;

export const ONBOARDING_INSTALLMENT_KIND = "onboarding_installment";
export const SECOND_INSTALLMENT_NUMBER = 2;
export const SECOND_INSTALLMENT_CONCEPT = "Onboarding SimpliaLeads - Segunda cuota (entrega de MVP)";
const DEFAULT_IVA_RATE = 0.15;
const PAID_CHECKOUT_STATUSES = new Set(["approved", "converted"]);

const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const asNumber = (value: unknown) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
};

export type SecondInstallmentQuote =
    | { applies: false; reason: SecondInstallmentSkipReason }
    | {
        applies: true;
        installmentNumber: typeof SECOND_INSTALLMENT_NUMBER;
        subtotalUsd: number;
        taxUsd: number;
        totalUsd: number;
        plusIva: boolean;
        ivaRate: number;
    };

export type SecondInstallmentSkipReason =
    | "no_checkout"
    | "checkout_not_paid"
    | "not_two_payments"
    | "no_amount";

export const resolveSecondInstallment = (input: {
    checkoutStatus: unknown;
    onboardingFeeSnapshot: unknown;
    ivaRate?: unknown;
}): SecondInstallmentQuote => {
    if (input.onboardingFeeSnapshot === null || input.onboardingFeeSnapshot === undefined) {
        return { applies: false, reason: "no_checkout" };
    }
    if (!PAID_CHECKOUT_STATUSES.has(String(input.checkoutStatus ?? "").trim())) {
        return { applies: false, reason: "checkout_not_paid" };
    }
    const snapshot = (typeof input.onboardingFeeSnapshot === "object" ? input.onboardingFeeSnapshot : {}) as UnknownRecord;
    if (asNumber(snapshot.payments) !== 2) return { applies: false, reason: "not_two_payments" };
    const amount = money(asNumber(snapshot.amount_usd));
    if (amount <= 0) return { applies: false, reason: "no_amount" };

    const rawRate = Number(input.ivaRate);
    const ivaRate = Number.isFinite(rawRate) && rawRate >= 0 ? rawRate : DEFAULT_IVA_RATE;
    const plusIva = snapshot.plus_iva === true;
    const taxUsd = plusIva ? money(amount * ivaRate) : 0;
    return {
        applies: true,
        installmentNumber: SECOND_INSTALLMENT_NUMBER,
        subtotalUsd: amount,
        taxUsd,
        totalUsd: money(amount + taxUsd),
        plusIva,
        ivaRate,
    };
};

export const secondInstallmentSkipMessage = (reason: SecondInstallmentSkipReason) => {
    switch (reason) {
        case "no_checkout":
            return "Este negocio no tiene un pago inicial registrado con onboarding.";
        case "checkout_not_paid":
            return "El pago inicial de este negocio todavía no está aprobado.";
        case "not_two_payments":
            return "Este negocio no eligió pagar el onboarding en dos cuotas.";
        case "no_amount":
            return "La segunda cuota de este negocio es de $0: no hay nada que cobrar.";
    }
};

/** Estado que ve el administrador y el negocio. «Vencida» no es un estado guardado: sale de la fecha. */
export type OneTimeChargeDisplayState = "pending" | "in_review" | "paid" | "void" | "overdue";

export const oneTimeChargeDisplayState = (
    charge: { status: unknown; due_at: unknown },
    now: Date = new Date(),
): OneTimeChargeDisplayState => {
    const status = String(charge.status ?? "").trim();
    if (status === "paid" || status === "void" || status === "in_review") return status;
    const due = new Date(String(charge.due_at ?? "")).getTime();
    if (Number.isFinite(due) && due < now.getTime()) return "overdue";
    return "pending";
};

/** Los dos orígenes de un pago hecho por un miembro (período de la mensualidad o cobro único). */
export type MemberPaymentTarget =
    | { kind: "billing_period"; id: string }
    | { kind: "one_time_charge"; id: string };

export const resolveMemberPaymentTarget = (body: UnknownRecord): MemberPaymentTarget => {
    const chargeId = String(body.chargeId ?? "").trim();
    const periodId = String(body.billingPeriodId ?? "").trim();
    if (chargeId && periodId) throw new Error("Indica un solo cobro: una mensualidad o la segunda cuota.");
    if (chargeId) return { kind: "one_time_charge", id: chargeId };
    if (periodId) return { kind: "billing_period", id: periodId };
    throw new Error("billingPeriodId o chargeId es obligatorio.");
};
