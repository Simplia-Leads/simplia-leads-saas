/* eslint-disable @typescript-eslint/no-explicit-any */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type SupabaseClient = ReturnType<typeof createClient>;
type UnknownRecord = Record<string, any>;

const ADMIN_ROLES = ["company_owner", "company_admin"];

const cleanText = (value: unknown) => String(value ?? "").trim();

const errorMessage = (error: unknown) => {
    if (error instanceof Error) return error.message;
    if (typeof error === "string") return error;
    try {
        return JSON.stringify(error);
    } catch {
        return String(error);
    }
};

const jsonResponse = (payload: Record<string, unknown>, init?: ResponseInit) =>
    new Response(JSON.stringify(payload), {
        ...init,
        headers: { ...corsHeaders, "Content-Type": "application/json", ...(init?.headers || {}) },
    });

interface AuthProfile {
    userId: string;
    organizationId: string | null;
    role: string | null;
    isPlatformAdmin: boolean;
}

const getAuthProfile = async (supabase: SupabaseClient, authHeader: string | null): Promise<AuthProfile | null> => {
    const jwt = cleanText(authHeader).replace(/^Bearer\s+/i, "");
    if (!jwt) return null;

    const { data: userData, error: userError } = await supabase.auth.getUser(jwt);
    if (userError || !userData.user) return null;

    const { data: profile, error: profileError } = await supabase
        .from("user_profiles")
        .select("role, current_organization_id")
        .eq("id", userData.user.id)
        .maybeSingle();
    if (profileError) return null;

    const organizationId = cleanText((profile as UnknownRecord | null)?.current_organization_id) || null;
    const profileRole = cleanText((profile as UnknownRecord | null)?.role) || null;

    let membershipRole: string | null = null;
    if (organizationId) {
        const { data: membership } = await supabase
            .from("organization_members")
            .select("role")
            .eq("organization_id", organizationId)
            .eq("user_id", userData.user.id)
            .maybeSingle();
        membershipRole = cleanText((membership as UnknownRecord | null)?.role) || null;
    }

    return {
        userId: userData.user.id,
        organizationId,
        role: membershipRole || profileRole,
        isPlatformAdmin: profileRole === "platform_admin",
    };
};

const requireOrgAdmin = (profile: AuthProfile | null): profile is AuthProfile & { organizationId: string } => {
    if (!profile || !profile.organizationId) return false;
    if (profile.isPlatformAdmin) return true;
    return ADMIN_ROLES.includes(profile.role || "");
};

const normalizeAccountId = (value: unknown) => {
    const numeric = Number(value);
    return Number.isFinite(numeric) && numeric > 0 ? Math.trunc(numeric) : null;
};

const validateChatwootCredentials = async (baseUrl: string, accountId: number, apiToken: string) => {
    const response = await fetch(`${baseUrl}/api/v1/profile`, {
        headers: { api_access_token: apiToken },
    });
    if (!response.ok) {
        throw new Error(`Chatwoot rechazó el token (HTTP ${response.status}). Verifica el API token.`);
    }
    const profile = await response.json().catch(() => ({} as UnknownRecord));
    if (Number(profile?.account_id) !== accountId) {
        throw new Error(`Este token pertenece a la cuenta de Chatwoot ${profile?.account_id ?? "desconocida"}, no a la cuenta ${accountId}.`);
    }
    return profile;
};

const buildWebhookUrl = (supabaseUrl: string) =>
    `${supabaseUrl.replace(/\/$/, "")}/functions/v1/chatwoot-label-webhook`;

const WEBHOOK_SUBSCRIPTIONS = [
    "conversation_created",
    "conversation_status_changed",
    "conversation_updated",
    "message_created",
    "message_updated",
    "contact_created",
    "contact_updated",
];

// Creates (or reuses) a Chatwoot webhook pointed at our function and returns
// the signing secret Chatwoot generates for it — that's what
// chatwoot-label-webhook verifies via the x-chatwoot-signature HMAC header.
// Requires the token to belong to an account administrator; Chatwoot has no
// per-business webhook config beyond token + account id, so this needs no
// extra input from the business owner.
const ensureChatwootWebhook = async (baseUrl: string, accountId: number, apiToken: string, targetUrl: string) => {
    const listResponse = await fetch(`${baseUrl}/api/v1/accounts/${accountId}/webhooks`, {
        headers: { api_access_token: apiToken },
    });
    if (!listResponse.ok) {
        throw new Error(`No se pudo leer los webhooks de Chatwoot (HTTP ${listResponse.status}). ¿El token tiene rol de administrador?`);
    }
    const listPayload = await listResponse.json().catch(() => ({} as UnknownRecord));
    const existing = (listPayload?.payload?.webhooks as UnknownRecord[] | undefined)?.find((w) => w.url === targetUrl);
    if (existing?.secret) {
        return { secret: cleanText(existing.secret), created: false };
    }

    const createResponse = await fetch(`${baseUrl}/api/v1/accounts/${accountId}/webhooks`, {
        method: "POST",
        headers: { api_access_token: apiToken, "Content-Type": "application/json" },
        // Chatwoot's webhook_create_update_payload schema is flat: { url, name, subscriptions } —
        // not nested under a "webhook" key.
        body: JSON.stringify({ url: targetUrl, name: "SimpliaLeads Sync", subscriptions: WEBHOOK_SUBSCRIPTIONS }),
    });
    if (!createResponse.ok) {
        throw new Error(`No se pudo crear el webhook en Chatwoot (HTTP ${createResponse.status}). El token necesita rol de administrador en la cuenta.`);
    }
    // Response schema is also flat: { id, url, name, subscriptions, secret, account_id }.
    const created = await createResponse.json().catch(() => ({} as UnknownRecord));
    const secret = cleanText(created?.secret);
    if (!secret) {
        throw new Error("Chatwoot creó el webhook pero no devolvió un secreto de firma (campo \"secret\" vacío). Intenta de nuevo o revisa la versión de tu cuenta de Chatwoot.");
    }
    return { secret, created: true };
};

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");

        const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const body = await req.json().catch(() => ({} as UnknownRecord));
        const profile = await getAuthProfile(supabase, req.headers.get("Authorization"));
        if (!profile?.organizationId) {
            return jsonResponse({ ok: false, error: "No autenticado o sin organización activa." }, { status: 401 });
        }

        const action = cleanText(body.action || "get_status") || "get_status";
        const chatwootBaseUrl = cleanText(body.chatwootBaseUrl) || Deno.env.get("CHATWOOT_BASE_URL") || "https://app.chatwoot.com";

        if (action === "get_status") {
            const [chatwootTokenSet, webhookSecretSet, openaiKeySet] = await Promise.all([
                supabase.rpc("has_organization_secret", { p_organization_id: profile.organizationId, p_secret_key: "chatwoot_api_token" }),
                supabase.rpc("has_organization_secret", { p_organization_id: profile.organizationId, p_secret_key: "chatwoot_webhook_secret" }),
                supabase.rpc("has_organization_secret", { p_organization_id: profile.organizationId, p_secret_key: "openai_api_key" }),
            ]);

            const { data: mapping } = await supabase
                .from("organization_chatwoot_accounts")
                .select("chatwoot_account_id")
                .eq("organization_id", profile.organizationId)
                .maybeSingle();

            return jsonResponse({
                ok: true,
                status: {
                    chatwootConfigured: Boolean(chatwootTokenSet.data),
                    chatwootAccountId: (mapping as UnknownRecord | null)?.chatwoot_account_id ?? null,
                    webhookConfigured: Boolean(webhookSecretSet.data),
                    webhookUrl: webhookSecretSet.data ? buildWebhookUrl(supabaseUrl) : null,
                    openaiConfigured: Boolean(openaiKeySet.data),
                },
            });
        }

        if (action === "save_chatwoot_credentials") {
            if (!requireOrgAdmin(profile)) {
                return jsonResponse({ ok: false, error: "Solo el administrador del negocio puede configurar Chatwoot." }, { status: 403 });
            }

            const apiToken = cleanText(body.apiToken);
            const accountId = normalizeAccountId(body.accountId);
            if (!apiToken || !accountId) {
                return jsonResponse({ ok: false, error: "apiToken y accountId son obligatorios." }, { status: 400 });
            }

            await validateChatwootCredentials(chatwootBaseUrl, accountId, apiToken);

            const { error: mappingError } = await supabase
                .from("organization_chatwoot_accounts")
                .upsert({ organization_id: profile.organizationId, chatwoot_account_id: accountId }, { onConflict: "organization_id" });
            if (mappingError) throw new Error(mappingError.message);

            const { error: tokenError } = await supabase.rpc("set_organization_secret", {
                p_organization_id: profile.organizationId,
                p_secret_key: "chatwoot_api_token",
                p_secret_value: apiToken,
            });
            if (tokenError) throw new Error(tokenError.message);

            // Auto-create the webhook in the business's own Chatwoot account
            // (or reuse it if it already exists) and capture Chatwoot's own
            // signing secret — no manual copy/paste into Chatwoot required.
            const webhookUrl = buildWebhookUrl(supabaseUrl);
            let webhookConfigured = false;
            let webhookWarning: string | undefined;
            try {
                const { secret } = await ensureChatwootWebhook(chatwootBaseUrl, accountId, apiToken, webhookUrl);
                const { error: webhookSecretError } = await supabase.rpc("set_organization_secret", {
                    p_organization_id: profile.organizationId,
                    p_secret_key: "chatwoot_webhook_secret",
                    p_secret_value: secret,
                });
                if (webhookSecretError) throw new Error(webhookSecretError.message);
                webhookConfigured = true;
            } catch (webhookError) {
                // Credentials themselves are valid and saved; the webhook is
                // what feeds leads in automatically, so surface this as a
                // warning rather than failing the whole save.
                webhookWarning = errorMessage(webhookError);
            }

            return jsonResponse({
                ok: true,
                status: {
                    chatwootConfigured: true,
                    chatwootAccountId: accountId,
                    webhookConfigured,
                    webhookUrl: webhookConfigured ? webhookUrl : null,
                },
                warning: webhookWarning,
            });
        }

        if (action === "save_reports_openai_key") {
            if (!requireOrgAdmin(profile)) {
                return jsonResponse({ ok: false, error: "Solo el administrador del negocio puede configurar esta clave." }, { status: 403 });
            }

            const apiKey = cleanText(body.apiKey);
            if (!apiKey.startsWith("sk-")) {
                return jsonResponse({ ok: false, error: "La API key de OpenAI no tiene un formato válido." }, { status: 400 });
            }

            const { error } = await supabase.rpc("set_organization_secret", {
                p_organization_id: profile.organizationId,
                p_secret_key: "openai_api_key",
                p_secret_value: apiKey,
            });
            if (error) throw new Error(error.message);

            return jsonResponse({ ok: true, status: { openaiConfigured: true } });
        }

        return jsonResponse({ ok: false, error: `Acción desconocida: ${action}` }, { status: 400 });
    } catch (error) {
        return jsonResponse({ ok: false, error: errorMessage(error) }, { status: 500 });
    }
});
