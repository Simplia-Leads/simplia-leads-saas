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
