import { CalendarClock } from "lucide-react";

/**
 * "Así se verá tu agenda": the start times the assistant would offer on one
 * day with the current settings. Recomputed live by the step as the business
 * changes interval, duration or hours.
 */
export const AgendaDayPreview = ({
    dayLabel,
    hoursLabel,
    slots,
    capacityLabel,
    emptyMessage = "Con este horario no queda ningún espacio para agendar. Revisa la hora de inicio y fin.",
}: {
    dayLabel: string;
    hoursLabel: string;
    slots: string[];
    capacityLabel: string;
    emptyMessage?: string;
}) => (
    <div className="space-y-3 rounded-2xl border border-border bg-white p-4" aria-live="polite">
        <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold text-[#071D4F]">
                <CalendarClock className="h-4 w-4 text-primary" aria-hidden />
                Así se verá tu agenda · {dayLabel}
            </p>
            <span className="text-xs text-muted-foreground">{hoursLabel}</span>
        </div>
        {slots.length === 0 ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{emptyMessage}</p>
        ) : (
            <ul className="flex flex-wrap gap-2" aria-label={`Horas que ofrecerá tu asistente el ${dayLabel}`}>
                {slots.map((slot) => (
                    <li key={slot} className="rounded-lg border border-primary/30 bg-primary/5 px-2.5 py-1 text-sm font-medium text-[#071D4F]">{slot}</li>
                ))}
            </ul>
        )}
        <p className="text-xs text-muted-foreground">{capacityLabel}</p>
    </div>
);
