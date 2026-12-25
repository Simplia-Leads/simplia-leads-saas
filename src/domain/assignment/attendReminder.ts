/**
 * Recordatorio al asesor por los leads que siguen sin respuesta en «Leads por atender» (2026-12-24).
 *
 * Decisión del dueño:
 *   - El correo va SOLO al asesor asignado. Nunca a los administradores ni a otros asesores.
 *   - Un plazo por negocio (horas enteras, de 1 a 72) y casillas para elegir de qué ORIGEN viene el lead.
 *   - El reloj cuenta SOLO las horas del turno del asesor; si no tiene turno, el horario de la agenda del negocio;
 *     si tampoco hay agenda, las horas corridas.
 *   - Un solo recordatorio por asignación. Si alguien le responde desde la app antes del plazo, no llega nada.
 *
 * El cálculo de «¿está en turno?» es el de `weeklyShift.ts` (mismo día de la semana en el huso dado, mismo cruce de
 * medianoche cuando inicio > fin), escrito aquí otra vez porque este archivo tiene una COPIA EXACTA en
 * `supabase/functions/_shared/attend-reminder.ts` (Deno no importa de `src/`). Paridad:
 * `tests/features/attendReminderParity.test.mjs`; que el turno cuente igual que `isOnWeeklyShift` minuto a minuto lo
 * comprueba `tests/domain/attendReminder.test.mjs`.
 *
 * Puro: sin React, sin red, sin `Deno`. Doc: docs/operacion/TIEMPOS_DE_RESPUESTA_Y_LEADS_SIN_RESPUESTA.md
 * §«Recordatorio al asesor».
 */

type UnknownRecord = Record<string, unknown>;

// ── Orígenes ──────────────────────────────────────────────────────────────────────────────────────────────

/** Códigos estables: viven en `lead_assignments.origin` y en `organization_notification_settings`. */
export const ATTEND_REMINDER_ORIGINS = ['assistant_handoff', 'followup_queue', 'admin', 'transfer', 'claim'] as const;
export type AttendReminderOrigin = typeof ATTEND_REMINDER_ORIGINS[number];

export const ATTEND_REMINDER_ORIGIN_LABELS: Record<AttendReminderOrigin, string> = {
    assistant_handoff: 'Derivado por el asistente',
    followup_queue: 'Cola de seguimiento humano',
    admin: 'Enviado por un administrador',
    transfer: 'Traspaso',
    claim: 'Tomado por el asesor',
};

/** Una línea por origen, para Ajustes → Notificaciones. Dice de dónde sale el lead, con los nombres de la app. */
export const ATTEND_REMINDER_ORIGIN_DESCRIPTIONS: Record<AttendReminderOrigin, string> = {
    assistant_handoff:
        'El asistente pasó la conversación al equipo (el cliente pidió una persona o tenía una duda que no pudo resolver) y el reparto automático se la dio a este asesor.',
    followup_queue:
        'Llegó desde Seguimiento: alguien lo tomó o lo asignó desde la Cola de Trabajo Diaria, respondió a una campaña de seguimiento o vino en una importación de Excel.',
    admin:
        'Un administrador se lo mandó con «Enviar a un asesor», le aprobó pedirlo o lo regresó del Historial a «Leads por atender».',
    transfer:
        'Lo heredó de un compañero: al aprobar una ausencia se repartieron sus leads, o se usó «Actualizar contacto» en su grupo.',
    claim:
        'El asesor lo tomó él mismo al registrar una cita o una venta de un lead que no tenía dueño. Viene apagado: si lo tomó él, ya lo está atendiendo.',
};

/** Todos menos «Tomado por el asesor». */
export const DEFAULT_ATTEND_REMINDER_ORIGINS: AttendReminderOrigin[] = ['assistant_handoff', 'followup_queue', 'admin', 'transfer'];

export const ATTEND_REMINDER_MIN_HOURS = 1;
export const ATTEND_REMINDER_MAX_HOURS = 72;
export const DEFAULT_ATTEND_REMINDER_HOURS = 2;

export const isAttendReminderOrigin = (value: unknown): value is AttendReminderOrigin =>
    typeof value === 'string' && (ATTEND_REMINDER_ORIGINS as readonly string[]).includes(value);

/** Horas enteras entre 1 y 72; lo que no es un número vuelve al valor por defecto. */
export const clampAttendReminderHours = (value: unknown): number => {
    const parsed = typeof value === 'number' ? value : Number(String(value ?? '').trim());
    if (!Number.isFinite(parsed) || String(value ?? '').trim() === '') return DEFAULT_ATTEND_REMINDER_HOURS;
    return Math.min(Math.max(Math.trunc(parsed), ATTEND_REMINDER_MIN_HOURS), ATTEND_REMINDER_MAX_HOURS);
};

/** Solo códigos conocidos, sin repetir, en el orden canónico. Sin arreglo = los de por defecto; `[]` es válido. */
export const normalizeAttendReminderOrigins = (value: unknown): AttendReminderOrigin[] => {
    if (!Array.isArray(value)) return [...DEFAULT_ATTEND_REMINDER_ORIGINS];
    const chosen = new Set(value.filter(isAttendReminderOrigin));
    return ATTEND_REMINDER_ORIGINS.filter((origin) => chosen.has(origin));
};

/**
 * El origen de una asignación. Una fila sin `origin` es anterior a esta función o la dejó el reparto automático sin
 * decir de dónde venía: `admin`/`transfer`/`claim` se leen de `assigned_by` (lo mismo que hace el disparador
 * `lead_assignments_fill_origin`) y `auto` cuenta como derivado por el asistente, que es como nacían esas filas.
 * Espejo SQL: `public.lead_assignment_effective_origin`.
 */
export const effectiveAssignmentOrigin = (origin: unknown, assignedBy: unknown): AttendReminderOrigin => {
    if (isAttendReminderOrigin(origin)) return origin;
    if (assignedBy === 'admin' || assignedBy === 'transfer' || assignedBy === 'claim') return assignedBy;
    return 'assistant_handoff';
};

/**
 * Qué origen deja cada acción de `lead-workflow-api` que pone el lead en la bandeja de alguien. `null` = esa acción no
 * asigna (o el origen lo decide otro: el regreso automático del Historial conserva el que tenía).
 */
export const assignmentOriginForLeadAction = (action: unknown): AttendReminderOrigin | null => {
    switch (action) {
        case 'request_follow_up':
        case 'assign_follow_up':
        case 'send_to_my_tray':
            return 'followup_queue';
        case 'send_to_advisor':
        case 'assign_from_listado':
        case 'request_lead':
        case 'return_to_attend':
            return 'admin';
        default:
            return null;
    }
};

// ── Ajustes del negocio ──────────────────────────────────────────────────────────────────────────────────

export interface AttendReminderSettings {
    enabled: boolean;
    hours: number;
    origins: AttendReminderOrigin[];
}

export const DEFAULT_ATTEND_REMINDER_SETTINGS: AttendReminderSettings = {
    enabled: false,
    hours: DEFAULT_ATTEND_REMINDER_HOURS,
    origins: [...DEFAULT_ATTEND_REMINDER_ORIGINS],
};

/** La fila de `organization_notification_settings` (o nada) como ajustes completos. */
export const normalizeAttendReminderSettings = (row: unknown): AttendReminderSettings => {
    const record = asRecord(row);
    if (!record) return { ...DEFAULT_ATTEND_REMINDER_SETTINGS, origins: [...DEFAULT_ATTEND_REMINDER_ORIGINS] };
    return {
        enabled: record.attend_reminder_enabled === true,
        hours: clampAttendReminderHours(record.attend_reminder_hours),
        origins: normalizeAttendReminderOrigins(record.attend_reminder_origins),
    };
};

/** `null` = se puede guardar. Encendido sin ningún origen no recordaría nada: se pide apagarlo. */
export const validateAttendReminderSettings = (settings: { enabled: boolean; hours: unknown; origins: unknown }): string | null => {
    const hours = Number(settings.hours);
    if (!Number.isInteger(hours) || hours < ATTEND_REMINDER_MIN_HOURS || hours > ATTEND_REMINDER_MAX_HOURS) {
        return `Escribe un número entero de horas entre ${ATTEND_REMINDER_MIN_HOURS} y ${ATTEND_REMINDER_MAX_HOURS}.`;
    }
    if (settings.enabled && normalizeAttendReminderOrigins(settings.origins).length === 0) {
        return 'Marca al menos un origen o apaga el recordatorio.';
    }
    return null;
};

// ── El turno ─────────────────────────────────────────────────────────────────────────────────────────────

export type ReminderWeekDay = 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';

export const REMINDER_WEEK_DAYS: ReminderWeekDay[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

/** Misma forma que `ShiftWindow` de `weeklyShift.ts`: «HH:MM», 24 h; inicio > fin cruza la medianoche. */
export interface ReminderShiftWindow {
    enabled: boolean;
    start: string;
    end: string;
}

export type ReminderSchedule = Record<ReminderWeekDay, ReminderShiftWindow>;

/** De dónde salió el horario con el que se contó: el turno del asesor, la agenda del negocio o ninguno. */
export type ReminderScheduleSource = 'advisor' | 'agenda' | 'none';

/** Cómo se dice en el correo cuántas horas lleva: «de su turno», «del horario de la agenda» o «corridas». */
export const REMINDER_SCHEDULE_SOURCE_PHRASES: Record<ReminderScheduleSource, string> = {
    advisor: 'de su turno',
    agenda: 'del horario de atención del negocio',
    none: 'corridas',
};

export const DEFAULT_REMINDER_TIMEZONE = 'America/Guayaquil';

const HHMM_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const asRecord = (value: unknown): UnknownRecord | null =>
    value && typeof value === 'object' && !Array.isArray(value) ? value as UnknownRecord : null;

/** «HH:MM» o «HH:MM:SS» (Postgres devuelve `time` con segundos) → minutos desde la medianoche. */
const minutesOfDayFrom = (value: unknown): number | null => {
    const text = String(value ?? '').slice(0, 5);
    if (!HHMM_PATTERN.test(text)) return null;
    const [hours, minutes] = text.split(':').map(Number);
    return hours * 60 + minutes;
};

const isReminderWeekDay = (value: unknown): value is ReminderWeekDay =>
    typeof value === 'string' && (REMINDER_WEEK_DAYS as readonly string[]).includes(value);

const closedSchedule = (): ReminderSchedule => {
    const schedule = {} as ReminderSchedule;
    for (const day of REMINDER_WEEK_DAYS) schedule[day] = { enabled: false, start: '', end: '' };
    return schedule;
};

/** Al menos un día con inicio y fin válidos y distintos: sin eso el reloj nunca avanzaría. */
const hasUsableWindow = (schedule: ReminderSchedule): boolean => REMINDER_WEEK_DAYS.some((day) => {
    const window = schedule[day];
    const start = minutesOfDayFrom(window.start);
    const end = minutesOfDayFrom(window.end);
    return window.enabled && start !== null && end !== null && start !== end;
});

/**
 * El turno del asesor desde su fila de `organization_member_lead_settings` (`has_schedule`, `monday_enabled`,
 * `monday_start`, `monday_end`…). Sin fila, sin `has_schedule` o sin ningún día usable = no tiene turno.
 */
export const scheduleFromAdvisorSettings = (row: unknown): ReminderSchedule | null => {
    const record = asRecord(row);
    if (!record || record.has_schedule !== true) return null;
    const schedule = closedSchedule();
    for (const day of REMINDER_WEEK_DAYS) {
        schedule[day] = {
            enabled: record[`${day}_enabled`] === true,
            start: String(record[`${day}_start`] ?? '').slice(0, 5),
            end: String(record[`${day}_end`] ?? '').slice(0, 5),
        };
    }
    return hasUsableWindow(schedule) ? schedule : null;
};

/**
 * El horario de la agenda del negocio (`bre.agenda_configs.weekly_hours`: `[{ day, enabled, startTime, endTime }]`).
 * La agenda no cruza la medianoche (`agenda-slots.ts` trata inicio ≥ fin como cerrado): aquí igual.
 */
export const scheduleFromAgendaWeeklyHours = (value: unknown): ReminderSchedule | null => {
    if (!Array.isArray(value)) return null;
    const schedule = closedSchedule();
    for (const entry of value) {
        const record = asRecord(entry);
        if (!record) continue;
        const day = String(record.day ?? '').trim().toLowerCase();
        if (!isReminderWeekDay(day)) continue;
        const start = minutesOfDayFrom(record.startTime);
        const end = minutesOfDayFrom(record.endTime);
        schedule[day] = {
            enabled: record.enabled === true && start !== null && end !== null && start < end,
            start: String(record.startTime ?? '').slice(0, 5),
            end: String(record.endTime ?? '').slice(0, 5),
        };
    }
    return hasUsableWindow(schedule) ? schedule : null;
};

/** Turno del asesor → agenda del negocio → ninguno (horas corridas). */
export const resolveReminderSchedule = (
    advisorSettings: unknown,
    agendaWeeklyHours: unknown,
): { schedule: ReminderSchedule | null; source: ReminderScheduleSource } => {
    const advisor = scheduleFromAdvisorSettings(advisorSettings);
    if (advisor) return { schedule: advisor, source: 'advisor' };
    const agenda = scheduleFromAgendaWeeklyHours(agendaWeeklyHours);
    if (agenda) return { schedule: agenda, source: 'agenda' };
    return { schedule: null, source: 'none' };
};

const WEEKDAY_NAME_TO_DAY: Record<string, ReminderWeekDay> = {
    Sunday: 'sunday', Monday: 'monday', Tuesday: 'tuesday', Wednesday: 'wednesday',
    Thursday: 'thursday', Friday: 'friday', Saturday: 'saturday',
};

const formatters = new Map<string, Intl.DateTimeFormat>();

/** Un formateador por huso (crearlo es lo caro). Un huso inválido cae en el de Ecuador en vez de romper el lote. */
const formatterFor = (timezone: string): Intl.DateTimeFormat => {
    const key = String(timezone || '').trim() || DEFAULT_REMINDER_TIMEZONE;
    const cached = formatters.get(key);
    if (cached) return cached;
    const options: Intl.DateTimeFormatOptions = { weekday: 'long', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' };
    let formatter: Intl.DateTimeFormat;
    try {
        formatter = new Intl.DateTimeFormat('en-US', { ...options, timeZone: key });
    } catch {
        formatter = new Intl.DateTimeFormat('en-US', { ...options, timeZone: DEFAULT_REMINDER_TIMEZONE });
    }
    formatters.set(key, formatter);
    return formatter;
};

/** Día de la semana y minuto del día en `timezone` (lo mismo que `localMoment` de `weeklyShift.ts`). */
const localDayMinute = (timezone: string, at: Date): { day: ReminderWeekDay; minutesOfDay: number } => {
    const parts = Object.fromEntries(formatterFor(timezone).formatToParts(at).map((part) => [part.type, part.value]));
    const day = WEEKDAY_NAME_TO_DAY[parts.weekday] ?? 'monday';
    return { day, minutesOfDay: (Number(parts.hour) % 24) * 60 + Number(parts.minute) };
};

/** ¿La ventana de ese día cubre este minuto? Igual que `windowCoversMinute` de `weeklyShift.ts`. */
const windowCovers = (window: ReminderShiftWindow, minutesOfDay: number): boolean => {
    if (!window.enabled) return false;
    const start = minutesOfDayFrom(window.start);
    const end = minutesOfDayFrom(window.end);
    if (start === null || end === null) return false;
    return start <= end
        ? minutesOfDay >= start && minutesOfDay < end
        : minutesOfDay >= start || minutesOfDay < end;
};

/** ¿Está en turno en este instante? Sin horario, siempre (igual que `isOnWeeklyShift` con `null`). */
export const isInReminderShift = (schedule: ReminderSchedule | null, timezone: string, at: Date): boolean => {
    if (!schedule) return true;
    const { day, minutesOfDay } = localDayMinute(timezone, at);
    return windowCovers(schedule[day], minutesOfDay);
};

/** Más atrás de esto no se cuenta: un lead olvidado meses no necesita el número exacto para estar vencido. */
export const REMINDER_MAX_SCAN_DAYS = 60;

const MINUTE_MS = 60_000;
const MAX_STEP_MS = 60 * MINUTE_MS;

/**
 * Minutos de turno entre `from` y `to`. Sin horario cuentan todos (horas corridas).
 *
 * Avanza de límite en límite (inicio, fin o medianoche del día local), como mucho una hora por paso: entre dos
 * límites la respuesta de «¿está en turno?» no cambia, y el paso de una hora absorbe un cambio de horario de verano.
 */
export const inShiftMinutesBetween = (
    schedule: ReminderSchedule | null,
    timezone: string,
    from: Date,
    to: Date,
): number => {
    const end = to.getTime();
    let cursor = Math.max(from.getTime(), end - REMINDER_MAX_SCAN_DAYS * 24 * 60 * MINUTE_MS);
    if (!Number.isFinite(cursor) || !Number.isFinite(end) || end <= cursor) return 0;
    if (!schedule) return (end - cursor) / MINUTE_MS;

    let insideMs = 0;
    while (cursor < end) {
        const at = new Date(cursor);
        const { day, minutesOfDay } = localDayMinute(timezone, at);
        const window = schedule[day];
        let nextBoundary = 24 * 60;
        if (window.enabled) {
            for (const boundary of [minutesOfDayFrom(window.start), minutesOfDayFrom(window.end)]) {
                if (boundary !== null && boundary > minutesOfDay && boundary < nextBoundary) nextBoundary = boundary;
            }
        }
        // Los husos de hoy se corren en minutos enteros: los segundos locales son los de UTC.
        const intoMinuteMs = at.getUTCSeconds() * 1000 + at.getUTCMilliseconds();
        const stepMs = Math.min((nextBoundary - minutesOfDay) * MINUTE_MS - intoMinuteMs, MAX_STEP_MS);
        const stepEnd = Math.min(cursor + Math.max(stepMs, 1), end);
        if (windowCovers(window, minutesOfDay)) insideMs += stepEnd - cursor;
        cursor = stepEnd;
    }
    return insideMs / MINUTE_MS;
};

const toDate = (value: unknown): Date | null => {
    if (value instanceof Date) return Number.isFinite(value.getTime()) ? value : null;
    if (typeof value !== 'string' || !value.trim()) return null;
    const parsed = new Date(value);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
};

export interface AttendReminderClockInput {
    /** `lead_assignments.assigned_at`: cuándo empezó ESTA asignación. */
    assignedAt: unknown;
    /** `attend_reminder_enabled_at`: encender el recordatorio nunca es retroactivo. */
    enabledAt?: unknown;
    now: Date;
    thresholdHours: unknown;
    schedule: ReminderSchedule | null;
    timezone: string;
}

export interface AttendReminderEvaluation {
    due: boolean;
    /** El más tardío entre la asignación y el encendido del recordatorio. `null` = la asignación no tiene fecha. */
    clockStartedAt: Date | null;
    inShiftMinutes: number;
    thresholdHours: number;
}

/** ¿Ya pasaron las horas de turno del plazo desde que empezó el reloj? */
export const evaluateAttendReminder = (input: AttendReminderClockInput): AttendReminderEvaluation => {
    const thresholdHours = clampAttendReminderHours(input.thresholdHours);
    const assignedAt = toDate(input.assignedAt);
    if (!assignedAt) return { due: false, clockStartedAt: null, inShiftMinutes: 0, thresholdHours };
    const enabledAt = toDate(input.enabledAt);
    const clockStartedAt = enabledAt && enabledAt.getTime() > assignedAt.getTime() ? enabledAt : assignedAt;
    const inShiftMinutes = inShiftMinutesBetween(input.schedule, input.timezone, clockStartedAt, input.now);
    return { due: inShiftMinutes >= thresholdHours * 60, clockStartedAt, inShiftMinutes, thresholdHours };
};

/** «45 min», «2 h», «3 h 10 min». */
export const formatWaitedTime = (minutes: number): string => {
    const total = Math.max(0, Math.floor(Number.isFinite(minutes) ? minutes : 0));
    const hours = Math.floor(total / 60);
    const rest = total % 60;
    if (hours === 0) return `${rest} min`;
    return rest ? `${hours} h ${rest} min` : `${hours} h`;
};
