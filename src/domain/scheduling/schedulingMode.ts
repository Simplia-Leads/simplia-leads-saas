// Modo de agendamiento del negocio (2026-10-26). Espejo exacto de
// `resolveSchedulingMode` en supabase/functions/_shared/scheduling-integration.ts
// (paridad en tests/features/schedulingModeParity.test.mjs). n8n calcula lo
// mismo en SQL dentro de `Resolve Business` (`scheduling_mode`).
//
// - `demo`: prueba gratuita. El asistente conversa y registra el interés, pero
//   no guarda la cita, no crea eventos ni envía correos.
// - `no_email`: plan de pago sin el correo (o, en reuniones, sin el calendario)
//   del negocio conectado. La cita/reunión se guarda en el dashboard, pero sin
//   evento, enlace ni correos.
// - `real`: todo conectado; agendamiento completo.

export type SchedulingMode = "real" | "no_email" | "demo";
export type SchedulingProvider = "google" | "microsoft";

export interface SchedulingModeStatus {
    googleCalendarConfigured: boolean;
    microsoftConfigured: boolean;
    emailProvider: SchedulingProvider;
    calendarProvider: SchedulingProvider;
}

const providerConnected = (status: SchedulingModeStatus, provider: SchedulingProvider): boolean =>
    provider === "google" ? status.googleCalendarConfigured : status.microsoftConfigured;

export const resolveSchedulingMode = (
    planTier: "trial" | "paid" | null | undefined,
    status: SchedulingModeStatus,
    objective: unknown,
): SchedulingMode => {
    if (planTier === "trial") return "demo";
    if (!providerConnected(status, status.emailProvider)) return "no_email";
    if (objective === "meetings" && !providerConnected(status, status.calendarProvider)) return "no_email";
    return "real";
};
