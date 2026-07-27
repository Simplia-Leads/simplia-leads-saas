export const requiresGoogleIntegration = (objective: unknown): boolean =>
    objective === "appointments" || objective === "meetings";
