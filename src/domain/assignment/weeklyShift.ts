/**
 * «¿Está dentro de su horario en este instante?» — una sola regla para dos horarios distintos.
 *
 * 1. El horario de atención del ASISTENTE (`computeServiceHoursLiveStatus`, botSettings.ts), que n8n
 *    evalúa en cada mensaje y Postgres en `public.service_hours_open_at`.
 * 2. El turno de cada ASESOR (`isOnWeeklyShift`), que Postgres evalúa al repartir un lead en
 *    `public.advisor_on_shift_at`.
 *
 * Son el mismo cálculo a propósito: mismo día de la semana en la zona horaria dada, mismo cruce de
 * medianoche (inicio > fin = la ventana pasa de un día al siguiente), misma regla de «día habilitado
 * sin horas válidas = fuera de horario». Si alguno diverge, la pantalla diría «en turno» y el reparto
 * haría otra cosa sin ningún error. Paridad: tests/domain/serviceHoursParity.test.mjs y
 * tests/domain/advisorShiftParity.test.mjs.
 *
 * Puro: sin React, sin red. Usa `Intl.DateTimeFormat`, que el navegador y Node resuelven igual.
 */

export type WeekDay = 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';

export const WEEK_DAYS: WeekDay[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

export const WEEK_DAY_LABELS: Record<WeekDay, string> = {
    monday: 'Lunes',
    tuesday: 'Martes',
    wednesday: 'Miércoles',
    thursday: 'Jueves',
    friday: 'Viernes',
    saturday: 'Sábado',
    sunday: 'Domingo',
};

export interface ShiftWindow {
    enabled: boolean;
    /** «HH:MM», 24 h. */
    start: string;
    end: string;
}

export type WeeklySchedule = Record<WeekDay, ShiftWindow>;

const HHMM_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Un día habilitado necesita inicio y fin válidos; uno deshabilitado no necesita nada. */
export const shiftWindowIsValid = (window: ShiftWindow): boolean =>
    !window.enabled || (HHMM_PATTERN.test(window.start) && HHMM_PATTERN.test(window.end));

const WEEKDAY_NAME_TO_DAY: Record<string, WeekDay> = {
    Sunday: 'sunday', Monday: 'monday', Tuesday: 'tuesday', Wednesday: 'wednesday',
    Thursday: 'thursday', Friday: 'friday', Saturday: 'saturday',
};

const toMinutesOfDay = (hhmm: string): number | null => {
    // Postgres devuelve `time` como «09:00:00»: se aceptan los segundos y se ignoran.
    const value = String(hhmm ?? '').slice(0, 5);
    if (!HHMM_PATTERN.test(value)) return null;
    const [hours, minutes] = value.split(':').map(Number);
    return hours * 60 + minutes;
};

export interface LocalMoment {
    day: WeekDay;
    hour: number;
    minute: number;
    /** Minutos desde la medianoche local. */
    minutesOfDay: number;
}

/** Día de la semana y minuto del día en `timezone`, en el instante `now`. */
export const localMoment = (timezone: string, now: Date = new Date()): LocalMoment => {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        weekday: 'long',
        hour: 'numeric',
        minute: 'numeric',
        hourCycle: 'h23',
    }).formatToParts(now);
    const partMap = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const day = WEEKDAY_NAME_TO_DAY[partMap.weekday] ?? 'monday';
    const hour = Number(partMap.hour) % 24;
    const minute = Number(partMap.minute);
    return { day, hour, minute, minutesOfDay: hour * 60 + minute };
};

/** ¿La ventana de ese día cubre este minuto? Inicio > fin cruza la medianoche. */
export const windowCoversMinute = (window: ShiftWindow, minutesOfDay: number): boolean => {
    if (!window.enabled) return false;
    const start = toMinutesOfDay(window.start);
    const end = toMinutesOfDay(window.end);
    if (start === null || end === null) return false;
    return start <= end
        ? minutesOfDay >= start && minutesOfDay < end
        : minutesOfDay >= start || minutesOfDay < end;
};

/**
 * Turno de un asesor. `schedule` nulo = no tiene horario cargado = siempre en turno, que es lo que
 * hace `advisor_on_shift_at` cuando no hay fila o `has_schedule` es falso.
 */
export const isOnWeeklyShift = (
    schedule: WeeklySchedule | null,
    timezone: string,
    now: Date = new Date(),
): boolean => {
    if (!schedule) return true;
    const moment = localMoment(timezone || 'America/Guayaquil', now);
    return windowCoversMinute(schedule[moment.day], moment.minutesOfDay);
};
