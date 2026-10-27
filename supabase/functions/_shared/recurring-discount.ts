/**
 * Descuento recurrente de una suscripción (2026-10-26).
 *
 * Es la misma regla que aplica `public.close_due_billing_periods()` en SQL al
 * cerrar cada periodo; aquí la usa el estimado del mes en curso. Si se cambia
 * una, hay que cambiar la otra (tests/features/recurringDiscount.test.mjs).
 *
 * El snapshot vive en `organization_subscriptions.discount_snapshot`:
 * - `recurring_plan_discount_percent` 0–100;
 * - `recurring_discount_scope`: `base` (solo el plan, como FUNDADOR15) o
 *   `total` (plan + extras, como SIMPLIA100 y PRODESEG4);
 * - `recurring_ends_at`: el descuento aplica a los periodos que EMPIEZAN antes
 *   de esa fecha; sin fecha, para siempre.
 */
export type RecurringDiscountSnapshot = {
    code?: string | null;
    recurring_plan_discount_percent?: number | string | null;
    recurring_discount_scope?: string | null;
    recurring_ends_at?: string | null;
};

export type RecurringDiscountResult = {
    code: string | null;
    percent: number;
    scope: "base" | "total";
    listTotalUsd: number;
    discountAmountUsd: number;
    netBaseUsd: number;
    netTotalUsd: number;
};

const money = (value: number) => Math.round(value * 100) / 100;

export const resolveRecurringDiscount = (
    snapshot: RecurringDiscountSnapshot | null | undefined,
    periodStartIso: string,
    listBaseUsd: number,
    extrasUsd: number,
): RecurringDiscountResult => {
    const raw = Number(snapshot?.recurring_plan_discount_percent ?? 0);
    let percent = Number.isFinite(raw) ? Math.min(100, Math.max(0, raw)) : 0;
    const scope = snapshot?.recurring_discount_scope === "total" ? "total" : "base";
    const endsAt = snapshot?.recurring_ends_at ? Date.parse(snapshot.recurring_ends_at) : NaN;
    if (Number.isFinite(endsAt) && Date.parse(periodStartIso) >= endsAt) percent = 0;
    const baseDiscount = money(listBaseUsd * percent / 100);
    const listTotalUsd = money(listBaseUsd + extrasUsd);
    const discountAmountUsd = scope === "total" ? money(listTotalUsd * percent / 100) : baseDiscount;
    return {
        code: percent > 0 ? (snapshot?.code || null) : null,
        percent,
        scope,
        listTotalUsd,
        discountAmountUsd,
        netBaseUsd: money(listBaseUsd - baseDiscount),
        netTotalUsd: money(listTotalUsd - discountAmountUsd),
    };
};
