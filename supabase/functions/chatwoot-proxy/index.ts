/* eslint-disable @typescript-eslint/no-explicit-any */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { resolveOrganizationChatwootBaseUrl } from "../_shared/chatwoot-instance.ts";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-view-account, x-admin-view-organization",
};

type SupabaseClient = ReturnType<typeof createClient>;
type UnknownRecord = Record<string, any>;

const ALLOWED_METHODS = ["GET", "POST", "PUT", "DELETE"];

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

// "Ver dashboard" (/admin → Suscripciones): platform_admin no tiene
// organización propia, así que cuando manda x-admin-view-organization (solo
// esa vista lo hace) se le resuelve la organización objetivo en vez de la
// suya. Cualquier otro rol ignora este header por completo.
const getAuthOrganizationId = async (
    supabase: SupabaseClient,
    authHeader: string | null,
    adminViewOrganizationId: string | null,
): Promise<{ organizationId: string; isPlatformAdmin: boolean } | null> => {
    const jwt = cleanText(authHeader).replace(/^Bearer\s+/i, "");
    if (!jwt) return null;

    const { data: userData, error: userError } = await supabase.auth.getUser(jwt);
    if (userError || !userData.user) return null;

    const { data: profile } = await supabase
        .from("user_profiles")
        .select("current_organization_id, role")
        .eq("id", userData.user.id)
        .maybeSingle();

    const record = profile as UnknownRecord | null;
    const isPlatformAdmin = cleanText(record?.role) === "platform_admin";
    if (adminViewOrganizationId && isPlatformAdmin) {
        return { organizationId: adminViewOrganizationId, isPlatformAdmin: true };
    }

    const organizationId = cleanText(record?.current_organization_id);
    return organizationId ? { organizationId, isPlatformAdmin } : null;
};

const buildQueryString = (params?: UnknownRecord) => {
    if (!params) return "";
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value === undefined || value === null || value === "") continue;
        if (Array.isArray(value)) {
            search.set(key, value.join(","));
        } else {
            search.set(key, String(value));
        }
    }
    const query = search.toString();
    return query ? `?${query}` : "";
};

// Every Chatwoot API call the frontend needs (conversations, contacts,
// labels, custom attributes...) is proxied through here so the org's
// Chatwoot API token never leaves the server. The frontend only ever sees
// its own Supabase JWT; this function resolves the caller's organization,
// fetches ITS Chatwoot credentials from the vault, and makes the real call.
serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");

        const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const body = await req.json().catch(() => ({} as UnknownRecord));
        const adminViewOrganizationId = cleanText(req.headers.get("x-admin-view-organization")) || null;
        const authContext = await getAuthOrganizationId(supabase, req.headers.get("Authorization"), adminViewOrganizationId);
        if (!authContext) {
            return jsonResponse({ error: "No autenticado o sin organización activa." }, { status: 401 });
        }
        const { organizationId } = authContext;
        if (!authContext.isPlatformAdmin) {
            const { data: operationalAccess, error: operationalAccessError } = await supabase.rpc(
                "organization_has_operational_access",
                { p_organization_id: organizationId },
            );
            if (operationalAccessError) throw new Error(operationalAccessError.message);
            if (!operationalAccess) {
                return jsonResponse({ error: "El acceso operativo de esta organización está bloqueado." }, { status: 403 });
            }
        }

        const method = cleanText(body.method || "GET").toUpperCase();
        const path = cleanText(body.path);
        if (!ALLOWED_METHODS.includes(method)) {
            return jsonResponse({ error: `Método no permitido: ${method}` }, { status: 400 });
        }
        if (!path.startsWith("/")) {
            return jsonResponse({ error: "path debe empezar con /." }, { status: 400 });
        }

        const { data: mapping } = await supabase
            .from("organization_chatwoot_accounts")
            .select("chatwoot_account_id, chatwoot_base_url")
            .eq("organization_id", organizationId)
            .maybeSingle();
        const accountId = (mapping as UnknownRecord | null)?.chatwoot_account_id;
        if (!accountId) {
            return jsonResponse({ error: "Esta organización todavía no configuró Chatwoot." }, { status: 409 });
        }

        const { data: apiToken } = await supabase.rpc("get_organization_secret", {
            p_organization_id: organizationId,
            p_secret_key: "chatwoot_api_token",
        });
        if (!apiToken) {
            return jsonResponse({ error: "No se encontró el token de Chatwoot de esta organización." }, { status: 409 });
        }

        const chatwootBaseUrl = resolveOrganizationChatwootBaseUrl(
            (mapping as UnknownRecord | null)?.chatwoot_base_url,
            Deno.env.get("CHATWOOT_BASE_URL"),
        );
        const targetUrl = `${chatwootBaseUrl}/api/v1/accounts/${accountId}${path}${buildQueryString(body.params)}`;

        const chatwootResponse = await fetch(targetUrl, {
            method,
            headers: {
                api_access_token: apiToken as string,
                ...(body.data ? { "Content-Type": "application/json" } : {}),
            },
            body: body.data ? JSON.stringify(body.data) : undefined,
        });

        const responseText = await chatwootResponse.text();
        const responseData = responseText ? JSON.parse(responseText) : null;

        return jsonResponse({ data: responseData }, { status: chatwootResponse.status });
    } catch (error) {
        return jsonResponse({ error: errorMessage(error) }, { status: 500 });
    }
});
