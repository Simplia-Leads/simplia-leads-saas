// Free booking slots computed in code (2026-10-14). The model used to work them
// out itself from the business hours and the list of booked meetings, and
// invented conflicts ("12:00 ya está agendada" with nothing booked at 12:00).
// Pure and dependency-free so it can be unit-tested.

export type WeeklyHours = { day: string; enabled: boolean; startTime: string; endTime: string }[];
export type BookedSlot = { date: string; time: string };
export type FreeDay = { date: string; label: string; slots: string[] };

const DAY_KEYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const DAY_LABELS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

const toMinutes = (value: string): number | null => {
    const match = /^(\d{1,2}):(\d{2})/.exec(String(value || "").trim());
    if (!match) return null;
    return Number(match[1]) * 60 + Number(match[2]);
};
const toClock = (minutes: number) =>
    `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Local calendar date and minute of the day for `now` in the business timezone. */
const localNow = (now: Date, timezone: string) => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
        timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(now).map((part) => [part.type, part.value]));
    return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
};

const addDays = (isoDate: string, days: number) => {
    const [y, m, d] = isoDate.split("-").map(Number);
    const value = new Date(Date.UTC(y, m - 1, d + days, 12));
    return value.toISOString().slice(0, 10);
};

/**
 * Every free START time of the given days in a compact form (2026-10-28): consecutive steps collapse
 * into a range, e.g. `- jueves 12/11/2026: 08:00–09:45, 10:30–17:30`. The short list the model OFFERS
 * keeps showing the first days in full; this one lets it answer "¿el 12 de noviembre a las 10?" for any
 * day of the window without a prompt of hundreds of times (30 days × 40 starts would be ~5k tokens).
 */
export const renderAvailabilityWindow = (days: FreeDay[], intervalMinutes: number): string => {
    const step = Math.max(5, Math.round(intervalMinutes || 30));
    return days.map((day) => {
        const starts = day.slots.map(toMinutes).filter((value): value is number => value !== null);
        const ranges: string[] = [];
        let from = starts[0];
        let previous = starts[0];
        for (const start of starts.slice(1).concat(Number.NaN)) {
            if (start - previous === step) { previous = start; continue; }
            ranges.push(from === previous ? toClock(from) : `${toClock(from)}–${toClock(previous)}`);
            from = start;
            previous = start;
        }
        return `- ${day.label}: ${ranges.join(", ")}`;
    }).join("\n");
};

export const computeFreeSlots = (options: {
    timezone: string;
    intervalMinutes: number;
    durationMinutes: number;
    capacity: number;
    weeklyHours: WeeklyHours;
    booked: BookedSlot[];
    now: Date;
    horizonDays?: number;
    maxDays?: number;
    minLeadMinutes?: number;
}): FreeDay[] => {
    const interval = Math.max(5, Math.round(options.intervalMinutes || 30));
    const duration = Math.max(5, Math.round(options.durationMinutes || interval));
    const capacity = Math.max(1, Math.round(options.capacity || 1));
    const { date: today, minutes: nowMinutes } = localNow(options.now, options.timezone || "America/Guayaquil");
    const bookedByDate = new Map<string, number[]>();
    for (const slot of options.booked || []) {
        const start = toMinutes(slot.time);
        if (start === null || !slot.date) continue;
        const key = String(slot.date).slice(0, 10);
        bookedByDate.set(key, [...(bookedByDate.get(key) || []), start]);
    }
    const result: FreeDay[] = [];
    for (let offset = 0; offset < (options.horizonDays ?? 14) && result.length < (options.maxDays ?? 6); offset += 1) {
        const date = addDays(today, offset);
        const [y, m, d] = date.split("-").map(Number);
        const weekday = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
        const hours = (options.weeklyHours || []).find((entry) => entry.day === DAY_KEYS[weekday]);
        if (!hours?.enabled) continue;
        const open = toMinutes(hours.startTime);
        const close = toMinutes(hours.endTime);
        if (open === null || close === null) continue;
        const taken = bookedByDate.get(date) || [];
        const slots: string[] = [];
        for (let start = open; start + duration <= close; start += interval) {
            if (offset === 0 && start < nowMinutes + (options.minLeadMinutes ?? 60)) continue;
            // A booking occupies [t, t + duration); count every booking that overlaps.
            const overlapping = taken.filter((t) => t < start + duration && start < t + duration).length;
            if (overlapping < capacity) slots.push(toClock(start));
        }
        if (slots.length) {
            result.push({ date, label: `${DAY_LABELS[weekday]} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`, slots });
        }
    }
    return result;
};

// ---------------------------------------------------------------------------
// Horario de la sede (2026-12-21, solo citas). La sede que el cliente eligió en «Qué preguntar antes» manda sobre
// bre.agenda_configs.weekly_hours: `computeFreeSlots` recibe su horario y las reservas de esa sede, y lo que quede
// fuera de su horario se responde aquí, sin modelo.
// ---------------------------------------------------------------------------

const foldText = (value: string): string => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const branchKey = (value: string): string => foldText(value).replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(?:sedes?|agencias?|sucursal(?:es)?|locales|local|tiendas?|oficinas?|centro)\b/g, " ").replace(/\s+/g, " ").trim();

/** ¿Esta reserva ocupa cupo en esa sede? Una reserva sin sede guardada ocupa en todas: ante la duda, no se sobrevende. */
export const isSameBranch = (agency: string | null | undefined, branchName: string): boolean => {
    const booked = branchKey(agency ?? "");
    const branch = branchKey(branchName);
    return !booked || !branch || booked === branch || branch.endsWith(` ${booked}`) || booked.endsWith(` ${branch}`);
};

const weekdayOf = (isoDate: string): number => {
    const [y, m, d] = isoDate.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
};
const openHours = (weeklyHours: WeeklyHours, weekday: number): { open: number; close: number } | null => {
    const hours = weeklyHours.find((entry) => entry.day === DAY_KEYS[weekday] && entry.enabled);
    const open = hours ? toMinutes(hours.startTime) : null;
    const close = hours ? toMinutes(hours.endTime) : null;
    return open === null || close === null || open >= close ? null : { open, close };
};

/** «closed» = ese día no atiende; «outside» = la cita no cabe dentro de su horario; null = es una hora de atención. */
export const branchHoursProblem = ({ weeklyHours, durationMinutes, date, time }: {
    weeklyHours: WeeklyHours; durationMinutes: number; date: string; time: string;
}): "closed" | "outside" | null => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const hours = openHours(weeklyHours, weekdayOf(date));
    if (!hours) return "closed";
    const start = toMinutes(time);
    if (start === null) return null;
    return start < hours.open || start + Math.max(5, durationMinutes || 30) > hours.close ? "outside" : null;
};

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const FOLDED_DAYS = DAY_LABELS.map(foldText);

/** El día que pide el cliente. Solo formas claras: una palabra mal escrita la sigue leyendo el modelo. */
const requestedDate = (text: string, today: string): string | null => {
    const t = foldText(text).replace(/setiembre/g, "septiembre");
    const upcoming = (month: number, day: number) => {
        const make = (year: number) => `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const year = Number(today.slice(0, 4));
        return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? (make(year) < today ? make(year + 1) : make(year)) : null;
    };
    const named = t.match(new RegExp(`\\b(\\d{1,2})\\s*(?:de\\s+)?(${MONTHS.join("|")})\\b`));
    if (named) return upcoming(MONTHS.indexOf(named[2]) + 1, Number(named[1]));
    const numeric = t.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-]\d{2,4})?\b/);
    if (numeric) return upcoming(Number(numeric[2]), Number(numeric[1]));
    const weekdays = [...new Set(FOLDED_DAYS.flatMap((day, index) => new RegExp(`\\b${day}s?\\b`).test(t) ? [index] : []))];
    if (weekdays.length > 1) return null;
    if (weekdays.length === 1) {
        const numbered = t.match(new RegExp(`\\b${FOLDED_DAYS[weekdays[0]]}\\s+(\\d{1,2})\\b(?!\\s*(?::|h\\b|am|pm))`));
        for (let offset = 0; offset < 62; offset += 1) {
            const date = addDays(today, offset);
            if (weekdayOf(date) === weekdays[0] && (!numbered || Number(date.slice(8)) === Number(numbered[1]))) return date;
        }
        return null;
    }
    if (/\bpasado manana\b/.test(t)) return addDays(today, 2);
    if (/\bhoy\b/.test(t)) return today;
    return /\bmanana\b/.test(t.replace(/\b(?:de|en|por|a)?\s*la manana\b/g, " ")) ? addDays(today, 1) : null;
};

/** Las horas que puede significar lo que escribió: «a las 5» es la tarde o, si no, la madrugada. */
const requestedTimes = (text: string): number[] => {
    const t = foldText(text).replace(/\b(\d{1,2})\s*h\s*(\d{2})\b/g, "$1:$2");
    const match = t.match(/\b(\d{1,2})[:.](\d{2})\s*(am|pm|a\.\s?m\.?|p\.\s?m\.?|de la tarde|de la noche|de la manana)?/)
        ?? t.match(/\b(?:a las?|las|tipo|como a las)\s+(\d{1,2})()\s*(am|pm|de la tarde|de la noche|de la manana)?\b/)
        ?? t.match(/\b(\d{1,2})()\s*(am|pm)\b/);
    if (!match) return [];
    const hour = Number(match[1]);
    const minute = match[2] ? Number(match[2]) : 0;
    if (hour > 23 || minute > 59) return [];
    const meridiem = match[3] ?? "";
    const hours = /p|tarde|noche/.test(meridiem) ? [hour < 12 ? hour + 12 : hour]
        : meridiem ? [hour === 12 ? 0 : hour]
        : hour >= 1 && hour <= 7 ? [hour + 12, hour] : [hour];
    return hours.map((value) => value * 60 + minute);
};

/** El cliente escribió un día y una hora: está pidiendo una cita aunque no diga «agendar». */
export const asksForDayAndTime = (message: string, timezone: string, now: Date): boolean =>
    requestedTimes(message).length > 0 && requestedDate(message, localNow(now, timezone).date) !== null;

const plural = (weekday: number): string => DAY_LABELS[weekday].endsWith("s") ? DAY_LABELS[weekday] : `${DAY_LABELS[weekday]}s`;

const nearestDays = (days: FreeDay[], date: string): string => days
    .filter((day) => day.slots.length)
    .sort((a, b) => Math.abs(Date.parse(a.date) - Date.parse(date)) - Math.abs(Date.parse(b.date) - Date.parse(date)))
    .slice(0, 2).sort((a, b) => a.date.localeCompare(b.date))
    .map((day) => `- ${day.label}: ${spread(day.slots, 6).join(", ")}`).join("\n");

/** Unas pocas horas repartidas en el día: la lista entera no se lee en un chat. */
const spread = (slots: string[], count: number): string[] => slots.length <= count ? slots
    : Array.from({ length: count }, (_, index) => slots[Math.round(index * (slots.length - 1) / (count - 1))]);

/**
 * Respuesta para un día o una hora en que la sede elegida no atiende: dice su horario de ese día y ofrece horas
 * libres de verdad. Null = lo pedido cabe en su horario, o no se entiende con certeza: sigue el modelo con los
 * horarios libres reales. `previous` es el último mensaje del asistente, de donde sale el día si el cliente solo dio la hora.
 */
export const outsideBranchHoursReply = ({ branchName, weeklyHours, durationMinutes, timezone, now, message, previous, freeDays }: {
    branchName: string; weeklyHours: WeeklyHours; durationMinutes: number; timezone: string; now: Date;
    message: string; previous?: string; freeDays: FreeDay[];
}): string | null => {
    const today = localNow(now, timezone).date;
    const times = requestedTimes(message);
    const own = requestedDate(message, today);
    const date = own ?? (times.length ? onlyDate(previous ?? "", today) : null);
    if (!date) return null;
    const weekday = weekdayOf(date);
    const hours = openHours(weeklyHours, weekday);
    const name = branchName.trim();
    const ask = "¿Cuál le queda mejor?";
    if (!hours) {
        const options = nearestDays(freeDays, date);
        return `Los ${plural(weekday)} no atendemos en ${name}.${options ? ` Estos son los horarios libres más cercanos:\n${options}\n\n${ask}` : " ¿Qué otro día le queda bien?"}`;
    }
    const duration = Math.max(5, durationMinutes || 30);
    if (!times.length || times.some((time) => time >= hours.open && time + duration <= hours.close)) return null;
    const lead = `Los ${plural(weekday)} atendemos en ${name} de ${toClock(hours.open)} a ${toClock(hours.close)}, así que a las ${toClock(times[0])} no es posible.`;
    const sameDay = freeDays.find((day) => day.date === date)?.slots ?? [];
    if (sameDay.length) {
        const near = [...sameDay].sort((a, b) => Math.abs((toMinutes(a) ?? 0) - times[0]) - Math.abs((toMinutes(b) ?? 0) - times[0])).slice(0, 4).sort();
        return `${lead} Ese día tengo libre: ${near.join(", ")}.\n\n${ask}`;
    }
    const options = nearestDays(freeDays, date);
    return `${lead}${options ? ` Estos son los horarios libres más cercanos:\n${options}\n\n${ask}` : " ¿Qué otra hora le queda bien?"}`;
};

/** El único día del que hablaba el mensaje anterior; con dos o más no se adivina. */
const onlyDate = (text: string, today: string): string | null => {
    const t = foldText(text).replace(/setiembre/g, "septiembre");
    const numeric = new Set([...t.matchAll(/\b(\d{1,2})[/-](\d{1,2})[/-]\d{4}\b/g)].map((match) => `${Number(match[1])}/${Number(match[2])}`));
    if (numeric.size > 1) return null;
    if (numeric.size === 1) return requestedDate([...numeric][0], today);
    const months = [...t.matchAll(new RegExp(`\\b\\d{1,2}\\s*(?:de\\s+)?(?:${MONTHS.join("|")})\\b`, "g"))].map((match) => match[0]);
    if (new Set(months).size > 1) return null;
    return requestedDate(t, today);
};
