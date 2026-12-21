// El caso de un cliente a lo largo del tiempo (2026-12-21): cuándo su última cita ya pasó y qué mensaje produjo la
// salida de las preguntas. Puro: qualification-runtime-api pone la base y tests/conversation/ corre lo mismo.
// La decisión de si un SQL calificado cuenta es de Postgres (`qualification_sql_case_open`), no de aquí.
import type { QualifyingRuntimeState } from "./qualifying-runtime.ts";

/** El mensaje del cliente detrás de un turno: los sufijos `#campo` y `:start` son turnos internos del mismo mensaje. */
export const inboundMessageId = (messageId: string): string => messageId.replace(/(?:#|:start).*$/, "");

/** La salida recién escrita por el motor recibe el mensaje que la produjo y la hora; una que ya los tiene no cambia. */
export const stampExit = <T extends QualifyingRuntimeState | null>(state: T, messageId: string, now = new Date()): T =>
    state?.exit && !state.exit.at
        ? { ...state, exit: { ...state.exit, messageId: inboundMessageId(messageId), at: now.toISOString() } } as T
        : state;

export interface CaseAppointment {
    appointment_date: string | null;
    appointment_time: string | null;
    business_timezone?: string | null;
    status?: string | null;
}

const localStamp = (now: Date, timezone: string): string => {
    const format = (timeZone: string) => new Intl.DateTimeFormat("sv-SE", {
        timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).format(now);
    try { return format(timezone); } catch { return format("UTC"); }
};

/**
 * Todas sus citas ya pasaron. Sin ninguna (o con todas canceladas) es falso: el caso no se cerró asistiendo.
 */
export const appointmentHasPassed = (appointments: CaseAppointment[], now = new Date(), fallbackTimezone = "America/Guayaquil"): boolean => {
    const active = appointments.filter((item) => item.status !== "cancelled" && item.appointment_date);
    return active.length > 0 && active.every((item) =>
        `${String(item.appointment_date).slice(0, 10)} ${String(item.appointment_time || "23:59").slice(0, 5)}`
            < localStamp(now, item.business_timezone || fallbackTimezone));
};
