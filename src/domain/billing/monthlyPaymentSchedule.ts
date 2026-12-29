// Calendario de la mensualidad, en las fechas que ve el cliente (2026-12-28, pedido del dueño: «que se entienda el
// flujo»: cuándo llega el valor aproximado, desde cuándo se paga, hasta cuándo y qué pasa si no).
//
// Copia exacta en supabase/functions/_shared/monthly-payment-schedule.ts (la usan los correos de cobro):
// tests/domain/monthlyPaymentSchedule.test.mjs exige que sean iguales.
//
// Los días salen de billing_settings.recurring_dunning; los de aquí son solo el respaldo si falta la fila. Las fechas
// son días calendario en la zona del cobro, igual que en enqueue_billing_dunning_events() y
// suspend_overdue_subscriptions():
// - el mes termina en `period_end` (el «día 0»);
// - el cierre (`billing-close-due-periods`) corre a diario a las 05:10 UTC: desde ahí el monto final existe y se puede
//   pagar, con tarjeta o por transferencia. La prueba compara esa hora con la migración que agenda el cron;
// - la suspensión corre a diario a las 05:20 UTC y suspende cuando pasaron `suspendAfterDays` días calendario desde
//   el día 0, así que el último día para pagar es el anterior.

export interface MonthlyPaymentPolicy {
    timezone: string;
    preventiveDaysBefore: number[];
    pastDueAfterDays: number;
    suspendAfterDays: number;
}

export const DEFAULT_MONTHLY_PAYMENT_POLICY: Readonly<MonthlyPaymentPolicy> = {
    timezone: "America/Guayaquil",
    preventiveDaysBefore: [7, 3, 1],
    pastDueAfterDays: 1,
    suspendAfterDays: 8,
};

/** Hora UTC del cierre diario de los meses (`billing-close-due-periods`, `10 5 * * *`). */
export const PERIOD_CLOSE_RUN_UTC = { hour: 5, minute: 10 } as const;

export interface MonthlyPaymentSchedule {
    /** Día en que termina el mes (día 0), AAAA-MM-DD en la zona del cobro. */
    cycleEndDate: string;
    /** Primer aviso por correo con el valor aproximado. */
    firstNoticeDate: string;
    /** Día en que el monto final ya existe y se puede pagar. */
    payableFromDate: string;
    /** Último día para pagar sin que se suspenda el servicio. */
    lastDayToPayDate: string;
    /** Día en que se suspende si el pago no está confirmado. */
    suspensionDate: string;
}

export type MonthlyPaymentStage = "upcoming" | "payable" | "last_day" | "suspended";

export interface MonthlyPaymentStatus {
    schedule: MonthlyPaymentSchedule;
    stage: MonthlyPaymentStage;
    /** Días que faltan hasta el último día para pagar (0 = hoy es el último). Negativo si ya pasó. */
    daysLeftToPay: number;
}

const DAY_MS = 86_400_000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const positiveInteger = (value: unknown): number | null => {
    const parsed = typeof value === "number" ? value : Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};

/** Lee `billing_settings.recurring_dunning` (claves en snake_case) y cae al respaldo en lo que falte o no valga. */
export const monthlyPaymentPolicyFrom = (raw: unknown): MonthlyPaymentPolicy => {
    const value = isRecord(raw) ? raw : {};
    const timezone = typeof value.timezone === "string" && value.timezone.trim()
        ? value.timezone.trim()
        : DEFAULT_MONTHLY_PAYMENT_POLICY.timezone;
    const preventive = Array.isArray(value.preventive_days_before)
        ? value.preventive_days_before.map(positiveInteger).filter((day): day is number => day !== null)
        : [];
    return {
        timezone,
        preventiveDaysBefore: preventive.length
            ? [...new Set(preventive)].sort((a, b) => b - a)
            : [...DEFAULT_MONTHLY_PAYMENT_POLICY.preventiveDaysBefore],
        pastDueAfterDays: positiveInteger(value.past_due_after_days) ?? DEFAULT_MONTHLY_PAYMENT_POLICY.pastDueAfterDays,
        suspendAfterDays: positiveInteger(value.suspend_after_days) ?? DEFAULT_MONTHLY_PAYMENT_POLICY.suspendAfterDays,
    };
};

const toDate = (value: string | Date): Date => {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) throw new Error("Fecha inválida para el calendario de la mensualidad.");
    return date;
};

/** El día calendario de un instante en una zona, como AAAA-MM-DD. */
export const localDateKey = (value: string | Date, timezone: string): string => {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(toDate(value));
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
    return `${part("year")}-${part("month")}-${part("day")}`;
};

const keyToUtcMs = (key: string): number => {
    const [year, month, day] = key.split("-").map(Number);
    return Date.UTC(year, month - 1, day);
};

export const addDaysToDateKey = (key: string, days: number): string =>
    new Date(keyToUtcMs(key) + days * DAY_MS).toISOString().slice(0, 10);

/** Días calendario de `from` a `to` (las dos como AAAA-MM-DD). */
export const daysBetweenDateKeys = (from: string, to: string): number =>
    Math.round((keyToUtcMs(to) - keyToUtcMs(from)) / DAY_MS);

/** El primer cierre diario que encuentra el mes ya terminado. */
export const firstCloseRunAfter = (periodEnd: string | Date): Date => {
    const end = toDate(periodEnd);
    const run = new Date(Date.UTC(
        end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate(),
        PERIOD_CLOSE_RUN_UTC.hour, PERIOD_CLOSE_RUN_UTC.minute,
    ));
    return run.getTime() >= end.getTime() ? run : new Date(run.getTime() + DAY_MS);
};

export const monthlyPaymentSchedule = (
    periodEnd: string | Date,
    policy: MonthlyPaymentPolicy = DEFAULT_MONTHLY_PAYMENT_POLICY,
): MonthlyPaymentSchedule => {
    const cycleEndDate = localDateKey(periodEnd, policy.timezone);
    const earliestNotice = Math.max(0, ...policy.preventiveDaysBefore);
    return {
        cycleEndDate,
        firstNoticeDate: addDaysToDateKey(cycleEndDate, -earliestNotice),
        payableFromDate: localDateKey(firstCloseRunAfter(periodEnd), policy.timezone),
        lastDayToPayDate: addDaysToDateKey(cycleEndDate, policy.suspendAfterDays - 1),
        suspensionDate: addDaysToDateKey(cycleEndDate, policy.suspendAfterDays),
    };
};

export const monthlyPaymentStatus = (
    periodEnd: string | Date,
    now: string | Date,
    policy: MonthlyPaymentPolicy = DEFAULT_MONTHLY_PAYMENT_POLICY,
): MonthlyPaymentStatus => {
    const schedule = monthlyPaymentSchedule(periodEnd, policy);
    const today = localDateKey(now, policy.timezone);
    const daysLeftToPay = daysBetweenDateKeys(today, schedule.lastDayToPayDate);
    let stage: MonthlyPaymentStage = "payable";
    if (toDate(now).getTime() < firstCloseRunAfter(periodEnd).getTime()) stage = "upcoming";
    else if (daysLeftToPay < 0) stage = "suspended";
    else if (daysLeftToPay === 0) stage = "last_day";
    return { schedule, stage, daysLeftToPay };
};

/** «3 de enero» (o «3 de enero de 2027»), sin moverse de día por la zona de quien lo lee. */
export const formatScheduleDate = (key: string, withYear = false): string =>
    new Date(`${key}T12:00:00Z`).toLocaleDateString("es-EC", {
        day: "numeric",
        month: "long",
        ...(withYear ? { year: "numeric" } : {}),
        timeZone: "UTC",
    });

/** «7, 3 y 1 día antes». */
export const formatNoticeDays = (days: number[]): string => {
    const sorted = [...days].sort((a, b) => b - a);
    const unit = sorted[sorted.length - 1] === 1 ? "día" : "días";
    if (sorted.length <= 1) return `${sorted[0] ?? 0} ${unit} antes`;
    return `${sorted.slice(0, -1).join(", ")} y ${sorted[sorted.length - 1]} ${unit} antes`;
};

/**
 * Los pasos de «Cómo funciona tu cobro mensual», con las fechas del mes que se muestra. Lo mismo dicen los correos de
 * cobro: si cambias uno, revisa el otro.
 */
export const monthlyPaymentSteps = (
    schedule: MonthlyPaymentSchedule,
    policy: MonthlyPaymentPolicy = DEFAULT_MONTHLY_PAYMENT_POLICY,
): string[] => [
    `Antes del cierre (${formatNoticeDays(policy.preventiveDaysBefore)}) te enviamos por correo el valor aproximado, desde el ${formatScheduleDate(schedule.firstNoticeDate)}.`,
    `El ${formatScheduleDate(schedule.cycleEndDate)} termina tu mes. El ${formatScheduleDate(schedule.payableFromDate)} calculamos el monto final y ya puedes pagarlo, con tarjeta o por transferencia.`,
    `Tienes hasta el ${formatScheduleDate(schedule.lastDayToPayDate)} para pagar. Si pagas por transferencia, sube el comprobante en Facturación: mientras lo revisamos, el servicio no se suspende.`,
    `Si el ${formatScheduleDate(schedule.suspensionDate)} el pago no está confirmado, se suspende el servicio: tu asistente deja de responder a tus clientes y tu equipo (asesores, marketing…) no puede entrar a la app hasta que se confirme. Facturación y Ayuda siguen abiertas para pagar.`,
    "Apenas se confirma el pago de todo lo pendiente, todo vuelve a funcionar.",
];
