/* eslint-disable @typescript-eslint/no-explicit-any */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { attachN8nGoogleCalendarOAuthToken, N8N_BASE_URL } from "../_shared/n8n.ts";
import { buildGoogleCalendarOAuthCallbackUrl, verifyGoogleOAuthState } from "../_shared/google-oauth-state.ts";

type SupabaseClient = ReturnType<typeof createClient>;
type UnknownRecord = Record<string, any>;

const cleanText = (value: unknown) => String(value ?? "").trim();

// Llamada por Google después de que el negocio acepta (o rechaza) el
// consentimiento — nunca por nuestro frontend vía fetch, así que no necesita
// CORS ni manejo de OPTIONS: es una navegación completa del navegador.
serve(async (req) => {
    try {
        const url = new URL(req.url);
        const appBaseUrl = (Deno.env.get("APP_BASE_URL") ?? "").replace(/\/$/, "");
        const stateSecret = Deno.env.get("GOOGLE_OAUTH_STATE_SECRET") ?? "";
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
        const n8nApiKey = Deno.env.get("N8N_API_KEY") ?? "";
        if (!appBaseUrl || !stateSecret || !supabaseUrl || !serviceRoleKey || !n8nApiKey) {
            return new Response("Missing backend configuration.", { status: 500 });
        }

        // Base de la redirección de regreso: por defecto APP_BASE_URL, pero se
        // reemplaza por el origen firmado en el state (window.location.origin
        // del wizard) apenas se verifica — así el usuario vuelve al dominio
        // exacto donde estaba, sin depender de una URL hardcodeada por entorno.
        let returnBaseUrl = appBaseUrl;
        const redirectToApp = (breProjectId: string | null, result: "connected" | "error") => {
            const target = breProjectId
                ? `${returnBaseUrl}/onboarding-bre/${breProjectId}?gcal=${result}`
                : `${returnBaseUrl}/onboarding-bre?gcal=${result}`;
            return Response.redirect(target, 302);
        };

        const stateToken = url.searchParams.get("state") ?? "";
        const verified = await verifyGoogleOAuthState(stateToken, stateSecret);
        if (!verified) return redirectToApp(null, "error");
        if (verified.appOrigin) returnBaseUrl = verified.appOrigin.replace(/\/$/, "");

        const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

        const { data: mapping } = await supabase
            .from("integration_project_ids")
            .select("bre_project_id, external_project_id, metadata")
            .eq("organization_id", verified.organizationId)
            .eq("integration", "google_calendar_oauth")
            .order("updated_at", { ascending: false })
            .limit(1)
            .maybeSingle();
        const breProjectId = cleanText((mapping as UnknownRecord | null)?.bre_project_id) || null;
        const credentialId = cleanText((mapping as UnknownRecord | null)?.external_project_id) || null;
        const existingMetadata = ((mapping as UnknownRecord | null)?.metadata ?? {}) as UnknownRecord;
        const credentialName = cleanText(existingMetadata.credentialName) || "Google Calendar";

        // El negocio canceló en la pantalla de consentimiento de Google, o no
        // encontramos la credencial que debería haberse creado en el paso
        // anterior (save_google_calendar_credential) — cualquiera de los dos
        // es un estado de error, no algo que reintentar automáticamente.
        if (url.searchParams.get("error") || !credentialId) {
            return redirectToApp(breProjectId, "error");
        }

        const code = url.searchParams.get("code") ?? "";
        if (!code) return redirectToApp(breProjectId, "error");

        const [clientIdResult, clientSecretResult] = await Promise.all([
            supabase.rpc("get_organization_secret", { p_organization_id: verified.organizationId, p_secret_key: "google_calendar_client_id" }),
            supabase.rpc("get_organization_secret", { p_organization_id: verified.organizationId, p_secret_key: "google_calendar_client_secret" }),
        ]);
        const clientId = cleanText(clientIdResult.data);
        const clientSecret = cleanText(clientSecretResult.data);
        if (!clientId || !clientSecret) return redirectToApp(breProjectId, "error");

        const redirectUri = buildGoogleCalendarOAuthCallbackUrl(supabaseUrl);
        const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                code,
                client_id: clientId,
                client_secret: clientSecret,
                redirect_uri: redirectUri,
                grant_type: "authorization_code",
            }),
        });
        if (!tokenResponse.ok) return redirectToApp(breProjectId, "error");
        const oauthTokenData = await tokenResponse.json().catch(() => null);
        if (!oauthTokenData?.access_token) return redirectToApp(breProjectId, "error");

        // Fuente de verdad para los workflows de n8n: éstos ahora envían los
        // correos del bot (Gmail) y agendan las reuniones (Calendar) por HTTP
        // Request con el token del PROPIO negocio, no vía una credencial nativa
        // de n8n (los nodos nativos no permiten elegir credencial por
        // expresión en runtime). "Resolve Business" lee este refresh_token con
        // get_organization_secret y lo intercambia por un access_token en cada
        // ejecución. Solo llega con access_type=offline + prompt=consent (ver
        // buildGoogleCalendarAuthUrl).
        const refreshToken = cleanText(oauthTokenData.refresh_token);
        if (refreshToken) {
            const { error: refreshError } = await supabase.rpc("set_organization_secret", {
                p_organization_id: verified.organizationId,
                p_secret_key: "google_oauth_refresh_token",
                p_secret_value: refreshToken,
            });
            if (refreshError) return redirectToApp(breProjectId, "error");
        }

        try {
            await attachN8nGoogleCalendarOAuthToken(N8N_BASE_URL, n8nApiKey, credentialId, credentialName, clientId, clientSecret, oauthTokenData);
        } catch {
            return redirectToApp(breProjectId, "error");
        }

        const { error: updateError } = await supabase
            .from("integration_project_ids")
            .update({ metadata: { ...existingMetadata, status: "connected" } })
            .eq("organization_id", verified.organizationId)
            .eq("integration", "google_calendar_oauth");
        if (updateError) return redirectToApp(breProjectId, "error");

        return redirectToApp(breProjectId, "connected");
    } catch {
        return new Response("Unexpected error.", { status: 500 });
    }
});
