/**
 * Reminder to the advisor about leads still unanswered in «Leads por atender» (2026-12-24).
 *
 * Owner's decision:
 *   - The email goes ONLY to the assigned advisor. Never to admins or other advisors.
 *   - One deadline per business (whole hours, 1 to 72) and checkboxes to choose which ORIGIN the lead comes from.
 *   - The clock counts ONLY the advisor's shift hours; without a shift, the business's agenda hours; without an
 *     agenda either, wall-clock hours.
 *   - A single reminder per assignment. If someone replies from the app before the deadline, nothing is sent.
 *
 * The «is on shift?» check is the one in `weeklyShift.ts` (same weekday in the given time zone, same midnight
 * crossing when start > end), written here again because this file has an EXACT COPY in
 * `supabase/functions/_shared/attend-reminder.ts` (Deno does not import from `src/`). Parity:
 * `tests/features/attendReminderParity.test.mjs`; `tests/domain/attendReminder.test.mjs` checks minute by minute
 * that the shift counts the same as `isOnWeeklyShift`.
 *
 * Pure: no React, no network, no `Deno`. Doc: docs/operacion/TIEMPOS_DE_RESPUESTA_Y_LEADS_SIN_RESPUESTA.md
 * §«Recordatorio al asesor».
 */

type UnknownRecord = Record<string, unknown>;

// ── Origins ──────────────────────────────────────────────────────────────────────────────────────────────

/** Stable codes: stored in `lead_assignments.origin` and in `organization_notification_settings`. */
export const ATTEND_REMINDER_ORIGINS = ['assistant_handoff', 'followup_queue', 'admin', 'transfer', 'claim'] as const;
export type AttendReminderOrigin = typeof ATTEND_REMINDER_ORIGINS[number];

export const ATTEND_REMINDER_ORIGIN_LABELS: Record<AttendReminderOrigin, string> = {
    assistant_handoff: 'Derivado por el asistente',
    followup_queue: 'Cola de seguimiento humano',
    admin: 'Enviado por un administrador',
    transfer: 'Traspaso',
    claim: 'Tomado por el asesor',
};

/** One line per origin, for Ajustes → Notificaciones. Says where the lead comes from, using the app's names. */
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

/** All but «Tomado por el asesor». */
export const DEFAULT_ATTEND_REMINDER_ORIGINS: AttendReminderOrigin[] = ['assistant_handoff', 'followup_queue', 'admin', 'transfer'];

export const ATTEND_REMINDER_MIN_HOURS = 1;
export const ATTEND_REMINDER_MAX_HOURS = 72;
export const DEFAULT_ATTEND_REMINDER_HOURS = 2;

export const isAttendReminderOrigin = (value: unknown): value is AttendReminderOrigin =>
    typeof value === 'string' && (ATTEND_REMINDER_ORIGINS as readonly string[]).includes(value);

/** Whole hours between 1 and 72; anything that is not a number falls back to the default. */
export const clampAttendReminderHours = (value: unknown): number => {
    const parsed = typeof value === 'number' ? value : Number(String(value ?? '').trim());
    if (!Number.isFinite(parsed) || String(value ?? '').trim() === '') return DEFAULT_ATTEND_REMINDER_HOURS;
    return Math.min(Math.max(Math.trunc(parsed), ATTEND_REMINDER_MIN_HOURS), ATTEND_REMINDER_MAX_HOURS);
};

/** Only known codes, without repeats, in canonical order. No array = the defaults; `[]` is valid. */
export const normalizeAttendReminderOrigins = (value: unknown): AttendReminderOrigin[] => {
    if (!Array.isArray(value)) return [...DEFAULT_ATTEND_REMINDER_ORIGINS];
    const chosen = new Set(value.filter(isAttendReminderOrigin));
    return ATTEND_REMINDER_ORIGINS.filter((origin) => chosen.has(origin));
};

/**
 * The origin of an assignment. A row without `origin` predates this feature or was left by automatic routing without
 * saying where it came from: `admin`/`transfer`/`claim` are read from `assigned_by` (as the
 * `lead_assignments_fill_origin` trigger does) and `auto` counts as handed off by the assistant, which is how those
 * rows were born. SQL mirror: `public.lead_assignment_effective_origin`.
 */
export const effectiveAssignmentOrigin = (origin: unknown, assignedBy: unknown): AttendReminderOrigin => {
    if (isAttendReminderOrigin(origin)) return origin;
    if (assignedBy === 'admin' || assignedBy === 'transfer' || assignedBy === 'claim') return assignedBy;
    return 'assistant_handoff';
};

/**
 * Which origin each `lead-workflow-api` action that puts the lead in someone's tray leaves. `null` = that action does
 * not assign (or someone else decides the origin: the automatic return from the History keeps the one it had).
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

// ── Business settings ────────────────────────────────────────────────────────────────────────────────────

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

/** The `organization_notification_settings` row (or nothing) as complete settings. */
export const normalizeAttendReminderSettings = (row: unknown): AttendReminderSettings => {
    const record = asRecord(row);
    if (!record) return { ...DEFAULT_ATTEND_REMINDER_SETTINGS, origins: [...DEFAULT_ATTEND_REMINDER_ORIGINS] };
    return {
        enabled: record.attend_reminder_enabled === true,
        hours: clampAttendReminderHours(record.attend_reminder_hours),
        origins: normalizeAttendReminderOrigins(record.attend_reminder_origins),
    };
};

/** `null` = can be saved. Enabled without any origin would remind nothing: the user is asked to turn it off. */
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

// ── The shift ────────────────────────────────────────────────────────────────────────────────────────────

export type ReminderWeekDay = 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';

export const REMINDER_WEEK_DAYS: ReminderWeekDay[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

/** Same shape as `ShiftWindow` in `weeklyShift.ts`: «HH:MM», 24 h; start > end crosses midnight. */
export interface ReminderShiftWindow {
    enabled: boolean;
    start: string;
    end: string;
}

export type ReminderSchedule = Record<ReminderWeekDay, ReminderShiftWindow>;

/** Where the schedule used for counting came from: the advisor's shift, the business's agenda, or none. */
export type ReminderScheduleSource = 'advisor' | 'agenda' | 'none';

/** How the email phrases the hours waited: «de su turno», «del horario de la agenda» or «corridas». */
export const REMINDER_SCHEDULE_SOURCE_PHRASES: Record<ReminderScheduleSource, string> = {
    advisor: 'de su turno',
    agenda: 'del horario de atención del negocio',
    none: 'corridas',
};

export const DEFAULT_REMINDER_TIMEZONE = 'America/Guayaquil';

const HHMM_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const asRecord = (value: unknown): UnknownRecord | null =>
    value && typeof value === 'object' && !Array.isArray(value) ? value as UnknownRecord : null;

/** «HH:MM» or «HH:MM:SS» (Postgres returns `time` with seconds) → minutes since midnight. */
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

/** At least one day with a valid start and end that differ: without it the clock would never advance. */
const hasUsableWindow = (schedule: ReminderSchedule): boolean => REMINDER_WEEK_DAYS.some((day) => {
    const window = schedule[day];
    const start = minutesOfDayFrom(window.start);
    const end = minutesOfDayFrom(window.end);
    return window.enabled && start !== null && end !== null && start !== end;
});

/**
 * The advisor's shift from their `organization_member_lead_settings` row (`has_schedule`, `monday_enabled`,
 * `monday_start`, `monday_end`…). No row, no `has_schedule` or no usable day = no shift.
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
 * The business's agenda hours (`bre.agenda_configs.weekly_hours`: `[{ day, enabled, startTime, endTime }]`).
 * The agenda does not cross midnight (`agenda-slots.ts` treats start ≥ end as closed): same here.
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

/** Advisor's shift → business's agenda → none (wall-clock hours). */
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

/**
 * One formatter per time zone (creating it is the expensive part). An invalid zone falls back to Ecuador's instead of
 * breaking the batch.
 */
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

/** Weekday and minute of the day in `timezone` (same as `localMoment` in `weeklyShift.ts`). */
const localDayMinute = (timezone: string, at: Date): { day: ReminderWeekDay; minutesOfDay: number } => {
    const parts = Object.fromEntries(formatterFor(timezone).formatToParts(at).map((part) => [part.type, part.value]));
    const day = WEEKDAY_NAME_TO_DAY[parts.weekday] ?? 'monday';
    return { day, minutesOfDay: (Number(parts.hour) % 24) * 60 + Number(parts.minute) };
};

/** Does that day's window cover this minute? Same as `windowCoversMinute` in `weeklyShift.ts`. */
const windowCovers = (window: ReminderShiftWindow, minutesOfDay: number): boolean => {
    if (!window.enabled) return false;
    const start = minutesOfDayFrom(window.start);
    const end = minutesOfDayFrom(window.end);
    if (start === null || end === null) return false;
    return start <= end
        ? minutesOfDay >= start && minutesOfDay < end
        : minutesOfDay >= start || minutesOfDay < end;
};

/** On shift at this instant? Without a schedule, always (same as `isOnWeeklyShift` with `null`). */
export const isInReminderShift = (schedule: ReminderSchedule | null, timezone: string, at: Date): boolean => {
    if (!schedule) return true;
    const { day, minutesOfDay } = localDayMinute(timezone, at);
    return windowCovers(schedule[day], minutesOfDay);
};

const MINUTE_MS = 60_000;
const MAX_STEP_MS = 60 * MINUTE_MS;
const WEEK_MS = 7 * 24 * 60 * MINUTE_MS;

/**
 * Exact shift minutes between two instants, boundary by boundary (start, end or local midnight), at most one hour per
 * step: between two boundaries the «on shift?» answer does not change, and the one-hour step absorbs a
 * daylight-saving change.
 */
const scanInShiftMinutes = (schedule: ReminderSchedule, timezone: string, from: number, to: number): number => {
    let cursor = from;
    let insideMs = 0;
    while (cursor < to) {
        const at = new Date(cursor);
        const { day, minutesOfDay } = localDayMinute(timezone, at);
        const window = schedule[day];
        let nextBoundary = 24 * 60;
        if (window.enabled) {
            for (const boundary of [minutesOfDayFrom(window.start), minutesOfDayFrom(window.end)]) {
                if (boundary !== null && boundary > minutesOfDay && boundary < nextBoundary) nextBoundary = boundary;
            }
        }
        // Today's time zones are offset by whole minutes: local seconds equal UTC seconds.
        const intoMinuteMs = at.getUTCSeconds() * 1000 + at.getUTCMilliseconds();
        const stepMs = Math.min((nextBoundary - minutesOfDay) * MINUTE_MS - intoMinuteMs, MAX_STEP_MS);
        const stepEnd = Math.min(cursor + Math.max(stepMs, 1), to);
        if (windowCovers(window, minutesOfDay)) insideMs += stepEnd - cursor;
        cursor = stepEnd;
    }
    return insideMs / MINUTE_MS;
};

/**
 * Shift minutes between `from` and `to`. Without a schedule every minute counts (wall-clock hours).
 *
 * Up to two weeks are scanned exactly. A longer span is never truncated: the schedule repeats every week, so all
 * whole weeks but the last count as one scanned week times their number, and the last one to two weeks are scanned
 * exactly. That keeps the cost bounded and lets a sparse shift (one hour a week) still reach a 72-hour deadline
 * (Codex review on PR #146). A daylight-saving change inside the multiplied weeks can move the count by at most an
 * hour per change; Ecuador has none.
 */
export const inShiftMinutesBetween = (
    schedule: ReminderSchedule | null,
    timezone: string,
    from: Date,
    to: Date,
): number => {
    const start = from.getTime();
    const end = to.getTime();
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
    if (!schedule) return (end - start) / MINUTE_MS;
    const wholeWeeks = Math.floor((end - start) / WEEK_MS) - 1;
    if (wholeWeeks < 1) return scanInShiftMinutes(schedule, timezone, start, end);
    const oneWeek = scanInShiftMinutes(schedule, timezone, start, start + WEEK_MS);
    return oneWeek * wholeWeeks + scanInShiftMinutes(schedule, timezone, start + wholeWeeks * WEEK_MS, end);
};

const toDate = (value: unknown): Date | null => {
    if (value instanceof Date) return Number.isFinite(value.getTime()) ? value : null;
    if (typeof value !== 'string' || !value.trim()) return null;
    const parsed = new Date(value);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
};

export interface AttendReminderClockInput {
    /** `lead_assignments.assigned_at`: when THIS assignment started. */
    assignedAt: unknown;
    /** `attend_reminder_enabled_at`: turning the reminder on is never retroactive. */
    enabledAt?: unknown;
    now: Date;
    thresholdHours: unknown;
    schedule: ReminderSchedule | null;
    timezone: string;
}

export interface AttendReminderEvaluation {
    due: boolean;
    /** The later of the assignment and the reminder being turned on. `null` = the assignment has no date. */
    clockStartedAt: Date | null;
    inShiftMinutes: number;
    thresholdHours: number;
}

/** Have the deadline's shift hours elapsed since the clock started? */
export const evaluateAttendReminder = (input: AttendReminderClockInput): AttendReminderEvaluation => {
    const thresholdHours = clampAttendReminderHours(input.thresholdHours);
    const assignedAt = toDate(input.assignedAt);
    if (!assignedAt) return { due: false, clockStartedAt: null, inShiftMinutes: 0, thresholdHours };
    const enabledAt = toDate(input.enabledAt);
    const clockStartedAt = enabledAt && enabledAt.getTime() > assignedAt.getTime() ? enabledAt : assignedAt;
    const inShiftMinutes = inShiftMinutesBetween(input.schedule, input.timezone, clockStartedAt, input.now);
    return { due: inShiftMinutes >= thresholdHours * 60, clockStartedAt, inShiftMinutes, thresholdHours };
};

/** The cron runs every 15 minutes: re-checking sooner would never change anything. */
export const MIN_RECHECK_MINUTES = 15;

/**
 * When a not-yet-due assignment is worth evaluating again. Shift time never runs faster than the clock, so the shift
 * minutes still missing, counted as wall-clock minutes from now, are the earliest moment it could become due: never
 * later than the real due time, whatever the schedule does in between (a changed shift included). Until then the
 * sweep leaves it out, so not-yet-due assignments cannot fill every batch and hide the due ones (Codex review on
 * PR #146).
 */
export const nextAttendReminderCheckAt = (evaluation: AttendReminderEvaluation, now: Date): Date => {
    const missing = Math.max(evaluation.thresholdHours * 60 - evaluation.inShiftMinutes, 0);
    return new Date(now.getTime() + Math.max(missing, MIN_RECHECK_MINUTES) * MINUTE_MS);
};

/** «45 min», «2 h», «3 h 10 min». */
export const formatWaitedTime = (minutes: number): string => {
    const total = Math.max(0, Math.floor(Number.isFinite(minutes) ? minutes : 0));
    const hours = Math.floor(total / 60);
    const rest = total % 60;
    if (hours === 0) return `${rest} min`;
    return rest ? `${hours} h ${rest} min` : `${hours} h`;
};
