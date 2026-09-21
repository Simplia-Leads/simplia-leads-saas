import { buildOAuthCallbackUrl, createOAuthState, verifyOAuthState } from "./oauth-state.ts";

const GOOGLE_PROVIDER = "google_calendar";

export const createGoogleOAuthState = (organizationId: string, appOrigin: string, secret: string): Promise<string> =>
    createOAuthState(organizationId, appOrigin, secret, GOOGLE_PROVIDER);

export const verifyGoogleOAuthState = async (
    token: string,
    secret: string,
): Promise<{ organizationId: string; appOrigin: string } | null> => {
    const verified = await verifyOAuthState(token, secret, GOOGLE_PROVIDER);
    return verified ? { organizationId: verified.organizationId, appOrigin: verified.appOrigin } : null;
};

export const buildGoogleCalendarOAuthCallbackUrl = (supabaseUrl: string): string =>
    buildOAuthCallbackUrl(supabaseUrl, "google-calendar-oauth-callback");
