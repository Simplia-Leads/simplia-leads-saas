/**
 * Start times the assistant could offer in one day, for the onboarding's
 * live "así se verá tu agenda" preview. Same rule the bot applies
 * (N8N_WORKFLOW.md §38, "último inicio"): a slot is offered only if it also
 * ends inside opening hours. For appointments the duration is 0, so any
 * start before closing time counts.
 */
const toMinutes = (time: string): number | null => {
    const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) return null;
    return hours * 60 + minutes;
};

const toTime = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export const slotStartTimes = (startTime: string, endTime: string, intervalMinutes: number, durationMinutes = 0, limit = 48): string[] => {
    const start = toMinutes(startTime);
    const end = toMinutes(endTime);
    if (start === null || end === null || end <= start || !(intervalMinutes > 0)) return [];
    const slots: string[] = [];
    for (let at = start; at < end && slots.length < limit; at += intervalMinutes) {
        if (durationMinutes > 0 ? at + durationMinutes <= end : at < end) slots.push(toTime(at));
    }
    return slots;
};
