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

/**
 * Claves del vault de cada proveedor (2026-10-28). Desconectar un proveedor desde la app las BORRA todas:
 * el cliente OAuth que pegó el negocio y el token de la cuenta. Nunca incluye `openai_api_key_bot`: sin
 * esa clave el asistente no funciona y no se puede quitar desde aquí.
 */
export const PROVIDER_SECRET_KEYS: Record<IntegrationProvider, string[]> = {
    google: ["google_calendar_client_id", "google_calendar_client_secret", "google_oauth_refresh_token"],
    microsoft: ["microsoft_client_id", "microsoft_client_secret", "microsoft_tenant_id", "microsoft_oauth_refresh_token"],
};

/**
 * Qué proveedor queda activo para correo y calendario al desconectar uno. Si el otro sigue conectado, pasa
 * a ser el activo; si no, se conserva el valor (el negocio queda sin correo y agenda en modo `no_email`).
 */
export const providersAfterDisconnect = (
    current: { emailProvider: IntegrationProvider; calendarProvider: IntegrationProvider },
    disconnected: IntegrationProvider,
    otherConnected: boolean,
): { emailProvider: IntegrationProvider; calendarProvider: IntegrationProvider } => {
    const other: IntegrationProvider = disconnected === "google" ? "microsoft" : "google";
    const next = (provider: IntegrationProvider): IntegrationProvider => (provider === disconnected && otherConnected ? other : provider);
    return { emailProvider: next(current.emailProvider), calendarProvider: next(current.calendarProvider) };
};
