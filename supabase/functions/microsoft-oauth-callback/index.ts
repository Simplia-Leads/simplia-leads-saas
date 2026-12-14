/* eslint-disable @typescript-eslint/no-explicit-any */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { toJson } from "../_shared/db-typing.ts";
import type { Database } from "../_shared/database.types.ts";
import { buildOAuthCallbackUrl, verifyOAuthState } from "../_shared/oauth-state.ts";
import { isOrganizationActivated, oauthReturnUrl } from "../_shared/oauth-return.ts";
import { resolveAppBaseUrl } from "../_shared/environment.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, any>;

const MICROSOFT_PROVIDER = "microsoft_graph";
const cleanText = (value: unknown) => String(value ?? "").trim();

const buildMicrosoftOAuthCallbackUrl = (supabaseUrl: string): string =>
    buildOAuthCallbackUrl(supabaseUrl, "microsoft-oauth-callback");

serve(async (req) => {
    try {
        const url = new URL(req.url);
        // En pruebas, sin APP_BASE_URL esto lanza y el catch de abajo responde 500.
        const appBaseUrl = resolveAppBaseUrl();
        const stateSecret = Deno.env.get("OAUTH_STATE_SECRET") ?? Deno.env.get("GOOGLE_OAUTH_STATE_SECRET") ?? "";
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = supabaseServiceKey();
        if (!stateSecret || !supabaseUrl || !serviceRoleKey) {
            return new Response("Missing backend configuration.", { status: 500 });
        }

        let returnBaseUrl = appBaseUrl;
        let activated = false;
        let debugSupabase: SupabaseClient | null = null;
        let debugOrgId: string | null = null;
        let debugBaseMetadata: UnknownRecord = {};
        const writeDebug = async (step: string, detail?: unknown) => {
            if (!debugSupabase || !debugOrgId) return;
            try {
                await debugSupabase
                    .from("integration_project_ids")
                    .update({ metadata: toJson({ ...debugBaseMetadata, last_error: { step, detail, at: new Date().toISOString() } }) })
                    .eq("organization_id", debugOrgId)
                    .eq("integration", "microsoft_graph_oauth");
            } catch {
                // best effort only; the user still needs to return to the app.
            }
        };
        const redirectToApp = async (breProjectId: string | null, result: "connected" | "error", step?: string, detail?: unknown) => {
            if (result === "error" && step) await writeDebug(step, detail);
            return Response.redirect(oauthReturnUrl(returnBaseUrl, { activated, breProjectId, param: "ms", result }), 302);
        };

        const verified = await verifyOAuthState(url.searchParams.get("state") ?? "", stateSecret, MICROSOFT_PROVIDER);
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
            .eq("integration", "microsoft_graph_oauth")
            .order("updated_at", { ascending: false })
            .limit(1)
            .maybeSingle();
        const breProjectId = cleanText((mapping as UnknownRecord | null)?.bre_project_id) || null;
        const clientIdFromMapping = cleanText((mapping as UnknownRecord | null)?.external_project_id) || null;
        const existingMetadata = ((mapping as UnknownRecord | null)?.metadata ?? {}) as UnknownRecord;
        debugBaseMetadata = existingMetadata;

        if (url.searchParams.get("error")) {
            return await redirectToApp(breProjectId, "error", "microsoft_denied", {
                error: url.searchParams.get("error"),
                description: url.searchParams.get("error_description"),
            });
        }
        const code = url.searchParams.get("code") ?? "";
        if (!code) return await redirectToApp(breProjectId, "error", "missing_code");

        const [clientIdResult, clientSecretResult, tenantIdResult] = await Promise.all([
            supabase.rpc("get_organization_secret", { p_organization_id: verified.organizationId, p_secret_key: "microsoft_client_id" }),
            supabase.rpc("get_organization_secret", { p_organization_id: verified.organizationId, p_secret_key: "microsoft_client_secret" }),
            supabase.rpc("get_organization_secret", { p_organization_id: verified.organizationId, p_secret_key: "microsoft_tenant_id" }),
        ]);
        const clientId = cleanText(clientIdResult.data) || clientIdFromMapping;
        const clientSecret = cleanText(clientSecretResult.data);
        const tenantId = cleanText(tenantIdResult.data);
        if (!clientId || !clientSecret || !tenantId) {
            return await redirectToApp(breProjectId, "error", "missing_client_credentials", {
                hasClientId: Boolean(clientId),
                hasClientSecret: Boolean(clientSecret),
                hasTenantId: Boolean(tenantId),
            });
        }

        const redirectUri = buildMicrosoftOAuthCallbackUrl(supabaseUrl);
        const tokenResponse = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                code,
                client_id: clientId,
                client_secret: clientSecret,
                redirect_uri: redirectUri,
                grant_type: "authorization_code",
                scope: [
                    "offline_access",
                    "https://graph.microsoft.com/Mail.Send",
                    "https://graph.microsoft.com/Calendars.ReadWrite",
                    "https://graph.microsoft.com/OnlineMeetings.ReadWrite",
                    "https://graph.microsoft.com/User.Read",
                ].join(" "),
            }),
        });
        if (!tokenResponse.ok) {
            const errorBody = await tokenResponse.text().catch(() => "");
            return await redirectToApp(breProjectId, "error", "token_exchange_failed", { status: tokenResponse.status, body: errorBody, redirectUri });
        }
        const oauthTokenData = await tokenResponse.json().catch(() => null);
        const accessToken = cleanText(oauthTokenData?.access_token);
        const refreshToken = cleanText(oauthTokenData?.refresh_token);
        if (!accessToken || !refreshToken) {
            return await redirectToApp(breProjectId, "error", "missing_tokens", { hasAccessToken: Boolean(accessToken), hasRefreshToken: Boolean(refreshToken) });
        }

        const meResponse = await fetch("https://graph.microsoft.com/v1.0/me", {
            headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!meResponse.ok) {
            const errorBody = await meResponse.text().catch(() => "");
            return await redirectToApp(breProjectId, "error", "graph_me_failed", { status: meResponse.status, body: errorBody });
        }
        const me = await meResponse.json().catch(() => ({}));
        const connectedMailbox = cleanText(me.mail) || cleanText(me.userPrincipalName) || null;
        const connectedDisplayName = cleanText(me.displayName) || null;

        const { error: refreshError } = await supabase.rpc("set_organization_secret", {
            p_organization_id: verified.organizationId,
            p_secret_key: "microsoft_oauth_refresh_token",
            p_secret_value: refreshToken,
        });
        if (refreshError) return await redirectToApp(breProjectId, "error", "save_refresh_token_failed", { message: refreshError.message });

        const { data: googleRow } = await supabase
            .from("integration_project_ids")
            .select("metadata")
            .eq("organization_id", verified.organizationId)
            .eq("integration", "google_calendar_oauth")
            .order("updated_at", { ascending: false })
            .limit(1)
            .maybeSingle();
        const googleConnected = cleanText((googleRow as UnknownRecord | null)?.metadata?.status) === "connected";
        if (!googleConnected) {
            await (supabase as any)
                .from("organization_integration_providers")
                .upsert({
                    organization_id: verified.organizationId,
                    email_provider: "microsoft",
                    calendar_provider: "microsoft",
                    updated_by: null,
                } as any, { onConflict: "organization_id" });
        }

        const metadata = {
            ...existingMetadata,
            status: "connected",
            tenantId,
            connectedMailbox,
            connectedDisplayName,
            last_error: null,
            // Reconectar resuelve el aviso «el calendario falló» (record_calendar_failure, 2026-10-28).
            calendar_failure: null,
        };
        const { error: updateError } = await supabase
            .from("integration_project_ids")
            .update({ metadata: toJson(metadata), external_project_id: clientId })
            .eq("organization_id", verified.organizationId)
            .eq("integration", "microsoft_graph_oauth");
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
