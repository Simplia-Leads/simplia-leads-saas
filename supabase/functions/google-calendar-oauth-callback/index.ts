/* eslint-disable @typescript-eslint/no-explicit-any */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { toJson } from "../_shared/db-typing.ts";
import type { Database } from "../_shared/database.types.ts";
import { attachN8nGoogleCalendarOAuthToken } from "../_shared/n8n.ts";
import { n8nObjectName, resolveAppBaseUrl, resolveN8nBaseUrl } from "../_shared/environment.ts";
import { buildGoogleCalendarOAuthCallbackUrl, verifyGoogleOAuthState } from "../_shared/google-oauth-state.ts";
import { isOrganizationActivated, oauthReturnUrl } from "../_shared/oauth-return.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, any>;

const cleanText = (value: unknown) => String(value ?? "").trim();

// Llamada por Google después de que el negocio acepta (o rechaza) el
// consentimiento — nunca por nuestro frontend vía fetch, así que no necesita
// CORS ni manejo de OPTIONS: es una navegación completa del navegador.
serve(async (req) => {
    try {
        const url = new URL(req.url);
        // En pruebas, sin APP_BASE_URL esto lanza y el catch de abajo responde 500.
        const appBaseUrl = resolveAppBaseUrl();
        const stateSecret = Deno.env.get("GOOGLE_OAUTH_STATE_SECRET") ?? "";
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = supabaseServiceKey();
        const n8nApiKey = Deno.env.get("N8N_API_KEY") ?? "";
        if (!stateSecret || !supabaseUrl || !serviceRoleKey || !n8nApiKey) {
            return new Response("Missing backend configuration.", { status: 500 });
        }

        // Base de la redirección de regreso: por defecto APP_BASE_URL, pero se
        // reemplaza por el origen firmado en el state (window.location.origin
        // del wizard) apenas se verifica — así el usuario vuelve al dominio
        // exacto donde estaba, sin depender de una URL hardcodeada por entorno.
        let returnBaseUrl = appBaseUrl;
        let activated = false;
        // DIAGNÓSTICO TEMPORAL (2026-07-27): antes de redirigir con error,
        // dejamos el motivo exacto en integration_project_ids.metadata.last_error
        // para poder auditar la falla sin depender del navegador del negocio.
        // Quitar este bloque una vez cerrado el bug de conexión Google.
        let debugSupabase: SupabaseClient | null = null;
        let debugOrgId: string | null = null;
        let debugBaseMetadata: UnknownRecord = {};
        const writeDebug = async (step: string, detail: unknown) => {
            if (!debugSupabase || !debugOrgId) return;
            try {
                await debugSupabase
                    .from("integration_project_ids")
                    .update({ metadata: toJson({ ...debugBaseMetadata, last_error: { step, detail, at: new Date().toISOString() } }) })
                    .eq("organization_id", debugOrgId)
                    .eq("integration", "google_calendar_oauth");
            } catch {
                // best-effort, never block the redirect
            }
        };
        const redirectToApp = async (breProjectId: string | null, result: "connected" | "error", step?: string, detail?: unknown) => {
            if (result === "error" && step) await writeDebug(step, detail);
            return Response.redirect(oauthReturnUrl(returnBaseUrl, { activated, breProjectId, param: "gcal", result }), 302);
        };

        const stateToken = url.searchParams.get("state") ?? "";
        const verified = await verifyGoogleOAuthState(stateToken, stateSecret);
        if (!verified) return await redirectToApp(null, "error", "verify_state");
        if (verified.appOrigin) returnBaseUrl = verified.appOrigin.replace(/\/$/, "");

        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        debugSupabase = supabase;
        debugOrgId = verified.organizationId;
        activated = await isOrganizationActivated(supabase, verified.organizationId);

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
        const credentialName = n8nObjectName(cleanText(existingMetadata.credentialName) || "Google Calendar");
        debugBaseMetadata = existingMetadata;

        // El negocio canceló en la pantalla de consentimiento de Google, o no
        // encontramos la credencial que debería haberse creado en el paso
        // anterior (save_google_calendar_credential) — cualquiera de los dos
        // es un estado de error, no algo que reintentar automáticamente.
        if (url.searchParams.get("error") || !credentialId) {
            return await redirectToApp(breProjectId, "error", "google_denied_or_no_credential", { googleError: url.searchParams.get("error"), credentialId });
        }

        const code = url.searchParams.get("code") ?? "";
        if (!code) return await redirectToApp(breProjectId, "error", "missing_code");

        const [clientIdResult, clientSecretResult] = await Promise.all([
            supabase.rpc("get_organization_secret", { p_organization_id: verified.organizationId, p_secret_key: "google_calendar_client_id" }),
            supabase.rpc("get_organization_secret", { p_organization_id: verified.organizationId, p_secret_key: "google_calendar_client_secret" }),
        ]);
        const clientId = cleanText(clientIdResult.data);
        const clientSecret = cleanText(clientSecretResult.data);
        if (!clientId || !clientSecret) return await redirectToApp(breProjectId, "error", "missing_client_credentials", { hasClientId: Boolean(clientId), hasClientSecret: Boolean(clientSecret) });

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
        if (!tokenResponse.ok) {
            const errorBody = await tokenResponse.text().catch(() => "");
            return await redirectToApp(breProjectId, "error", "token_exchange_failed", { status: tokenResponse.status, body: errorBody, redirectUri });
        }
        const oauthTokenData = await tokenResponse.json().catch(() => null);
        if (!oauthTokenData?.access_token) return await redirectToApp(breProjectId, "error", "no_access_token", { oauthTokenData });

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
            if (refreshError) return await redirectToApp(breProjectId, "error", "save_refresh_token_failed", { message: refreshError.message });
        }

        // Best-effort: confirmed live 2026-10-08 that n8n-padre's public API
        // rejects PATCH on /credentials/:id for every credential (405 "method
        // not allowed", not specific to this one) — attaching the token to
        // the native n8n credential object can never succeed on this
        // instance. That object is vestigial anyway: per the comment above,
        // the bot workflows read google_oauth_refresh_token straight from
        // Vault via an HTTP Request node, never through this credential. The
        // refresh token save above (the part that actually matters) already
        // succeeded, so a failure here must never block marking the
        // connection as done.
        // Cuenta conectada (permisos `openid email`, pedidos desde 2026-11-20): Campañas por
        // correo la muestra como remitente y elige el cupo diario (Gmail gratuito o
        // Workspace). Sin esos permisos (una conexión vieja) no hay cuenta, y nada falla.
        let connectedMailbox: string | null = null;
        try {
            const userinfo = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
                headers: { Authorization: `Bearer ${oauthTokenData.access_token}` },
            });
            if (userinfo.ok) {
                const profile = await userinfo.json().catch(() => ({}));
                connectedMailbox = cleanText(profile?.email).toLowerCase() || null;
            }
        } catch {
            // best-effort: la cuenta solo afina el cupo; la conexión sigue siendo válida.
        }

        let n8nAttachWarning: string | null = null;
        try {
            await attachN8nGoogleCalendarOAuthToken(resolveN8nBaseUrl(), n8nApiKey, credentialId, credentialName, clientId, clientSecret, oauthTokenData);
        } catch (n8nError) {
            n8nAttachWarning = n8nError instanceof Error ? n8nError.message : String(n8nError);
        }

        const { error: updateError } = await supabase
            .from("integration_project_ids")
            .update({
                metadata: {
                    ...existingMetadata,
                    status: "connected",
                    // Reconectar resuelve el aviso «el calendario falló» (record_calendar_failure, 2026-10-28).
                    calendar_failure: null,
                    ...(connectedMailbox ? { connectedMailbox } : {}),
                    ...(n8nAttachWarning ? { n8n_attach_warning: { message: n8nAttachWarning, at: new Date().toISOString() } } : {}),
                },
            })
            .eq("organization_id", verified.organizationId)
            .eq("integration", "google_calendar_oauth");
        if (updateError) return await redirectToApp(breProjectId, "error", "mark_connected_failed", { message: updateError.message });

        // Reconectar también reabre las Campañas por correo que se pausaron por la conexión.
        await supabase.from("organization_email_sending_state")
            .update({ blocked_until: null, block_reason: null })
            .eq("organization_id", verified.organizationId)
            .in("block_reason", ["email_auth_failed", "email_blocked"]);

        return await redirectToApp(breProjectId, "connected");
    } catch {
        return new Response("Unexpected error.", { status: 500 });
    }
});
