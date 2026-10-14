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
