// Espejo PURO de la política de cobranza recurrente v2.
//
// La configuración canónica vive en billing_settings.recurring_dunning y el SQL
// equivalente en 20260725160000_recurring_dunning_v2.sql. Cualquier cambio de
// calendario debe modificar ambos lados y tests/domain/recurringDunning.test.mjs.

export type RecurringPaymentRail = "manual_bank" | "payphone_single" | "payphone_tokenized";
export type CardFailureClass = "soft" | "hard" | "unknown" | null;

export type RecurringDunningStage =
    | "settled"
    | "upcoming"
    | "due"
    | "past_due"
    | "suspended"
    | "escalation"
    | "cancellation_review";

export type RecurringDunningEventCode =
    | "upcoming_d7"
    | "upcoming_d3"
    | "upcoming_d1"
    | "due_d0"
    | "overdue_d1"
    | "overdue_d3"
    | "overdue_d5"
    | "suspended_d8"
    | "case_d15"
    | "case_d30";

export type RecurringTemplateCode =
    | "COB-01"
    | "COB-02"
    | "COB-03"
    | "COB-04"
    | "COB-05"
    | "COB-06"
    | "COB-07"
    | "COB-08";

export interface RecurringDunningConfig {
    policyVersion: number;
    timezone: string;
    preventiveDaysBefore: number[];
    collectionDaysAfter: number[];
    pastDueAfterDays: number;
    suspendAfterDays: number;
    escalateAfterDays: number;
    cancellationReviewAfterDays: number;
}

export const RECURRING_DUNNING_V2: Readonly<RecurringDunningConfig> = {
    policyVersion: 2,
    timezone: "America/Guayaquil",
    preventiveDaysBefore: [7, 3, 1],
    collectionDaysAfter: [1, 3, 5],
    pastDueAfterDays: 1,
    suspendAfterDays: 8,
    escalateAfterDays: 15,
    cancellationReviewAfterDays: 30,
};

export interface RecurringDunningInput {
    /** Fecha de renovación/cierre que define D0. */
    periodEnd: string | Date;
    paymentStatus: string;
    now: string | Date;
    isOnHold?: boolean;
    paymentRail?: RecurringPaymentRail;
    cardFailureClass?: CardFailureClass;
}

export type RecurringSubscriptionAction = "none" | "mark_past_due" | "suspend";

export interface RecurringDunningResult {
    /** Diferencia de días calendario locales. Negativo = antes de D0. */
    daysFromDue: number;
    /** Compatibilidad con consumidores existentes: nunca negativo. */
    overdueDays: number;
    stage: RecurringDunningStage;
    eventCode: RecurringDunningEventCode | null;
    templateCode: RecurringTemplateCode | null;
    shouldNotify: boolean;
    /** Alias conservado durante la migración desde la política v1. */
    shouldRemind: boolean;
    subscriptionAction: RecurringSubscriptionAction;
    eligibleForCardRetry: boolean;
}

const DAY_MS = 86_400_000;

const toDate = (value: string | Date): Date =>
    value instanceof Date ? value : new Date(value);

const localDateSerial = (value: string | Date, timezone: string): number => {
    const date = toDate(value);
    if (Number.isNaN(date.getTime())) throw new Error("Fecha inválida para la política de cobranza.");

    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(date);
    const valueOf = (type: Intl.DateTimeFormatPartTypes) =>
        Number(parts.find((part) => part.type === type)?.value ?? 0);

    return Date.UTC(valueOf("year"), valueOf("month") - 1, valueOf("day"));
};

const isSettled = (paymentStatus: string): boolean => {
    const normalized = String(paymentStatus ?? "").trim().toLowerCase();
    return normalized === "paid" || normalized === "waived";
};

const preventiveEvent = (daysBefore: number): {
    eventCode: RecurringDunningEventCode;
    templateCode: RecurringTemplateCode;
} | null => {
    if (daysBefore === 7) return { eventCode: "upcoming_d7", templateCode: "COB-01" };
    if (daysBefore === 3) return { eventCode: "upcoming_d3", templateCode: "COB-02" };
    if (daysBefore === 1) return { eventCode: "upcoming_d1", templateCode: "COB-03" };
    return null;
};

const collectionEvent = (daysAfter: number): {
    eventCode: RecurringDunningEventCode;
    templateCode: RecurringTemplateCode;
} | null => {
    if (daysAfter === 0) return { eventCode: "due_d0", templateCode: "COB-04" };
    if (daysAfter === 1) return { eventCode: "overdue_d1", templateCode: "COB-05" };
    if (daysAfter === 3) return { eventCode: "overdue_d3", templateCode: "COB-06" };
    if (daysAfter === 5) return { eventCode: "overdue_d5", templateCode: "COB-07" };
    if (daysAfter === 8) return { eventCode: "suspended_d8", templateCode: "COB-08" };
    return null;
};

export const resolveRecurringDunning = (
    input: RecurringDunningInput,
    config: RecurringDunningConfig = RECURRING_DUNNING_V2,
): RecurringDunningResult => {
    const daysFromDue = Math.round(
        (localDateSerial(input.now, config.timezone) - localDateSerial(input.periodEnd, config.timezone)) / DAY_MS,
    );
    const overdueDays = Math.max(0, daysFromDue);

    if (isSettled(input.paymentStatus)) {
        return {
            daysFromDue,
            overdueDays,
            stage: "settled",
            eventCode: null,
            templateCode: null,
            shouldNotify: false,
            shouldRemind: false,
            subscriptionAction: "none",
            eligibleForCardRetry: false,
        };
    }

    let stage: RecurringDunningStage = "upcoming";
    let subscriptionAction: RecurringSubscriptionAction = "none";
    let event: ReturnType<typeof preventiveEvent> | ReturnType<typeof collectionEvent> = null;

    if (daysFromDue < 0) {
        const daysBefore = Math.abs(daysFromDue);
        if (config.preventiveDaysBefore.includes(daysBefore)) event = preventiveEvent(daysBefore);
    } else {
        event = collectionEvent(daysFromDue);
        if (daysFromDue >= config.cancellationReviewAfterDays) {
            stage = "cancellation_review";
            event = daysFromDue === config.cancellationReviewAfterDays
                ? { eventCode: "case_d30", templateCode: null }
                : null;
        } else if (daysFromDue >= config.escalateAfterDays) {
            stage = "escalation";
            event = daysFromDue === config.escalateAfterDays
                ? { eventCode: "case_d15", templateCode: null }
                : null;
        } else if (daysFromDue >= config.suspendAfterDays) {
            stage = "suspended";
            subscriptionAction = "suspend";
        } else if (daysFromDue >= config.pastDueAfterDays) {
            stage = "past_due";
            subscriptionAction = "mark_past_due";
        } else {
            stage = "due";
        }
    }

    const isCustomerEmail = Boolean(event?.templateCode);
    const shouldNotify = !input.isOnHold && isCustomerEmail;
    const eligibleForCardRetry =
        !input.isOnHold
        && input.paymentRail === "payphone_tokenized"
        && input.cardFailureClass === "soft"
        && config.collectionDaysAfter.includes(daysFromDue);

    return {
        daysFromDue,
        overdueDays,
        stage,
        eventCode: event?.eventCode ?? null,
        templateCode: event?.templateCode ?? null,
        shouldNotify,
        shouldRemind: shouldNotify,
        subscriptionAction: input.isOnHold ? "none" : subscriptionAction,
        eligibleForCardRetry,
    };
};
