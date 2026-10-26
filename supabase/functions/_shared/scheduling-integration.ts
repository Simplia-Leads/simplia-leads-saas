export type IntegrationProvider = "google" | "microsoft";

export interface SchedulingIntegrationStatus {
    googleCalendarConfigured: boolean;
    microsoftConfigured: boolean;
    emailProvider: IntegrationProvider;
    calendarProvider: IntegrationProvider;
}

export const requiresSchedulingIntegration = (objective: unknown): boolean =>
    objective === "appointments" || objective === "meetings";

const providerConnected = (status: SchedulingIntegrationStatus, provider: IntegrationProvider): boolean =>
    provider === "google" ? status.googleCalendarConfigured : status.microsoftConfigured;

export const isSchedulingIntegrationSatisfied = (
    status: SchedulingIntegrationStatus,
    objective: unknown,
): boolean => {
    if (!requiresSchedulingIntegration(objective)) return true;
    if (!providerConnected(status, status.emailProvider)) return false;
    if (objective === "meetings" && !providerConnected(status, status.calendarProvider)) return false;
    return true;
};

/**
 * Modo de agendamiento (2026-10-26). Espejo exacto de
 * src/domain/scheduling/schedulingMode.ts (paridad en
 * tests/features/schedulingModeParity.test.mjs). n8n calcula lo mismo en SQL
 * dentro de `Resolve Business` como `scheduling_mode`.
 * `demo` = prueba gratuita; `no_email` = pago sin correo (o sin calendario en
 * reuniones); `real` = todo conectado.
 */
export type SchedulingMode = "real" | "no_email" | "demo";

export const resolveSchedulingMode = (
    planTier: "trial" | "paid" | null | undefined,
    status: SchedulingIntegrationStatus,
    objective: unknown,
): SchedulingMode => {
    if (planTier === "trial") return "demo";
    if (!providerConnected(status, status.emailProvider)) return "no_email";
    if (objective === "meetings" && !providerConnected(status, status.calendarProvider)) return "no_email";
    return "real";
};
