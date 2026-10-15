/**
 * "Calcúlalo conmigo" — helpers that turn numbers a business does know into
 * the three sales metrics the onboarding asks for (average ticket, LTV, CAC).
 *
 * They only suggest a value: the business sees the result and decides to use
 * it. Each returns null instead of a number whenever the inputs cannot give a
 * meaningful result (missing, negative, or a division by zero), so the UI
 * never shows Infinity, NaN or an invented figure.
 *
 * LTV here is revenue over the customer's life (ticket × purchases per year ×
 * years as a customer), not profit — the copy says so explicitly.
 */
const isPositive = (value: number | null | undefined): value is number =>
    typeof value === "number" && Number.isFinite(value) && value > 0;

const isNonNegative = (value: number | null | undefined): value is number =>
    typeof value === "number" && Number.isFinite(value) && value >= 0;

export const roundMoney = (value: number): number => Math.round(value * 100) / 100;

/** Ticket promedio = ventas del periodo ÷ número de ventas del mismo periodo. */
export const calculateAverageTicket = (totalSales: number | null | undefined, salesCount: number | null | undefined): number | null => {
    if (!isPositive(totalSales) || !isPositive(salesCount)) return null;
    return roundMoney(totalSales / salesCount);
};

/** LTV de ingresos = ticket promedio × compras por año × años que sigue siendo cliente. */
export const calculateLtv = (
    averageTicket: number | null | undefined,
    purchasesPerYear: number | null | undefined,
    yearsAsCustomer: number | null | undefined,
): number | null => {
    if (!isPositive(averageTicket) || !isPositive(purchasesPerYear) || !isPositive(yearsAsCustomer)) return null;
    return roundMoney(averageTicket * purchasesPerYear * yearsAsCustomer);
};

/** CAC = (publicidad + otros gastos para conseguir clientes) ÷ clientes nuevos del mismo periodo. */
export const calculateCac = (
    adSpend: number | null | undefined,
    otherAcquisitionSpend: number | null | undefined,
    newCustomers: number | null | undefined,
): number | null => {
    const ads = isNonNegative(adSpend) ? adSpend : 0;
    const other = isNonNegative(otherAcquisitionSpend) ? otherAcquisitionSpend : 0;
    if (!isPositive(newCustomers) || ads + other <= 0) return null;
    return roundMoney((ads + other) / newCustomers);
};
