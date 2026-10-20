import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

type FunctionErrorPayload = {
    error?: unknown;
    message?: unknown;
    details?: unknown;
};

type FunctionErrorWithContext = Error & {
    context?: Response;
};

const SESSION_REFRESH_MARGIN_SECONDS = 60;

const payloadMessage = (payload: FunctionErrorPayload | null) => {
    const value = payload?.error || payload?.message || payload?.details;
    if (!value) return "";
    if (typeof value === "string") return value;
    try {
        return JSON.stringify(value);
    } catch {
        return String(value);
    }
};

const readFunctionError = async (error: unknown, functionName: string) => {
    const typedError = error as FunctionErrorWithContext;
    const response = typedError?.context;
    let payload: FunctionErrorPayload | null = null;
    let status: number | undefined;

    if (response && typeof response.clone === "function") {
        status = response.status;
        try {
            const text = await response.clone().text();
            payload = text ? JSON.parse(text) as FunctionErrorPayload : null;
        } catch {
            payload = null;
        }
    }

    const message = payloadMessage(payload) || typedError?.message || `No se pudo ejecutar ${functionName}.`;
    return { message, status };
};

// A page here fires several Edge Function calls in parallel on load (e.g.
// Dashboard/Ajustes routinely issue 4-7 at once). Each used to call
// client.auth.refreshSession() independently when the token was near expiry,
// which races against Supabase's refresh-token rotation: only one concurrent
// refresh can win, so the others got an error even with a perfectly healthy
// session. Sharing one in-flight refresh across every caller removes that
// race instead of papering over its symptom.
let refreshInFlight: ReturnType<SupabaseClient["auth"]["refreshSession"]> | null = null;

const refreshSessionOnce = (client: SupabaseClient) => {
    if (!refreshInFlight) {
        refreshInFlight = client.auth.refreshSession().finally(() => {
            refreshInFlight = null;
        });
    }
    return refreshInFlight;
};

export const getValidAccessToken = async (
    client: SupabaseClient = supabase,
    forceRefresh = false,
) => {
    const { data, error } = await client.auth.getSession();
    if (error) throw error;

    let session = data.session;
    const expiresSoon = !session?.expires_at || session.expires_at <= Math.floor(Date.now() / 1000) + SESSION_REFRESH_MARGIN_SECONDS;

    if (forceRefresh || expiresSoon) {
        const { data: refreshed, error: refreshError } = await refreshSessionOnce(client);
        if (!refreshError && refreshed.session) session = refreshed.session;
        // A failed refresh (e.g. a concurrent call already rotated the
        // token first) does not by itself mean the session is dead - keep
        // whatever token we still have; a real 401 back from the function
        // is what decides that, not a refresh race.
    }

    if (!session?.access_token) {
        throw new Error("No existe una sesion activa. Inicia sesion nuevamente.");
    }

    return session.access_token;
};

/**
 * Renueva el token justo antes de mandar al usuario a un proveedor externo
 * (Google, Microsoft…).
 *
 * El consentimiento puede tardar varios minutos —crear credenciales, elegir
 * cuenta, aceptar permisos— y durante ese rato la pestaña no refresca nada.
 * Saliendo con un token recién emitido, al volver la app arranca con sesión
 * utilizable en vez de tener que renovar un token ya vencido en plena carga.
 *
 * Es best-effort a propósito: si la renovación falla, igual se sale hacia el
 * proveedor (la integración debe poder conectarse), y el regreso sin sesión lo
 * explica la pantalla de inicio de sesión.
 */
export const refreshSessionBeforeLeavingApp = async (client: SupabaseClient = supabase): Promise<void> => {
    try {
        await getValidAccessToken(client, true);
    } catch {
        // Sin sesión utilizable no hay nada que conservar: seguir de todos modos.
    }
};

export const invokeAuthenticatedFunction = async <T>(
    functionName: string,
    body: Record<string, unknown>,
    client: SupabaseClient = supabase,
): Promise<T> => {
    const invoke = async (forceRefresh: boolean) => {
        const accessToken = await getValidAccessToken(client, forceRefresh);
        return client.functions.invoke<T>(functionName, {
            body,
            headers: {
                Authorization: `Bearer ${accessToken}`,
            },
        });
    };

    let result = await invoke(false);
    if (result.error) {
        const firstError = await readFunctionError(result.error, functionName);
        if (firstError.status !== 401) throw new Error(firstError.message);

        result = await invoke(true);
        if (result.error) {
            const retryError = await readFunctionError(result.error, functionName);
            if (retryError.status === 401) {
                // A 401 that survives a forced token refresh does not
                // necessarily mean the Supabase session is dead - it can be
                // that specific function's own authorization decision
                // (e.g. a worker-only action called from the browser) or a
                // refresh-token rotation race with another concurrent call.
                // Only sign the whole app out when Supabase Auth itself
                // confirms there is no session left; otherwise surface the
                // function's own error to just this one call site.
                const { data: sessionData } = await client.auth.getSession();
                if (!sessionData.session) {
                    await client.auth.signOut().catch(() => undefined);
                    throw new Error("Tu sesion ya no es valida. Inicia sesion nuevamente.");
                }
            }
            throw new Error(retryError.message);
        }
    }

    return result.data as T;
};
