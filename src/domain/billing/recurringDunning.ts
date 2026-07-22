// Espejo PURO de la política de morosidad/recordatorios del cobro recurrente. Los crons SQL
// (notify_due_billing_periods / suspend_overdue_subscriptions, migración de cobro recurrente)
// deben aplicar EXACTAMENTE esta misma lógica. La config vive en billing_settings.recurring_dunning
// (parametrizable): past_due_after_days, suspend_after_days, reminder_days[].
//
// Nota de paridad: si cambia el criterio en el SQL, actualizar este espejo y su test
// (tests/domain/recurringDunning.test.mjs), igual que pricing.ts::computePeriodCharges.

export interface RecurringDunningConfig {
    /** Días impago tras el cierre del período para pasar la suscripción a 'past_due'. */
    pastDueAfterDays: number;
    /** Días impago tras el cierre para 'suspended' (ProtectedRoute bloquea el dashboard). */
    suspendAfterDays: number;
    /** Offsets en días (desde el cierre) en los que se envía recordatorio al negocio. */
    reminderDays: number[];
}

export interface RecurringDunningInput {
    /** Fin del período = fecha en que venció el cobro (period_end del snapshot). */
    periodEnd: string | Date;
    /** Estado de pago del período: 'pending' | 'paid' | 'waived'. */
    paymentStatus: string;
    /** Momento de evaluación (normalmente now()). */
    now: string | Date;
}

export type RecurringSubscriptionAction = "none" | "mark_past_due" | "suspend";

export interface RecurringDunningResult {
    /** Días completos transcurridos desde el cierre (0 si aún no vence). */
    overdueDays: number;
    /** ¿Hoy toca recordatorio? (solo períodos pendientes cuyo overdueDays está en reminderDays). */
    shouldRemind: boolean;
    /** Acción sobre la suscripción del negocio. */
    subscriptionAction: RecurringSubscriptionAction;
}

const DAY_MS = 86_400_000;

const toTime = (value: string | Date): number =>
    value instanceof Date ? value.getTime() : new Date(value).getTime();

const isSettled = (paymentStatus: string): boolean => {
    const normalized = String(paymentStatus ?? "").trim().toLowerCase();
    return normalized === "paid" || normalized === "waived";
};

export const resolveRecurringDunning = (
    input: RecurringDunningInput,
    config: RecurringDunningConfig,
): RecurringDunningResult => {
    const settled = isSettled(input.paymentStatus);
    const elapsedMs = toTime(input.now) - toTime(input.periodEnd);
    const overdueDays = elapsedMs <= 0 ? 0 : Math.floor(elapsedMs / DAY_MS);

    if (settled) {
        return { overdueDays, shouldRemind: false, subscriptionAction: "none" };
    }

    const shouldRemind = elapsedMs >= 0 && config.reminderDays.includes(overdueDays);

    let subscriptionAction: RecurringSubscriptionAction = "none";
    if (overdueDays >= config.suspendAfterDays) {
        subscriptionAction = "suspend";
    } else if (overdueDays >= config.pastDueAfterDays) {
        subscriptionAction = "mark_past_due";
    }

    return { overdueDays, shouldRemind, subscriptionAction };
};
