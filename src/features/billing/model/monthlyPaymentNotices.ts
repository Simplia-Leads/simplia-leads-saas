// Textos del cobro mensual en Facturación y en el aviso de arriba de la app (2026-12-28, pedido del dueño: que la
// línea de tiempo se entienda y que diga hasta cuándo se paga y qué pasa si no). Lógica pura: las fechas salen de
// src/domain/billing/monthlyPaymentSchedule.ts con los días de billing_settings.recurring_dunning.
import {
    daysBetweenDateKeys,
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
    // Vale para un comprobante y para un pago con tarjeta que Simplia rechazó (Codex, PR #171).
    "COB-11": "Pago no aprobado",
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

export interface HoldForMessage {
    hold_type: string;
    expires_at?: string | null;
    reason?: string | null;
    /** La pausa vino de revisar un pago con tarjeta, no un comprobante (`card_payment` en su metadata, PR #171). */
    cardPayment?: boolean;
}

export interface PeriodForDeadline {
    id?: string;
    period_start?: string;
    period_end: string;
    payment_status: string;
    dunning_policy_version?: number;
    activeHold?: HoldForMessage | null;
}

export interface DeadlineMessage {
    tone: "info" | "warning" | "danger";
    title: string;
    /** Vacío cuando no hay nada cierto que agregar (una suscripción cancelada no se reactiva al pagar). */
    detail: string;
}

/** El estado real de la suscripción (`organization_subscriptions.status`), como lo devuelve el servidor. */
export type SubscriptionStatusForNotice = string | null | undefined;

const SERVICE_STOPPED =
    "El servicio sigue suspendido hasta que se confirme el pago: apenas se confirme, tu asistente vuelve a responder y tu equipo vuelve a entrar.";

/** «4 de enero a las 14:06», en el huso del negocio. */
const formatScheduleMoment = (value: string, timezone: string): string => {
    const time = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
    return `${formatScheduleDate(localDateKey(value, timezone))} a las ${time}`;
};

/**
 * Qué decir de una mensualidad con la cobranza pausada, y con qué botón. Una pausa congela la suspensión mientras dura,
 * pero no reactiva un servicio que ya estaba suspendido: `suspend_overdue_subscriptions` solo sube de estado, y la
 * reactivación llega al confirmarse el pago. Por eso cada texto mira el estado real de la suscripción, y distingue
 * un pago que revisa Simplia de uno que el negocio tiene que corregir (Codex, PR #168 y #169).
 */
export const heldPaymentMessage = (
    hold: HoldForMessage,
    subscriptionStatus: SubscriptionStatusForNotice,
    timezone: string,
): DeadlineMessage & { action: string } => {
    const suspended = subscriptionStatus === "suspended";
    const canceled = subscriptionStatus === "canceled";
    const until = hold.expires_at ? formatScheduleMoment(hold.expires_at, timezone) : null;
    // Lo que pasa con el servicio mientras dura la pausa, solo si es cierto.
    const serviceWhileHeld = (activeText: string) => (suspended ? SERVICE_STOPPED : canceled ? "" : activeText);
    const ifLate = "Si no lo haces a tiempo, la cobranza sigue su curso y el servicio se puede suspender.";

    switch (hold.hold_type) {
        case "proof_pending":
            return {
                tone: suspended ? "warning" : "info",
                title: "Estamos revisando tu pago.",
                detail: serviceWhileHeld("Mientras lo revisamos, el servicio sigue activo y no se suspende. Te avisamos por correo cuando lo confirmemos."),
                action: "Ver el pago",
            };
        case "requires_information": {
            const about = hold.cardPayment ? "tu pago con tarjeta" : "tu pago";
            return {
                tone: suspended ? "danger" : "warning",
                title: until
                    ? `Necesitamos más información sobre ${about}: envíala antes del ${until}.`
                    : `Necesitamos más información sobre ${about}.`,
                detail: [hold.cardPayment
                    ? "Revisa el correo que te enviamos y carga en Facturación lo que te pedimos."
                    : "Revisa el correo que te enviamos y vuelve a cargar el comprobante con lo que falta.",
                serviceWhileHeld(`Hasta entonces el servicio no se suspende. ${ifLate}`)].filter(Boolean).join(" "),
                action: "Enviar",
            };
        }
        case "rejected_correction":
            // Un pago con tarjeta rechazado (PayPhone no lo cobró, o cobró otro monto y se devolvió) se vuelve a pagar:
            // no hay comprobante que corregir (Codex, PR #171).
            if (hold.cardPayment) {
                return {
                    tone: suspended ? "danger" : "warning",
                    title: until
                        ? `No pudimos aprobar tu pago con tarjeta: vuelve a pagar antes del ${until}.`
                        : "No pudimos aprobar tu pago con tarjeta.",
                    detail: ["Revisa el motivo en el correo que te enviamos. Puedes pagar de nuevo con tarjeta o por transferencia.",
                        serviceWhileHeld(`Hasta entonces el servicio no se suspende. ${ifLate}`)].filter(Boolean).join(" "),
                    action: "Pagar",
                };
            }
            return {
                tone: suspended ? "danger" : "warning",
                title: until
                    ? `Tu comprobante fue rechazado: corrígelo antes del ${until}.`
                    : "Tu comprobante fue rechazado.",
                detail: ["Revisa el motivo en el correo que te enviamos y carga el comprobante correcto.",
                    serviceWhileHeld(`Hasta entonces el servicio no se suspende. ${ifLate}`)].filter(Boolean).join(" "),
                action: "Corregir",
            };
        default: {
            // `manual_admin` (o un tipo nuevo): Simplia pausó la cobranza. Su motivo ya se mostraba al negocio.
            const reason = hold.hold_type === "manual_admin" && hold.reason?.trim() ? ` Motivo: ${hold.reason.trim()}` : "";
            return {
                tone: suspended ? "warning" : "info",
                title: until ? `La cobranza de esta mensualidad está pausada hasta el ${until}.` : "La cobranza de esta mensualidad está pausada.",
                detail: `${serviceWhileHeld("Mientras dure la pausa, el servicio no se suspende.")}${reason}`.trim(),
                action: "Ver",
            };
        }
    }
};

const consequence = (suspensionDate: string) =>
    `Si el ${formatScheduleDate(suspensionDate)} el pago no está confirmado, se suspende el servicio: tu asistente deja de responder a tus clientes y tu equipo (asesores, marketing…) no puede entrar a la app hasta que se confirme. Facturación y Ayuda siguen abiertas.`;

/**
 * El plazo terminó, pero el servicio todavía no está suspendido. «Suspendido» se dice solo con el estado real de la
 * suscripción, nunca por la fecha: la suspensión la hace un barrido diario (`suspend_overdue_subscriptions`, a las 00:25
 * de Ecuador) que mira solo el período impago más antiguo y no lo toca si tiene una pausa: la fecha llega antes que la
 * suspensión, y con una pausa en el período más antiguo no llega, ni para él ni para los más nuevos (Codex, PR #169).
 */
const OVERDUE_DETAIL =
    "Paga cuanto antes: el servicio se puede suspender en cualquier momento, y entonces tu asistente deja de responder a tus clientes y tu equipo (asesores, marketing…) no puede entrar a la app hasta que se confirme el pago. Facturación y Ayuda siguen abiertas.";

const daysText = (days: number) => (days === 1 ? "queda 1 día" : `quedan ${days} días`);

const REACTIVATE_DETAIL = "Paga esta mensualidad para reactivarlo: apenas se confirma el pago, tu asistente vuelve a responder y tu equipo vuelve a entrar.";

/** Un cobro único del negocio (`oneTimeCharges`, como la segunda cuota del onboarding), como lo devuelve el servidor. */
export interface ChargeForDeadline {
    id?: string;
    status: string;
    due_at: string;
}

/** Todo lo que el negocio debe, para saber si pagar una mensualidad basta para reactivar el servicio. */
export interface OutstandingDebts {
    /** Todas las mensualidades (se descuenta la que se está mostrando). */
    periods?: PeriodForDeadline[];
    charges?: ChargeForDeadline[];
}

const isSamePeriod = (a: PeriodForDeadline, b: PeriodForDeadline) => a === b || (a.id !== undefined && a.id === b.id);

/**
 * Lo que también hay que pagar para que vuelva el servicio, o "" si esta mensualidad es lo único. Espejo de
 * `suspend_overdue_subscriptions`: reactiva solo si no queda ninguna mensualidad pendiente (aunque no haya vencido) ni un
 * cobro único pendiente o en revisión con `past_due_after_days` de vencido. Sin esto, el aviso prometía reactivar al pagar
 * una mensualidad con la segunda cuota del onboarding vencida (Codex, PR #168).
 */
const otherBlockingDebts = (
    period: PeriodForDeadline,
    debts: OutstandingDebts | undefined,
    policy: MonthlyPaymentPolicy,
    now: string | Date,
): string => {
    const today = localDateKey(now, policy.timezone);
    const otherPeriods = (debts?.periods ?? [])
        .filter((other) => other.payment_status === "pending" && !isSamePeriod(other, period)).length;
    const overdueCharges = (debts?.charges ?? []).filter((charge) =>
        (charge.status === "pending" || charge.status === "in_review")
        && daysBetweenDateKeys(localDateKey(charge.due_at, policy.timezone), today) >= policy.pastDueAfterDays).length;
    const parts: string[] = [];
    if (otherPeriods === 1) parts.push("la otra mensualidad pendiente");
    if (otherPeriods > 1) parts.push(`las otras ${otherPeriods} mensualidades pendientes`);
    if (overdueCharges === 1) parts.push("el cobro vencido de «Cobros por pagar»");
    if (overdueCharges > 1) parts.push(`los ${overdueCharges} cobros vencidos de «Cobros por pagar»`);
    return parts.join(" y ");
};

const reactivateDetail = (others: string) => (others
    ? `Para reactivarlo hay que pagar esta mensualidad y también ${others}. Apenas se confirme todo, tu asistente vuelve a responder y tu equipo vuelve a entrar.`
    : REACTIVATE_DETAIL);

/**
 * Una suscripción cancelada no se reactiva al pagar: `suspend_overdue_subscriptions` no la toca y
 * `close_due_billing_periods` ya no le cierra meses. Lo pendiente se sigue debiendo (permanencia mínima), así que se
 * puede pagar, pero sin prometer que vuelve el servicio (Codex, PR #168).
 */
const CANCELED_MESSAGE: DeadlineMessage = {
    tone: "warning",
    title: "Tu suscripción está cancelada.",
    detail: "Esta mensualidad sigue pendiente de pago, pero pagarla no reactiva el servicio. Si quieres volver a usar SimpliaLeads, escríbenos desde Ayuda → Soporte.",
};

/** Estados en los que el mes se cierra y se cobra (`close_due_billing_periods`). */
const BILLED_STATUSES = ["active", "past_due"];

/**
 * Hasta cuándo se paga un período pendiente y qué pasa si no. `null` si no hay nada que decir: el período está pagado o
 * es de la política anterior (v1, otros plazos). Con la cobranza pausada, lo dice `heldPaymentMessage`. Nunca promete
 * un plazo si la suscripción ya está suspendida (por esta mensualidad o por otro cobro vencido), y solo promete que
 * pagarla reactiva el servicio si no queda otra deuda (`debts`: todas las mensualidades y los cobros únicos).
 */
export const periodDeadline = (
    period: PeriodForDeadline,
    policy: MonthlyPaymentPolicy,
    now: string | Date = new Date(),
    subscriptionStatus?: SubscriptionStatusForNotice,
    debts?: OutstandingDebts,
): DeadlineMessage | null => {
    if (period.payment_status !== "pending") return null;
    if (period.activeHold) {
        const { tone, title, detail } = heldPaymentMessage(period.activeHold, subscriptionStatus, policy.timezone);
        return { tone, title, detail };
    }
    if (subscriptionStatus === "canceled") return { ...CANCELED_MESSAGE };
    if ((period.dunning_policy_version ?? 2) < 2) return null;
    const { schedule, stage, daysLeftToPay } = monthlyPaymentStatus(period.period_end, now, policy);
    if (subscriptionStatus === "suspended") {
        return {
            tone: "danger",
            title: stage === "suspended"
                ? `El servicio está suspendido desde el ${formatScheduleDate(schedule.suspensionDate)}.`
                : "El servicio está suspendido por un pago pendiente.",
            detail: reactivateDetail(otherBlockingDebts(period, debts, policy, now)),
        };
    }
    if (stage === "suspended") {
        return { tone: "danger", title: `El plazo para pagar terminó el ${formatScheduleDate(schedule.lastDayToPayDate)}.`, detail: OVERDUE_DETAIL };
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

/**
 * El aviso de arriba de la app para el propietario y los administradores: la mensualidad pendiente más antigua, con el
 * texto del botón. `subscriptionStatus` es el estado real (lo trae el servidor con los períodos, también al entrar como
 * administrador): una pausa no reactiva un servicio suspendido, así que nunca se promete que «sigue activo». Con el
 * servicio suspendido, nombra todo lo que hay que pagar para reactivarlo (las demás mensualidades y `charges`).
 */
export const pendingPaymentBanner = (
    periods: PeriodForDeadline[],
    policy: MonthlyPaymentPolicy,
    now: string | Date = new Date(),
    subscriptionStatus?: SubscriptionStatusForNotice,
    debts?: Pick<OutstandingDebts, "charges">,
): { tone: DeadlineMessage["tone"]; text: string; action: string } | null => {
    const pending = periods
        .filter((period) => period.payment_status === "pending")
        .sort((a, b) => new Date(a.period_end).getTime() - new Date(b.period_end).getTime());
    const oldest = pending[0];
    if (!oldest) return null;
    if (oldest.activeHold) {
        const held = heldPaymentMessage(oldest.activeHold, subscriptionStatus, policy.timezone);
        return { tone: held.tone, text: `Mensualidad: ${held.title}${held.detail ? ` ${held.detail}` : ""}`, action: held.action };
    }
    if (subscriptionStatus === "canceled") {
        return {
            tone: "warning",
            text: "Tu suscripción está cancelada y tienes una mensualidad pendiente de pago. Pagarla no reactiva el servicio: si quieres volver, escríbenos desde Ayuda → Soporte.",
            action: "Pagar",
        };
    }
    if ((oldest.dunning_policy_version ?? 2) < 2) return { tone: "warning", text: "Tienes una mensualidad pendiente de pago.", action: "Pagar" };
    const { schedule, stage, daysLeftToPay } = monthlyPaymentStatus(oldest.period_end, now, policy);
    const others = otherBlockingDebts(oldest, { periods: pending, charges: debts?.charges }, policy, now);
    const payToReactivate = (single: string) => (others
        ? `Para reactivarlo, paga en Facturación la mensualidad y también ${others}.`
        : single);
    // «Suspendido» solo con el estado real de la suscripción, nunca por la fecha (OVERDUE_DETAIL; Codex, PR #169).
    if (subscriptionStatus === "suspended") {
        return {
            tone: "danger",
            text: stage === "suspended"
                ? `El servicio está suspendido desde el ${formatScheduleDate(schedule.suspensionDate)}. ${payToReactivate("Paga la mensualidad para reactivarlo.")}`
                : `El servicio está suspendido por un pago pendiente. ${payToReactivate("Paga en Facturación para reactivarlo.")}`,
            action: "Pagar",
        };
    }
    if (stage === "suspended") {
        return {
            tone: "danger",
            text: `El plazo para pagar tu mensualidad terminó el ${formatScheduleDate(schedule.lastDayToPayDate)}. Paga cuanto antes: el servicio se puede suspender en cualquier momento.`,
            action: "Pagar",
        };
    }
    if (stage === "last_day") {
        return { tone: "danger", text: `Hoy es el último día para pagar tu mensualidad. Si el ${formatScheduleDate(schedule.suspensionDate)} el pago no está confirmado, se suspende el servicio.`, action: "Pagar" };
    }
    return {
        tone: daysLeftToPay <= 2 ? "warning" : "info",
        text: `Tu mensualidad está pendiente: puedes pagarla hasta el ${formatScheduleDate(schedule.lastDayToPayDate)}, con tarjeta o por transferencia.`,
        action: "Pagar",
    };
};

/**
 * «Próximo pago»: desde cuándo se podrá pagar el mes en curso y hasta cuándo. `soon` = ya empezaron los avisos con el
 * valor aproximado (por defecto, 7 días antes del cierre). `null` si el mes no se va a cerrar en esa fecha: solo se
 * cierran las suscripciones activas o con pago vencido (`close_due_billing_periods`), nunca una suspendida o cancelada.
 */
export const upcomingPaymentNote = (
    nextRenewalAt: string,
    policy: MonthlyPaymentPolicy,
    now: string | Date = new Date(),
    subscriptionStatus?: SubscriptionStatusForNotice,
): { soon: boolean; text: string } | null => {
    if (subscriptionStatus && !BILLED_STATUSES.includes(subscriptionStatus)) return null;
    const { schedule } = monthlyPaymentStatus(nextRenewalAt, now, policy);
    const today = localDateKey(now, policy.timezone);
    return {
        soon: today >= schedule.firstNoticeDate,
        text: `Se podrá pagar desde el ${formatScheduleDate(schedule.payableFromDate)}, con tarjeta o por transferencia, y tendrás hasta el ${formatScheduleDate(schedule.lastDayToPayDate)}.`,
    };
};
