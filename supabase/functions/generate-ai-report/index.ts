import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { tenantTableName } from "../_shared/tenant-safe-cw.ts";
import {
    AI_REPORT_PROFILES,
    createAiReportOpenAiResponse,
    formatAiReportError,
    isOpenAiReportFailed,
    isOpenAiReportPending,
    openAiReportErrorMessage,
    openAiReportStatus,
    renderAiReportFileFromOpenAiResponse,
    retrieveOpenAiReportResponse,
    type CriticalProfileKey,
    type ReportFormat,
} from "../_shared/ai-reporting.ts";
import { canAccessCriticalReportProfile } from "../_shared/report-permissions.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-view-account, x-admin-view-organization",
};

type GenerateAiReportPayload = {
    action?: "start" | "status" | "download";
    profileKey?: CriticalProfileKey;
    formatId?: ReportFormat;
    responseId?: string;
    rangeLabel?: string;
    companyContext?: string;
    filters?: {
        startDate?: string;
        endDate?: string;
        selectedInboxes?: number[];
    };
};

const asObject = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

const cleanText = (value: unknown) => String(value ?? "").trim();

const toIsoOrFallback = (value: string | undefined, fallback: Date, endOfDay = false) => {
    const parsed = value ? new Date(value) : fallback;
    if (Number.isNaN(parsed.getTime())) return fallback.toISOString();
    if (endOfDay && parsed.getUTCHours() === 0 && parsed.getUTCMinutes() === 0 && parsed.getUTCSeconds() === 0) {
        parsed.setUTCHours(23, 59, 59, 999);
    }
    return parsed.toISOString();
};

const defaultRange = () => {
    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59));
    return { start, end };
};

const rangeFromPayload = (payload: GenerateAiReportPayload) => {
    const fallback = defaultRange();
    const sinceIso = toIsoOrFallback(payload.filters?.startDate, fallback.start);
    const untilIso = toIsoOrFallback(payload.filters?.endDate, fallback.end, true);
    return {
        sinceIso,
        untilIso,
        label: `${sinceIso.slice(0, 10)}_a_${untilIso.slice(0, 10)}`,
    };
};

const fetchConversationRows = async (
    supabase: ReturnType<typeof createClient<Database>>,
    payload: GenerateAiReportPayload,
    range: { sinceIso: string; untilIso: string },
    accountId: number,
    organizationId: string,
) => {
    const selectedInboxes = Array.isArray(payload.filters?.selectedInboxes)
        ? payload.filters.selectedInboxes.map(Number).filter((value) => Number.isFinite(value))
        : [];
    const rows: Record<string, unknown>[] = [];
    const pageSize = 1000;
    let page = 0;

    while (true) {
        const from = page * pageSize;
        const to = from + pageSize - 1;
        let query = supabase
            .schema("cw")
            .from(tenantTableName("conversations_current") as never)
            .select("*")
            .eq("organization_id", organizationId)
            .eq("chatwoot_account_id", accountId)
            .gte("created_at_chatwoot", range.sinceIso)
            .lte("created_at_chatwoot", range.untilIso)
            .order("created_at_chatwoot", { ascending: false }).order("chatwoot_conversation_id", { ascending: false })
            .range(from, to);

        if (selectedInboxes.length > 0) query = query.in("chatwoot_inbox_id", selectedInboxes);

        const { data, error } = await query;
        if (error) throw error;
        rows.push(...((data || []) as Record<string, unknown>[]));
        if (!data || data.length < pageSize) break;
        page += 1;
    }

    return rows;
};

// Vista _v2 y filtro por negocio: el id de conversación solo es único DENTRO
// de un negocio (dos Chatwoot self-hosted numeran desde 1, incidente 2026-09-24),
// y esta función usa service_role, así que ninguna RLS la acota por su cuenta.
const fetchCommercialAuditEvents = async (
    supabase: ReturnType<typeof createClient<Database>>,
    organizationId: string,
    range: { sinceIso: string; untilIso: string },
    conversationIds: number[],
) => {
    const uniqueIds = Array.from(new Set(conversationIds.filter(Number.isFinite)));
    if (!uniqueIds.length) return [];
    const rows: Record<string, unknown>[] = [];
    for (let index = 0; index < uniqueIds.length; index += 300) {
        const { data, error } = await supabase
            .schema("cw")
            .from("commercial_audit_events_v2")
            .select("*")
            .eq("organization_id", organizationId)
            .in("chatwoot_conversation_id", uniqueIds.slice(index, index + 300))
            .gte("changed_at", range.sinceIso)
            .lte("changed_at", range.untilIso)
            .order("changed_at", { ascending: false })
            .limit(5000);
        if (!error) rows.push(...((data || []) as Record<string, unknown>[]));
    }
    return rows
        .sort((left, right) => cleanText(right.changed_at).localeCompare(cleanText(left.changed_at)))
        .slice(0, 5000);
};

// dashboard_tag_settings es única por negocio; account_id es solo informativo.
const fetchDashboardSettings = async (
    supabase: ReturnType<typeof createClient<Database>>,
    organizationId: string,
) => {
    const { data, error } = await supabase
        .schema("cw")
        .from("dashboard_tag_settings")
        .select("settings")
        .eq("organization_id", organizationId)
        .maybeSingle();

    if (error) throw error;
    return asObject((data as { settings?: unknown } | null)?.settings);
};

// "Ver dashboard" (/admin → Suscripciones): platform_admin no tiene
// organización propia, así que cuando manda x-admin-view-organization (solo
// esa vista lo hace) se le resuelve la organización objetivo en vez de la
// suya para poder generar/leer reportes de ese negocio.
const fetchAuthContext = async (
    supabase: ReturnType<typeof createClient<Database>>,
    authHeader: string | null,
    adminViewOrganizationId: string | null,
) => {
    const jwt = cleanText(authHeader).replace(/^Bearer\s+/i, "");
    if (!jwt) return { role: null, organizationId: null };

    const { data: userData, error: userError } = await supabase.auth.getUser(jwt);
    if (userError || !userData.user) return { role: null, organizationId: null };

    const { data, error } = await supabase
        .from("user_profiles")
        .select("role,current_organization_id")
        .eq("id", userData.user.id)
        .maybeSingle();

    if (error) return { role: null, organizationId: null };
    const record = data as { role?: unknown; current_organization_id?: unknown } | null;
    const role = cleanText(record?.role) || null;
    return {
        role,
        organizationId: (role === "platform_admin" && adminViewOrganizationId)
            ? adminViewOrganizationId
            : cleanText(record?.current_organization_id) || null,
    };
};

const jsonResponse = (payload: Record<string, unknown>, init?: ResponseInit) =>
    new Response(JSON.stringify(payload), {
        ...init,
        headers: { ...corsHeaders, "Content-Type": "application/json", ...(init?.headers || {}) },
    });

const failedPayload = (error: unknown, details?: unknown) => ({
    ok: false,
    status: "failed",
    error: formatAiReportError(error, details),
    details,
});

const pendingPayload = (body: Record<string, unknown>, rangeLabel: string) => {
    const responseId = cleanText(body.id);
    if (!responseId) throw new Error("OpenAI no devolvió ID para consultar el reporte IA.");
    return {
        ok: true,
        status: openAiReportStatus(body) || "in_progress",
        jobId: responseId,
        responseId,
        rangeLabel,
        pollAfterMs: 3500,
    };
};

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL");
        const serviceRoleKey = supabaseServiceKey();
        const globalOpenAiApiKey = Deno.env.get("OPENAI_API_KEY") || "";

        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");

        const payload = await req.json().catch(() => ({})) as GenerateAiReportPayload;
        const action = payload.action || (payload.responseId ? "download" : "start");
        const profileKey = payload.profileKey;
        const format = payload.formatId;
        const responseId = cleanText(payload.responseId);
        if (!profileKey || !AI_REPORT_PROFILES[profileKey]) throw new Error("Perfil de reporte IA inválido.");
        if (!format) throw new Error("Formato de reporte IA inválido.");

        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const adminViewOrganizationId = cleanText(req.headers.get("x-admin-view-organization")) || null;
        const { role, organizationId } = await fetchAuthContext(supabase, req.headers.get("Authorization"), adminViewOrganizationId);
        if (!role || !organizationId) {
            return jsonResponse(failedPayload("No autenticado o sin organización activa.", { code: "unauthorized" }));
        }
        if (role !== "platform_admin") {
            const { data: operationalAccess, error: operationalAccessError } = await supabase.rpc(
                "organization_has_operational_access",
                { p_organization_id: organizationId },
            );
            if (operationalAccessError) throw new Error(operationalAccessError.message);
            if (!operationalAccess) {
                return jsonResponse(
                    failedPayload("El acceso operativo de esta organización está bloqueado.", { code: "subscription_blocked" }),
                    { status: 403 },
                );
            }
        }
        const { data: accountMapping, error: accountMappingError } = await supabase
            .from("organization_chatwoot_accounts")
            .select("chatwoot_account_id")
            .eq("organization_id", organizationId)
            .maybeSingle();
        if (accountMappingError) throw new Error(accountMappingError.message);
        const accountId = Number((accountMapping as { chatwoot_account_id?: unknown } | null)?.chatwoot_account_id ?? 0);
        if (!Number.isFinite(accountId) || accountId <= 0) {
            return jsonResponse(failedPayload("La organización no tiene una cuenta de Chatwoot activa.", { code: "chatwoot_missing" }));
        }
        // Los reportes corren con la clave de OpenAI de la APP: la crea Simplia
        // en el Project propio de este cliente (Simplia Leads SaaS - <Negocio>) y la carga en /admin
        // al activar, de modo que su consumo quede separado por negocio en el
        // panel de OpenAI. Simplia asume este costo. La clave global queda como
        // respaldo para negocios activados antes de este esquema (SL-PMO-010).
        // No confundir con openai_api_key_bot, que es del negocio y solo
        // alimenta el bot conversacional de n8n.
        const { data: appOpenAiKey } = await supabase.rpc("get_organization_secret", {
            p_organization_id: organizationId,
            p_secret_key: "openai_api_key_app",
        });
        const openAiApiKey = cleanText(appOpenAiKey) || globalOpenAiApiKey;
        if (!openAiApiKey) throw new Error("Missing OPENAI_API_KEY.");
        if (!canAccessCriticalReportProfile(role, profileKey)) {
            return jsonResponse(failedPayload("No tienes acceso a este reporte.", { code: "forbidden" }));
        }

        const range = rangeFromPayload(payload);

        if (action === "status" || action === "download") {
            if (!responseId) throw new Error("Falta responseId para consultar el reporte IA.");
            const responseBody = await retrieveOpenAiReportResponse({ apiKey: openAiApiKey, responseId });
            if (isOpenAiReportPending(responseBody)) {
                return jsonResponse(pendingPayload(responseBody, cleanText(payload.rangeLabel) || range.label));
            }
            if (isOpenAiReportFailed(responseBody)) {
                return jsonResponse(failedPayload(
                    openAiReportErrorMessage(responseBody) || `OpenAI terminó con estado ${openAiReportStatus(responseBody)}.`,
                    responseBody,
                ));
            }
            if (action === "status") {
                return jsonResponse({
                    ok: true,
                    status: "completed",
                    jobId: responseId,
                    responseId,
                    rangeLabel: cleanText(payload.rangeLabel) || range.label,
                    pollAfterMs: 0,
                });
            }
            const rows = await fetchConversationRows(supabase, payload, range, accountId, organizationId);
            const [auditEvents, settings] = await Promise.all([
                fetchCommercialAuditEvents(
                    supabase,
                    organizationId,
                    range,
                    rows.map((row) => Number(row.chatwoot_conversation_id)).filter(Number.isFinite),
                ),
                fetchDashboardSettings(supabase, organizationId),
            ]);
            const file = renderAiReportFileFromOpenAiResponse({
                responseBody,
                profileKey,
                format,
                rangeLabel: cleanText(payload.rangeLabel) || range.label,
                rows,
                auditEvents,
                companyContext: cleanText(payload.companyContext) || cleanText(settings.companyContext),
                filters: payload.filters,
                tagSettings: settings,
            });
            return jsonResponse({ ok: true, status: "completed", jobId: responseId, responseId, ...file });
        }

        if (action !== "start") throw new Error(`Acción de reporte IA no soportada: ${action}.`);

        const rows = await fetchConversationRows(supabase, payload, range, accountId, organizationId);
        const [auditEvents, settings] = await Promise.all([
            fetchCommercialAuditEvents(
                supabase,
                organizationId,
                range,
                rows.map((row) => Number(row.chatwoot_conversation_id)).filter(Number.isFinite),
            ),
            fetchDashboardSettings(supabase, organizationId),
        ]);

        const responseBody = await createAiReportOpenAiResponse({
            profileKey,
            format,
            rows,
            auditEvents,
            rangeLabel: range.label,
            companyContext: cleanText(payload.companyContext) || cleanText(settings.companyContext),
            filters: payload.filters,
            tagSettings: settings,
            openAiApiKey,
            background: true,
        });

        if (isOpenAiReportPending(responseBody)) return jsonResponse(pendingPayload(responseBody, range.label));
        if (isOpenAiReportFailed(responseBody)) {
            return jsonResponse(failedPayload(
                openAiReportErrorMessage(responseBody) || `OpenAI terminó con estado ${openAiReportStatus(responseBody)}.`,
                responseBody,
            ));
        }

        const completedId = cleanText(responseBody.id);
        if (!completedId) throw new Error("OpenAI completó el reporte pero no devolvió ID para descargarlo.");
        return jsonResponse({
            ok: true,
            status: "completed",
            jobId: completedId,
            responseId: completedId,
            rangeLabel: range.label,
            pollAfterMs: 0,
        });
    } catch (error) {
        return jsonResponse(failedPayload(error));
    }
});
