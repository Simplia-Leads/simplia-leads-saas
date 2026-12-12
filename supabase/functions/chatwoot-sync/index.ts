/* eslint-disable @typescript-eslint/no-explicit-any */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { recordCronHeartbeat } from "../_shared/cron-heartbeat.ts";
import { orderSyncTargets, shouldStartNextAccount } from "../_shared/sync-run-budget.ts";
import {
    asUntypedRpcClient,
    loadTestInstanceAccounts,
    recordTestInstanceProbe,
    startTestInstanceProbes,
    syncHeartbeatOutcome,
    TEST_INSTANCE_RUN_DEADLINE_MS,
    testInstanceRequestSignal,
} from "../_shared/chatwoot-test-instances.ts";
import type { Database } from "../_shared/database.types.ts";
import { toJson } from "../_shared/db-typing.ts";
import { resolveOrganizationChatwootBaseUrl } from "../_shared/chatwoot-instance.ts";
import { dualUpsertCw, tenantTableName } from "../_shared/tenant-safe-cw.ts";
import { verifyServiceCaller } from "../_shared/service-caller.ts";
import { SyncAuthorizationError, syncCronHeartbeatTarget } from "../_shared/sync-cron-heartbeat.ts";
import { deleteChatwootWebhooksByUrl, deleteForeignSimpliaWebhooks, ensureChatwootWebhook } from "../_shared/chatwoot-webhooks.ts";
import { n8nBotWebhookBaseUrls } from "../_shared/n8n-bot-webhook.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";
import { redactChatwootSecrets } from "../_shared/chatwoot-secrets.ts";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-view-organization",
};

const MAX_CHATWOOT_PAGES = 200;
const WEBHOOK_SUBSCRIPTIONS = [
    "conversation_created",
    "conversation_status_changed",
    "conversation_updated",
    "message_created",
    "message_updated",
    "contact_created",
    "contact_updated",
];
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const resolveAuthorizedOrganizationFilter = async (
    req: Request,
    supabase: ReturnType<typeof createClient<Database>>,
    requestedOrganizationId?: string,
): Promise<{ organizationIdFilter: string | undefined; serviceCaller: boolean }> => {
    // Primero la llave de servicio (cron u otra función): una llave nueva llega solo en `apikey`, sin
    // `Authorization`. Después, el usuario con su sesión, que verifica Supabase Auth.
    if ((await verifyServiceCaller(req)).trusted) {
        return { organizationIdFilter: requestedOrganizationId, serviceCaller: true };
    }
    return { organizationIdFilter: await resolveUserOrganizationFilter(req, supabase, requestedOrganizationId), serviceCaller: false };
};

const resolveUserOrganizationFilter = async (
    req: Request,
    supabase: ReturnType<typeof createClient<Database>>,
    requestedOrganizationId?: string,
): Promise<string> => {
    const authorization = req.headers.get("authorization");
    if (!authorization) throw new SyncAuthorizationError("Authorization header is required.", 401);

    const jwt = authorization.replace(/^Bearer\s+/i, "").trim();
    const { data: userData, error: userError } = await supabase.auth.getUser(jwt);
    if (userError || !userData.user) throw new SyncAuthorizationError("Invalid authenticated user.", 401);

    const { data: profile, error: profileError } = await supabase
        .from("user_profiles")
        .select("current_organization_id, role")
        .eq("id", userData.user.id)
        .maybeSingle();
    if (profileError || !profile) throw new SyncAuthorizationError("User profile not found.", 403);

    const currentOrganizationId = profile.current_organization_id
        ? String(profile.current_organization_id)
        : "";
    if (profile.role !== "platform_admin") {
        if (!UUID_PATTERN.test(currentOrganizationId)) {
            throw new SyncAuthorizationError("The user has no active organization.", 403);
        }
        if (requestedOrganizationId && requestedOrganizationId !== currentOrganizationId) {
            throw new SyncAuthorizationError("Cross-organization synchronization is not allowed.", 403);
        }
        return currentOrganizationId;
    }

    const viewAsOrganizationId = String(
        req.headers.get("x-admin-view-organization") || requestedOrganizationId || "",
    );
    if (!UUID_PATTERN.test(viewAsOrganizationId)) {
        throw new SyncAuthorizationError("Platform administrators must select one organization through view-as.", 403);
    }
    if (requestedOrganizationId && requestedOrganizationId !== viewAsOrganizationId) {
        throw new SyncAuthorizationError("The requested organization does not match the active view-as target.", 403);
    }
    return viewAsOrganizationId;
};

const toIso = (value: unknown) => {
    if (!value) return null;
    const n = Number(value);
    const date = Number.isNaN(n)
        ? new Date(String(value))
        : new Date(n < 10000000000 ? n * 1000 : n);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const parseNumber = (value: unknown) => {
    if (value === null || value === undefined || value === "") return null;
    if (typeof value === "number") return Number.isNaN(value) ? null : value;
    const parsed = Number.parseFloat(String(value).replace(/[^0-9.-]/g, ""));
    return Number.isNaN(parsed) ? null : parsed;
};

const errorMessage = (error: unknown) => {
    if (error instanceof Error) return error.message;
    if (typeof error === "string") return error;
    try {
        return JSON.stringify(error);
    } catch {
        return String(error);
    }
};

const asObject = (value: unknown): Record<string, any> =>
    Boolean(value) && typeof value === "object" && !Array.isArray(value)
        ? value as Record<string, any>
        : {};

const normalizeText = (value: unknown) =>
    String(value || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim();

const catalogTextKey = (value: unknown) =>
    normalizeText(value)
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");

const CHANNEL_ALIAS_LABELS: Array<{ label: string; tokens: string[] }> = [
    { label: "WhatsApp", tokens: ["whatsapp", "whats app", "wa.me"] },
    { label: "Instagram", tokens: ["instagram"] },
    { label: "Facebook", tokens: ["facebook", "messenger"] },
    { label: "Telegram", tokens: ["telegram", "t.me", "tg://", "cwcloudbot_bot"] },
    { label: "TikTok", tokens: ["tiktok", "tik tok", "douyin", "simplia.social"] },
    { label: "Sitio web", tokens: ["webwidget", "web_widget", "web widget", "website", "web site", "sitio web", "pagina web", "livechat", "live chat", "widget"] },
];

const resolveKnownChannelLabel = (value: unknown) => {
    const normalizedValue = normalizeText(value);
    if (!normalizedValue) return "";

    const matched = CHANNEL_ALIAS_LABELS.find(({ tokens }) =>
        tokens.some((token) => normalizedValue.includes(token))
    );

    return matched?.label || "";
};

const cleanStoredChannel = (value: unknown) => {
    const text = String(value || "").trim();
    const normalized = normalizeText(text);
    return normalized && !["otro", "other", "unknown", "sin canal", "n/a", "na"].includes(normalized)
        ? text
        : "";
};

const channelLabelFromType = (type?: unknown, fallback?: unknown) => {
    const resolvedFromType = resolveKnownChannelLabel(type);
    if (resolvedFromType) return resolvedFromType;

    const resolvedFromFallback = resolveKnownChannelLabel(fallback);
    if (resolvedFromFallback) return resolvedFromFallback;

    return "";
};

const resolveConversationChannel = (
    conversation: Record<string, any>,
    attrs: Record<string, any>,
    inbox?: Record<string, any>,
) => {
    const embeddedInbox = asObject(conversation.inbox || conversation.channel);
    const senderAdditional = asObject(conversation.meta?.sender?.additional_attributes);
    const fallbackHints = [
        attrs.canal,
        conversation.canal,
        conversation.channel_name,
        conversation.source,
        conversation.provider,
        conversation.additional_attributes?.channel,
        conversation.additional_attributes?.social_channel,
        senderAdditional.channel,
        senderAdditional.social_channel,
        senderAdditional.provider,
        senderAdditional.platform,
        senderAdditional.source,
        embeddedInbox.name,
        embeddedInbox.website_url,
        embeddedInbox.website_token,
        embeddedInbox.channel_type,
        embeddedInbox.provider,
        embeddedInbox.slug,
        inbox?.name,
        inbox?.website_url,
        inbox?.website_token,
        inbox?.channel_type,
        inbox?.provider,
        inbox?.slug,
    ].filter(Boolean).join(" ");

    return channelLabelFromType(
        conversation.channel_type || embeddedInbox.channel_type || embeddedInbox.type || inbox?.channel_type,
        fallbackHints,
    ) || cleanStoredChannel(attrs.canal) || null;
};

const resolveAttributeSnapshots = (conversation: Record<string, any>) => {
    const contactAttrs = asObject(conversation.meta?.sender?.custom_attributes);
    const conversationAttrs = asObject(conversation.custom_attributes);
    const resolvedAttrs = { ...contactAttrs, ...conversationAttrs };

    return {
        contactAttrs,
        conversationAttrs,
        resolvedAttrs,
    };
};

const toUnixSeconds = (value: unknown) => {
    if (!value) return 0;
    const n = Number(value);
    if (!Number.isNaN(n)) return n < 10000000000 ? Math.floor(n) : Math.floor(n / 1000);
    const date = new Date(String(value));
    return Number.isNaN(date.getTime()) ? 0 : Math.floor(date.getTime() / 1000);
};

const conversationTouchedAt = (conversation: Record<string, any>) =>
    Math.max(
        toUnixSeconds(conversation.updated_at),
        toUnixSeconds(conversation.last_activity_at),
        toUnixSeconds(conversation.timestamp),
        toUnixSeconds(conversation.created_at),
    );

const uniqueBy = <T extends Record<string, unknown>>(rows: T[], key: keyof T) => {
    const map = new Map<unknown, T>();
    rows.forEach((row) => {
        if (row[key] !== undefined && row[key] !== null) map.set(row[key], row);
    });
    return Array.from(map.values());
};

const normalizeLabels = (labels: unknown): string[] => {
    if (!Array.isArray(labels)) return [];
    return Array.from(new Set(
        labels
            .map((label) => String(label || "").trim())
            .filter(Boolean),
    )).sort();
};

const labelDelta = (previousLabels: unknown, nextLabels: unknown) => {
    const previous = normalizeLabels(previousLabels);
    const next = normalizeLabels(nextLabels);
    const previousSet = new Set(previous);
    const nextSet = new Set(next);

    return {
        previous,
        next,
        added: next.filter((label) => !previousSet.has(label)),
        removed: previous.filter((label) => !nextSet.has(label)),
    };
};

const TRACKED_COMMERCIAL_ATTRIBUTE_KEYS = [
    "monto_operacion",
    "fecha_monto_operacion",
    "score_interes",
    "score",
    "lead_score",
    "puntaje",
    "responsable",
    "campana",
    "utm_campaign",
    "business_stage",
];

const emptyToNull = (value: unknown) =>
    value === undefined || value === null || value === "" ? null : value;

const stableJson = (value: unknown) => JSON.stringify(value ?? null);

const labelTitle = (label: unknown) => {
    if (typeof label === "string") return label.trim();
    const record = asObject(label);
    return String(record.title || record.name || record.label || "").trim();
};

const optionalNumber = (value: unknown) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
};

const upsertLabelCatalog = async (
    supabase: ReturnType<typeof createClient<Database>>,
    labels: unknown[],
    dashboardAccountId: number,
    chatwootAccountId: string,
    organizationId: string,
) => {
    const rows = labels
        .map((label) => {
            const record = typeof label === "string" ? { title: label } : asObject(label);
            const title = labelTitle(label);
            if (!title) return null;

            return {
                account_id: dashboardAccountId,
                chatwoot_account_id: optionalNumber(chatwootAccountId),
                chatwoot_label_id: optionalNumber(record.id),
                title,
                color: emptyToNull(record.color),
                description: emptyToNull(record.description),
                show_on_sidebar: typeof record.show_on_sidebar === "boolean" ? record.show_on_sidebar : null,
                raw_payload: record,
                last_seen_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
            };
        })
        .filter((row): row is NonNullable<typeof row> => Boolean(row));

    const activeNormalizedTitles = new Set(rows.map((row) => catalogTextKey(row.title)).filter(Boolean));
    const { data: existingLabels, error: existingError } = await supabase
        .schema("cw")
        .from(tenantTableName("label_catalog") as never)
        .select("normalized_title")
        .eq("organization_id", organizationId);

    if (existingError) throw existingError;

    const staleNormalizedTitles = (existingLabels || [])
        .map((row: Record<string, unknown>) => String(row.normalized_title || "").trim())
        .filter((normalizedTitle: string) => normalizedTitle && !activeNormalizedTitles.has(normalizedTitle));

    if (staleNormalizedTitles.length > 0) {
        const { error: v2DeleteError } = await supabase
            .schema("cw")
            .from(tenantTableName("label_catalog") as never)
            .delete()
            .eq("organization_id", organizationId)
            .in("normalized_title", staleNormalizedTitles);
        if (v2DeleteError) throw v2DeleteError;
        // Ya no se borra también en cw.label_catalog (legacy): filtraba SOLO por
        // account_id, así que con dos Chatwoot self-hosted en la cuenta 1
        // borraba las etiquetas del otro negocio (incidente 2026-09-24).
    }

    if (rows.length === 0) return 0;

    await dualUpsertCw(supabase, "label_catalog", rows, organizationId, {
        legacyConflict: "account_id,normalized_title",
        v2Conflict: "organization_id,normalized_title",
    });
    return rows.length;
};

const parseAttributeScope = (definition: Record<string, any>) => {
    const model = definition.attribute_model ?? definition.attribute_model_type ?? definition.attribute_scope ?? definition.model;
    const modelText = normalizeText(model);

    if (model === 0 || modelText.includes("conversation")) return "conversation";
    if (model === 1 || modelText.includes("contact")) return "contact";
    return "unknown";
};

const fetchAttributeDefinitions = async (
    apiGet: (endpoint: string, params?: Record<string, string | number>) => Promise<any>,
) => {
    const variants: Array<Record<string, string | number> | undefined> = [
        undefined,
        { attribute_model: 0 },
        { attribute_model: 1 },
        { attribute_model: "contact" },
        { attribute_model: "conversation" },
        { attribute_scope: "contact" },
        { attribute_scope: "conversation" },
    ];

    const results = await Promise.allSettled(variants.map((params) => apiGet("/custom_attribute_definitions", params)));
    const byScopeAndKey = new Map<string, Record<string, any>>();

    results.forEach((result) => {
        if (result.status !== "fulfilled" || !Array.isArray(result.value)) return;

        result.value.forEach((definition: unknown) => {
            const record = asObject(definition);
            const attributeKey = String(record.attribute_key || record.key || "").trim();
            const attributeId = optionalNumber(record.id ?? record.chatwoot_attribute_id);
            if (!attributeKey || attributeId === null) return;

            const attributeScope = parseAttributeScope(record);
            byScopeAndKey.set(`${attributeScope}:${attributeKey}`, {
                ...record,
                id: attributeId,
                attribute_key: attributeKey,
                attribute_scope: attributeScope,
            });
        });
    });

    return Array.from(byScopeAndKey.values());
};

const upsertAttributeDefinitions = async (
    supabase: ReturnType<typeof createClient<Database>>,
    definitions: Record<string, any>[],
    organizationId: string,
    chatwootAccountId: number,
) => {
    const rows = definitions.map((definition) => ({
        chatwoot_attribute_id: Number(definition.id),
        attribute_scope: definition.attribute_scope || parseAttributeScope(definition),
        attribute_key: String(definition.attribute_key || definition.key || "").trim(),
        attribute_display_name: emptyToNull(definition.attribute_display_name || definition.name),
        attribute_display_type: emptyToNull(definition.attribute_display_type || definition.display_type),
        attribute_description: emptyToNull(definition.attribute_description || definition.description),
        regex_pattern: emptyToNull(definition.regex_pattern),
        regex_cue: emptyToNull(definition.regex_cue),
        attribute_values: definition.attribute_values ?? null,
        attribute_model: emptyToNull(definition.attribute_model_type ?? definition.attribute_model ?? definition.attribute_scope),
        default_value: definition.default_value ?? null,
        created_at_chatwoot: toIso(definition.created_at),
        updated_at_chatwoot: toIso(definition.updated_at),
        chatwoot_account_id: chatwootAccountId,
        raw_payload: definition,
        updated_at: new Date().toISOString(),
    })).filter((row) => row.chatwoot_attribute_id && row.attribute_key);

    if (rows.length === 0) return 0;

    // Live cw.attribute_definitions only has a unique constraint on
    // chatwoot_attribute_id (attribute_scope,attribute_key is not unique
    // there), confirmed against pg_constraint -- not (attribute_scope,
    // attribute_key) as an older reference schema doc suggested.
    await dualUpsertCw(supabase, "attribute_definitions", rows, organizationId, {
        legacyConflict: "chatwoot_attribute_id",
        v2Conflict: "organization_id,chatwoot_attribute_id",
    });
    return rows.length;
};

const buildAttributeHistoryRows = (
    conversationId: number,
    previousAttrs: Record<string, any>,
    nextAttrs: Record<string, any>,
    changedAt: string,
    changeSource: "sync" | "webhook" | "repair" | "manual",
) => TRACKED_COMMERCIAL_ATTRIBUTE_KEYS
    .map((attributeKey) => {
        const oldValue = emptyToNull(previousAttrs?.[attributeKey]);
        const newValue = emptyToNull(nextAttrs?.[attributeKey]);
        if (stableJson(oldValue) === stableJson(newValue)) return null;

        return {
            chatwoot_conversation_id: conversationId,
            attribute_key: attributeKey,
            old_value: oldValue,
            new_value: newValue,
            changed_at: changedAt,
            change_source: changeSource,
            event_key: [
                changeSource,
                conversationId,
                attributeKey,
                changedAt,
                stableJson(oldValue),
                stableJson(newValue),
            ].join(":"),
        };
    })
    .filter((row): row is NonNullable<typeof row> => Boolean(row));

type AccountTarget = {
    organizationId: string;
    chatwootAccountId: number;
    chatwootBaseUrl: string;
    apiToken: string;
    webhookRouteToken: string;
    webhookRoutedAt: string | null;
};

type SkippedAccount = {
    organization_id: string;
    reason: string;
};

/** Una cuenta de la corrida. testInstance: está en un Chatwoot de prueba; skippedUnreachable: su sonda falló. */
type SyncRunResult = {
    success: boolean;
    testInstance: boolean;
    skippedUnreachable?: boolean;
    organizationId: string;
    chatwootAccountId: number;
    error?: string;
    [detail: string]: unknown;
};

// Chatwoot credentials and instance URL are per-organization (multi-tenant),
// never global: account id + base URL live in
// public.organization_chatwoot_accounts and the API token is resolved from
// Vault via get_organization_secret().
// This function used to read a single VITE_CHATWOOT_ACCOUNT_ID/VITE_CHATWOOT_API_TOKEN
// pair from Edge Function env vars, which only ever covered one business and
// silently no-oped (missing env vars -> thrown error before any row was
// written) for everyone once the project went multi-tenant.
const resolveAccountTargets = async (
    supabase: ReturnType<typeof createClient<Database>>,
    fallbackChatwootBaseUrl: string,
    organizationIdFilter?: string,
): Promise<{ targets: AccountTarget[]; skipped: SkippedAccount[] }> => {
    let query = supabase
        .from("organization_chatwoot_accounts")
        .select("organization_id, chatwoot_account_id, chatwoot_base_url, webhook_route_token, webhook_routed_at");

    if (organizationIdFilter) {
        query = query.eq("organization_id", organizationIdFilter);
    }

    const { data: accounts, error } = await query;
    if (error) throw error;

    const targets: AccountTarget[] = [];
    const skipped: SkippedAccount[] = [];

    for (const account of (accounts || []) as Array<Record<string, any>>) {
        const organizationId = String(account.organization_id);
        const chatwootAccountId = Number(account.chatwoot_account_id);
        if (!Number.isFinite(chatwootAccountId) || chatwootAccountId <= 0) {
            skipped.push({ organization_id: organizationId, reason: "invalid_chatwoot_account_id" });
            continue;
        }

        const { data: apiToken, error: secretError } = await supabase.rpc("get_organization_secret", {
            p_organization_id: organizationId,
            p_secret_key: "chatwoot_api_token",
        });

        if (secretError || !apiToken) {
            skipped.push({ organization_id: organizationId, reason: "missing_chatwoot_api_token" });
            continue;
        }

        targets.push({
            organizationId,
            chatwootAccountId,
            chatwootBaseUrl: resolveOrganizationChatwootBaseUrl(
                account.chatwoot_base_url,
                fallbackChatwootBaseUrl,
            ),
            apiToken: apiToken as string,
            webhookRouteToken: String(account.webhook_route_token || ""),
            webhookRoutedAt: account.webhook_routed_at ? String(account.webhook_routed_at) : null,
        });
    }

    return { targets, skipped };
};

const syncAccount = async (params: {
    supabase: ReturnType<typeof createClient<Database>>;
    chatwootBase: string;
    organizationId: string;
    chatwootAccountId: number;
    apiToken: string;
    mode: "full" | "delta";
    windowHours: number;
    syncMessages: "none" | "recent" | "all";
    maxPages: number;
    /** Solo para un Chatwoot de prueba: límite por pedido y corte de la corrida. Un negocio real no lo lleva. */
    requestSignal?: () => AbortSignal;
}) => {
    const {
        supabase,
        chatwootBase,
        organizationId,
        chatwootAccountId,
        apiToken,
        mode,
        windowHours,
        syncMessages,
        maxPages,
        requestSignal,
    } = params;
    const cwV2 = supabase.schema("cw") as any;

    // The dashboard keys label_catalog/dashboard_tag_settings/attribute_key_catalog
    // by this account id (see cw.refresh_dashboard_discovery) -- it must be the
    // real Chatwoot account id, never a request body default of 0, or those
    // tables silently collect a corrupt account_id=0 row shared by every business.
    const dashboardAccountId = chatwootAccountId;
    const chatwootUrl = `${chatwootBase}/api/v1/accounts/${chatwootAccountId}`;
    const untilUnix = Math.floor(Date.now() / 1000);
    const sinceUnix = untilUnix - windowHours * 60 * 60;

    const apiGet = async (endpoint: string, params: Record<string, string | number> = {}) => {
        const url = new URL(`${chatwootUrl}${endpoint}`);
        Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, String(value)));

        const response = await fetch(url.toString(), {
            headers: { api_access_token: apiToken },
            signal: requestSignal?.(),
        });

        if (!response.ok) {
            throw new Error(`Chatwoot ${endpoint} failed: ${response.status} ${await response.text()}`);
        }

        const json = await response.json();
        const rawBody = json.data || json;
        return Array.isArray(rawBody) ? rawBody : (rawBody.payload || rawBody);
    };

    const { data: run, error: runError } = await cwV2
        .from(tenantTableName("sync_runs"))
        .insert({
            organization_id: organizationId,
            sync_type: mode === "full" ? "daily_full" : "daily_delta",
            status: "running",
            chatwoot_account_id: dashboardAccountId,
            stats: {
                mode,
                window_hours: windowHours,
                sync_messages: syncMessages,
                max_pages: maxPages,
                organization_id: organizationId,
                chatwoot_account_id: chatwootAccountId,
            },
        })
        .select("id")
        .single();

    if (runError) throw runError;

    const runId = run.id;
    const stats = {
        organization_id: organizationId,
        chatwoot_account_id: chatwootAccountId,
        window_hours: windowHours,
        mode,
        sync_messages: syncMessages,
        max_pages: maxPages,
        inboxes: 0,
        labels: 0,
        attribute_definitions: 0,
        contacts: 0,
        conversations: 0,
        label_events: 0,
        attribute_events: 0,
        messages: 0,
        pages: 0,
        dashboard_discovery: null as unknown,
        dashboard_settings_prune: null as unknown,
        deleted_label_references_prune: null as unknown,
        inventory_complete: false,
        inventory_seen: 0,
        reconciliation: null as unknown,
    };

        try {
            const inboxById = new Map<number, Record<string, any>>();
            const inboxes = await apiGet("/inboxes");
            if (Array.isArray(inboxes) && inboxes.length > 0) {
                inboxes.forEach((inbox: any) => {
                    const inboxId = Number(inbox?.id);
                    if (Number.isFinite(inboxId)) inboxById.set(inboxId, inbox);
                });

                const inboxRows = inboxes.map((inbox: any) => ({
                    chatwoot_inbox_id: inbox.id,
                    chatwoot_account_id: chatwootAccountId,
                    name: inbox.name,
                    website_url: inbox.website_url,
                    channel_type: inbox.channel_type,
                    avatar_url: inbox.avatar_url,
                    widget_color: inbox.widget_color,
                    website_token: inbox.website_token,
                    enable_auto_assignment: inbox.enable_auto_assignment,
                    web_widget_script: inbox.web_widget_script,
                    welcome_title: inbox.welcome_title,
                    welcome_tagline: inbox.welcome_tagline,
                    greeting_enabled: inbox.greeting_enabled,
                    // Sin los secretos que Chatwoot le da a un administrador (token de WhatsApp Cloud,
                    // hmac_token, secret): esta tabla la lee todo el equipo del negocio.
                    raw_payload: redactChatwootSecrets(inbox),
                    updated_at: new Date().toISOString(),
                }));

                await dualUpsertCw(supabase, "inboxes", inboxRows, organizationId, {
                    legacyConflict: "chatwoot_inbox_id",
                    v2Conflict: "organization_id,chatwoot_inbox_id",
                });
                stats.inboxes = inboxRows.length;
            }

            const labels = await apiGet("/labels");
            if (Array.isArray(labels)) {
                stats.labels = await upsertLabelCatalog(
                    supabase,
                    labels,
                    dashboardAccountId,
                    String(chatwootAccountId),
                    organizationId,
                );
            }

            const attributeDefinitions = await fetchAttributeDefinitions(apiGet);
            stats.attribute_definitions = await upsertAttributeDefinitions(
                supabase,
                attributeDefinitions,
                organizationId,
                chatwootAccountId,
            );

            let page = 1;
            const seenConversationIds = new Set<number>();
            let inventoryComplete = false;
            while (page <= maxPages) {
                const conversationParams: Record<string, string | number> = {
                    page,
                    status: "all",
                    assignee_type: "all",
                    sort_by: "last_activity_at_desc",
                };
                if (mode !== "full") {
                    conversationParams.since = sinceUnix;
                    conversationParams.until = untilUnix;
                }
                const conversations = await apiGet("/conversations", conversationParams);

                if (!Array.isArray(conversations) || conversations.length === 0) {
                    inventoryComplete = mode === "full";
                    break;
                }
                stats.pages += 1;

                for (const conversation of conversations) {
                    const payloadAccountId = optionalNumber(conversation?.account_id);
                    if (payloadAccountId !== null && payloadAccountId !== chatwootAccountId) {
                        throw new Error(
                            `Chatwoot account mismatch for organization ${organizationId}: expected ${chatwootAccountId}, received ${payloadAccountId}`,
                        );
                    }
                }

                const conversationIds = conversations.map((conv: any) => Number(conv.id)).filter(Boolean);
                const newConversationIds = conversationIds.filter((conversationId: number) => !seenConversationIds.has(conversationId));
                conversationIds.forEach((conversationId: number) => seenConversationIds.add(conversationId));
                const existingLabels = new Map<number, string[]>();
                const existingRowsById = new Map<number, Record<string, any>>();
                if (conversationIds.length > 0) {
                    const { data: existingRows, error: existingError } = await cwV2
                        .from(tenantTableName("conversations_current"))
                        .select("chatwoot_conversation_id, labels, custom_attributes, conversation_custom_attributes, contact_custom_attributes")
                        .eq("organization_id", organizationId)
                        .in("chatwoot_conversation_id", conversationIds);

                    if (existingError) throw existingError;
                    (existingRows || []).forEach((row: any) => {
                        const conversationId = Number(row.chatwoot_conversation_id);
                        existingLabels.set(conversationId, normalizeLabels(row.labels));
                        existingRowsById.set(conversationId, row);
                    });
                }

                const labelEventRows = conversations
                    .map((conv: any) => {
                        const conversationId = Number(conv.id);
                        const delta = labelDelta(existingLabels.get(conversationId) || [], conv.labels || []);
                        if (delta.added.length === 0 && delta.removed.length === 0) return null;

                        const occurredAt = toIso(conv.updated_at || conv.last_activity_at || conv.timestamp || Date.now()) || new Date().toISOString();
                        const eventKey = [
                            "sync_diff",
                            organizationId,
                            conversationId,
                            occurredAt,
                            delta.previous.join("|"),
                            delta.next.join("|"),
                        ].join(":");

                        return {
                            chatwoot_conversation_id: conversationId,
                            previous_labels: delta.previous,
                            next_labels: delta.next,
                            added_labels: delta.added,
                            removed_labels: delta.removed,
                            event_source: "sync_diff",
                            occurred_at: occurredAt,
                            detected_at: new Date().toISOString(),
                            raw_payload: {
                                source: "chatwoot-sync",
                                page,
                                previous_labels: delta.previous,
                                next_labels: delta.next,
                            },
                            event_key: eventKey,
                        };
                    })
                    .filter(Boolean);

                const contactRows = conversations
                    .filter((conv: any) => conv.meta?.sender?.id || conv.contact_id)
                    .map((conv: any) => {
                        const sender = conv.meta?.sender || {};
                        const contactId = sender.id || conv.contact_id;
                        const identityKey = sender.phone_number || sender.email || sender.identifier || `cw_${contactId}`;

                        return {
                            chatwoot_contact_id: contactId,
                            chatwoot_account_id: chatwootAccountId,
                            lead_identity_key: identityKey,
                            identifier: sender.identifier,
                            name: sender.name,
                            phone_number: sender.phone_number,
                            email: sender.email,
                            blocked: sender.blocked,
                            thumbnail: sender.thumbnail,
                            availability_status: sender.availability_status,
                            additional_attributes: sender.additional_attributes || {},
                            custom_attributes: sender.custom_attributes || {},
                            created_at_chatwoot: toIso(sender.created_at),
                            last_activity_at_chatwoot: toIso(sender.last_activity_at),
                            raw_payload: sender,
                            updated_at: new Date().toISOString(),
                        };
                    });

                const uniqueContacts = uniqueBy(contactRows, "chatwoot_contact_id");
                if (uniqueContacts.length > 0) {
                    await dualUpsertCw(supabase, "contacts_current", uniqueContacts, organizationId, {
                        legacyConflict: "chatwoot_contact_id",
                        v2Conflict: "organization_id,chatwoot_contact_id",
                    });
                    stats.contacts += uniqueContacts.length;
                }

                const conversationRows = conversations.map((conv: any) => {
                    const {
                        contactAttrs,
                        conversationAttrs,
                        resolvedAttrs: attrs,
                    } = resolveAttributeSnapshots(conv);
                    const lastNonActivity = conv.last_non_activity_message || {};
                    const canal = resolveConversationChannel(conv, attrs, inboxById.get(Number(conv.inbox_id)));
                    const resolvedAttrs = canal ? { ...attrs, canal } : attrs;

                    return {
                        chatwoot_conversation_id: conv.id,
                        chatwoot_contact_id: conv.meta?.sender?.id || conv.contact_id,
                        // Identificador de la persona dentro del canal: el PSID en Messenger y
                        // el IGSID en Instagram. Meta lo exige para atribuir una conversacion de
                        // esos dos canales (user_data.page_scoped_user_id / user_data.ig_sid);
                        // en WhatsApp no se usa, ahi manda el ctwa_clid.
                        contact_source_id: conv.contact_inbox?.source_id
                            ?? conv.meta?.sender?.identifier
                            ?? null,
                        chatwoot_account_id: chatwootAccountId,
                        chatwoot_inbox_id: conv.inbox_id,
                        chatwoot_team_id: conv.team_id,
                        assignee_id: conv.assignee_id,
                        uuid: conv.uuid,
                        status: conv.status,
                        priority: conv.priority,
                        can_reply: conv.can_reply,
                        muted: conv.muted,
                        snoozed_until: toIso(conv.snoozed_until),
                        unread_count: conv.unread_count,
                        labels: conv.labels || [],
                        business_stage_current: emptyToNull(attrs.business_stage),
                        additional_attributes: conv.additional_attributes || {},
                        contact_custom_attributes: contactAttrs,
                        conversation_custom_attributes: conversationAttrs,
                        custom_attributes: resolvedAttrs,
                        meta: conv.meta || {},
                        applied_sla: conv.applied_sla || {},
                        sla_events: conv.sla_events || [],
                        first_reply_created_at_chatwoot: toIso(conv.first_reply_created_at),
                        waiting_since_chatwoot: toIso(conv.waiting_since),
                        last_activity_at_chatwoot: toIso(conv.last_activity_at || conv.timestamp),
                        created_at_chatwoot: toIso(conv.created_at || conv.timestamp),
                        updated_at_chatwoot: toIso(conv.updated_at || conv.last_activity_at || conv.timestamp),
                        last_non_activity_message_id: lastNonActivity.id,
                        last_non_activity_message_preview: lastNonActivity.content,
                        last_message_at: toIso(lastNonActivity.created_at || conv.timestamp),
                        raw_payload: conv,
                        nombre_completo: emptyToNull(attrs.nombre_completo),
                        fecha_visita: emptyToNull(attrs.fecha_visita),
                        hora_visita: emptyToNull(attrs.hora_visita),
                        agencia: emptyToNull(attrs.agencia),
                        celular: emptyToNull(attrs.celular),
                        correo: emptyToNull(attrs.correo),
                        campana: emptyToNull(attrs.campana),
                        ciudad: emptyToNull(attrs.ciudad),
                        edad: emptyToNull(attrs.edad),
                        canal,
                        agente: emptyToNull(attrs.agente) === null ? null : attrs.agente === true || attrs.agente === "true",
                        score_interes: parseNumber(attrs.score_interes),
                        monto_operacion: emptyToNull(attrs.monto_operacion),
                        fecha_monto_operacion: toIso(attrs.fecha_monto_operacion),
                        updated_at: new Date().toISOString(),
                    };
                });

                const attributeHistoryRows = conversations.flatMap((conv: any) => {
                    const conversationId = Number(conv.id);
                    const existingRow = existingRowsById.get(conversationId);
                    if (!existingRow) return [];

                    const { resolvedAttrs: attrs } = resolveAttributeSnapshots(conv);
                    const canal = resolveConversationChannel(conv, attrs, inboxById.get(Number(conv.inbox_id)));
                    const nextAttrs = canal ? { ...attrs, canal } : attrs;
                    const previousAttrs = {
                        ...asObject(existingRow.contact_custom_attributes),
                        ...asObject(existingRow.conversation_custom_attributes),
                        ...asObject(existingRow.custom_attributes),
                    };
                    const changedAt = toIso(conv.updated_at || conv.last_activity_at || conv.timestamp || Date.now()) || new Date().toISOString();
                    return buildAttributeHistoryRows(conversationId, previousAttrs, nextAttrs, changedAt, "sync")
                        .map((row) => ({ ...row, event_key: `${organizationId}:${row.event_key}` }));
                });

                await dualUpsertCw(supabase, "conversations_current", conversationRows, organizationId, {
                    legacyConflict: "chatwoot_conversation_id",
                    v2Conflict: "organization_id,chatwoot_conversation_id",
                });
                stats.conversations += conversationRows.length;

                // Tenant-safe event tables have a composite FK to the v2
                // conversation. Persist contacts/conversations first so a
                // brand-new Chatwoot conversation can emit its initial label
                // and attribute transitions in the same sync page.
                if (labelEventRows.length > 0) {
                    await dualUpsertCw(supabase, "conversation_label_events", labelEventRows as Record<string, unknown>[], organizationId, {
                        legacyConflict: "event_key",
                        v2Conflict: "organization_id,event_key",
                        ignoreDuplicates: true,
                    });
                    stats.label_events += labelEventRows.length;
                }

                if (attributeHistoryRows.length > 0) {
                    await dualUpsertCw(supabase, "conversation_attribute_history", attributeHistoryRows, organizationId, {
                        legacyConflict: "event_key",
                        v2Conflict: "organization_id,event_key",
                        ignoreDuplicates: true,
                    });
                    stats.attribute_events += attributeHistoryRows.length;
                }

                for (const conv of conversations) {
                    if (syncMessages === "none") continue;
                    if (syncMessages === "recent" && conversationTouchedAt(conv) < sinceUnix) continue;

                    const messages = await apiGet(`/conversations/${conv.id}/messages`);
                    if (!Array.isArray(messages) || messages.length === 0) continue;

                    const messageRows = messages.map((msg: any) => {
                        const numericType = Number(msg.message_type);
                        const messageDirection = numericType === 1
                            ? "outgoing"
                            : numericType === 0
                                ? "incoming"
                                : "activity";

                        return {
                            chatwoot_message_id: msg.id,
                            chatwoot_conversation_id: msg.conversation_id ?? conv.id,
                            chatwoot_contact_id: msg.sender?.id,
                            chatwoot_account_id: msg.account_id ?? conv.account_id ?? chatwootAccountId,
                            chatwoot_inbox_id: msg.inbox_id ?? conv.inbox_id,
                            sender_id: msg.sender?.id,
                            sender_type: msg.sender_type,
                            message_type: String(msg.message_type ?? ""),
                            message_direction: messageDirection,
                            content: msg.content,
                            content_type: msg.content_type,
                            content_attributes: msg.content_attributes || {},
                            additional_attributes: msg.additional_attributes || {},
                            external_source_ids: msg.external_source_ids || {},
                            attachments: msg.attachments || [],
                            sender: msg.sender || {},
                            sentiment: msg.sentiment || {},
                            status: msg.status,
                            is_private: msg.private || false,
                            created_at_chatwoot: toIso(msg.created_at),
                            updated_at_chatwoot: toIso(msg.updated_at),
                            raw_payload: msg,
                        };
                    });

                    await dualUpsertCw(supabase, "messages", messageRows, organizationId, {
                        legacyConflict: "chatwoot_message_id",
                        v2Conflict: "organization_id,chatwoot_message_id",
                    });
                    stats.messages += messageRows.length;
                }

                const oldestActivity = Math.min(
                    ...conversations
                        .map((conv: any) => Number(conv.last_activity_at || conv.timestamp || conv.created_at || 0))
                        .filter(Boolean)
                );

                if (mode !== "full" && oldestActivity && oldestActivity < sinceUnix) break;
                if (newConversationIds.length === 0) {
                    if (mode === "full") {
                        throw new Error(`Chatwoot pagination repeated page ${page}; inventory is incomplete`);
                    }
                    break;
                }
                page += 1;
            }

            stats.inventory_complete = inventoryComplete;
            stats.inventory_seen = seenConversationIds.size;
            if (mode === "full") {
                if (!inventoryComplete) {
                    throw new Error(`Complete inventory exceeded max_pages=${maxPages}`);
                }
                const { data: reconciliation, error: reconciliationError } = await cwV2.rpc(
                    "reconcile_conversation_inventory",
                    {
                        p_organization_id: organizationId,
                        p_chatwoot_account_id: chatwootAccountId,
                        p_seen_conversation_ids: Array.from(seenConversationIds),
                        p_scan_complete: true,
                        p_run_id: runId,
                    },
                );
                if (reconciliationError) throw reconciliationError;
                stats.reconciliation = reconciliation;
            }

            // cursor_name carries the chatwoot_account_id so concurrent/looped
            // syncs for different businesses don't overwrite each other's cursor.
            await dualUpsertCw(supabase, "sync_cursor", {
                    cursor_name: `${mode === "full" ? "daily_full" : "daily_delta"}:${chatwootAccountId}`,
                    chatwoot_account_id: chatwootAccountId,
                    last_since_ts: toIso(sinceUnix),
                    last_until_ts: toIso(untilUnix),
                    cursor_payload: { mode, window_hours: windowHours, sync_messages: syncMessages, max_pages: maxPages },
                    updated_at: new Date().toISOString(),
                }, organizationId, {
                    legacyConflict: "cursor_name",
                    v2Conflict: "organization_id,cursor_name",
                });

            stats.dashboard_discovery = {
                source: "tenant_safe_catalog_v2",
                labels: stats.labels,
                attribute_definitions: stats.attribute_definitions,
            };
            stats.dashboard_settings_prune = { skipped: "settings_are_organization_scoped" };
            stats.deleted_label_references_prune = { skipped: "webhook_history_is_immutable" };

            await cwV2
                .from(tenantTableName("sync_runs"))
                .update({
                    status: "success",
                    finished_at: new Date().toISOString(),
                    stats: toJson(stats),
                })
                .eq("organization_id", organizationId)
                .eq("id", runId);

            return {
                success: true,
                organizationId,
                chatwootAccountId,
                since: toIso(sinceUnix),
                until: toIso(untilUnix),
                stats,
            };
        } catch (syncError) {
            await cwV2
                .from(tenantTableName("sync_runs"))
                .update({
                    status: "error",
                    finished_at: new Date().toISOString(),
                    stats: toJson(stats),
                    error_message: errorMessage(syncError),
                })
                .eq("organization_id", organizationId)
                .eq("id", runId);

            throw syncError;
        }
};

// Dos crons SQL distintos disparan esta misma función (sync-chatwoot-diario,
// diario, y reconcile-chatwoot-inventory, cada 5 min — ver CLAUDE.md "pg_cron
// jobs"), más invocaciones puntuales: SyncService.ts (purpose
// manual_bootstrap/manual_delta) y organization-integrations-api (un negocio).
// Qué latido deja cada una: syncCronHeartbeatTarget (_shared/sync-cron-heartbeat.ts),
// que se decide recién cuando se sabe quién llama.

serve(async (req) => {
    if (req.method === "OPTIONS") {
        return new Response("ok", { headers: corsHeaders });
    }

    // undefined = todavía no se resolvió (el body ni se llegó a parsear);
    // null = se resolvió como invocación manual, deliberadamente sin heartbeat.
    let cronHeartbeatTarget: { jobName: string; intervalMinutes: number } | null | undefined;

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = supabaseServiceKey();
        const fallbackChatwootBase = Deno.env.get("VITE_CHATWOOT_BASE_URL")
            ?? Deno.env.get("CHATWOOT_BASE_URL")
            ?? "https://app.chatwoot.com";

        if (!supabaseUrl || !serviceRoleKey) {
            throw new Error("Missing required Supabase environment variables.");
        }

        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey);
        const body = await req.json().catch(() => ({}));
        const mode = body.mode === "full" ? "full" : "delta";
        const windowHours = Number(body.window_hours || 48);
        const syncMessages = ["none", "recent", "all"].includes(body.sync_messages)
            ? body.sync_messages
            : "recent";
        const maxPages = Math.max(1, Math.min(Number(body.max_pages || MAX_CHATWOOT_PAGES), MAX_CHATWOOT_PAGES));
        const requestedOrganizationId = typeof body.organization_id === "string" ? body.organization_id : undefined;
        const { organizationIdFilter, serviceCaller } = await resolveAuthorizedOrganizationFilter(
            req,
            supabase,
            requestedOrganizationId,
        );
        cronHeartbeatTarget = syncCronHeartbeatTarget({ serviceCaller, organizationId: requestedOrganizationId, purpose: body.purpose });

        const { targets, skipped } = await resolveAccountTargets(
            supabase,
            fallbackChatwootBase,
            organizationIdFilter,
        );

        // Chatwoot de prueba (chatwoot-test1 a chatwoot-test5): se sondean todos a la vez sin esperar, van
        // al final de la fila, sus pedidos tienen límite y sus fallas no cuentan en el latido. Ningún otro
        // Chatwoot queda exento (_shared/chatwoot-test-instances.ts, docs/operacion/ENTORNO_DE_PRUEBAS.md §10).
        const rpcClient = asUntypedRpcClient(supabase);
        const testHostByOrganization = await loadTestInstanceAccounts(rpcClient);
        const isTestTarget = (target: AccountTarget) => testHostByOrganization.has(target.organizationId);
        const testProbes = startTestInstanceProbes(targets.filter(isTestTarget), testHostByOrganization);

        const results: SyncRunResult[] = [];
        // Sin presupuesto, la plataforma corta la función a los 150 s y no queda latido.
        const runStartedAt = Date.now();
        const testRunDeadline = AbortSignal.timeout(TEST_INSTANCE_RUN_DEADLINE_MS);
        const deferredAccounts: string[] = [];
        const unreachableTestAccounts: Array<{ organization_id: string; host: string; error: string | null }> = [];
        for (const target of orderSyncTargets(targets, isTestTarget, runStartedAt)) {
            if (!shouldStartNextAccount(runStartedAt, Date.now(), results.length)) {
                deferredAccounts.push(target.organizationId);
                continue;
            }
            const testHost = testHostByOrganization.get(target.organizationId) ?? null;
            if (testHost) {
                const probe = await testProbes.get(testHost);
                if (probe && !probe.reachable) {
                    unreachableTestAccounts.push({ organization_id: target.organizationId, host: testHost, error: probe.error });
                    results.push({
                        success: false,
                        testInstance: true,
                        skippedUnreachable: true,
                        organizationId: target.organizationId,
                        chatwootAccountId: target.chatwootAccountId,
                        error: `El Chatwoot de prueba ${testHost} está apagado o no responde (${probe.error}).`,
                    });
                    continue;
                }
            }
            try {
                let webhookRouting: { migrated: boolean; warning?: string } = { migrated: false };
                if (mode === "full" && target.webhookRouteToken && !target.webhookRoutedAt) {
                    try {
                        const legacyUrl = `${supabaseUrl.replace(/\/$/, "")}/functions/v1/chatwoot-label-webhook`;
                        const routedUrl = `${legacyUrl}?integration=${encodeURIComponent(target.webhookRouteToken)}`;
                        const { secret } = await ensureChatwootWebhook(
                            target.chatwootBaseUrl,
                            target.chatwootAccountId,
                            target.apiToken,
                            routedUrl,
                            "SimpliaLeads Sync",
                            WEBHOOK_SUBSCRIPTIONS,
                        );
                        const { error: secretError } = await supabase.rpc("set_organization_secret", {
                            p_organization_id: target.organizationId,
                            p_secret_key: "chatwoot_webhook_secret",
                            p_secret_value: secret,
                        });
                        if (secretError) throw secretError;
                        await deleteChatwootWebhooksByUrl(
                            target.chatwootBaseUrl,
                            target.chatwootAccountId,
                            target.apiToken,
                            [legacyUrl],
                        );
                        const { error: routedError } = await supabase
                            .from("organization_chatwoot_accounts")
                            .update({ webhook_routed_at: new Date().toISOString() } as never)
                            .eq("organization_id", target.organizationId);
                        if (routedError) throw routedError;
                        webhookRouting = { migrated: true };
                    } catch (webhookError) {
                        webhookRouting = { migrated: false, warning: errorMessage(webhookError) };
                    }
                }
                // Barrido diario de webhooks de SimpliaLeads con el token de
                // otro negocio en esta cuenta (restos de un negocio borrado o
                // movido). Best-effort: nunca frena la sincronización.
                if (mode === "full" && target.webhookRouteToken) {
                    try {
                        const removed = await deleteForeignSimpliaWebhooks(
                            target.chatwootBaseUrl,
                            target.chatwootAccountId,
                            target.apiToken,
                            [`${supabaseUrl.replace(/\/$/, "")}/functions/v1/chatwoot-label-webhook`, ...Object.values(n8nBotWebhookBaseUrls())],
                            target.webhookRouteToken,
                        );
                        if (removed) console.log(`chatwoot-sync: retirados ${removed} webhook(s) de otro negocio`, { organizationId: target.organizationId });
                    } catch (foreignError) {
                        console.warn("chatwoot-sync: no se pudieron revisar webhooks ajenos", errorMessage(foreignError));
                    }
                }
                const result = await syncAccount({
                    supabase,
                    chatwootBase: target.chatwootBaseUrl,
                    organizationId: target.organizationId,
                    chatwootAccountId: target.chatwootAccountId,
                    apiToken: target.apiToken,
                    mode,
                    windowHours,
                    syncMessages,
                    maxPages,
                    requestSignal: testHost ? () => testInstanceRequestSignal(testRunDeadline) : undefined,
                });
                results.push({ ...result, webhookRouting, testInstance: Boolean(testHost) });
            } catch (accountError) {
                results.push({
                    success: false,
                    testInstance: Boolean(testHost),
                    organizationId: target.organizationId,
                    chatwootAccountId: target.chatwootAccountId,
                    error: errorMessage(accountError),
                });
            }
        }

        // Cada sonda pone o quita unreachable_since; la leen las funciones de reparto. Nunca lanza.
        await Promise.all(
            [...testProbes].map(async ([host, probe]) => recordTestInstanceProbe(rpcClient, host, await probe)),
        );

        // Dead man's switch (ver 20260829130000_cron_heartbeat_monitor.sql): falla solo si fallaron TODAS
        // las cuentas reales; sin cuentas reales que sincronizar, éxito. Un fallo puntual de un negocio no
        // debe ahogar la señal de "esto sigue funcionando", y un Chatwoot de prueba nunca cuenta.
        const heartbeat = syncHeartbeatOutcome(results);
        const ranResults = results.filter((result) => !result.skippedUnreachable);
        if (cronHeartbeatTarget) {
            await recordCronHeartbeat(
                supabase,
                cronHeartbeatTarget.jobName,
                cronHeartbeatTarget.intervalMinutes,
                heartbeat.success,
                heartbeat.error,
                {
                    synced_accounts: ranResults.length,
                    skipped_accounts: skipped,
                    failed_accounts: ranResults.filter((result) => !result.testInstance && result.success === false).length,
                    test_instance_failed_accounts: ranResults.filter((result) => result.testInstance && result.success === false).length,
                    test_instances_unreachable: unreachableTestAccounts.map((account) => account.host),
                    deferred_accounts: deferredAccounts.length,
                },
            );
        }

        const success = results.every((result) => result.success !== false);
        return new Response(JSON.stringify({
            success,
            // SyncService.ts muestra este texto cuando una sincronización manual no termina bien.
            error: success ? undefined : results.find((result) => result.success === false)?.error,
            synced_accounts: ranResults.length,
            skipped_accounts: skipped,
            deferred_accounts: deferredAccounts,
            test_instances_unreachable: unreachableTestAccounts,
            results,
        }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 200,
        });
    } catch (error) {
        // Quien no puede sincronizar recibe 401/403 y no toca el latido de ningún cron.
        if (error instanceof SyncAuthorizationError) {
            return new Response(JSON.stringify({ success: false, error: error.message }), {
                headers: { ...corsHeaders, "Content-Type": "application/json" },
                status: error.status,
            });
        }
        try {
            const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
            const serviceRoleKey = supabaseServiceKey();
            // undefined (falló antes de saber quién llama, ej. faltan env vars) se
            // trata como el cron diario por ser la señal más conservadora; null
            // (invocación puntual o de un usuario) deliberadamente no escribe heartbeat.
            // Un pedido sin autorización ya salió arriba, sin tocar ningún latido.
            const fallbackTarget = cronHeartbeatTarget === undefined
                ? { jobName: "sync-chatwoot-diario", intervalMinutes: 1440 }
                : cronHeartbeatTarget;
            if (supabaseUrl && serviceRoleKey && fallbackTarget) {
                await recordCronHeartbeat(
                    createClient<Database>(supabaseUrl, serviceRoleKey),
                    fallbackTarget.jobName,
                    fallbackTarget.intervalMinutes,
                    false,
                    errorMessage(error),
                );
            }
        } catch { /* el heartbeat de fallo nunca debe tapar el error real */ }
        return new Response(JSON.stringify({
            success: false,
            error: errorMessage(error),
        }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 400,
        });
    }
});
