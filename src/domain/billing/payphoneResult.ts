// Espejo PURO del criterio de aprobación de PayPhone usado en el Edge Function
// (payments-onboarding-api :: reconcilePayphoneTransaction / confirmPayphoneCajita):
// aprobado sii StatusCode === 3 o TransactionStatus === "approved" (sin distinguir
// mayúsculas). PayPhone usa StatusCode 3 = Approved, 2 = Canceled.
//
// Nota de paridad: si cambia el criterio en el Edge Function, actualizar este
// espejo y su test (tests/domain/payphone.test.mjs).

const asNumber = (value: unknown, fallback = 0): number => {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : fallback;
};

const lowerText = (value: unknown): string => String(value ?? "").trim().toLowerCase();

export const isPayphoneApproved = (statusCode: unknown, transactionStatus: unknown): boolean =>
    asNumber(statusCode) === 3 || lowerText(transactionStatus) === "approved";
