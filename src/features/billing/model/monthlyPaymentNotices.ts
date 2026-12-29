// Textos del cobro mensual en Facturación y en el aviso de arriba de la app (2026-12-28, pedido del dueño: que la
// línea de tiempo se entienda y que diga hasta cuándo se paga y qué pasa si no). Lógica pura: las fechas salen de
// src/domain/billing/monthlyPaymentSchedule.ts con los días de billing_settings.recurring_dunning.
import {
    formatScheduleDate,
    localDateKey,
    monthlyPaymentStatus,
    type MonthlyPaymentPolicy,
} from "../../../domain/billing/monthlyPaymentSchedule";

export interface BillingNoticeRow {
    id: string;
    event_code: string;
    template_code: string;
    status: string;
    scheduled_for: string;
    sent_at: string | null;
    delivered_at: string | null;
}

export type BillingNoticeTone = "sent" | "scheduled" | "failed" | "skipped";

export interface BillingNoticeTimelineItem {
    id: string;
    label: string;
    statusText: string;
    tone: BillingNoticeTone;
    /** Cuándo salió o cuándo está programado. */
    at: string;
}

const FIXED_LABELS: Record<string, string> = {
    "COB-04": "Tu mensualidad ya se puede pagar",
    "COB-05": "Recordatorio: 1 día de atraso",
    "COB-06": "Recordatorio: 3 días de atraso",
    "COB-07": "Último aviso antes de la suspensión",
    "COB-08": "Servicio suspendido",
    "COB-09": "Recibimos tu comprobante",
    "COB-10": "Necesitamos información de tu pago",
    "COB-11": "Comprobante rechazado",
    "COB-12": "Pago confirmado",
    "COB-13": "Pago confirmado y servicio reactivado",
    "COB-14": "Comprobante de cobro disponible",
};

/** «Aviso: faltan 7 días (valor aproximado)», «Tu mensualidad ya se puede pagar»… nunca un código como «D+1». */
export const billingNoticeLabel = (notice: Pick<BillingNoticeRow, "event_code" | "template_code">): string => {
    const upcoming = /^upcoming_d(\d+)$/.exec(notice.event_code ?? "");
    if (upcoming) {
        const days = Number(upcoming[1]);
        return days === 1 ? "Aviso: falta 1 día (valor aproximado)" : `Aviso: faltan ${days} días (valor aproximado)`;
    }
    return FIXED_LABELS[notice.template_code] ?? "Aviso de facturación";
};

export const billingNoticeStatus = (status: string): { text: string; tone: BillingNoticeTone } => {
    if (status === "sent" || status === "delivered") return { text: "Enviado", tone: "sent" };
    if (status === "queued" || status === "processing") return { text: "Programado", tone: "scheduled" };
    if (status === "suppressed") return { text: "No hizo falta enviarlo", tone: "skipped" };
    return { text: "No se pudo enviar", tone: "failed" };
};

/** Todos los avisos del período, del primero al último. */
export const billingNoticeTimeline = (notices: BillingNoticeRow[]): BillingNoticeTimelineItem[] =>
    notices
        .map((notice) => {
            const status = billingNoticeStatus(notice.status);
            const at = notice.sent_at ?? notice.delivered_at ?? notice.scheduled_for;
            return { id: notice.id, label: billingNoticeLabel(notice), statusText: status.text, tone: status.tone, at };
        })
        .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

export interface PeriodForDeadline {
    period_start?: string;
    period_end: string;
    payment_status: string;
    dunning_policy_version?: number;
    activeHold?: { hold_type: string } | null;
}

export interface DeadlineMessage {
    tone: "info" | "warning" | "danger";
    title: string;
    detail: string;
}

const consequence = (suspensionDate: string) =>
    `Si el ${formatScheduleDate(suspensionDate)} el pago no está confirmado, se suspende el servicio: tu asistente deja de responder a tus clientes y tu equipo (asesores, marketing…) no puede entrar a la app hasta que se confirme. Facturación y Ayuda siguen abiertas.`;

const daysText = (days: number) => (days === 1 ? "queda 1 día" : `quedan ${days} días`);

/**
 * Hasta cuándo se paga un período pendiente y qué pasa si no. `null` si no hay nada que decir: el período está pagado,
 * es de la política anterior (v1, otros plazos) o el pago está en revisión (entonces lo dice la pausa de cobranza).
 */
export const periodDeadline = (
    period: PeriodForDeadline,
    policy: MonthlyPaymentPolicy,
    now: string | Date = new Date(),
): DeadlineMessage | null => {
    if (period.payment_status !== "pending") return null;
    if ((period.dunning_policy_version ?? 2) < 2) return null;
    if (period.activeHold) return null;
    const { schedule, stage, daysLeftToPay } = monthlyPaymentStatus(period.period_end, now, policy);
    if (stage === "suspended") {
        return {
            tone: "danger",
            title: `El servicio está suspendido desde el ${formatScheduleDate(schedule.suspensionDate)}.`,
            detail: "Paga esta mensualidad para reactivarlo: apenas se confirma el pago, tu asistente vuelve a responder y tu equipo vuelve a entrar.",
        };
    }
    if (stage === "last_day") {
        return { tone: "danger", title: "Hoy es el último día para pagar.", detail: consequence(schedule.suspensionDate) };
    }
    return {
        tone: daysLeftToPay <= 2 ? "warning" : "info",
        title: `Tienes hasta el ${formatScheduleDate(schedule.lastDayToPayDate)} para pagar (${daysText(daysLeftToPay)}).`,
        detail: consequence(schedule.suspensionDate),
    };
};

/** El aviso de arriba de la app para el propietario y los administradores: la mensualidad pendiente más antigua. */
export const pendingPaymentBanner = (
    periods: PeriodForDeadline[],
    policy: MonthlyPaymentPolicy,
    now: string | Date = new Date(),
): { tone: DeadlineMessage["tone"]; text: string } | null => {
    const pending = periods
        .filter((period) => period.payment_status === "pending")
        .sort((a, b) => new Date(a.period_end).getTime() - new Date(b.period_end).getTime());
    const oldest = pending[0];
    if (!oldest) return null;
    if (oldest.activeHold) {
        return { tone: "info", text: "Estamos revisando tu pago de la mensualidad. Mientras tanto, el servicio sigue activo." };
    }
    if ((oldest.dunning_policy_version ?? 2) < 2) return { tone: "warning", text: "Tienes una mensualidad pendiente de pago." };
    const { schedule, stage, daysLeftToPay } = monthlyPaymentStatus(oldest.period_end, now, policy);
    if (stage === "suspended") {
        return { tone: "danger", text: `El servicio está suspendido desde el ${formatScheduleDate(schedule.suspensionDate)}. Paga la mensualidad para reactivarlo.` };
    }
    if (stage === "last_day") {
        return { tone: "danger", text: `Hoy es el último día para pagar tu mensualidad. Si el ${formatScheduleDate(schedule.suspensionDate)} el pago no está confirmado, se suspende el servicio.` };
    }
    return {
        tone: daysLeftToPay <= 2 ? "warning" : "info",
        text: `Tu mensualidad está pendiente: puedes pagarla hasta el ${formatScheduleDate(schedule.lastDayToPayDate)}, con tarjeta o por transferencia.`,
    };
};

/**
 * «Próximo pago»: desde cuándo se podrá pagar el mes en curso y hasta cuándo. `soon` = ya empezaron los avisos con el
 * valor aproximado (por defecto, 7 días antes del cierre).
 */
export const upcomingPaymentNote = (
    nextRenewalAt: string,
    policy: MonthlyPaymentPolicy,
    now: string | Date = new Date(),
): { soon: boolean; text: string } => {
    const { schedule } = monthlyPaymentStatus(nextRenewalAt, now, policy);
    const today = localDateKey(now, policy.timezone);
    return {
        soon: today >= schedule.firstNoticeDate,
        text: `Se podrá pagar desde el ${formatScheduleDate(schedule.payableFromDate)}, con tarjeta o por transferencia, y tendrás hasta el ${formatScheduleDate(schedule.lastDayToPayDate)}.`,
    };
};
