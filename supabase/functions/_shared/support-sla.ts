// Reglas de horas hábiles y SLA del módulo de Soporte (SL-PMO-009 C04).
// Extraído de support-api/index.ts a un módulo sin imports de Deno para que
// se pueda unit-testear vía jiti en Node (mismo patrón que
// _shared/report-permissions.ts, usado por tests/domain/permissions.test.mjs).
//
// Ventana de negocio: 09:00-18:00, lunes a viernes, America/Guayaquil.
// El offset -5h está hardcodeado a propósito: Ecuador no observa horario de
// verano, así que no hace falta (ni conviene) resolverlo vía IANA timezone.

export interface BusinessParts {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
}

export const nextBusinessDay = (parts: BusinessParts): BusinessParts => {
    let cursor = new Date(Date.UTC(parts.year, parts.month, parts.day + 1, 0, 0, 0));
    while ([0, 6].includes(cursor.getUTCDay())) cursor = new Date(cursor.getTime() + 86400000);
    return {
        year: cursor.getUTCFullYear(),
        month: cursor.getUTCMonth(),
        day: cursor.getUTCDate(),
        hour: 9,
        minute: 0,
    };
};

export const normalizeBusinessStart = (date: Date): BusinessParts => {
    const local = new Date(date.getTime() - (5 * 60 * 60 * 1000));
    let parts: BusinessParts = {
        year: local.getUTCFullYear(),
        month: local.getUTCMonth(),
        day: local.getUTCDate(),
        hour: local.getUTCHours(),
        minute: local.getUTCMinutes(),
    };
    const dayOfWeek = local.getUTCDay();
    if ([0, 6].includes(dayOfWeek)) {
        while ([0, 6].includes(new Date(Date.UTC(parts.year, parts.month, parts.day)).getUTCDay())) {
            parts = nextBusinessDay({ ...parts, day: parts.day - 1 });
        }
    } else if (parts.hour < 9) {
        parts.hour = 9;
        parts.minute = 0;
    } else if (parts.hour >= 18) {
        parts = nextBusinessDay(parts);
    }
    return parts;
};

export const fromEcuadorParts = (parts: BusinessParts): Date =>
    new Date(Date.UTC(parts.year, parts.month, parts.day, parts.hour + 5, parts.minute, 0));

export const addBusinessHours = (date: Date, hours: number): Date => {
    let parts = normalizeBusinessStart(date);
    if (hours <= 0) return fromEcuadorParts({ ...parts, hour: 18, minute: 0 });

    let remainingMinutes = hours * 60;
    while (remainingMinutes > 0) {
        const availableMinutes = ((18 - parts.hour) * 60) - parts.minute;
        if (remainingMinutes <= availableMinutes) {
            const totalMinutes = (parts.hour * 60) + parts.minute + remainingMinutes;
            parts.hour = Math.floor(totalMinutes / 60);
            parts.minute = totalMinutes % 60;
            remainingMinutes = 0;
        } else {
            remainingMinutes -= Math.max(availableMinutes, 0);
            parts = nextBusinessDay(parts);
        }
    }
    return fromEcuadorParts(parts);
};

// 1 día hábil = 9h (ventana 09:00-18:00). Antes p0 tenía resolutionHours=0,
// que addBusinessHours interpreta como "hoy a las 18:00" — la prioridad más
// crítica terminaba con el plazo de resolución más laxo de las cuatro.
export const FIRST_RESPONSE_HOURS: Record<string, number> = { p0: 1, p1: 4, p2: 9, p3: 18 };
export const RESOLUTION_HOURS: Record<string, number> = { p0: 4, p1: 9, p2: 27, p3: 45 };

// `pausedBusinessMinutes` desplaza ambos plazos hacia adelante exactamente lo
// que el ticket estuvo en `waiting_customer`: los plazos siguen siendo
// absolutos y nada aguas abajo (métricas, cola de /admin) necesita saber que
// existió una pausa.
export const ticketDueDates = (createdAt: Date, priority: string, pausedBusinessMinutes = 0) => {
    const pausedHours = pausedBusinessMinutes / 60;
    return {
        firstResponseDueAt: addBusinessHours(createdAt, (FIRST_RESPONSE_HOURS[priority] ?? 9) + pausedHours).toISOString(),
        resolutionDueAt: addBusinessHours(createdAt, (RESOLUTION_HOURS[priority] ?? 27) + pausedHours).toISOString(),
    };
};

// Minutos hábiles (09:00-18:00 America/Guayaquil, lun-vie) entre dos
// instantes. Alimenta tanto la acumulación de pausas como los umbrales del
// barrido de SLA (2 días hábiles = 1080 min, 5 días hábiles = 2700 min).
export const businessMinutesBetween = (from: Date, to: Date): number => {
    if (to.getTime() <= from.getTime()) return 0;
    let cursorParts = normalizeBusinessStart(from);
    let cursor = fromEcuadorParts(cursorParts);
    let minutes = 0;
    let guard = 0;
    while (cursor.getTime() < to.getTime() && guard < 10000) {
        guard += 1;
        const dayEnd = fromEcuadorParts({ ...cursorParts, hour: 18, minute: 0 });
        const windowEnd = dayEnd.getTime() < to.getTime() ? dayEnd : to;
        minutes += Math.max(0, (windowEnd.getTime() - cursor.getTime()) / 60000);
        if (windowEnd.getTime() >= dayEnd.getTime()) {
            cursorParts = nextBusinessDay(cursorParts);
            cursor = fromEcuadorParts(cursorParts);
        } else {
            cursor = windowEnd;
        }
    }
    return Math.round(minutes);
};

export interface TicketTransitionInput {
    currentStatus: string;
    nextStatus: string;
    currentPausedAt: string | null;
    currentPausedBusinessMinutes: number;
    createdAt: string;
    priority: string;
    firstRespondedAt: string | null;
    now: Date;
}

// Compartido por los tres escritores de estado (updateTicket, admin_reply_ticket,
// reply_to_ticket) para que la pausa nunca se pierda: entrar a
// "waiting_customer" marca paused_at; salir de ese estado acumula los minutos
// hábiles transcurridos y recalcula los plazos absolutos.
export const applyStatusTransition = (input: TicketTransitionInput) => {
    const entering = input.nextStatus === "waiting_customer" && input.currentStatus !== "waiting_customer";
    const leaving = input.currentStatus === "waiting_customer" && input.nextStatus !== "waiting_customer";

    let pausedAt = input.currentPausedAt;
    let pausedBusinessMinutes = input.currentPausedBusinessMinutes;
    let resetReminder = false;

    if (entering) {
        pausedAt = input.now.toISOString();
        resetReminder = true;
    } else if (leaving && input.currentPausedAt) {
        pausedBusinessMinutes += businessMinutesBetween(new Date(input.currentPausedAt), input.now);
        pausedAt = null;
    }

    const due = ticketDueDates(new Date(input.createdAt), input.priority, pausedBusinessMinutes);
    return {
        pausedAt,
        pausedBusinessMinutes,
        resetReminder,
        firstResponseDueAt: input.firstRespondedAt ? undefined : due.firstResponseDueAt,
        resolutionDueAt: due.resolutionDueAt,
    };
};

// Umbrales en minutos HÁBILES (ventana 09:00-18:00 = 9h/día): 2 días = 1080,
// 5 días = 2700.
export const SUPPORT_REMINDER_MINUTES = 1080;
export const SUPPORT_AUTO_CLOSE_MINUTES = 2700;
