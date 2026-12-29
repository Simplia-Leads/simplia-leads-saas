/* eslint-disable @typescript-eslint/no-explicit-any */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { PublicInsert, PublicUpdate, asInsert, toJson } from "../_shared/db-typing.ts";
import { deleteChatwootWebhooksByUrl, deleteForeignSimpliaWebhooks, ensureChatwootWebhook } from "../_shared/chatwoot-webhooks.ts";
import { n8nBotWebhookBaseUrls, withIntegrationToken } from "../_shared/n8n-bot-webhook.ts";
import { appEnvironment, n8nObjectName, resolveAppBaseUrl, resolveN8nBaseUrl } from "../_shared/environment.ts";
import { ensureBotDeliverySigningSecret } from "../_shared/bot-delivery-secret.ts";
import { tenantTableName } from "../_shared/tenant-safe-cw.ts";
import { ensureMessagingDataset } from "../_shared/meta-capi-transport.ts";
import { normalizeMetaEventSourceUrl } from "../_shared/meta-event-source-url.ts";
import { ensureChatwootLabels, ensureChatwootCustomAttributes } from "../_shared/chatwoot-provisioning.ts";
import {
    listChatwootInboxes,
    createTelegramInbox,
    createWebWidgetInbox,
    createWhatsappInbox,
    updateChatwootInboxChannel,
    deleteChatwootInbox,
    listChatwootAgentIds,
    assignInboxAgents,
    findChatwootAgentByEmail,
    createChatwootAgent,
    updateChatwootAgentRole,
    buildInboxWizardUrl,
    ensurePlatformUser,
    getPlatformSsoLoginUrl,
    ChatwootChannelsError,
} from "../_shared/chatwoot-channels.ts";
import {
    CHANNEL_CATALOG,
    describeUnknownChannel,
    findChannelEntry,
    isChannelQuotaReached,
    isSelfServiceChannel,
    matchesChannelComponent,
    resolveChannelSlug,
    type ChannelSlug,
    type PlanTier,
} from "../_shared/channel-catalog.ts";
import { resolveOrgPlanTier, resolveOrgPlanTierOrThrow } from "../_shared/plan-tier.ts";
import {
    loadChannelNoticeSettingsByInbox,
    loadDisabledBotInboxIds,
    loadWebsiteWhatsAppInvitesByInbox,
    seedNewChannelNoticeSettings,
} from "../_shared/channel-bot.ts";
import { EMPTY_WEBSITE_WHATSAPP_INVITE, validateWebsiteWhatsAppInvite } from "../_shared/website-whatsapp-invite.ts";
import { DEFAULT_CHANNEL_NOTICE_SETTINGS } from "../_shared/channel-service-notices.ts";
import { probeOpenAiKey } from "../_shared/openai-key-probe.ts";
import { isSelfHostedChatwootInstance, resolveChatwootProfileAccess, resolveOrganizationChatwootBaseUrl } from "../_shared/chatwoot-instance.ts";
import { createOrUpdateN8nGoogleCalendarCredential } from "../_shared/n8n.ts";
import { buildGoogleCalendarOAuthCallbackUrl, createGoogleOAuthState } from "../_shared/google-oauth-state.ts";
import { buildOAuthCallbackUrl, createOAuthState } from "../_shared/oauth-state.ts";
import {
    isSchedulingIntegrationSatisfied,
    PROVIDER_SECRET_KEYS,
    providersAfterDisconnect,
    requiresSchedulingIntegration,
    type IntegrationProvider,
} from "../_shared/scheduling-integration.ts";
import { hasEmailCredentials, renderSimpliaEmail, sendSimpliaEmail } from "../_shared/ses-email.ts";
import { paymentConfirmationTemplate, renderBillingTransactionalEmail } from "../_shared/billing-emails.ts";
import { sendAuditedBillingEmail } from "../_shared/audited-billing-email.ts";
import { normalizeAntiAbuseEmail } from "../_shared/anti-abuse-email.ts";
import { trialEmailFingerprint } from "../_shared/trial-identity.ts";
import { parsePurgeStorageTargets } from "../_shared/organization-purge.ts";
import { requireCapabilityForAction, resolveEffectiveCapabilities } from "../_shared/internal-auth.ts";
import type { InternalCapability } from "../_shared/internal-permissions.ts";
import { requireVerifiedStepUp } from "../_shared/step-up.ts";
import { compareTermsVersions, EDITABLE_TERMS_DOCUMENTS, editableTermsDocument, termsDraftError } from "../_shared/terms-editor.ts";
import { TERMS_ACCEPTANCE_CHECKBOX_TEXT } from "../_shared/terms-acceptance.ts";
import {
    applySyncedTermsDocument,
    callLegalSyncPeer,
    comparePeerDocument,
    environmentLabel,
    normalizeTermsContent,
    otherEnvironment,
    peerDocumentsByCode,
    termsContentHash,
    termsSyncDatabase,
} from "../_shared/legal-terms-sync.ts";
import { asUntypedRpcClient } from "../_shared/chatwoot-test-instances.ts";
import { createApprovalRequest, decideApprovalRequest, registerApprovalExecutor } from "../_shared/approvals.ts";
import { logAuditEvent, resolveRequestIp } from "../_shared/audit-log.ts";
import { auditedAction } from "../_shared/organization-action-log.ts";
import {
    computeMrrArrSnapshot,
    computeRevenueTrend,
    computeReceivablesAging,
    computeSubscriptionDistribution,
    computeTrialFunnel,
    computeUsageAndDiscountImpact,
    computeTaxDocumentStatus,
} from "../_shared/finance-metrics.ts";
import { resolveRecurringDiscount } from "../_shared/recurring-discount.ts";
import { supabaseKeyHeaders, supabaseServiceKey } from "../_shared/supabase-keys.ts";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-view-account, x-admin-view-organization",
};

// Fase D del RBAC interno (docs/admin/RBAC_INTERNO_SIMPLIALEADS.md): las 28
// acciones admin_* de este archivo cubren dos dominios — Clientes/pruebas
// (Suscripciones, Activaciones) y Finanzas (Planes, Descuentos, avisos). Cada
// dominio separa lectura (más permisiva, incluye view_analytics) de
// escritura (solo quien administra ese dominio). admin_save_chatwoot_credentials
// admite también manage_operations porque el documento asigna "Activaciones"
// a Operaciones Y técnico conjuntamente (§7).
const CLIENTS_READ: InternalCapability[] = ["manage_clients", "edit_clients_commercial", "view_analytics"];
const CLIENTS_WRITE: InternalCapability[] = ["manage_clients"];
const CLIENTS_WRITE_OR_TECHNICAL: InternalCapability[] = ["manage_clients", "manage_operations"];
const CONTACT_PURGE_ACCESS: InternalCapability[] = ["manage_clients", "manage_operations"];
const FINANCE_READ: InternalCapability[] = ["manage_finance", "manage_plans", "manage_discounts", "view_analytics"];
const FINANCE_WRITE: InternalCapability[] = ["manage_finance", "manage_plans", "manage_discounts"];
const ORG_INTEGRATIONS_ACTION_CAPABILITIES: Record<string, InternalCapability[]> = {
    admin_list_trials: CLIENTS_READ,
    admin_extend_onboarding: CLIENTS_WRITE,
    admin_reactivate_trial: CLIENTS_WRITE,
    admin_retry_trial_activation: CLIENTS_WRITE,
    admin_purge_trial: CLIENTS_WRITE,
    admin_list_pending_activations: CLIENTS_READ,
    admin_get_status: CLIENTS_READ,
    admin_save_chatwoot_credentials: CLIENTS_WRITE_OR_TECHNICAL,
    admin_update_chatwoot_oauth_apps_status: CLIENTS_WRITE_OR_TECHNICAL,
    admin_save_chatwoot_admin_login: CLIENTS_WRITE_OR_TECHNICAL,
    admin_save_app_openai_key: CLIENTS_WRITE_OR_TECHNICAL,
    admin_save_qa_openai_key: CLIENTS_WRITE_OR_TECHNICAL,
    admin_remove_qa_openai_key: CLIENTS_WRITE_OR_TECHNICAL,
    admin_save_whatsapp_group: CLIENTS_WRITE_OR_TECHNICAL,
    admin_remove_whatsapp_group: CLIENTS_WRITE_OR_TECHNICAL,
    admin_list_subscriptions: CLIENTS_READ,
    admin_delete_organization: CLIENTS_WRITE,
    admin_search_contact_purge_candidates: CONTACT_PURGE_ACCESS,
    admin_preview_contact_purge: CONTACT_PURGE_ACCESS,
    admin_execute_contact_purge: CONTACT_PURGE_ACCESS,
    admin_update_subscription: CLIENTS_WRITE,
    admin_list_billing_periods: FINANCE_READ,
    admin_update_billing_period_payment: FINANCE_WRITE,
    admin_list_plans: FINANCE_READ,
    admin_update_plan: FINANCE_WRITE,
    admin_create_plan: FINANCE_WRITE,
    admin_list_discounts: FINANCE_READ,
    admin_create_discount: FINANCE_WRITE,
    admin_update_discount: FINANCE_WRITE,
    admin_get_organization_discount: FINANCE_READ,
    admin_set_organization_discount: FINANCE_WRITE,
    admin_get_notification_emails: FINANCE_READ,
    admin_update_notification_emails: FINANCE_WRITE,
    // Finanzas → Tarifas de WhatsApp: costo de referencia que ven los negocios
    // en Campañas. Step-up + motivo + audit_events; sin maker/checker (no
    // cambia ningún cobro de Simplia). La lectura va por PostgREST.
    admin_update_whatsapp_prices: ["manage_finance"],
    admin_list_terms_documents: ["manage_legal_documents"],
    admin_get_terms_document: ["manage_legal_documents"],
    admin_publish_terms_document: ["manage_legal_documents"],
    admin_sync_terms_document: ["manage_legal_documents"],
    // Finanzas → Métricas (/admin): 7 lecturas agregadas nuevas — ninguna
    // pasa por maker/checker, "Marcar pago" sigue siendo
    // admin_update_billing_period_payment de arriba, reutilizado tal cual.
    admin_finance_get_mrr_snapshot: FINANCE_READ,
    admin_finance_get_revenue_trend: FINANCE_READ,
    admin_finance_get_receivables_aging: FINANCE_READ,
    admin_finance_get_subscription_distribution: FINANCE_READ,
    admin_finance_get_trial_funnel: FINANCE_READ,
    admin_finance_get_usage_and_discounts: FINANCE_READ,
    admin_finance_get_tax_documents_status: FINANCE_READ,
    // Decide (aprueba/rechaza) las solicitudes creadas por las 5 acciones de
    // arriba que pasan por maker/checker (ver el bloque de ejecutores más
    // abajo) — misma capacidad que internal-admin-api exige para decidir.
    admin_decide_approval_request: ["approve_critical_action"],
};

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, any>;

const ADMIN_ROLES = ["company_owner", "company_admin"];
const SUBSCRIPTION_STATUSES = ["active", "past_due", "suspended", "canceled"];

const cleanText = (value: unknown) => String(value ?? "").trim();
const MICROSOFT_PROVIDER = "microsoft_graph";

const normalizeIntegrationProvider = (value: unknown): IntegrationProvider =>
    value === "microsoft" ? "microsoft" : "google";

const buildMicrosoftOAuthCallbackUrl = (supabaseUrl: string): string =>
    buildOAuthCallbackUrl(supabaseUrl, "microsoft-oauth-callback");

// billing_settings.admin_notification_email guarda el/los correo(s) internos
// de Simplia que reciben avisos (ej. "negocio listo para configuración
// final"). Forma legacy: { email: string } (única fuente hasta 2026-07-27,
// editable solo por SQL directo). Forma nueva: { email, emails: string[] } —
// `email` se mantiene = emails[0] por compatibilidad con los otros 2 lugares
// que todavía leen el campo singular (payments-onboarding-api, sin tocar).
const parseNotificationEmails = (value: unknown): string[] => {
    const record = (value ?? {}) as UnknownRecord;
    if (Array.isArray(record.emails)) {
        return (record.emails as unknown[]).map((item) => cleanText(item)).filter(Boolean);
    }
    const single = cleanText(record.email);
    return single ? [single] : [];
};

// admin_update_whatsapp_prices: [{countryCodes: ["EC"]} | {market: "Rest of Latin America"},
// prices: {marketing?, utility?, authentication?, service?}]. Devuelve el error o null.
// La RPC vuelve a validar (país o mercado existentes, rango del precio).
const WHATSAPP_PRICE_CATEGORIES = ["marketing", "utility", "authentication", "service"] as const;
const validateWhatsappPriceChanges = (changes: unknown): string | null => {
    if (!Array.isArray(changes) || changes.length === 0) return "No hay tarifas para guardar.";
    if (changes.length > 300) return "Demasiados cambios en una sola operación (máximo 300).";
    for (const change of changes) {
        if (!change || typeof change !== "object") return "Cada cambio debe ser un objeto.";
        const record = change as UnknownRecord;
        const hasMarket = typeof record.market === "string" && record.market.trim().length > 0;
        const countries = Array.isArray(record.countryCodes) ? record.countryCodes as unknown[] : null;
        if (!hasMarket && (!countries || countries.length === 0 || countries.some((code) => typeof code !== "string" || !/^[A-Z]{2}$/.test(code)))) {
            return "Cada cambio necesita un mercado o una lista de países (código ISO de 2 letras).";
        }
        const prices = record.prices;
        if (!prices || typeof prices !== "object") return "Cada cambio necesita sus tarifas.";
        const entries = Object.entries(prices as UnknownRecord);
        if (entries.length === 0) return "Cada cambio necesita al menos una tarifa.";
        for (const [category, value] of entries) {
            if (!(WHATSAPP_PRICE_CATEGORIES as readonly string[]).includes(category)) return `Categoría desconocida: ${category}.`;
            if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value >= 10) {
                return `La tarifa de ${category} debe ser un número en USD entre 0 y 10.`;
            }
        }
    }
    return null;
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

const jsonResponse = (payload: Record<string, unknown>, init?: ResponseInit) =>
    new Response(JSON.stringify(payload), {
        ...init,
        headers: { ...corsHeaders, "Content-Type": "application/json", ...(init?.headers || {}) },
    });

interface AuthProfile {
    userId: string;
    email: string;
    organizationId: string | null;
    role: string | null;
    isPlatformAdmin: boolean;
}

// "Ver dashboard" (/admin → Suscripciones): platform_admin no tiene
// organización propia, así que cuando manda x-admin-view-organization (solo
// esa vista lo hace) se le resuelve la organización objetivo para las
// acciones normales (get_status, save_reports_openai_key, etc.). Las
// acciones admin_* siguen tomando targetOrganizationId del body — no leen
// esto en absoluto, así que quedan sin cambios.
const getAuthProfile = async (
    supabase: SupabaseClient,
    authHeader: string | null,
    adminViewOrganizationId: string | null,
): Promise<AuthProfile | null> => {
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

    const profileRole = cleanText((profile as UnknownRecord | null)?.role) || null;
    const isPlatformAdmin = profileRole === "platform_admin";
    const organizationId = (isPlatformAdmin && adminViewOrganizationId)
        ? adminViewOrganizationId
        : cleanText((profile as UnknownRecord | null)?.current_organization_id) || null;

    let membershipRole: string | null = null;
    if (organizationId && !(isPlatformAdmin && adminViewOrganizationId)) {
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
        email: cleanText(userData.user.email),
        organizationId,
        role: membershipRole || profileRole,
        isPlatformAdmin,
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

// Un contacto de la copia puede tener id negativo: lo creó la app (venta manual) y nunca existió en
// Chatwoot. El borrado integral lo acepta (docs/operacion/BORRADO_INTEGRAL_DE_CONTACTOS.md §4).
const normalizeContactId = (value: unknown) => {
    const numeric = Number(value);
    return Number.isSafeInteger(numeric) && numeric !== 0 ? numeric : null;
};

const validateChatwootCredentials = async (baseUrl: string, accountId: number, apiToken: string) => {
    const response = await fetch(`${baseUrl}/api/v1/profile`, {
        headers: { api_access_token: apiToken },
        // Don't let a slow/unreachable instance hang the whole activation.
        signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
        throw new Error(`Chatwoot rechazó el token (HTTP ${response.status}). Verifica el API token.`);
    }
    const profile = await response.json().catch(() => ({} as UnknownRecord));
    const access = resolveChatwootProfileAccess(profile, accountId);
    // Chatwoot versions represent profile roles and permissions differently.
    // The account webhook endpoint is the effective capability check.
    const webhookAccess = await fetch(`${baseUrl}/api/v1/accounts/${accountId}/webhooks`, {
        headers: { api_access_token: apiToken, Accept: "application/json" },
        signal: AbortSignal.timeout(15000),
    });
    if (!webhookAccess.ok) {
        if (!access.belongsToAccount) {
            throw new Error(
                `El token no pertenece a la cuenta ${accountId}. Copia el API access token desde Perfil → Access Token del administrador de esa cuenta.`,
            );
        }
        throw new Error(
            `Chatwoot no permitió administrar los webhooks de la cuenta ${accountId} (HTTP ${webhookAccess.status}). ` +
                `El usuario del token debe ser administrador de esa cuenta; compruébalo en Chatwoot → Configuración de la cuenta → Agentes y copia su token desde Perfil → Access Token.`,
        );
    }
    return profile;
};

const buildWebhookUrl = (supabaseUrl: string, routeToken?: string | null) => {
    const base = `${supabaseUrl.replace(/\/$/, "")}/functions/v1/chatwoot-label-webhook`;
    return routeToken ? `${base}?integration=${encodeURIComponent(routeToken)}` : base;
};

const WEBHOOK_SUBSCRIPTIONS = [
    "conversation_created",
    "conversation_status_changed",
    "conversation_updated",
    "message_created",
    "message_updated",
    "contact_created",
    "contact_updated",
];

const getPendingMetaConfig = async (supabase: SupabaseClient, organizationId: string) => {
    const { data } = await supabase
        .from("organization_pending_meta_configs")
        .select("ad_account_id, access_token, dataset_id, event_source_url, system_name, whatsapp_business_account_id")
        .eq("organization_id", organizationId)
        .maybeSingle();
    return (data as UnknownRecord | null) ?? null;
};

// Resuelve el proyecto BRE más reciente del negocio y su objetivo operativo.
// Tanto "appointments" como "meetings" requieren un proveedor de correo; las
// reuniones además requieren el proveedor activo de calendario.
const getLatestBreProjectAndObjective = async (supabase: SupabaseClient, organizationId: string) => {
    const bre = supabase.schema("bre");
    const { data: project } = await bre
        .from("projects")
        .select("id, name")
        .eq("organization_id", organizationId)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
    const projectId = cleanText((project as UnknownRecord | null)?.id);
    if (!projectId) return null;

    const { data: objectiveRow } = await bre
        .from("operational_objectives")
        .select("objective, calendar_email")
        .eq("project_id", projectId)
        .maybeSingle();

    return {
        projectId,
        projectName: cleanText((project as UnknownRecord).name),
        objective: cleanText((objectiveRow as UnknownRecord | null)?.objective) || null,
        calendarEmail: cleanText((objectiveRow as UnknownRecord | null)?.calendar_email) || null,
    };
};

const getStatusForOrg = async (supabase: SupabaseClient, supabaseUrl: string, organizationId: string, appOrigin = "") => {
    const [
        chatwootTokenSet,
        webhookSecretSet,
        openaiBotKeySet,
        openaiAppKeySet,
        openaiQaKeySet,
        gcalClientIdSet,
        gcalClientSecretSet,
        microsoftClientIdSet,
        microsoftClientSecretSet,
        microsoftTenantIdSet,
        pendingMeta,
        breInfo,
        gcalIntegrationRow,
        microsoftIntegrationRow,
        providersRow,
        whatsappGroupRow,
        onboardingChannelsRow,
        pendingTelegramTokenSet,
        openaiBotKeyStateRow,
        notificationSettingsRow,
    ] = await Promise.all([
        supabase.rpc("has_organization_secret", { p_organization_id: organizationId, p_secret_key: "chatwoot_api_token" }),
        supabase.rpc("has_organization_secret", { p_organization_id: organizationId, p_secret_key: "chatwoot_webhook_secret" }),
        // TRES claves de OpenAI con dueños de costo distintos (SL-PMO-010):
        // _bot la crea y paga el negocio (alimenta n8n) y la carga él mismo en
        // su configuración inicial; _app la crea Simplia en un Project propio
        // por cliente y la carga en /admin al activar Chatwoot; _qa la carga
        // Simplia en /admin y solo paga las conversaciones marcadas como
        // prueba (`simplia_prueba = silenciosa`), para que una corrida de QA
        // sobre un negocio real nunca le cobre al cliente. Sin ella, esas
        // conversaciones siguen cayendo en _bot, como antes.
        supabase.rpc("has_organization_secret", { p_organization_id: organizationId, p_secret_key: "openai_api_key_bot" }),
        supabase.rpc("has_organization_secret", { p_organization_id: organizationId, p_secret_key: "openai_api_key_app" }),
        supabase.rpc("has_organization_secret", { p_organization_id: organizationId, p_secret_key: "openai_api_key_qa" }),
        supabase.rpc("has_organization_secret", { p_organization_id: organizationId, p_secret_key: "google_calendar_client_id" }),
        supabase.rpc("has_organization_secret", { p_organization_id: organizationId, p_secret_key: "google_calendar_client_secret" }),
        supabase.rpc("has_organization_secret", { p_organization_id: organizationId, p_secret_key: "microsoft_client_id" }),
        supabase.rpc("has_organization_secret", { p_organization_id: organizationId, p_secret_key: "microsoft_client_secret" }),
        supabase.rpc("has_organization_secret", { p_organization_id: organizationId, p_secret_key: "microsoft_tenant_id" }),
        getPendingMetaConfig(supabase, organizationId),
        getLatestBreProjectAndObjective(supabase, organizationId),
        supabase
            .from("integration_project_ids")
            .select("metadata")
            .eq("organization_id", organizationId)
            .eq("integration", "google_calendar_oauth")
            .order("updated_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
        supabase
            .from("integration_project_ids")
            .select("external_project_id, metadata")
            .eq("organization_id", organizationId)
            .eq("integration", "microsoft_graph_oauth")
            .order("updated_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
        (supabase as any)
            .from("organization_integration_providers")
            .select("email_provider, calendar_provider")
            .eq("organization_id", organizationId)
            .maybeSingle(),
        supabase
            .from("support_channels")
            .select("id, label, destination, status")
            .eq("organization_id", organizationId)
            .eq("channel_type", "whatsapp_group")
            .eq("status", "active")
            .maybeSingle(),
        (supabase as any)
            .from("organization_onboarding_channels")
            .select("telegram_requested,telegram_name,telegram_inbox_id,website_requested,website_name,website_url,website_inbox_id")
            .eq("organization_id", organizationId)
            .maybeSingle(),
        supabase.rpc("has_organization_secret", { p_organization_id: organizationId, p_secret_key: "onboarding_telegram_bot_token" }),
        (supabase as any)
            .from("organization_openai_bot_key_state")
            .select("key_source")
            .eq("organization_id", organizationId)
            .maybeSingle(),
        supabase
            .from("organization_notification_settings")
            .select("doubts_email,error_email,cancellation_email")
            .eq("organization_id", organizationId)
            .maybeSingle(),
    ]);

    const [{ data: mapping }, { data: dashboardActive }] = await Promise.all([
        supabase
            .from("organization_chatwoot_accounts")
            .select("chatwoot_account_id, chatwoot_base_url, chatwoot_admin_email, webhook_route_token, meta_oauth_app_ready, tiktok_oauth_app_ready")
            .eq("organization_id", organizationId)
            .maybeSingle(),
        supabase.rpc("organization_has_operational_access", {
            p_organization_id: organizationId,
        }),
    ]);

    const chatwootAdminEmail = cleanText((mapping as UnknownRecord | null)?.chatwoot_admin_email) || null;
    const isSelfHostedOrg = isSelfHostedChatwootInstance((mapping as UnknownRecord | null)?.chatwoot_base_url);
    const { data: chatwootAdminLoginSecretSet } = await supabase.rpc("has_organization_secret", {
        p_organization_id: organizationId,
        p_secret_key: isSelfHostedOrg ? "chatwoot_platform_api_key" : "chatwoot_admin_password",
    });

    const googleCalendarCredentialSaved = Boolean(gcalClientIdSet.data && gcalClientSecretSet.data);
    const googleCalendarConnected = cleanText((gcalIntegrationRow.data as UnknownRecord | null)?.metadata?.status) === "connected";
    const microsoftCredentialSaved = Boolean(microsoftClientIdSet.data && microsoftClientSecretSet.data && microsoftTenantIdSet.data);
    const microsoftMetadata = ((microsoftIntegrationRow.data as UnknownRecord | null)?.metadata ?? {}) as UnknownRecord;
    const microsoftConnected = cleanText(microsoftMetadata.status) === "connected";
    const providerRow = (providersRow.data as UnknownRecord | null) ?? {};
    const emailProvider = normalizeIntegrationProvider(providerRow.email_provider);
    const calendarProvider = normalizeIntegrationProvider(providerRow.calendar_provider);
    // Último fallo al crear el evento del calendario (qualification-runtime-api::record_calendar_failure,
    // 2026-10-28): la app lo muestra hasta que el negocio reconecte o desconecte ese proveedor.
    const calendarFailureOf = (provider: IntegrationProvider, metadata: unknown) => {
        const failure = (metadata as UnknownRecord | null)?.calendar_failure as UnknownRecord | null | undefined;
        const at = cleanText(failure?.at);
        return at ? { provider, at, message: cleanText(failure?.message) } : null;
    };
    const calendarFailure = [
        calendarFailureOf("google", (gcalIntegrationRow.data as UnknownRecord | null)?.metadata),
        calendarFailureOf("microsoft", microsoftMetadata),
    ].filter((item): item is { provider: IntegrationProvider; at: string; message: string } => item !== null)
        .sort((a, b) => b.at.localeCompare(a.at))[0] ?? null;
    let googleCalendarClientId: string | null = null;
    let googleCalendarOAuthStateToken: string | null = null;
    if (googleCalendarCredentialSaved && !googleCalendarConnected) {
        const { data: clientIdValue } = await supabase.rpc("get_organization_secret", { p_organization_id: organizationId, p_secret_key: "google_calendar_client_id" });
        googleCalendarClientId = cleanText(clientIdValue) || null;
        googleCalendarOAuthStateToken = await createGoogleOAuthState(organizationId, appOrigin, Deno.env.get("GOOGLE_OAUTH_STATE_SECRET") ?? "");
    }
    let microsoftClientId: string | null = null;
    let microsoftTenantId: string | null = null;
    let microsoftOAuthStateToken: string | null = null;
    if (microsoftCredentialSaved && !microsoftConnected) {
        const [clientIdValue, tenantIdValue] = await Promise.all([
            supabase.rpc("get_organization_secret", { p_organization_id: organizationId, p_secret_key: "microsoft_client_id" }),
            supabase.rpc("get_organization_secret", { p_organization_id: organizationId, p_secret_key: "microsoft_tenant_id" }),
        ]);
        microsoftClientId = cleanText(clientIdValue.data) || null;
        microsoftTenantId = cleanText(tenantIdValue.data) || null;
        const stateSecret = Deno.env.get("OAUTH_STATE_SECRET") ?? Deno.env.get("GOOGLE_OAUTH_STATE_SECRET") ?? "";
        microsoftOAuthStateToken = await createOAuthState(organizationId, appOrigin, stateSecret, MICROSOFT_PROVIDER);
    }

    // organization_has_operational_access() por sí sola NO basta aquí: es un
    // check de facturación (suscripción activa/past_due, o prueba iniciada) y
    // vuelve true para cualquier negocio con suscripción activa aunque Simplia
    // nunca haya conectado Chatwoot (p. ej. negocios de prueba con
    // suscripción seteada directa, o un pago inicial aprobado antes de que
    // termine el onboarding) — mostraba "tu dashboard está activo" sin que
    // exista siquiera la fila en organization_chatwoot_accounts. Exigir el
    // mapping real de Chatwoot corrige eso sin tocar la protección original
    // (esperar a que la sincronización inicial confirme la prueba antes de
    // reportar el dashboard como activo).
    const chatwootAccountMapped = Boolean((mapping as UnknownRecord | null)?.chatwoot_account_id);

    // Solo los últimos 4 caracteres, nunca el token completo — mismo patrón
    // que tokenLastFour en meta-capi/index.ts ("Termina en ZDZD"), para que
    // /admin pueda mostrar CON QUÉ token está conectado un negocio sin
    // exponer el secreto.
    let chatwootApiTokenLastFour: string | null = null;
    if (chatwootTokenSet.data) {
        const { data: chatwootTokenValue } = await supabase.rpc("get_organization_secret", {
            p_organization_id: organizationId,
            p_secret_key: "chatwoot_api_token",
        });
        const cleanedToken = cleanText(chatwootTokenValue);
        chatwootApiTokenLastFour = cleanedToken ? cleanedToken.slice(-4) : null;
    }

    return {
        chatwootConfigured: Boolean(chatwootTokenSet.data),
        chatwootAccountId: (mapping as UnknownRecord | null)?.chatwoot_account_id ?? null,
        chatwootBaseUrl: cleanText((mapping as UnknownRecord | null)?.chatwoot_base_url) || null,
        chatwootApiTokenLastFour,
        // Distinto de `Boolean(chatwootBaseUrl)`: una conexión Cloud puede
        // guardar "https://app.chatwoot.com" explícitamente (ver el gotcha
        // documentado en isSelfHostedChatwootInstance), así que el frontend
        // NUNCA debe derivar self-hosted-ness de chatwootBaseUrl por su
        // cuenta — debe usar este campo, ya calculado correctamente aquí.
        isSelfHosted: isSelfHostedOrg,
        // Cloud puede guardar app.chatwoot.com explícitamente. Los flags
        // solo importan para una instancia propia.
        metaOauthAppReady: !isSelfHostedOrg || (mapping as UnknownRecord | null)?.meta_oauth_app_ready === true,
        tiktokOauthAppReady: !isSelfHostedOrg || (mapping as UnknownRecord | null)?.tiktok_oauth_app_ready === true,
        // Correo de la cuenta administradora que Simplia ya usa en este
        // Chatwoot, y si ya se guardó el password (Cloud) o la clave de
        // Platform API (self-hosted) que ese correo necesita.
        chatwootAdminEmail,
        chatwootAdminLoginConfigured: Boolean(chatwootAdminEmail) && Boolean(chatwootAdminLoginSecretSet),
        dashboardActive: Boolean(dashboardActive) && chatwootAccountMapped,
        webhookConfigured: Boolean(webhookSecretSet.data),
        webhookUrl: webhookSecretSet.data
            ? buildWebhookUrl(supabaseUrl, cleanText((mapping as UnknownRecord | null)?.webhook_route_token))
            : null,
        // En trial puede ser una clave temporal de Simplia; al convertir a
        // pago, el cliente debe reemplazarla por una propia.
        openaiBotConfigured: Boolean(openaiBotKeySet.data),
        openaiBotKeySource: cleanText((openaiBotKeyStateRow.data as UnknownRecord | null)?.key_source) || null,
        // Clave de la app: la carga Simplia en /admin junto con Chatwoot.
        openaiAppConfigured: Boolean(openaiAppKeySet.data),
        // Clave de QA: opcional. Puesta, el asistente la usa en las
        // conversaciones de prueba silenciosa y el negocio no paga esos turnos.
        openaiQaConfigured: Boolean(openaiQaKeySet.data),
        whatsappGroup: whatsappGroupRow.data
            ? {
                id: cleanText((whatsappGroupRow.data as UnknownRecord).id),
                label: cleanText((whatsappGroupRow.data as UnknownRecord).label),
                destination: cleanText((whatsappGroupRow.data as UnknownRecord).destination),
                status: cleanText((whatsappGroupRow.data as UnknownRecord).status) as "active" | "migrated" | "archived",
            }
            : null,
        // Meta del cliente: se guarda en staging por organización y se copia a
        // cw.* cuando Simplia activa la cuenta de Chatwoot.
        metaAdsConfigured: Boolean(pendingMeta?.ad_account_id && pendingMeta?.access_token),
        metaCapiConfigured: Boolean(pendingMeta?.dataset_id && pendingMeta?.access_token),
        pendingTelegramConfigured: Boolean(
            (onboardingChannelsRow.data as UnknownRecord | null)?.telegram_requested
            && pendingTelegramTokenSet.data,
        ),
        pendingWebsiteConfigured: Boolean((onboardingChannelsRow.data as UnknownRecord | null)?.website_requested),
        notificationsConfigured: Boolean(
            cleanText((notificationSettingsRow.data as UnknownRecord | null)?.doubts_email)
            && cleanText((notificationSettingsRow.data as UnknownRecord | null)?.error_email)
            && cleanText((notificationSettingsRow.data as UnknownRecord | null)?.cancellation_email)
        ),
        // Calendar + Gmail se configuran para ambos objetivos operativos.
        operationalObjective: breInfo?.objective ?? null,
        // googleCalendarConfigured ahora significa "conectado de verdad con
        // Google" (ver google-calendar-oauth-callback), no solo "Client
        // ID/Secret guardados" — eso es googleCalendarCredentialSaved.
        googleCalendarCredentialSaved,
        googleCalendarConfigured: googleCalendarConnected,
        googleCalendarClientId,
        googleCalendarOAuthStateToken,
        googleCalendarOAuthRedirectUrl: buildGoogleCalendarOAuthCallbackUrl(supabaseUrl),
        microsoftCredentialSaved,
        microsoftConfigured: microsoftConnected,
        microsoftClientId,
        microsoftTenantId,
        microsoftConnectedMailbox: cleanText(microsoftMetadata.connectedMailbox) || null,
        microsoftConnectedDisplayName: cleanText(microsoftMetadata.connectedDisplayName) || null,
        microsoftOAuthStateToken,
        microsoftOAuthRedirectUrl: buildMicrosoftOAuthCallbackUrl(supabaseUrl),
        emailProvider,
        calendarProvider,
        calendarFailure,
    };
};

// El negocio trae su propio cliente OAuth2 de Google Cloud para Calendar +
// Gmail. Auto-provisiona (crea o actualiza) la credencial en n8n
// vía su API pública y guarda clientId/clientSecret en el vault — n8n nunca
// devuelve esos valores en texto plano una vez guardados, así que esta es la
// única copia recuperable si hay que volver a hacer PATCH más adelante.
const saveGoogleCalendarCredentialForOrg = async (
    supabase: SupabaseClient,
    organizationId: string,
    breInfo: { projectId: string; projectName: string; calendarEmail: string | null },
    clientId: string,
    clientSecret: string,
) => {
    const n8nApiKey = Deno.env.get("N8N_API_KEY") ?? "";
    if (!n8nApiKey) throw new Error("Falta configurar N8N_API_KEY en el backend.");

    const { data: existingRow } = await supabase
        .from("integration_project_ids")
        .select("id, external_project_id")
        .eq("organization_id", organizationId)
        .eq("integration", "google_calendar_oauth")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
    const existingCredentialId = cleanText((existingRow as UnknownRecord | null)?.external_project_id) || null;

    const credentialName = n8nObjectName(`${breInfo.calendarEmail || "sin-correo"} - ${breInfo.projectName}`);
    const { credentialId } = await createOrUpdateN8nGoogleCalendarCredential(
        resolveN8nBaseUrl(), n8nApiKey, credentialName, clientId, clientSecret, existingCredentialId,
    );

    const metadata = { status: "credential_saved_pending_connection", credentialName };
    if ((existingRow as UnknownRecord | null)?.id) {
        const { error: updateError } = await supabase
            .from("integration_project_ids")
            .update({ external_project_id: credentialId, bre_project_id: breInfo.projectId, metadata })
            .eq("id", (existingRow as UnknownRecord).id);
        if (updateError) throw new Error(updateError.message);
    } else {
        const { error: insertError } = await supabase
            .from("integration_project_ids")
            .insert({
                organization_id: organizationId,
                bre_project_id: breInfo.projectId,
                integration: "google_calendar_oauth",
                external_project_id: credentialId,
                metadata,
            });
        if (insertError) throw new Error(insertError.message);
    }

    const { error: clientIdError } = await supabase.rpc("set_organization_secret", {
        p_organization_id: organizationId,
        p_secret_key: "google_calendar_client_id",
        p_secret_value: clientId,
    });
    if (clientIdError) throw new Error(clientIdError.message);

    const { error: clientSecretError } = await supabase.rpc("set_organization_secret", {
        p_organization_id: organizationId,
        p_secret_key: "google_calendar_client_secret",
        p_secret_value: clientSecret,
    });
    if (clientSecretError) throw new Error(clientSecretError.message);
};

const isValidMicrosoftTenantId = (value: string): boolean => {
    const tenant = value.trim().toLowerCase();
    if (!tenant || tenant === "common" || tenant === "consumers" || tenant === "organizations") return false;
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenant)) return true;
    return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(tenant);
};

const saveMicrosoftCredentialForOrg = async (
    supabase: SupabaseClient,
    organizationId: string,
    breInfo: { projectId: string; projectName: string },
    tenantId: string,
    clientId: string,
    clientSecret: string,
) => {
    const { data: existingRow } = await supabase
        .from("integration_project_ids")
        .select("id, metadata")
        .eq("organization_id", organizationId)
        .eq("integration", "microsoft_graph_oauth")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();

    const metadata = {
        ...(((existingRow as UnknownRecord | null)?.metadata ?? {}) as UnknownRecord),
        status: "credential_saved_pending_connection",
        tenantId,
        projectName: breInfo.projectName,
    };

    if ((existingRow as UnknownRecord | null)?.id) {
        const { error: updateError } = await supabase
            .from("integration_project_ids")
            .update({ external_project_id: clientId, bre_project_id: breInfo.projectId, metadata: toJson(metadata) })
            .eq("id", (existingRow as UnknownRecord).id);
        if (updateError) throw new Error(updateError.message);
    } else {
        const { error: insertError } = await supabase
            .from("integration_project_ids")
            .insert({
                organization_id: organizationId,
                bre_project_id: breInfo.projectId,
                integration: "microsoft_graph_oauth",
                external_project_id: clientId,
                metadata: toJson(metadata),
            });
        if (insertError) throw new Error(insertError.message);
    }

    const writes = await Promise.all([
        supabase.rpc("set_organization_secret", {
            p_organization_id: organizationId,
            p_secret_key: "microsoft_tenant_id",
            p_secret_value: tenantId,
        }),
        supabase.rpc("set_organization_secret", {
            p_organization_id: organizationId,
            p_secret_key: "microsoft_client_id",
            p_secret_value: clientId,
        }),
        supabase.rpc("set_organization_secret", {
            p_organization_id: organizationId,
            p_secret_key: "microsoft_client_secret",
            p_secret_value: clientSecret,
        }),
    ]);
    for (const result of writes) {
        if (result.error) throw new Error(result.error.message);
    }
};

// chatwoot-label-webhook verifies the "SimpliaLeads Sync" webhook Chatwoot
// signs via the x-chatwoot-signature HMAC header, using the secret captured
// below. Requires the token to belong to an account administrator; Chatwoot
// has no per-business webhook config beyond token + account id, so this
// needs no extra input from whoever configures it.
const saveChatwootCredentialsForOrg = async (
    supabase: SupabaseClient,
    supabaseUrl: string,
    organizationId: string,
    chatwootBaseUrl: string,
    apiToken: string,
    accountId: number,
) => {
    await validateChatwootCredentials(chatwootBaseUrl, accountId, apiToken);

    // Keep the previous connection before overwriting it. Its webhooks carry
    // the same route token and would keep triggering unresolved-business errors.
    const { data: previousMapping, error: previousMappingError } = await supabase
        .from("organization_chatwoot_accounts")
        .select("chatwoot_account_id,chatwoot_base_url,webhook_route_token")
        .eq("organization_id", organizationId)
        .maybeSingle();
    if (previousMappingError) throw new Error(previousMappingError.message);
    const oldAccountId = normalizeAccountId((previousMapping as UnknownRecord | null)?.chatwoot_account_id);
    const oldBaseUrl = resolveOrganizationChatwootBaseUrl((previousMapping as UnknownRecord | null)?.chatwoot_base_url);
    const connectionChanged = Boolean(oldAccountId && (oldAccountId !== accountId || oldBaseUrl !== chatwootBaseUrl));
    let oldApiToken = "";
    if (connectionChanged) {
        const { data: storedToken, error: storedTokenError } = await supabase.rpc("get_organization_secret", {
            p_organization_id: organizationId,
            p_secret_key: "chatwoot_api_token",
        });
        if (storedTokenError) throw new Error(storedTokenError.message);
        oldApiToken = cleanText(storedToken);
    }

    const { data: mapping, error: mappingError } = await supabase
        .from("organization_chatwoot_accounts")
        // Persist the instance base URL so the n8n bot (Resolve Business) and the
        // edge functions talk to the business's OWN Chatwoot (self-hosted) instead
        // of the shared default. For Cloud this is just app.chatwoot.com.
        //
        // connectionChanged ⇒ a DIFFERENT physical Chatwoot (self-hosted ↔
        // Cloud, a different instance, or a different account) — the admin
        // email saved for the OLD connection names an account that may not
        // even exist on the new one, so it's cleared here to force a fresh
        // entry instead of silently carrying over something that looks
        // configured but points nowhere. The two credentials it needs
        // (chatwoot_admin_password/chatwoot_platform_api_key) are vault
        // secrets, cleared separately right below.
        .upsert(
            {
                organization_id: organizationId,
                chatwoot_account_id: accountId,
                chatwoot_base_url: chatwootBaseUrl,
                ...(connectionChanged ? { chatwoot_admin_email: null } : {}),
            },
            { onConflict: "organization_id" },
        )
        .select("webhook_route_token")
        .single();
    if (mappingError) {
        // organization_chatwoot_accounts_instance_account_key (migración
        // 20260820130000) exige (base_url, account_id) único entre negocios —
        // correcto (evita que dos organizaciones activas reclamen ambiguamente
        // la misma instancia física a la vez), pero el onConflict de arriba solo
        // cubre organization_id, así que esta pareja puede seguir ocupada por la
        // fila de OTRO negocio (p. ej. uno ya desconectado cuya fila nunca se
        // limpió). Sin este catch, quien activa recibe un 23505 crudo de
        // Postgres en vez de saber qué negocio se lo está bloqueando.
        if (mappingError.code === "23505" && mappingError.message.includes("organization_chatwoot_accounts_instance_account_key")) {
            const { data: conflictingRow } = await supabase
                .from("organization_chatwoot_accounts")
                .select("organizations(name)")
                .eq("chatwoot_account_id", accountId)
                .neq("organization_id", organizationId)
                .maybeSingle();
            const conflictingName = cleanText(((conflictingRow as UnknownRecord | null)?.organizations as UnknownRecord | null)?.name) || "otro negocio";
            throw new Error(
                `Esta cuenta de Chatwoot (cuenta ${accountId} en ${chatwootBaseUrl}) ya está conectada a "${conflictingName}". ` +
                    `Si ese negocio ya no usa esta instancia, desconéctalo primero antes de reintentar aquí.`,
            );
        }
        throw new Error(mappingError.message);
    }

    // Same reasoning as clearing chatwoot_admin_email above: a self-hosted
    // Platform API key is tied to ONE specific instance, and a Cloud
    // password is tied to ONE specific Cloud account — neither means
    // anything once the connection points somewhere else. Best-effort:
    // never let a cleanup failure here block the reconnect itself, which
    // already succeeded by this point.
    if (connectionChanged) {
        await Promise.all([
            supabase.rpc("delete_organization_secret", { p_organization_id: organizationId, p_secret_key: "chatwoot_admin_password" }),
            supabase.rpc("delete_organization_secret", { p_organization_id: organizationId, p_secret_key: "chatwoot_platform_api_key" }),
        ]).catch((clearError) => {
            console.warn("[chatwoot-reconnect] no se pudo limpiar la credencial de admin de la conexión anterior", {
                organizationId,
                error: errorMessage(clearError),
            });
        });
    }

    const { error: tokenError } = await supabase.rpc("set_organization_secret", {
        p_organization_id: organizationId,
        p_secret_key: "chatwoot_api_token",
        p_secret_value: apiToken,
    });
    if (tokenError) throw new Error(tokenError.message);

    // Auto-create the webhook in the business's Chatwoot account (or reuse
    // it if it already exists) and capture Chatwoot's own signing secret —
    // no manual copy/paste into Chatwoot required.
    const webhookRouteToken = cleanText((mapping as UnknownRecord | null)?.webhook_route_token);
    if (!webhookRouteToken) throw new Error("No se pudo crear la ruta tenant-safe del webhook de Chatwoot.");
    const webhookUrl = buildWebhookUrl(supabaseUrl, webhookRouteToken);
    let webhookConfigured = false;
    const warnings: string[] = [];

    // Compartir account_id con otro negocio está PERMITIDO (dos Chatwoot
    // self-hosted numeran desde 1), pero es exactamente el escenario que causó
    // el incidente 2026-09-24: se avisa para que quien activa lo sepa y cualquier
    // camino que todavía resuelva por account_id salte a la vista.
    const { data: sharedAccountRows } = await supabase
        .from("organization_chatwoot_accounts")
        .select("organization_id, chatwoot_base_url")
        .eq("chatwoot_account_id", accountId)
        .neq("organization_id", organizationId);
    if ((sharedAccountRows ?? []).length > 0) {
        const others = (sharedAccountRows ?? []).map((row) => cleanText(row.chatwoot_base_url) || "Chatwoot Cloud").join(", ");
        const notice = `La cuenta de Chatwoot ${accountId} también la usa otro negocio (${others}). Es válido entre instancias distintas; el bot y la sincronización se enrutan por el token de cada negocio.`;
        warnings.push(notice);
        console.warn("[chatwoot-activation] account_id compartido entre negocios", {
            organizationId,
            accountId,
            otherOrganizations: (sharedAccountRows ?? []).map((row) => row.organization_id),
        });
    }

    try {
        const { secret } = await ensureChatwootWebhook(chatwootBaseUrl, accountId, apiToken, webhookUrl, "SimpliaLeads Sync", WEBHOOK_SUBSCRIPTIONS);
        const { error: webhookSecretError } = await supabase.rpc("set_organization_secret", {
            p_organization_id: organizationId,
            p_secret_key: "chatwoot_webhook_secret",
            p_secret_value: secret,
        });
        if (webhookSecretError) throw new Error(webhookSecretError.message);
        webhookConfigured = true;
        // Remove the pre-v2 unscoped URL only after the signed tenant-safe
        // webhook exists. This prevents duplicate sync events while retaining
        // a safe failure path if provisioning the new webhook fails.
        await deleteChatwootWebhooksByUrl(
            chatwootBaseUrl,
            accountId,
            apiToken,
            [buildWebhookUrl(supabaseUrl)],
        );
        // Restos de un negocio anterior en esta misma cuenta (p. ej. uno
        // borrado): su Bot directo seguía llamando a n8n con un token que ya
        // no resuelve a nadie y disparaba una alerta por mensaje (2026-10-27).
        const foreignDeleted = await deleteForeignSimpliaWebhooks(
            chatwootBaseUrl,
            accountId,
            apiToken,
            [buildWebhookUrl(supabaseUrl), ...Object.values(n8nBotWebhookBaseUrls())],
            webhookRouteToken,
        );
        if (foreignDeleted) console.log(`[chatwoot-activation] retirados ${foreignDeleted} webhook(s) de otro negocio`, { organizationId });
        const { error: routedAtError } = await supabase
            .from("organization_chatwoot_accounts")
            .update({ webhook_routed_at: new Date().toISOString() } as never)
            .eq("organization_id", organizationId);
        if (routedAtError) throw new Error(routedAtError.message);
    } catch (webhookError) {
        // Credentials themselves are valid and saved; the webhook is what
        // feeds leads in automatically, so surface this as a warning rather
        // than failing the whole save.
        warnings.push(`Webhook de sincronización: ${errorMessage(webhookError)}`);
    }

    // onboarding-bre-api already records the right shared workflow (citas or
    // reuniones). Incoming bot turns now travel through the signed sync
    // webhook + durable Supabase outbox; Chatwoot must not call n8n directly,
    // because it does not reliably retry while a workflow is being published.
    const { data: n8nMapping } = await supabase
        .from("integration_project_ids")
        .select("metadata")
        .eq("organization_id", organizationId)
        .eq("integration", "n8n")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
    const n8nWebhookUrl = cleanText((n8nMapping as UnknownRecord | null)?.metadata && (n8nMapping as UnknownRecord).metadata.webhookUrl);
    let botWebhookConfigured = false;
    if (n8nWebhookUrl) {
        try {
            await ensureBotDeliverySigningSecret(supabase as any, organizationId);
            // Retire every direct variant. The sync webhook is already active
            // at this point, so switching the mode after cleanup leaves one and
            // only one source for every incoming message.
            await deleteChatwootWebhooksByUrl(
                chatwootBaseUrl,
                accountId,
                apiToken,
                Object.values(n8nBotWebhookBaseUrls())
                    .flatMap((url) => [url, withIntegrationToken(url, webhookRouteToken)]),
                true,
            );
            const { error: durableModeError } = await supabase
                .from("organization_chatwoot_accounts")
                .update({ bot_delivery_mode: "durable" } as never)
                .eq("organization_id", organizationId);
            if (durableModeError) throw durableModeError;
            botWebhookConfigured = true;
        } catch (n8nWebhookError) {
            warnings.push(`Entrega durable del bot: ${errorMessage(n8nWebhookError)}`);
        }
    }

    // Seed the standard SimpliaLeads labels + custom attributes (contact and
    // conversation) into the account, and bring their descriptions up to date
    // (idempotent). Like the webhooks, failures here are surfaced as
    // warnings — the credentials are already saved and the dashboard can run
    // without them; missing catalog entries only degrade categorization.
    try {
        const labelResult = await ensureChatwootLabels(chatwootBaseUrl, accountId, apiToken);
        if (labelResult.errors.length) {
            warnings.push(`Etiquetas: no se pudieron crear ${labelResult.errors.length} (${labelResult.errors.join("; ")}).`);
        }
    } catch (labelError) {
        warnings.push(`Etiquetas: ${errorMessage(labelError)}`);
    }

    try {
        const attributeResult = await ensureChatwootCustomAttributes(chatwootBaseUrl, accountId, apiToken);
        if (attributeResult.errors.length) {
            warnings.push(`Atributos: no se pudieron crear ${attributeResult.errors.length} (${attributeResult.errors.join("; ")}).`);
        }
    } catch (attributeError) {
        warnings.push(`Atributos: ${errorMessage(attributeError)}`);
    }

    if (connectionChanged && oldAccountId && oldApiToken && webhookConfigured && (!n8nWebhookUrl || botWebhookConfigured)) {
        const oldRouteToken = cleanText((previousMapping as UnknownRecord | null)?.webhook_route_token);
        const oldWebhookUrls = [
            buildWebhookUrl(supabaseUrl, oldRouteToken),
            buildWebhookUrl(supabaseUrl),
            ...Object.values(n8nBotWebhookBaseUrls()).flatMap((url) => [url, withIntegrationToken(url, oldRouteToken)]),
        ];
        try {
            await deleteChatwootWebhooksByUrl(oldBaseUrl, oldAccountId, oldApiToken, oldWebhookUrls, true);
        } catch (oldWebhookError) {
            // No alarmar por una instancia anterior simplemente apagada o
            // inalcanzable (el caso normal al migrar self-hosted <-> Cloud o
            // recrear una instancia de prueba): si no responde, tampoco puede
            // disparar esos webhooks hacia nadie, así que no dejar sus
            // suscripciones vivas ahí no tiene ningún efecto real. Solo vale
            // la pena avisar cuando la instancia anterior SÍ respondió pero
            // rechazó el token (401/403) — ahí sí puede haber algo que un
            // humano quiera revisar a mano.
            const status = (oldWebhookError as { status?: number } | null)?.status ?? null;
            if (status === 401 || status === 403) {
                warnings.push(`La conexión anterior conserva webhooks: ${errorMessage(oldWebhookError)}`);
            } else {
                console.warn("[chatwoot-reconnect] no se pudo limpiar la instancia anterior (se asume apagada/inalcanzable, sin efecto real)", {
                    organizationId,
                    oldBaseUrl,
                    oldAccountId,
                    error: errorMessage(oldWebhookError),
                });
            }
        }
    } else if (connectionChanged && (!webhookConfigured || (n8nWebhookUrl && !botWebhookConfigured))) {
        warnings.push("La nueva conexión quedó guardada, pero falta verificar sus webhooks; los de la instancia anterior no se retiraron.");
    } else if (connectionChanged && !oldApiToken) {
        warnings.push("La conexión anterior no tenía un token guardado; revisa y retira manualmente sus webhooks de SimpliaLeads.");
    }

    return { webhookUrl, webhookConfigured, warnings };
};

// Resolves what /integraciones needs to call the Chatwoot API on behalf of an
// already-activated organization: its own account id + base url (self-hosted
// aware, never app.chatwoot.com hardcoded) and its vault API token. Returns
// null before activation — there is no account id or token to call with yet.
/**
 * Guarda Phone Number ID, WABA y token del canal de WhatsApp para que Campañas
 * (plantillas y envíos +24 h) los reutilice sin pedirlos otra vez. Chatwoot ya
 * validó las credenciales contra Meta al crear o reconectar el inbox.
 * Nunca tumba la conexión del canal: si falla, Campañas los pedirá en su formulario.
 */
const rememberWhatsappCloudAccount = async (
    supabase: SupabaseClient,
    organizationId: string,
    userId: string,
    account: { inboxId: number; phoneNumberId: string; businessAccountId: string; apiKey: string; phoneNumber?: string },
) => {
    try {
        const { error: secretError } = await supabase.rpc("set_organization_secret", {
            p_organization_id: organizationId,
            p_secret_key: "whatsapp_cloud_access_token",
            p_secret_value: account.apiKey,
        });
        if (secretError) throw new Error(secretError.message);
        const { error } = await supabase.from("organization_whatsapp_cloud_accounts").upsert({
            organization_id: organizationId,
            chatwoot_inbox_id: account.inboxId,
            phone_number_id: account.phoneNumberId,
            waba_id: account.businessAccountId,
            ...(account.phoneNumber ? { display_phone_number: account.phoneNumber } : {}),
            status: "unchecked",
            last_error: null,
            updated_by: userId,
        }, { onConflict: "organization_id" });
        if (error) throw new Error(error.message);
    } catch (error) {
        console.error("rememberWhatsappCloudAccount", organizationId, error instanceof Error ? error.message : String(error));
    }
};

const resolveOrgChatwootAccess = async (supabase: SupabaseClient, organizationId: string) => {
    const { data: mapping } = await supabase
        .from("organization_chatwoot_accounts")
        .select("chatwoot_account_id, chatwoot_base_url, chatwoot_admin_email, meta_oauth_app_ready, tiktok_oauth_app_ready")
        .eq("organization_id", organizationId)
        .maybeSingle();
    const accountId = normalizeAccountId((mapping as UnknownRecord | null)?.chatwoot_account_id);
    if (!accountId) return null;

    const { data: apiTokenValue } = await supabase.rpc("get_organization_secret", {
        p_organization_id: organizationId,
        p_secret_key: "chatwoot_api_token",
    });
    const apiToken = cleanText(apiTokenValue);
    if (!apiToken) return null;

    const rawBaseUrl = (mapping as UnknownRecord | null)?.chatwoot_base_url;
    // Cloud compartido (sin base_url propia) ya trae la Meta App/TikTok App de
    // Chatwoot -- los flags solo importan para self-hosted, donde hay que
    // registrarlas a mano en esa instancia antes de que el OAuth exista.
    const isSelfHosted = isSelfHostedChatwootInstance(rawBaseUrl);

    return {
        accountId,
        apiToken,
        baseUrl: resolveOrganizationChatwootBaseUrl(rawBaseUrl, Deno.env.get("CHATWOOT_BASE_URL")),
        isSelfHosted,
        metaOauthAppReady: !isSelfHosted || (mapping as UnknownRecord)?.meta_oauth_app_ready === true,
        tiktokOauthAppReady: !isSelfHosted || (mapping as UnknownRecord)?.tiktok_oauth_app_ready === true,
        // Correo de la cuenta administradora que Simplia ya usa en este
        // Chatwoot — la misma con la que se aprovisionaron etiquetas/
        // atributos/webhooks al activar. Null hasta que /admin la capture.
        adminEmail: cleanText((mapping as UnknownRecord | null)?.chatwoot_admin_email) || null,
    };
};

const deleteChatwootContact = async (
    access: { baseUrl: string; accountId: number; apiToken: string },
    contactId: number,
): Promise<{ alreadyMissing: boolean }> => {
    const response = await fetch(
        `${access.baseUrl}/api/v1/accounts/${access.accountId}/contacts/${contactId}`,
        {
            method: "DELETE",
            headers: {
                api_access_token: access.apiToken,
                Authorization: `Bearer ${access.apiToken}`,
                Accept: "application/json",
            },
        },
    );
    if (response.status === 404) return { alreadyMissing: true };
    if (!response.ok) {
        const detail = (await response.text().catch(() => "")).slice(0, 500);
        throw new Error(`Chatwoot rechazó el borrado del contacto (${response.status})${detail ? `: ${detail}` : "."}`);
    }
    return { alreadyMissing: false };
};

// ----------------------------------------------------------------------
// /integraciones — soporte para el catálogo de canales y su salud.
// ----------------------------------------------------------------------

const PROVIDER_SEVERITY_ORDER = ["downtime", "degraded", "maintenance", "unknown", "operational"];

const worstProviderStatus = (statuses: string[]): string | null => {
    for (const candidate of PROVIDER_SEVERITY_ORDER) {
        if (statuses.includes(candidate)) return candidate;
    }
    return statuses[0] ?? null;
};

/**
 * Estado que el proveedor publica para los componentes que afectan a cada
 * canal, más la última sincronización correcta.
 *
 * Se resuelve aquí y no en el navegador porque provider_status_components
 * tiene `revoke all from anon, authenticated`: el cliente no puede leerla. El
 * `lastSuccessAt` viaja tal cual para que el frontend aplique su regla de
 * frescura de 15 minutos y no convierta un dato viejo en una afirmación.
 */
const loadChannelProviderStatus = async (
    supabase: SupabaseClient,
): Promise<{ providerStatusBySlug: Record<string, string | null>; providerLastSuccessAt: string | null }> => {
    const providerStatusBySlug: Record<string, string | null> = {};
    const { data: sourceRow } = await supabase
        .from("provider_status_sources")
        .select("id, last_success_at")
        .eq("provider_key", "chatwoot")
        .maybeSingle();
    const source = sourceRow as UnknownRecord | null;
    if (!source?.id) return { providerStatusBySlug, providerLastSuccessAt: null };

    const { data: componentRows, error: componentsError } = await supabase
        .from("provider_status_components")
        .select("public_name, section_name, current_status")
        .eq("source_id", source.id);

    if (componentsError) {
        // Se registra en vez de tragarlo: la primera versión pedía una columna
        // que no existe ("status" en vez de "current_status") y el resultado
        // fue que TODOS los canales salían sin estado, en silencio.
        console.error("[organization-integrations-api] provider_status_components", componentsError.message);
        return { providerStatusBySlug, providerLastSuccessAt: null };
    }

    // Solo los componentes de la sección de canales. El "Website" de Core
    // Platform es la web corporativa de Chatwoot, no el widget del negocio:
    // sin este filtro contagiaría al canal de Sitio web.
    const allRows = (componentRows ?? []) as UnknownRecord[];
    const channelRows = allRows.filter((row) => /channel/i.test(cleanText(row.section_name)));
    const rows = channelRows.length ? channelRows : allRows;

    for (const entry of CHANNEL_CATALOG) {
        const statuses = rows
            .filter((row) => matchesChannelComponent(entry.slug, row.public_name))
            .map((row) => cleanText(row.current_status))
            .filter((status): status is string => status.length > 0);
        // Sin componentes que apliquen se deja null: "no tengo dato" no es
        // lo mismo que "está operativo".
        providerStatusBySlug[entry.slug] = statuses.length ? worstProviderStatus(statuses) : null;
    }

    return { providerStatusBySlug, providerLastSuccessAt: cleanText(source.last_success_at) || null };
};

/**
 * Último mensaje ENTRANTE por inbox. Es la única señal de salud que sale de
 * datos propios en vez de los de Chatwoot: si entran mensajes, el canal
 * funciona, digan lo que digan las páginas de estado.
 */
const loadLastInboundByInbox = async (
    supabase: SupabaseClient,
    organizationId: string,
    chatwootAccountId: number,
): Promise<Record<number, string>> => {
    const lastInboundByInbox: Record<number, string> = {};
    // organization_id además de la cuenta: dos Chatwoot self-hosted pueden
    // compartir la cuenta 1 (incidente 2026-09-24) y sin este filtro la salud
    // de canales de un negocio mezclaba los mensajes del otro.
    const { data: rows } = await supabase
        .schema("cw")
        .from(tenantTableName("messages") as never)
        .select("chatwoot_inbox_id, created_at")
        .eq("organization_id", organizationId)
        .eq("chatwoot_account_id", chatwootAccountId)
        .eq("message_direction", "incoming")
        .order("created_at", { ascending: false })
        .limit(2000);

    for (const row of ((rows ?? []) as UnknownRecord[])) {
        const inboxId = Number(row.chatwoot_inbox_id);
        const createdAt = cleanText(row.created_at) || null;
        if (!Number.isFinite(inboxId) || !createdAt) continue;
        // Vienen ordenados descendente: el primero de cada inbox es el último.
        if (!lastInboundByInbox[inboxId]) lastInboundByInbox[inboxId] = createdAt;
    }
    return lastInboundByInbox;
};

/**
 * Gate de plan por canal. Devuelve una respuesta 403 lista para retornar, o
 * null si el negocio puede seguir.
 *
 * ESTE es el control real (SL-PMO-011 §4): el candado de la UI solo evita que
 * se intente. Cuenta filas de organization_channels — es decir, canales que
 * el negocio creó desde aquí — y no inboxes de Chatwoot, para que un inbox
 * que Simplia provisionó a mano no consuma el cupo de la prueba.
 */
const enforceChannelPlanGate = async (
    supabase: SupabaseClient,
    organizationId: string,
    slug: ChannelSlug,
): Promise<Response | null> => {
    const planTier = await resolveOrgPlanTier(supabase, organizationId);
    if (planTier !== "trial") return null;

    const entry = findChannelEntry(slug);
    if (!entry.trial.allowed) {
        return jsonResponse({
            ok: false,
            error: `El canal de ${entry.label} se habilita en el plan completo.`,
        }, { status: 403 });
    }

    const { count } = await supabase
        .from("organization_channels")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", organizationId)
        .eq("channel_type", slug);

    if (isChannelQuotaReached(planTier, slug, count ?? 0)) {
        return jsonResponse({
            ok: false,
            error: `La prueba gratuita permite ${entry.trial.maxChannels} canal de ${entry.label}. Pasa al plan completo para agregar más.`,
        }, { status: 403 });
    }
    return null;
};

/**
 * Canales que no se crean por API (Facebook, Instagram, TikTok, y WhatsApp
 * vía Embedded Signup) y por eso usan el mecanismo de "enlace a Chatwoot":
 * se eleva temporalmente a un agente del negocio, hace el OAuth él mismo en
 * la pantalla real de Chatwoot, y al volver se reclama el inbox nuevo. Nunca
 * hay ticket de soporte de por medio.
 */
const OAUTH_HANDOFF_SLUGS: ReadonlySet<ChannelSlug> = new Set(["facebook", "instagram", "tiktok", "whatsapp"]);

/** Si la Meta App/TikTok App necesaria para ese canal ya está lista en esta cuenta. */
const isOauthHandoffReady = (
    access: { metaOauthAppReady: boolean; tiktokOauthAppReady: boolean },
    slug: ChannelSlug,
): boolean => (slug === "tiktok" ? access.tiktokOauthAppReady : access.metaOauthAppReady);

const getOrganizationOwnerEmail = async (supabase: SupabaseClient, organizationId: string): Promise<string> => {
    const { data: ownerRow } = await supabase
        .from("organization_members")
        .select("user_id")
        .eq("organization_id", organizationId)
        .eq("role", "company_owner")
        .limit(1)
        .maybeSingle();
    if (!(ownerRow as UnknownRecord | null)?.user_id) return "";
    const { data: ownerProfile } = await supabase
        .from("user_profiles")
        .select("email")
        .eq("id", (ownerRow as UnknownRecord).user_id)
        .maybeSingle();
    return cleanText((ownerProfile as UnknownRecord | null)?.email);
};

const syncAndStartTrial = async (
    supabase: SupabaseClient,
    supabaseUrl: string,
    serviceRoleKey: string,
    organizationId: string,
) => {
    const syncResponse = await fetch(`${supabaseUrl}/functions/v1/chatwoot-sync`, {
        method: "POST",
        headers: {
            ...supabaseKeyHeaders(serviceRoleKey),
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            organization_id: organizationId,
            mode: "full",
            sync_messages: "recent",
        }),
    });
    const syncPayload = await syncResponse.json().catch(() => ({})) as UnknownRecord;
    if (
        !syncResponse.ok ||
        syncPayload.success !== true ||
        Number(syncPayload.synced_accounts ?? 0) < 1
    ) {
        const failureReason = errorMessage(
            syncPayload.error ?? syncPayload.results ?? syncPayload.skipped_accounts ?? syncResponse.status,
        ).slice(0, 500);
        await supabase.from("trial_lifecycle_events").insert({
            organization_id: organizationId,
            event_name: "activation_sync_failed",
            details: {
                http_status: syncResponse.status,
                reason: failureReason,
                pii_stored: false,
            },
        });
        throw new Error(
            `La sincronización inicial falló y la prueba no comenzó: ${failureReason}`,
        );
    }

    const { data, error } = await supabase.rpc("start_organization_trial", {
        p_organization_id: organizationId,
    });
    if (error) throw new Error(error.message);
    return (data ?? null) as UnknownRecord | null;
};

const assertTrialActivationReady = async (
    supabase: SupabaseClient,
    supabaseUrl: string,
    organizationId: string,
) => {
    const status = await getStatusForOrg(supabase, supabaseUrl, organizationId);
    const accountId = normalizeAccountId(status.chatwootAccountId);
    // Meta ya no entra aquí (SL-PMO-014): es opcional, así que su ausencia no
    // puede impedir que arranque la prueba de un negocio que no anuncia en Meta.
    // Si el negocio SÍ dejó configuración Meta en staging, la copia a cw.* ya
    // ocurrió antes de llegar aquí y sus fallos se reportan como warning.
    // El correo tampoco (2026-10-26): en prueba no se puede conectar y el
    // agendamiento corre en modo demostración.
    if (
        !accountId ||
        !status.chatwootConfigured ||
        !status.webhookConfigured
    ) {
        throw new Error("La activación técnica sigue incompleta; vuelve a guardar las credenciales después de corregir las integraciones.");
    }

    const { data: projects, error: projectsError } = await supabase
        .schema("bre")
        .from("projects")
        .select("id")
        .eq("organization_id", organizationId);
    if (projectsError) throw new Error(projectsError.message);

    const projectIds = ((projects ?? []) as UnknownRecord[]).map((project) => cleanText(project.id)).filter(Boolean);
    if (!projectIds.length) throw new Error("La organización no tiene una configuración inicial lista para activar.");
    const { count: pendingReviews, error: reviewError } = await supabase
        .schema("bre")
        .from("technical_review_queue")
        .select("project_id", { count: "exact", head: true })
        .in("project_id", projectIds)
        .in("review_status", ["pending_review", "in_review"]);
    if (reviewError) throw new Error(reviewError.message);
    if ((pendingReviews ?? 0) > 0) {
        throw new Error("La revisión técnica todavía no está cerrada.");
    }
};

const provisionPendingOnboardingChannels = async (
    supabase: SupabaseClient,
    organizationId: string,
    createdBy: string,
    access: { baseUrl: string; accountId: number; apiToken: string },
): Promise<string[]> => {
    const warnings: string[] = [];
    const { data } = await (supabase as any)
        .from("organization_onboarding_channels")
        .select("*")
        .eq("organization_id", organizationId)
        .maybeSingle();
    const pending = (data as UnknownRecord | null) ?? null;
    if (!pending) return warnings;

    const agentIds = await listChatwootAgentIds(access.baseUrl, access.accountId, access.apiToken);

    if (pending.telegram_requested && !pending.telegram_inbox_id) {
        try {
            const { data: token } = await supabase.rpc("get_organization_secret", {
                p_organization_id: organizationId,
                p_secret_key: "onboarding_telegram_bot_token",
            });
            if (!cleanText(token)) throw new Error("falta el token de BotFather");
            const inbox = await createTelegramInbox(
                access.baseUrl, access.accountId, access.apiToken,
                cleanText(pending.telegram_name) || "Telegram", cleanText(token),
            );
            const { error: provenanceError } = await supabase.from("organization_channels").insert({
                organization_id: organizationId,
                chatwoot_account_id: access.accountId,
                chatwoot_inbox_id: inbox.id,
                channel_type: "telegram",
                created_by: createdBy,
            });
            if (provenanceError) throw new Error(provenanceError.message);
            await assignInboxAgents(access.baseUrl, access.accountId, access.apiToken, inbox.id, agentIds);
            await (supabase as any).from("organization_onboarding_channels")
                .update({ telegram_inbox_id: inbox.id }).eq("organization_id", organizationId);
            await supabase.rpc("delete_organization_secret", {
                p_organization_id: organizationId,
                p_secret_key: "onboarding_telegram_bot_token",
            });
        } catch (error) {
            warnings.push(`Telegram opcional: ${errorMessage(error)}`);
        }
    }

    if (pending.website_requested && !pending.website_inbox_id) {
        try {
            const inbox = await createWebWidgetInbox(access.baseUrl, access.accountId, access.apiToken, {
                name: cleanText(pending.website_name) || "Sitio web",
                websiteUrl: cleanText(pending.website_url),
                welcomeTitle: cleanText(pending.website_welcome_title) || "¡Hola! 👋",
                welcomeTagline: cleanText(pending.website_welcome_tagline) || "Escríbenos, con gusto te ayudamos.",
                widgetColor: cleanText(pending.website_widget_color) || "#152252",
            });
            const { error: provenanceError } = await supabase.from("organization_channels").insert({
                organization_id: organizationId,
                chatwoot_account_id: access.accountId,
                chatwoot_inbox_id: inbox.id,
                channel_type: "web_widget",
                created_by: createdBy,
            });
            if (provenanceError) throw new Error(provenanceError.message);
            await assignInboxAgents(access.baseUrl, access.accountId, access.apiToken, inbox.id, agentIds);
            await (supabase as any).from("organization_onboarding_channels")
                .update({ website_inbox_id: inbox.id }).eq("organization_id", organizationId);
        } catch (error) {
            warnings.push(`Sitio web opcional: ${errorMessage(error)}`);
        }
    }

    return warnings;
};

// ------------------------------------------------------------------
// Ejecutores del motor de aprobaciones maker/checker (_shared/approvals.ts,
// Fase C) para las acciones financieras/destructivas más críticas de este
// archivo — extensión de la Fase D descrita en
// docs/admin/RBAC_INTERNO_SIMPLIALEADS.md §14 ("resto de Fase D"). Cada
// acción ya NO ejecuta al llamarla: valida y crea una `approval_requests`
// congelada (ver las 5 funciones `request*` más abajo); solo
// `admin_decide_approval_request` (capacidad approve_critical_action) la
// aprueba/rechaza y, si aprueba, corre el ejecutor de aquí con el payload
// YA VALIDADO al momento de la solicitud — igual que assign_internal_role/
// revoke_internal_role en internal-admin-api. Corren SOLO dentro de
// decideApprovalRequest, nunca directamente desde el dispatcher de abajo.
registerApprovalExecutor("delete_organization", async (supabase, { resourceId, requestedBy }) => {
    const targetOrganizationId = resourceId;
    if (!targetOrganizationId) throw new Error("Solicitud de borrado inválida.");

    const { data: org } = await supabase
        .from("organizations")
        .select("name")
        .eq("id", targetOrganizationId)
        .maybeSingle();
    if (!org) throw new Error("La organización ya no existe.");
    const orgName = cleanText((org as UnknownRecord).name);

    // Los webhooks del negocio en su Chatwoot se leen ANTES del purge, que
    // borra el mapeo y el token, y se retiran DESPUÉS de que el purge salió
    // bien. Sin esto quedaban vivos: el Bot directo seguía llamando a n8n con
    // un token que ya no resuelve a nadie (incidente 2026-10-27, una alerta
    // por mensaje en la cuenta que luego se conectó a otro negocio).
    const { data: chatwootMapping } = await supabase
        .from("organization_chatwoot_accounts")
        .select("chatwoot_account_id, chatwoot_base_url, webhook_route_token")
        .eq("organization_id", targetOrganizationId)
        .maybeSingle();
    const { data: chatwootApiToken } = await supabase.rpc("get_organization_secret", {
        p_organization_id: targetOrganizationId,
        p_secret_key: "chatwoot_api_token",
    });

    const { data: purgeResult, error: purgeError } = await supabase.rpc("purge_organization_data", {
        p_organization_id: targetOrganizationId,
    });
    if (purgeError) throw new Error(purgeError.message);

    const warnings: string[] = [];
    const routeToken = cleanText((chatwootMapping as UnknownRecord | null)?.webhook_route_token);
    const chatwootAccountId = Number((chatwootMapping as UnknownRecord | null)?.chatwoot_account_id || 0);
    if (routeToken && chatwootAccountId && chatwootApiToken) {
        try {
            await deleteChatwootWebhooksByUrl(
                resolveOrganizationChatwootBaseUrl((chatwootMapping as UnknownRecord).chatwoot_base_url, Deno.env.get("CHATWOOT_BASE_URL")),
                chatwootAccountId,
                String(chatwootApiToken),
                [
                    buildWebhookUrl(Deno.env.get("SUPABASE_URL") ?? "", routeToken),
                    ...Object.values(n8nBotWebhookBaseUrls()).map((url) => withIntegrationToken(url, routeToken)),
                ],
            );
        } catch (webhookError) {
            warnings.push(`Webhooks de Chatwoot: ${errorMessage(webhookError)}`);
        }
    }
    const storageTargets = parsePurgeStorageTargets(purgeResult);
    let deletedStorageObjects = 0;
    for (const [bucket, paths] of Object.entries(storageTargets)) {
        for (let i = 0; i < paths.length; i += 100) {
            const chunk = paths.slice(i, i + 100);
            const { error: storageError } = await supabase.storage.from(bucket).remove(chunk);
            if (storageError) {
                warnings.push(`Storage (${bucket}): ${storageError.message}`);
                break;
            }
            deletedStorageObjects += chunk.length;
        }
    }

    await logAuditEvent(supabase, {
        actorUserId: requestedBy,
        action: "organization.deleted",
        resourceType: "organization",
        resourceId: targetOrganizationId,
        organizationId: targetOrganizationId,
        previousValue: { name: orgName },
        riskLevel: "N3",
    });

    return {
        deletedStorageObjects,
        deletedStorageByBucket: Object.fromEntries(Object.entries(storageTargets).map(([bucket, paths]) => [bucket, paths.length])),
        warning: warnings.length ? warnings.join(" ") : undefined,
    };
});

const executeContactPurge = async (
    supabase: SupabaseClient,
    payload: UnknownRecord,
    requestedBy: string,
    reason?: string,
) => {
    const organizationId = cleanText(payload.organizationId);
    const contactId = normalizeContactId(payload.chatwootContactId);
    if (!organizationId || !contactId) throw new Error("Solicitud de borrado de contacto inválida.");

    const access = await resolveOrgChatwootAccess(supabase, organizationId);
    if (!access) throw new Error("El negocio ya no tiene una conexión válida con Chatwoot.");

    // La aprobación puede ocurrir horas después de la solicitud. Se vuelve a
    // comprobar justo antes del DELETE remoto por si, entretanto, apareció un
    // pago o documento contable. purge_contact_data repite la misma guarda
    // dentro de su transacción como última defensa.
    const { data: currentPreview, error: currentPreviewError } = await supabase.rpc("preview_contact_purge" as never, {
        p_organization_id: organizationId,
        p_chatwoot_contact_id: contactId,
    } as never);
    if (currentPreviewError) throw new Error(currentPreviewError.message);
    const currentState = (currentPreview ?? {}) as UnknownRecord;
    if (currentState.contactExists !== true) throw new Error("El contacto ya no existe en la copia operativa.");
    if (currentState.blockedByFinancialRecords === true) {
        throw new Error("El contacto adquirió pagos finalizados o documentos emitidos después de la solicitud. El borrado fue cancelado antes de tocar Chatwoot.");
    }

    // El orden es deliberado: si Chatwoot falla, no se toca la copia local.
    // Si el borrado remoto funciona y la transacción local falla, una nueva
    // solicitud es segura: el 404 remoto se trata como idempotencia y permite
    // terminar la limpieza local.
    // Un id negativo (venta manual) nunca existió en Chatwoot: allá no hay nada que borrar.
    const remote = contactId > 0 ? await deleteChatwootContact(access, contactId) : { alreadyMissing: true };
    const { data: purgeResult, error: purgeError } = await supabase.rpc("purge_contact_data" as never, {
        p_organization_id: organizationId,
        p_chatwoot_contact_id: contactId,
        p_requested_by: requestedBy,
    } as never);
    if (purgeError) throw new Error(purgeError.message);

    const result = (purgeResult ?? {}) as UnknownRecord;
    const storageTargets = parsePurgeStorageTargets(result.storageTargets);
    let deletedStorageObjects = 0;
    const storageWarnings: string[] = [];
    for (const [bucket, paths] of Object.entries(storageTargets)) {
        for (let i = 0; i < paths.length; i += 100) {
            const chunk = paths.slice(i, i + 100);
            const { error } = await supabase.storage.from(bucket).remove(chunk);
            if (error) {
                storageWarnings.push(`${bucket}: ${error.message}`);
                break;
            }
            deletedStorageObjects += chunk.length;
            if (bucket === "lead-request-private") {
                await (supabase as any).from("lead_file_deletion_queue")
                    .update({ deleted_at: new Date().toISOString() })
                    .in("storage_path", chunk);
            }
        }
    }

    await logAuditEvent(supabase, {
        actorUserId: requestedBy,
        action: "contact.purged",
        resourceType: "chatwoot_contact",
        resourceId: `${organizationId}:${contactId}`,
        organizationId,
        reason,
        newValue: {
            chatwootContactId: contactId,
            conversations: result.conversations ?? 0,
            messages: result.messages ?? 0,
            memoryRows: result.memoryRows ?? 0,
            deletedStorageObjects,
            remoteAlreadyMissing: remote.alreadyMissing,
        },
        riskLevel: "N3",
    });

    return {
        ...result,
        deletedStorageObjects,
        remoteAlreadyMissing: remote.alreadyMissing,
        warning: storageWarnings.length ? `El contacto se borró, pero quedaron archivos por reintentar: ${storageWarnings.join(" ")}` : undefined,
    };
};

// Compatibilidad exclusiva con solicitudes antiguas que ya estaban pendientes
// antes de que el borrado pasara a ejecutarse directamente tras MFA.
registerApprovalExecutor("purge_contact", async (supabase, { payload, requestedBy }) =>
    executeContactPurge(supabase, payload, requestedBy));

registerApprovalExecutor("create_plan", async (supabase, { payload, requestedBy }) => {
    const raw = payload as UnknownRecord;
    const { data: maxOrderRow } = await supabase
        .from("subscription_plans")
        .select("display_order")
        .order("display_order", { ascending: false })
        .limit(1)
        .maybeSingle();
    const nextDisplayOrder = Number((maxOrderRow as UnknownRecord | null)?.display_order ?? 0) + 1;

    const { error } = await supabase.from("subscription_plans").insert(asInsert<PublicInsert<"subscription_plans">>({
        code: raw.code, name: raw.name,
        monthly_price_usd: raw.monthly_price_usd,
        included_qualified_leads: raw.included_qualified_leads,
        extra_lead_price_usd: raw.extra_lead_price_usd,
        included_whatsapp_messages: raw.included_whatsapp_messages,
        extra_whatsapp_message_price_usd: raw.extra_whatsapp_message_price_usd,
        is_active: true,
        is_popular: false,
        display_order: nextDisplayOrder,
        iva_included: true,
        features: [],
    }));
    if (error) {
        if (String(error.message).toLowerCase().includes("duplicate")) {
            throw new Error(`Ya existe un plan con code "${cleanText(raw.code)}".`);
        }
        throw new Error(error.message);
    }
    await logAuditEvent(supabase, {
        actorUserId: requestedBy,
        action: "plan.created",
        resourceType: "subscription_plan",
        newValue: { ...raw, display_order: nextDisplayOrder },
        riskLevel: "N1",
    });
    return { code: raw.code };
});

registerApprovalExecutor("update_plan", async (supabase, { resourceId, payload, requestedBy }) => {
    const planId = resourceId;
    if (!planId) throw new Error("Solicitud de plan inválida.");
    const { error } = await supabase.from("subscription_plans").update(asInsert<PublicUpdate<"subscription_plans">>(payload)).eq("id", planId);
    if (error) throw new Error(error.message);
    await logAuditEvent(supabase, {
        actorUserId: requestedBy,
        action: "plan.updated",
        resourceType: "subscription_plan",
        resourceId: planId,
        newValue: payload,
        riskLevel: "N2",
    });
    return { planId };
});

registerApprovalExecutor("create_discount", async (supabase, { payload, requestedBy }) => {
    const raw = payload as UnknownRecord;
    // La fecha se congeló en el payload tal como la mandó el frontend (para
    // que el hash de step-up coincidiera) — la conversión a ISO pasa recién
    // aquí, justo antes de insertar.
    const insertPayload = {
        ...raw,
        starts_at: raw.starts_at ? new Date(String(raw.starts_at)).toISOString() : null,
        ends_at: raw.ends_at ? new Date(String(raw.ends_at)).toISOString() : null,
        is_active: true,
    };
    const { error } = await supabase.from("billing_discounts").insert(insertPayload as never);
    if (error) {
        if (String(error.message).toLowerCase().includes("duplicate")) {
            throw new Error(`Ya existe un código de descuento "${cleanText(raw.code)}".`);
        }
        throw new Error(error.message);
    }
    await logAuditEvent(supabase, {
        actorUserId: requestedBy,
        action: "discount.created",
        resourceType: "billing_discount",
        newValue: insertPayload,
        riskLevel: "N2",
    });
    return { code: raw.code };
});

registerApprovalExecutor("update_discount", async (supabase, { resourceId, payload, requestedBy }) => {
    const discountId = resourceId;
    if (!discountId) throw new Error("Solicitud de descuento inválida.");
    const raw = payload as UnknownRecord;
    const updatePayload: UnknownRecord = { ...raw };
    if ("starts_at" in raw) updatePayload.starts_at = raw.starts_at ? new Date(String(raw.starts_at)).toISOString() : null;
    if ("ends_at" in raw) updatePayload.ends_at = raw.ends_at ? new Date(String(raw.ends_at)).toISOString() : null;
    const { error } = await supabase.from("billing_discounts").update(updatePayload as never).eq("id", discountId);
    if (error) throw new Error(error.message);
    await logAuditEvent(supabase, {
        actorUserId: requestedBy,
        action: "discount.updated",
        resourceType: "billing_discount",
        resourceId: discountId,
        newValue: updatePayload,
        riskLevel: "N2",
    });
    return { discountId };
});

/**
 * Código de una solicitud `set_organization_discount` aún pendiente para el
 * negocio: string (asignar), null (quitar) o undefined si no hay ninguna.
 */
const pendingOrganizationDiscountRequest = async (supabase: SupabaseClient, organizationId: string) => {
    const { data, error } = await supabase
        .from("approval_requests")
        .select("payload")
        .eq("action_type", "set_organization_discount")
        .eq("resource_id", organizationId)
        .eq("status", "pending")
        .gt("expires_at", new Date().toISOString())
        .limit(1)
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return undefined;
    const code = ((data.payload ?? {}) as UnknownRecord).code;
    return typeof code === "string" && code ? code : null;
};

// Asignar o quitar el código de descuento de un negocio (2026-10-26). Código
// vacío = quitar. Los periodos ya cerrados no cambian; aplica desde el próximo.
registerApprovalExecutor("set_organization_discount", async (supabase, { resourceId, payload, requestedBy }) => {
    const organizationId = resourceId;
    if (!organizationId) throw new Error("Solicitud de código de descuento inválida.");
    const code = cleanText((payload as UnknownRecord).code);
    const note = cleanText((payload as UnknownRecord).note);
    const { data, error } = code
        ? await supabase.rpc("apply_discount_to_organization", { p_organization_id: organizationId, p_code: code, p_note: note || undefined })
        : await supabase.rpc("remove_discount_from_organization", { p_organization_id: organizationId });
    if (error) throw new Error(error.message);
    await logAuditEvent(supabase, {
        actorUserId: requestedBy,
        action: code ? "organization.discount_assigned" : "organization.discount_removed",
        resourceType: "organization",
        resourceId: organizationId,
        newValue: { code: code || null, result: data },
        riskLevel: "N2",
    });
    return { organizationId, code: code || null };
});

registerApprovalExecutor("update_billing_period_payment", async (supabase, { resourceId, payload, requestedBy }) => {
    const billingPeriodId = resourceId;
    const paymentStatus = cleanText((payload as UnknownRecord).paymentStatus);
    if (!billingPeriodId || !["pending", "paid", "waived"].includes(paymentStatus)) {
        throw new Error("Solicitud de pago de período inválida.");
    }
    const { data: billingPeriod, error: periodError } = await supabase
        .from("organization_billing_periods")
        .select("id, organization_id, period_start, period_end, total_amount_usd, payment_status, organizations(name)")
        .eq("id", billingPeriodId)
        .maybeSingle();
    if (periodError) throw new Error(periodError.message);
    if (!billingPeriod) throw new Error("No se encontró el período.");

    const wasUnpaid = cleanText((billingPeriod as UnknownRecord).payment_status) === "pending";
    const { error } = await supabase.from("organization_billing_periods").update({
        payment_status: paymentStatus,
        payment_note: cleanText((payload as UnknownRecord).paymentNote) || null,
        paid_at: paymentStatus === "pending" ? null : new Date().toISOString(),
        paid_by: paymentStatus === "pending" ? null : requestedBy,
    }).eq("id", billingPeriodId);
    if (error) throw new Error(error.message);

    if (paymentStatus !== "pending") {
        const nowIso = new Date().toISOString();
        const organizationId = cleanText((billingPeriod as UnknownRecord).organization_id);
        const { data: subscriptionBefore } = await supabase
            .from("organization_subscriptions")
            .select("status, metadata")
            .eq("organization_id", organizationId)
            .maybeSingle();
        const subscriptionMetadata = ((subscriptionBefore as UnknownRecord | null)?.metadata as UnknownRecord | undefined) ?? {};
        const wasDunningSuspended = cleanText((subscriptionBefore as UnknownRecord | null)?.status) === "suspended"
            && subscriptionMetadata.billing_dunning === true;

        await Promise.all([
            supabase.from("billing_dunning_holds").update({
                status: "released",
                released_at: nowIso,
                released_by: requestedBy,
                release_reason: paymentStatus === "waived"
                    ? "Período exonerado por administración."
                    : "Período conciliado manualmente.",
            }).eq("billing_period_id", billingPeriodId).eq("status", "active"),
            supabase.from("billing_notification_deliveries").update({
                status: "suppressed",
                locked_at: null,
                next_attempt_at: null,
                last_error: paymentStatus === "waived" ? "Período exonerado." : "Período pagado.",
            }).eq("billing_period_id", billingPeriodId).in("status", ["queued", "processing", "failed"]),
            supabase.from("billing_charge_attempts").update({
                result: "canceled",
                executed_at: nowIso,
                error_message: paymentStatus === "waived" ? "Período exonerado." : "Pago conciliado manualmente.",
            }).eq("billing_period_id", billingPeriodId).in("result", ["scheduled", "processing"]),
        ]);
        await supabase.rpc("suspend_overdue_subscriptions");
        // «Servicio activo nuevamente» (COB-13) solo si de verdad se reactivó: con otra deuda vencida sigue suspendido.
        let statusAfter: string | null = null;
        if (wasDunningSuspended) {
            const { data: subscriptionAfter, error: statusError } = await supabase
                .from("organization_subscriptions")
                .select("status")
                .eq("organization_id", organizationId)
                .maybeSingle();
            if (statusError) console.error("No se pudo leer el estado de la suscripción después de conciliar:", statusError.message);
            statusAfter = cleanText((subscriptionAfter as UnknownRecord | null)?.status) || null;
        }
        const confirmation = paymentConfirmationTemplate(wasDunningSuspended, statusAfter);

        if (paymentStatus === "paid" && wasUnpaid) {
            try {
                const ownerEmail = await getOrganizationOwnerEmail(supabase, organizationId);
                const { data: billingProfile } = await supabase
                    .from("organization_billing_profiles")
                    .select("billing_email")
                    .eq("organization_id", organizationId)
                    .maybeSingle();
                const billingEmail = cleanText((billingProfile as UnknownRecord | null)?.billing_email);
                const recipient = billingEmail || ownerEmail;
                if (recipient) {
                    const orgRelation = (billingPeriod as UnknownRecord).organizations;
                    const orgName = cleanText(Array.isArray(orgRelation)
                        ? (orgRelation[0] as UnknownRecord | undefined)?.name
                        : (orgRelation as UnknownRecord | null)?.name);
                    const templateCode = confirmation.templateCode;
                    const rendered = renderBillingTransactionalEmail({
                        templateCode,
                        organizationName: orgName,
                        amountUsd: (billingPeriod as UnknownRecord).total_amount_usd,
                        stillSuspended: confirmation.stillSuspended,
                        appBaseUrl: resolveAppBaseUrl(),
                    });
                    await sendAuditedBillingEmail({
                        supabase,
                        organizationId,
                        billingPeriodId,
                        cycleDueAt: cleanText((billingPeriod as UnknownRecord).period_end),
                        eventCode: confirmation.eventCode,
                        templateCode,
                        recipientEmail: recipient,
                        fallbackEmail: ownerEmail,
                        recipientSource: billingEmail ? "billing_profile" : "company_owner",
                        subject: rendered.subject,
                        html: rendered.html,
                        idempotencyKey: `billing-admin-paid/${billingPeriodId}`,
                    });
                }
            } catch (mailError) {
                console.error("No se pudo enviar la confirmación de pago recurrente:", errorMessage(mailError));
            }
        }
    }

    await logAuditEvent(supabase, {
        actorUserId: requestedBy,
        action: "billing_period.payment_updated",
        resourceType: "organization_billing_period",
        resourceId: billingPeriodId,
        organizationId: cleanText((billingPeriod as UnknownRecord).organization_id),
        newValue: payload,
        riskLevel: "N2",
    });

    return { billingPeriodId, paymentStatus };
});

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = supabaseServiceKey();
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");

        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const body = await req.json().catch(() => ({} as UnknownRecord));
        const adminViewOrganizationId = cleanText(req.headers.get("x-admin-view-organization")) || null;
        const profile = await getAuthProfile(supabase, req.headers.get("Authorization"), adminViewOrganizationId);
        // platform_admin has no organization of its own, so the guard is
        // profile-level here and org-level per action.
        if (!profile) {
            return jsonResponse({ ok: false, error: "No autenticado." }, { status: 401 });
        }

        const action = cleanText(body.action || "get_status") || "get_status";
        // Contexto compartido para instrumentar acciones de autoservicio del
        // negocio con auditedAction() (organization_action_log) — ver
        // docs/admin/AUDITORIA_ACCIONES_NEGOCIO.md. Solo se usa en las ramas
        // que lo invocan explícitamente; el resto de acciones no cambia.
        const orgActionAuditCtx = () => ({
            supabase,
            source: "organization-integrations-api",
            action,
            organizationId: profile.organizationId,
            actorUserId: profile.userId,
            actorRole: profile.role,
            ip: resolveRequestIp(req),
            userAgent: req.headers.get("user-agent"),
        });
        const chatwootBaseUrl = resolveOrganizationChatwootBaseUrl(
            body.chatwootBaseUrl,
            Deno.env.get("CHATWOOT_BASE_URL"),
        );

        if (action === "get_status") {
            // 403, NUNCA 401: el cliente frontend (EdgeFunctionClient) hace
            // signOut automático ante 401 repetidos, y un platform_admin sin
            // organización propia no debe ser deslogueado por esto.
            if (!profile.organizationId) {
                return jsonResponse({ ok: false, error: "Sin organización activa." }, { status: 403 });
            }
            const status = await getStatusForOrg(supabase, supabaseUrl, profile.organizationId, cleanText(body.appOrigin));
            return jsonResponse({ ok: true, status });
        }

        if (action === "save_chatwoot_credentials") {
            return await auditedAction(orgActionAuditCtx(), async () => {
                if (!requireOrgAdmin(profile)) {
                    return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede configurar Chatwoot." }, { status: 403 }) };
                }

                const apiToken = cleanText(body.apiToken);
                const accountId = normalizeAccountId(body.accountId);
                if (!apiToken || !accountId) {
                    return { response: jsonResponse({ ok: false, error: "apiToken y accountId son obligatorios." }, { status: 400 }) };
                }

                const { webhookUrl, webhookConfigured, warnings } = await saveChatwootCredentialsForOrg(
                    supabase, supabaseUrl, profile.organizationId, chatwootBaseUrl, apiToken, accountId,
                );

                return {
                    resourceType: "chatwoot_credentials",
                    newValue: { accountId, webhookConfigured },
                    response: jsonResponse({
                        ok: true,
                        status: {
                            chatwootConfigured: true,
                            chatwootAccountId: accountId,
                            webhookConfigured,
                            webhookUrl: webhookConfigured ? webhookUrl : null,
                        },
                        warning: warnings.length ? warnings.join(" ") : undefined,
                    }),
                };
            });
        }

        // Meta del cliente durante el onboarding: la cuenta de Chatwoot aún no
        // existe, así que se guarda en staging por organización.
        if (action === "save_pending_meta_ads") {
            return await auditedAction(orgActionAuditCtx(), async () => {
                if (!requireOrgAdmin(profile)) {
                    return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede configurar Meta." }, { status: 403 }) };
                }
                const adAccountId = cleanText(body.adAccountId);
                const token = cleanText(body.token);
                if (!adAccountId || !token) {
                    return { response: jsonResponse({ ok: false, error: "adAccountId y token son obligatorios." }, { status: 400 }) };
                }
                const { error: upsertError } = await supabase
                    .from("organization_pending_meta_configs")
                    .upsert({ organization_id: profile.organizationId, ad_account_id: adAccountId, access_token: token }, { onConflict: "organization_id" });
                if (upsertError) throw new Error(upsertError.message);
                return { resourceType: "meta_ads_pending_config", newValue: { adAccountId }, response: jsonResponse({ ok: true }) };
            });
        }

        if (action === "save_pending_meta_capi") {
            return await auditedAction(orgActionAuditCtx(), async () => {
                if (!requireOrgAdmin(profile)) {
                    return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede configurar Meta." }, { status: 403 }) };
                }
                const datasetId = cleanText(body.datasetId);
                const eventSourceUrl = normalizeMetaEventSourceUrl(body.eventSourceUrl);
                const systemName = cleanText(body.systemName);
                // Opcional: sin esto todo funciona igual, solo que Meta no sabra de que anuncio
                // vino cada cliente de WhatsApp. Se puede llenar despues desde Integraciones.
                const whatsappBusinessAccountId = cleanText(body.whatsappBusinessAccountId);
                if (!datasetId) return { response: jsonResponse({ ok: false, error: "Ingresa el ID del conjunto de datos." }, { status: 400 }) };
                if (!eventSourceUrl) return { response: jsonResponse({ ok: false, error: "Ingresa un sitio web válido, por ejemplo www.tunegocio.com." }, { status: 400 }) };
                const pending = await getPendingMetaConfig(supabase, profile.organizationId);
                if (!cleanText(pending?.access_token)) {
                    return { response: jsonResponse({ ok: false, error: "Guarda primero Meta Ads Insights: Meta CAPI usa ese mismo token." }, { status: 400 }) };
                }
                const { error: updateError } = await supabase
                    .from("organization_pending_meta_configs")
                    .update({
                        dataset_id: datasetId,
                        event_source_url: eventSourceUrl,
                        system_name: systemName || "Simplia Leads",
                        whatsapp_business_account_id: whatsappBusinessAccountId,
                    })
                    .eq("organization_id", profile.organizationId);
                if (updateError) throw new Error(updateError.message);
                return {
                    resourceType: "meta_capi_pending_config",
                    newValue: {
                        datasetId,
                        eventSourceUrl,
                        systemName: systemName || "Simplia Leads",
                        whatsappBusinessAccountId,
                    },
                    response: jsonResponse({ ok: true }),
                };
            });
        }

        // Aplica a ambos objetivos. El negocio trae su propio cliente OAuth2
        // con Calendar + Gmail y nosotros auto-provisionamos la credencial en
        // n8n vía su API pública.
        if (action === "save_google_calendar_credential") {
            return await auditedAction(orgActionAuditCtx(), async () => {
                if (!requireOrgAdmin(profile)) {
                    return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede configurar Google Calendar y Gmail." }, { status: 403 }) };
                }
                // En prueba el correo y el calendario están bloqueados (2026-10-26):
                // la prueba no agenda de verdad. Se habilita al elegir un plan.
                if (!profile.isPlatformAdmin && await resolveOrgPlanTier(supabase, profile.organizationId) === "trial") {
                    return { response: jsonResponse({ ok: false, error: "El correo y el calendario están disponibles al elegir un plan." }, { status: 403 }) };
                }
                const clientId = cleanText(body.clientId);
                const clientSecret = cleanText(body.clientSecret);
                if (!clientId || !clientSecret) {
                    return { response: jsonResponse({ ok: false, error: "clientId y clientSecret son obligatorios." }, { status: 400 }) };
                }
                const breInfo = await getLatestBreProjectAndObjective(supabase, profile.organizationId);
                if (!breInfo || !requiresSchedulingIntegration(breInfo.objective)) {
                    return { response: jsonResponse({ ok: false, error: "Selecciona primero un objetivo de citas o reuniones." }, { status: 400 }) };
                }
                await saveGoogleCalendarCredentialForOrg(supabase, profile.organizationId, breInfo, clientId, clientSecret);
                return {
                    resourceType: "google_calendar_credential",
                    newValue: { clientId },
                    response: jsonResponse({
                        ok: true,
                        status: {
                            googleCalendarCredentialSaved: true,
                            googleCalendarConfigured: false,
                        },
                    }),
                };
            });
        }

        if (action === "save_microsoft_credential") {
            return await auditedAction(orgActionAuditCtx(), async () => {
                if (!requireOrgAdmin(profile)) {
                    return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede configurar Microsoft 365." }, { status: 403 }) };
                }
                // En prueba el correo y el calendario están bloqueados (2026-10-26):
                // la prueba no agenda de verdad. Se habilita al elegir un plan.
                if (!profile.isPlatformAdmin && await resolveOrgPlanTier(supabase, profile.organizationId) === "trial") {
                    return { response: jsonResponse({ ok: false, error: "El correo y el calendario están disponibles al elegir un plan." }, { status: 403 }) };
                }
                const tenantId = cleanText(body.tenantId);
                const clientId = cleanText(body.clientId);
                const clientSecret = cleanText(body.clientSecret);
                if (!tenantId || !clientId || !clientSecret) {
                    return { response: jsonResponse({ ok: false, error: "tenantId, clientId y clientSecret son obligatorios." }, { status: 400 }) };
                }
                if (!isValidMicrosoftTenantId(tenantId)) {
                    return { response: jsonResponse({ ok: false, error: "Usa el Tenant ID real de Azure o un dominio verificado; common/consumers no se aceptan." }, { status: 400 }) };
                }
                const breInfo = await getLatestBreProjectAndObjective(supabase, profile.organizationId);
                if (!breInfo || !requiresSchedulingIntegration(breInfo.objective)) {
                    return { response: jsonResponse({ ok: false, error: "Selecciona primero un objetivo de citas o reuniones." }, { status: 400 }) };
                }
                await saveMicrosoftCredentialForOrg(supabase, profile.organizationId, breInfo, tenantId, clientId, clientSecret);
                return {
                    resourceType: "microsoft_graph_credential",
                    newValue: { tenantId, clientId },
                    response: jsonResponse({
                        ok: true,
                        status: {
                            microsoftCredentialSaved: true,
                            microsoftConfigured: false,
                        },
                    }),
                };
            });
        }

        if (action === "set_integration_providers") {
            return await auditedAction(orgActionAuditCtx(), async () => {
                if (!requireOrgAdmin(profile)) {
                    return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede cambiar los proveedores activos." }, { status: 403 }) };
                }
                const emailProvider = normalizeIntegrationProvider(body.emailProvider);
                const calendarProvider = normalizeIntegrationProvider(body.calendarProvider);
                const orgStatus = await getStatusForOrg(supabase, supabaseUrl, profile.organizationId);
                const connected: Record<IntegrationProvider, boolean> = {
                    google: Boolean(orgStatus.googleCalendarConfigured),
                    microsoft: Boolean(orgStatus.microsoftConfigured),
                };
                if (!connected[emailProvider]) {
                    return { response: jsonResponse({ ok: false, error: "Conecta primero el proveedor que quieres usar para correo." }, { status: 400 }) };
                }
                if (orgStatus.operationalObjective === "meetings" && !connected[calendarProvider]) {
                    return { response: jsonResponse({ ok: false, error: "Conecta primero el proveedor que quieres usar para calendario y reuniones." }, { status: 400 }) };
                }
                const { error: upsertError } = await (supabase as any)
                    .from("organization_integration_providers")
                    .upsert({
                        organization_id: profile.organizationId,
                        email_provider: emailProvider,
                        calendar_provider: calendarProvider,
                        updated_by: profile.userId,
                    }, { onConflict: "organization_id" });
                if (upsertError) throw new Error(upsertError.message);
                return {
                    resourceType: "integration_providers",
                    newValue: { emailProvider, calendarProvider },
                    response: jsonResponse({ ok: true, status: { emailProvider, calendarProvider } }),
                };
            });
        }

        // Desconectar correo y calendario (2026-10-28). Borra del vault las credenciales de ESE proveedor y lo
        // marca desconectado: el negocio pasa a agendar en modo `no_email` (guarda la cita o reunión, sin evento
        // ni correos) hasta que vuelva a conectar. Es opcional en el producto, así que se puede quitar; la clave de
        // OpenAI del bot NO está aquí a propósito: sin ella el asistente no funciona.
        if (action === "disconnect_email_calendar_provider") {
            return await auditedAction(orgActionAuditCtx(), async () => {
                if (!requireOrgAdmin(profile)) {
                    return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede desconectar el correo y el calendario." }, { status: 403 }) };
                }
                const requested = cleanText(body.provider);
                if (requested !== "google" && requested !== "microsoft") {
                    return { response: jsonResponse({ ok: false, error: "Indica qué proveedor desconectar: google o microsoft." }, { status: 400 }) };
                }
                const provider: IntegrationProvider = requested;
                const integration = provider === "microsoft" ? "microsoft_graph_oauth" : "google_calendar_oauth";
                for (const secretKey of PROVIDER_SECRET_KEYS[provider]) {
                    const { error: deleteError } = await supabase.rpc("delete_organization_secret", {
                        p_organization_id: profile.organizationId,
                        p_secret_key: secretKey,
                    });
                    if (deleteError) throw new Error(deleteError.message);
                }
                const { data: integrationRows, error: rowsError } = await supabase
                    .from("integration_project_ids")
                    .select("id, metadata")
                    .eq("organization_id", profile.organizationId)
                    .eq("integration", integration);
                if (rowsError) throw new Error(rowsError.message);
                for (const row of integrationRows ?? []) {
                    const previous = ((row.metadata && typeof row.metadata === "object") ? row.metadata : {}) as UnknownRecord;
                    // Fuera la cuenta conectada, el último fallo y el error de OAuth; queda el resto (ids del proyecto).
                    const { connectedMailbox: _mailbox, connectedDisplayName: _displayName, tenantId: _tenant,
                        calendar_failure: _failure, last_error: _lastError, ...rest } = previous;
                    const { error: markError } = await supabase.from("integration_project_ids")
                        .update({ metadata: toJson({ ...rest, status: "disconnected" }) }).eq("id", row.id);
                    if (markError) throw new Error(markError.message);
                }
                const before = await getStatusForOrg(supabase, supabaseUrl, profile.organizationId);
                const otherConnected = provider === "google" ? Boolean(before.microsoftConfigured) : Boolean(before.googleCalendarConfigured);
                const next = providersAfterDisconnect(
                    { emailProvider: before.emailProvider, calendarProvider: before.calendarProvider },
                    provider,
                    otherConnected,
                );
                if (next.emailProvider !== before.emailProvider || next.calendarProvider !== before.calendarProvider) {
                    const { error: providersError } = await (supabase as any)
                        .from("organization_integration_providers")
                        .upsert({
                            organization_id: profile.organizationId,
                            email_provider: next.emailProvider,
                            calendar_provider: next.calendarProvider,
                            updated_by: profile.userId,
                        }, { onConflict: "organization_id" });
                    if (providersError) throw new Error(providersError.message);
                }
                const status = await getStatusForOrg(supabase, supabaseUrl, profile.organizationId);
                return {
                    resourceType: "email_calendar_provider",
                    previousValue: { provider, connected: provider === "google" ? Boolean(before.googleCalendarConfigured) : Boolean(before.microsoftConfigured) },
                    newValue: { provider, connected: false, emailProvider: next.emailProvider, calendarProvider: next.calendarProvider },
                    response: jsonResponse({ ok: true, status }),
                };
            });
        }

        if (action === "save_pending_telegram") {
            return await auditedAction(orgActionAuditCtx(), async () => {
                if (!requireOrgAdmin(profile)) {
                    return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede preparar Telegram." }, { status: 403 }) };
                }
                const botToken = cleanText(body.botToken);
                if (!botToken || !botToken.includes(":")) {
                    return { response: jsonResponse({ ok: false, error: "Pega el token completo que te entregó BotFather." }, { status: 400 }) };
                }
                const { error: secretError } = await supabase.rpc("set_organization_secret", {
                    p_organization_id: profile.organizationId,
                    p_secret_key: "onboarding_telegram_bot_token",
                    p_secret_value: botToken,
                });
                if (secretError) throw new Error(secretError.message);
                const { error } = await (supabase as any).from("organization_onboarding_channels").upsert({
                    organization_id: profile.organizationId,
                    telegram_requested: true,
                    telegram_name: cleanText(body.name) || "Telegram",
                }, { onConflict: "organization_id" });
                if (error) throw new Error(error.message);
                return { resourceType: "onboarding_channel", newValue: { channelType: "telegram", configured: true }, response: jsonResponse({ ok: true }) };
            });
        }

        if (action === "save_pending_website") {
            return await auditedAction(orgActionAuditCtx(), async () => {
                if (!requireOrgAdmin(profile)) {
                    return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede preparar el sitio web." }, { status: 403 }) };
                }
                const websiteUrl = cleanText(body.websiteUrl);
                let parsedUrl: URL;
                try {
                    parsedUrl = new URL(websiteUrl);
                    if (!["http:", "https:"].includes(parsedUrl.protocol)) throw new Error("protocol");
                } catch {
                    return { response: jsonResponse({ ok: false, error: "Ingresa una URL válida del sitio web." }, { status: 400 }) };
                }
                const widgetColor = cleanText(body.widgetColor) || "#152252";
                if (!/^#[0-9a-f]{6}$/i.test(widgetColor)) {
                    return { response: jsonResponse({ ok: false, error: "El color debe tener formato hexadecimal, por ejemplo #152252." }, { status: 400 }) };
                }
                const { error } = await (supabase as any).from("organization_onboarding_channels").upsert({
                    organization_id: profile.organizationId,
                    website_requested: true,
                    website_name: cleanText(body.name) || "Sitio web",
                    website_url: parsedUrl.toString(),
                    website_welcome_title: cleanText(body.welcomeTitle) || "¡Hola! 👋",
                    website_welcome_tagline: cleanText(body.welcomeTagline) || "Escríbenos, con gusto te ayudamos.",
                    website_widget_color: widgetColor,
                }, { onConflict: "organization_id" });
                if (error) throw new Error(error.message);
                return { resourceType: "onboarding_channel", newValue: { channelType: "web_widget", configured: true, websiteUrl: parsedUrl.toString() }, response: jsonResponse({ ok: true }) };
            });
        }

        // El negocio trae su PROPIA clave de OpenAI para el bot conversacional
        // (SL-PMO-010): la crea y la paga él en su cuenta de OpenAI, y alimenta
        // solo los workflows de n8n. No se usa para nada de la app — eso corre
        // con openai_api_key_app, que carga Simplia en /admin.
        if (action === "save_bot_openai_key") {
            return await auditedAction(orgActionAuditCtx(), async () => {
                if (!requireOrgAdmin(profile)) {
                    return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede configurar la API key de OpenAI." }, { status: 403 }) };
                }
                const apiKey = cleanText(body.apiKey);
                if (!apiKey) {
                    return { response: jsonResponse({ ok: false, error: "La API key de OpenAI es obligatoria." }, { status: 400 }) };
                }
                // Validación de forma: evita guardar un texto pegado por error.
                if (!apiKey.startsWith("sk-") || apiKey.length < 20) {
                    return { response: jsonResponse({ ok: false, error: "La API key no tiene el formato de OpenAI (debe empezar con \"sk-\")." }, { status: 400 }) };
                }
                // Se prueba con OpenAI antes de guardar (2026-12-02): una clave que OpenAI rechaza no se guarda (la
                // anterior sigue funcionando); una cuenta sin saldo sí, porque la clave es correcta y basta recargar,
                // pero el negocio se entera ahora y no cuando un cliente escribe. Ver _shared/openai-key-probe.ts.
                const keyCheck = await probeOpenAiKey(apiKey);
                if (keyCheck === "invalid_key") {
                    return {
                        response: jsonResponse({
                            ok: false,
                            keyCheck,
                            error: "OpenAI rechazó esta API key: no existe, fue revocada o está incompleta. Cópiala de nuevo desde platform.openai.com/api-keys.",
                        }, { status: 400 }),
                    };
                }
                const { error: secretError } = await supabase.rpc("set_organization_secret", {
                    p_organization_id: profile.organizationId,
                    p_secret_key: "openai_api_key_bot",
                    p_secret_value: apiKey,
                });
                if (secretError) {
                    return { response: jsonResponse({ ok: false, error: secretError.message }, { status: 500 }) };
                }
                const { error: sourceError } = await (supabase as any)
                    .from("organization_openai_bot_key_state")
                    .upsert({
                        organization_id: profile.organizationId,
                        key_source: "customer",
                        updated_by: profile.userId,
                    }, { onConflict: "organization_id" });
                if (sourceError) throw new Error(sourceError.message);
                // Nunca se registra la key ni un fragmento de ella — solo que quedó configurada y qué dijo OpenAI.
                return {
                    resourceType: "openai_bot_key",
                    newValue: { configured: true, keyCheck },
                    response: jsonResponse({ ok: true, keyCheck, status: { openaiBotConfigured: true } }),
                };
            });
        }

        // En trial el negocio completa correo + notificaciones y Simplia pone
        // temporalmente ambas claves OpenAI al activar. En onboarding pagado,
        // la clave propia del bot sí sigue siendo obligatoria.
        //
        // Meta Ads Insights y Meta CAPI ya NO se exigen (SL-PMO-014): un negocio
        // que no anuncia en Meta quedaba bloqueado sin poder entrar nunca al
        // dashboard. Se configuran cuando quiera desde /integraciones.
        // Idempotente vía organizations.metadata.activation_requested_at.
        if (action === "request_activation") {
            return await auditedAction(orgActionAuditCtx(), async () => {
            if (!requireOrgAdmin(profile)) {
                return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede solicitar la activación." }, { status: 403 }) };
            }
            const orgStatus = await getStatusForOrg(supabase, supabaseUrl, profile.organizationId);
            const planTier = await resolveOrgPlanTier(supabase, profile.organizationId);
            // Desde 2026-10-26 el correo y los avisos son opcionales: sin correo el
            // asistente agenda sin evento ni correos (modo `no_email`), y en prueba
            // el correo ni siquiera se puede conectar. Solo un negocio de pago
            // necesita su propia clave de OpenAI; en prueba la pone Simplia.
            if (planTier !== "trial" && !orgStatus.openaiBotConfigured) {
                return { response: jsonResponse({ ok: false, error: "Conecta tu API key de OpenAI antes de solicitar la activación." }, { status: 400 }) };
            }

            const { data: trialActivation, error: trialActivationError } = await supabase.rpc(
                "mark_trial_activation_requested",
                { p_organization_id: profile.organizationId },
            );
            if (trialActivationError) throw new Error(trialActivationError.message);

            const { data: org } = await supabase
                .from("organizations")
                .select("name, metadata")
                .eq("id", profile.organizationId)
                .maybeSingle();
            const metadata = ((org as UnknownRecord | null)?.metadata ?? {}) as UnknownRecord;
            if (metadata.activation_requested_at) {
                return { resourceType: "activation_request", newValue: { alreadyRequested: true }, response: jsonResponse({ ok: true, alreadyRequested: true, trial: trialActivation ?? null }) };
            }

            const { error: markError } = await supabase
                .from("organizations")
                .update({ metadata: { ...metadata, activation_requested_at: new Date().toISOString() } })
                .eq("id", profile.organizationId);
            if (markError) throw new Error(markError.message);

            try {
                if (hasEmailCredentials()) {
                    const { data: notifSetting } = await supabase
                        .from("billing_settings").select("value").eq("key", "admin_notification_email").maybeSingle();
                    const notifyEmails = parseNotificationEmails((notifSetting as UnknownRecord | null)?.value);
                    const recipients = notifyEmails.length ? notifyEmails : ["soporte@simpliaconsulting.com"];
                    const ownerEmail = await getOrganizationOwnerEmail(supabase, profile.organizationId);
                    const orgName = cleanText((org as UnknownRecord | null)?.name) || "Negocio sin nombre";
                    const appBaseUrl = resolveAppBaseUrl();
                    await sendSimpliaEmail({
                        role: "operations",
                        to: recipients,
                        subject: `[SimpliaLeads][Activación][Pendiente] ${orgName}`,
                        html: renderSimpliaEmail({
                            templateId: "ACT-INTERNAL-READY",
                            audience: "internal",
                            preheader: `${orgName} requiere la configuración operativa final.`,
                            eyebrow: "ACTIVACIÓN · ACCIÓN REQUERIDA",
                            senderRole: "operations",
                            brandMode: "internal",
                            title: "Completa la activación del negocio",
                            paragraphsHtml: [
                                `El negocio <strong>${orgName}</strong> llegó al estado final de su onboarding (plan ${planTier === "trial" ? "de prueba" : "de pago"}). Correo y calendario: ${isSchedulingIntegrationSatisfied(orgStatus, orgStatus.operationalObjective) ? "conectados" : "sin conectar (agendamiento sin correo)"}.`,
                                `Correo del administrador: <strong>${ownerEmail || "desconocido"}</strong>`,
                                "Falta el paso manual de Simplia: crear su cuenta de Chatwoot e ingresar el API access token y el account ID en el portal interno. Al guardarlos, su dashboard se habilita y el cliente recibe el correo de activación.",
                            ],
                            ...(appBaseUrl ? { cta: { label: "Abrir portal de activaciones", url: `${appBaseUrl}/admin` } } : {}),
                        }),
                    });
                }
            } catch (emailError) {
                console.error("No se pudo enviar la notificación de activación pendiente:", emailError);
            }

            return { resourceType: "activation_request", newValue: { alreadyRequested: false }, response: jsonResponse({ ok: true, alreadyRequested: false, trial: trialActivation ?? null }) };
            });
        }

        // ------------------------------------------------------------------
        // /integraciones — canales de Chatwoot (SL-PMO-013).
        //
        // Seis canales en el catálogo. Tres son autoservicio porque Chatwoot
        // los crea por API (WhatsApp, Telegram, Sitio web); Facebook,
        // Instagram y TikTok son de conexión asistida porque POST /inboxes NO
        // los acepta — usan el handshake OAuth de Chatwoot con su propia Meta
        // App. Free trial vs pagado (SL-PMO-011): solo Telegram, tope de 1.
        //
        // Todo opera únicamente tras la activación de Chatwoot por Simplia:
        // antes no hay account_id ni token con los que llamar a la API.
        // ------------------------------------------------------------------
        if (action === "list_channels") {
            if (!requireOrgAdmin(profile)) {
                return jsonResponse({ ok: false, error: "Solo el administrador del negocio puede ver los canales." }, { status: 403 });
            }
            const access = await resolveOrgChatwootAccess(supabase, profile.organizationId);
            if (!access) {
                return jsonResponse({ ok: true, channels: [], chatwootConfigured: false, planTier: "paid", metaOauthAppReady: true, tiktokOauthAppReady: true });
            }

            let inboxes;
            try {
                inboxes = await listChatwootInboxes(access.baseUrl, access.accountId, access.apiToken);
            } catch (error) {
                // Antes esto salía al navegador como texto técnico dentro de un
                // 500 y no dejaba rastro en los logs: nueve fallos seguidos en
                // producción pasaron inadvertidos. Ahora se registra y se
                // devuelve un motivo que la UI sabe explicar.
                const failure = error instanceof ChatwootChannelsError ? error.failure : "provider_error";
                console.error("[organization-integrations-api] list_channels", {
                    organizationId: profile.organizationId,
                    chatwootAccountId: access.accountId,
                    failure,
                    status: error instanceof ChatwootChannelsError ? error.status : null,
                    message: errorMessage(error),
                });
                return jsonResponse({
                    ok: false,
                    chatwootConfigured: true,
                    failure,
                    error: errorMessage(error),
                }, { status: 200 });
            }

            const { data: provenanceRows } = await supabase
                .from("organization_channels")
                .select("chatwoot_inbox_id")
                .eq("organization_id", profile.organizationId)
                .eq("chatwoot_account_id", access.accountId);
            const provenanceInboxIds = new Set(((provenanceRows ?? []) as UnknownRecord[]).map((row) => Number(row.chatwoot_inbox_id)));

            const [{ providerStatusBySlug, providerLastSuccessAt }, lastInboundByInbox, planTier, botOffInboxIds, noticeSettingsByInbox, websiteInvitesByInbox] = await Promise.all([
                loadChannelProviderStatus(supabase),
                loadLastInboundByInbox(supabase, profile.organizationId, access.accountId),
                // Simplia entrando como administrador no tiene las restricciones de la prueba (2026-10-27).
                profile.isPlatformAdmin ? Promise.resolve("paid" as const) : resolveOrgPlanTier(supabase, profile.organizationId),
                loadDisabledBotInboxIds(supabase, profile.organizationId, access.accountId),
                // Los dos avisos de cada canal (2026-12-15). Si falla la lectura, la lista sigue con los valores de siempre.
                loadChannelNoticeSettingsByInbox(supabase, profile.organizationId, access.accountId)
                    .catch(() => new Map<number, typeof DEFAULT_CHANNEL_NOTICE_SETTINGS>()),
                // Invitación a WhatsApp del canal Sitio web (2026-12-15). Si falla la lectura, sale apagada y vacía.
                loadWebsiteWhatsAppInvitesByInbox(supabase, profile.organizationId, access.accountId)
                    .catch(() => new Map<number, typeof EMPTY_WEBSITE_WHATSAPP_INVITE>()),
            ]);

            // Se devuelven TODOS los inboxes, no solo los tipos conocidos: el
            // de WhatsApp que Simplia provisiona a mano era invisible, y un
            // canal nuevo de Chatwoot debe aparecer sin esperar un despliegue.
            const channels = inboxes.map((inbox) => {
                const slug = resolveChannelSlug(inbox.channelType);
                return {
                    id: inbox.id,
                    name: inbox.name,
                    channelType: slug,
                    chatwootChannelType: inbox.channelType,
                    unknownChannelLabel: slug === "otro" ? describeUnknownChannel(inbox.channelType) : null,
                    websiteUrl: inbox.websiteUrl,
                    // El website_token es público por diseño: queda embebido
                    // en el JavaScript del sitio. Exponerlo aquí permite que un
                    // canal preparado durante el onboarding siga mostrando su
                    // código de instalación después de que Simplia lo cree.
                    websiteToken: slug === "web_widget" ? inbox.websiteToken ?? null : null,
                    baseUrl: slug === "web_widget" ? access.baseUrl : null,
                    phoneNumber: inbox.phoneNumber,
                    provider: inbox.provider,
                    reauthorizationRequired: inbox.reauthorizationRequired,
                    createdBySimpliaLeads: provenanceInboxIds.has(inbox.id),
                    lastInboundAt: lastInboundByInbox[inbox.id] ?? null,
                    // Asistente de Ventas en este canal (2026-12-02). Sin fila = encendido.
                    botEnabled: !botOffInboxIds.has(inbox.id),
                    // Aviso «estamos fuera de horario» (con el asistente encendido) y aviso «te responderemos pronto»
                    // (con el asistente apagado). Sin fila: el primero encendido y el segundo apagado, como antes.
                    offHoursNoticeEnabled: (noticeSettingsByInbox.get(inbox.id) ?? DEFAULT_CHANNEL_NOTICE_SETTINGS).offHoursNoticeEnabled,
                    botOffNoticeEnabled: (noticeSettingsByInbox.get(inbox.id) ?? DEFAULT_CHANNEL_NOTICE_SETTINGS).botOffNoticeEnabled,
                    // Solo el canal Sitio web tiene invitación a WhatsApp; los demás devuelven null.
                    websiteWhatsAppInvite: slug === "web_widget"
                        ? (websiteInvitesByInbox.get(inbox.id) ?? EMPTY_WEBSITE_WHATSAPP_INVITE)
                        : null,
                };
            });

            return jsonResponse({
                ok: true,
                chatwootConfigured: true,
                channels,
                planTier,
                providerStatusBySlug,
                providerLastSuccessAt,
                metaOauthAppReady: access.metaOauthAppReady,
                tiktokOauthAppReady: access.tiktokOauthAppReady,
            });
        }

        if (action === "create_telegram_channel") {
            return await auditedAction(orgActionAuditCtx(), async () => {
                if (!requireOrgAdmin(profile)) {
                    return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede conectar canales." }, { status: 403 }) };
                }
                const botToken = cleanText(body.botToken);
                if (!botToken) {
                    return { response: jsonResponse({ ok: false, error: "El token del bot de Telegram es obligatorio." }, { status: 400 }) };
                }
                const access = await resolveOrgChatwootAccess(supabase, profile.organizationId);
                if (!access) {
                    return { response: jsonResponse({ ok: false, error: "Tu cuenta de Chatwoot todavía no está activada." }, { status: 409 }) };
                }
                const telegramGate = profile.isPlatformAdmin ? null : await enforceChannelPlanGate(supabase, profile.organizationId, "telegram");
                if (telegramGate) return { response: telegramGate };
                const inbox = await createTelegramInbox(access.baseUrl, access.accountId, access.apiToken, cleanText(body.name) || "Telegram", botToken);
                const { error: insertError } = await supabase.from("organization_channels").insert({
                    organization_id: profile.organizationId,
                    chatwoot_account_id: access.accountId,
                    chatwoot_inbox_id: inbox.id,
                    channel_type: "telegram",
                    created_by: profile.userId,
                });
                if (insertError) throw new Error(insertError.message);
                // Un canal nuevo entra con el asistente y los dos avisos apagados (2026-12-15).
                await seedNewChannelNoticeSettings(supabase, {
                    organizationId: profile.organizationId,
                    chatwootAccountId: access.accountId,
                    inboxId: inbox.id,
                    userId: profile.userId,
                });
                const agentIds = await listChatwootAgentIds(access.baseUrl, access.accountId, access.apiToken);
                await assignInboxAgents(access.baseUrl, access.accountId, access.apiToken, inbox.id, agentIds);
                return {
                    resourceType: "channel",
                    resourceId: String(inbox.id),
                    newValue: { name: inbox.name, channelType: "telegram" },
                    response: jsonResponse({ ok: true, channel: { id: inbox.id, name: inbox.name, channelType: "telegram" } }),
                };
            });
        }

        if (action === "create_website_channel") {
            return await auditedAction(orgActionAuditCtx(), async () => {
                if (!requireOrgAdmin(profile)) {
                    return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede conectar canales." }, { status: 403 }) };
                }
                // 403 aquí es la aplicación real de la regla — el candado de la UI
                // solo evita que se llegue a intentarlo.
                const websiteGate = profile.isPlatformAdmin ? null : await enforceChannelPlanGate(supabase, profile.organizationId, "web_widget");
                if (websiteGate) return { response: websiteGate };
                const websiteUrl = cleanText(body.websiteUrl);
                if (!websiteUrl) {
                    return { response: jsonResponse({ ok: false, error: "La URL del sitio web es obligatoria." }, { status: 400 }) };
                }
                const access = await resolveOrgChatwootAccess(supabase, profile.organizationId);
                if (!access) {
                    return { response: jsonResponse({ ok: false, error: "Tu cuenta de Chatwoot todavía no está activada." }, { status: 409 }) };
                }
                const inbox = await createWebWidgetInbox(access.baseUrl, access.accountId, access.apiToken, {
                    name: cleanText(body.name) || "Sitio web",
                    websiteUrl,
                    welcomeTitle: cleanText(body.welcomeTitle) || "¡Hola! 👋",
                    welcomeTagline: cleanText(body.welcomeTagline) || "Escríbenos, con gusto te ayudamos.",
                    widgetColor: cleanText(body.widgetColor) || "#152252",
                });
                const { error: insertError } = await supabase.from("organization_channels").insert({
                    organization_id: profile.organizationId,
                    chatwoot_account_id: access.accountId,
                    chatwoot_inbox_id: inbox.id,
                    channel_type: "web_widget",
                    created_by: profile.userId,
                });
                if (insertError) throw new Error(insertError.message);
                await seedNewChannelNoticeSettings(supabase, {
                    organizationId: profile.organizationId,
                    chatwootAccountId: access.accountId,
                    inboxId: inbox.id,
                    userId: profile.userId,
                });
                const agentIds = await listChatwootAgentIds(access.baseUrl, access.accountId, access.apiToken);
                await assignInboxAgents(access.baseUrl, access.accountId, access.apiToken, inbox.id, agentIds);
                return {
                    resourceType: "channel",
                    resourceId: String(inbox.id),
                    newValue: { name: inbox.name, channelType: "web_widget", websiteUrl },
                    response: jsonResponse({
                        ok: true,
                        channel: {
                            id: inbox.id,
                            name: inbox.name,
                            channelType: "web_widget",
                            websiteToken: inbox.websiteToken,
                            baseUrl: access.baseUrl,
                        },
                    }),
                };
            });
        }

        if (action === "create_whatsapp_channel") {
            return await auditedAction(orgActionAuditCtx(), async () => {
                if (!requireOrgAdmin(profile)) {
                    return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede conectar canales." }, { status: 403 }) };
                }
                const whatsappGate = profile.isPlatformAdmin ? null : await enforceChannelPlanGate(supabase, profile.organizationId, "whatsapp");
                if (whatsappGate) return { response: whatsappGate };

                const phoneNumber = cleanText(body.phoneNumber);
                const phoneNumberId = cleanText(body.phoneNumberId);
                const businessAccountId = cleanText(body.businessAccountId);
                const apiKey = cleanText(body.apiKey);
                if (!phoneNumber || !phoneNumberId || !businessAccountId || !apiKey) {
                    return {
                        response: jsonResponse({
                            ok: false,
                            error: "Faltan datos de Meta Cloud API: número, Phone Number ID, Business Account ID y token permanente son obligatorios.",
                        }, { status: 400 }),
                    };
                }
                // Chatwoot exige el número en formato internacional con "+".
                if (!/^\+[1-9]\d{6,17}$/.test(phoneNumber)) {
                    return {
                        response: jsonResponse({
                            ok: false,
                            error: "El número debe ir en formato internacional, empezando por + (por ejemplo +593987654321).",
                        }, { status: 400 }),
                    };
                }

                const access = await resolveOrgChatwootAccess(supabase, profile.organizationId);
                if (!access) {
                    return { response: jsonResponse({ ok: false, error: "Tu cuenta de Chatwoot todavía no está activada." }, { status: 409 }) };
                }
                // Chatwoot valida provider_config contra Meta antes de crear nada,
                // así que unas credenciales malas fallan aquí sin dejar un inbox
                // a medias.
                const inbox = await createWhatsappInbox(
                    access.baseUrl,
                    access.accountId,
                    access.apiToken,
                    cleanText(body.name) || "WhatsApp",
                    { phoneNumber, phoneNumberId, businessAccountId, apiKey },
                );
                const { error: insertError } = await supabase.from("organization_channels").insert({
                    organization_id: profile.organizationId,
                    chatwoot_account_id: access.accountId,
                    chatwoot_inbox_id: inbox.id,
                    channel_type: "whatsapp",
                    created_by: profile.userId,
                });
                if (insertError) throw new Error(insertError.message);
                await seedNewChannelNoticeSettings(supabase, {
                    organizationId: profile.organizationId,
                    chatwootAccountId: access.accountId,
                    inboxId: inbox.id,
                    userId: profile.userId,
                });
                const agentIds = await listChatwootAgentIds(access.baseUrl, access.accountId, access.apiToken);
                await assignInboxAgents(access.baseUrl, access.accountId, access.apiToken, inbox.id, agentIds);
                await rememberWhatsappCloudAccount(supabase, profile.organizationId, profile.userId, {
                    inboxId: inbox.id,
                    phoneNumberId,
                    businessAccountId,
                    apiKey,
                    phoneNumber,
                });
                return {
                    resourceType: "channel",
                    resourceId: String(inbox.id),
                    newValue: { name: inbox.name, channelType: "whatsapp", phoneNumber },
                    response: jsonResponse({ ok: true, channel: { id: inbox.id, name: inbox.name, channelType: "whatsapp" } }),
                };
            });
        }

        if (action === "reconnect_channel") {
            return await auditedAction(orgActionAuditCtx(), async () => {
                if (!requireOrgAdmin(profile)) {
                    return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede reconectar canales." }, { status: 403 }) };
                }
                const inboxId = normalizeAccountId(body.inboxId);
                if (!inboxId) {
                    return { response: jsonResponse({ ok: false, error: "inboxId es obligatorio." }, { status: 400 }) };
                }
                const slug = cleanText(body.channelType) as ChannelSlug;
                if (!isSelfServiceChannel(slug)) {
                    return {
                        response: jsonResponse({
                            ok: false,
                            error: "Ese canal lo reconecta Simplia por ti. Solicítalo desde la tarjeta del canal.",
                        }, { status: 400 }),
                    };
                }
                const reconnectGate = profile.isPlatformAdmin ? null : await enforceChannelPlanGate(supabase, profile.organizationId, slug);
                if (reconnectGate) return { response: reconnectGate };

                const access = await resolveOrgChatwootAccess(supabase, profile.organizationId);
                if (!access) {
                    return { response: jsonResponse({ ok: false, error: "Tu cuenta de Chatwoot todavía no está activada." }, { status: 409 }) };
                }
                // Misma regla que delete_channel: solo canales con procedencia
                // propia. El inbox que Simplia provisionó a mano no se toca desde
                // aquí ni para reconectarlo.
                const { data: provenance } = await supabase
                    .from("organization_channels")
                    .select("id")
                    .eq("organization_id", profile.organizationId)
                    .eq("chatwoot_account_id", access.accountId)
                    .eq("chatwoot_inbox_id", inboxId)
                    .maybeSingle();
                if (!provenance) {
                    return {
                        response: jsonResponse({
                            ok: false,
                            error: "Ese canal no fue creado desde SimpliaLeads. Escríbenos y lo reconectamos por ti.",
                        }, { status: 403 }),
                    };
                }

                let channelPayload: UnknownRecord;
                if (slug === "telegram") {
                    const botToken = cleanText(body.botToken);
                    if (!botToken) {
                        return { response: jsonResponse({ ok: false, error: "El token del bot de Telegram es obligatorio." }, { status: 400 }) };
                    }
                    channelPayload = { bot_token: botToken };
                } else if (slug === "whatsapp") {
                    const phoneNumberId = cleanText(body.phoneNumberId);
                    const businessAccountId = cleanText(body.businessAccountId);
                    const apiKey = cleanText(body.apiKey);
                    if (!phoneNumberId || !businessAccountId || !apiKey) {
                        return {
                            response: jsonResponse({
                                ok: false,
                                error: "Faltan datos de Meta Cloud API: Phone Number ID, Business Account ID y token permanente son obligatorios.",
                            }, { status: 400 }),
                        };
                    }
                    // El número no se cambia al reconectar: Chatwoot lo usa como
                    // clave única del inbox. Solo se renuevan las credenciales.
                    channelPayload = {
                        provider_config: {
                            api_key: apiKey,
                            phone_number_id: phoneNumberId,
                            business_account_id: businessAccountId,
                        },
                    };
                } else {
                    return {
                        response: jsonResponse({
                            ok: false,
                            error: "El canal de Sitio web no necesita credenciales: si dejó de funcionar, revisa que el fragmento siga instalado en tu página.",
                        }, { status: 400 }),
                    };
                }

                const inbox = await updateChatwootInboxChannel(access.baseUrl, access.accountId, access.apiToken, inboxId, channelPayload);
                if (slug === "whatsapp") {
                    await rememberWhatsappCloudAccount(supabase, profile.organizationId, profile.userId, {
                        inboxId,
                        phoneNumberId: cleanText(body.phoneNumberId),
                        businessAccountId: cleanText(body.businessAccountId),
                        apiKey: cleanText(body.apiKey),
                    });
                }
                return {
                    resourceType: "channel",
                    resourceId: String(inboxId),
                    newValue: { channelType: slug, reconnected: true },
                    response: jsonResponse({ ok: true, channel: { id: inbox.id, name: inbox.name, channelType: slug } }),
                };
            });
        }

        if (action === "delete_channel") {
            return await auditedAction(orgActionAuditCtx(), async () => {
                if (!requireOrgAdmin(profile)) {
                    return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede eliminar canales." }, { status: 403 }) };
                }
                const inboxId = normalizeAccountId(body.inboxId);
                if (!inboxId) {
                    return { response: jsonResponse({ ok: false, error: "inboxId es obligatorio." }, { status: 400 }) };
                }
                const access = await resolveOrgChatwootAccess(supabase, profile.organizationId);
                if (!access) {
                    return { response: jsonResponse({ ok: false, error: "Tu cuenta de Chatwoot todavía no está activada." }, { status: 409 }) };
                }
                // Decisión explícita del negocio (2026-10-13): se puede eliminar
                // CUALQUIER bandeja listada en /integraciones, sin importar cómo
                // se haya conectado — incluido el WhatsApp que Simplia provisiona
                // a mano. Ya no exige fila de procedencia; si existe una, se borra
                // también (best-effort, no bloquea el borrado real en Chatwoot).
                await deleteChatwootInbox(access.baseUrl, access.accountId, access.apiToken, inboxId);
                await supabase
                    .from("organization_channels")
                    .delete()
                    .eq("organization_id", profile.organizationId)
                    .eq("chatwoot_account_id", access.accountId)
                    .eq("chatwoot_inbox_id", inboxId);
                // El ajuste del asistente de ese canal ya no sirve (best-effort, como la procedencia).
                await supabase
                    .from("organization_channel_bot_settings")
                    .delete()
                    .eq("organization_id", profile.organizationId)
                    .eq("chatwoot_account_id", access.accountId)
                    .eq("chatwoot_inbox_id", inboxId);
                return { resourceType: "channel", resourceId: String(inboxId), response: jsonResponse({ ok: true }) };
            });
        }

        // Asistente de Ventas encendido o apagado en un canal (2026-12-02). Apagado, el mensaje
        // entrante de ese canal no llega al asistente (`chatwoot-label-webhook`) y Campañas →
        // Seguimiento automático no le escribe (`claim_due_followups`). Vale para cualquier canal
        // listado, también los que conectó Simplia: solo toca nuestra tabla, nunca Chatwoot.
        if (action === "set_channel_bot_enabled") {
            return await auditedAction(orgActionAuditCtx(), async () => {
                if (!requireOrgAdmin(profile)) {
                    return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede encender o apagar el asistente en un canal." }, { status: 403 }) };
                }
                const inboxId = normalizeAccountId(body.inboxId);
                if (!inboxId) {
                    return { response: jsonResponse({ ok: false, error: "inboxId es obligatorio." }, { status: 400 }) };
                }
                if (typeof body.enabled !== "boolean") {
                    return { response: jsonResponse({ ok: false, error: "enabled debe ser verdadero o falso." }, { status: 400 }) };
                }
                const enabled = body.enabled;
                const access = await resolveOrgChatwootAccess(supabase, profile.organizationId);
                if (!access) {
                    return { response: jsonResponse({ ok: false, error: "Tu cuenta de Chatwoot todavía no está activada." }, { status: 409 }) };
                }
                const { data: previous } = await supabase
                    .from("organization_channel_bot_settings")
                    .select("bot_enabled")
                    .eq("organization_id", profile.organizationId)
                    .eq("chatwoot_account_id", access.accountId)
                    .eq("chatwoot_inbox_id", inboxId)
                    .maybeSingle();
                const { error: saveError } = await supabase
                    .from("organization_channel_bot_settings")
                    .upsert({
                        organization_id: profile.organizationId,
                        chatwoot_account_id: access.accountId,
                        chatwoot_inbox_id: inboxId,
                        bot_enabled: enabled,
                        updated_at: new Date().toISOString(),
                        updated_by: profile.userId,
                    }, { onConflict: "organization_id,chatwoot_account_id,chatwoot_inbox_id" });
                if (saveError) throw saveError;
                return {
                    resourceType: "channel",
                    resourceId: String(inboxId),
                    previousValue: { botEnabled: previous?.bot_enabled !== false },
                    newValue: { botEnabled: enabled, channelName: cleanText(body.channelName) || null },
                    response: jsonResponse({ ok: true, inboxId, botEnabled: enabled }),
                };
            });
        }

        // Los dos avisos de un canal (2026-12-15): «estamos fuera de horario» (asistente encendido) y «te responderemos
        // lo antes posible» (asistente apagado). Solo informan: no retienen el mensaje ni responden después.
        // Sin fila el canal cuenta con los valores de siempre; guardar uno no toca el interruptor del asistente.
        if (action === "set_channel_notice_enabled") {
            return await auditedAction(orgActionAuditCtx(), async () => {
                if (!requireOrgAdmin(profile)) {
                    return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede cambiar los avisos de un canal." }, { status: 403 }) };
                }
                const inboxId = normalizeAccountId(body.inboxId);
                if (!inboxId) {
                    return { response: jsonResponse({ ok: false, error: "inboxId es obligatorio." }, { status: 400 }) };
                }
                const notice = body.notice === "off_hours" ? "off_hours" : body.notice === "bot_off" ? "bot_off" : null;
                if (!notice) {
                    return { response: jsonResponse({ ok: false, error: "notice debe ser off_hours o bot_off." }, { status: 400 }) };
                }
                if (typeof body.enabled !== "boolean") {
                    return { response: jsonResponse({ ok: false, error: "enabled debe ser verdadero o falso." }, { status: 400 }) };
                }
                const enabled = body.enabled;
                const access = await resolveOrgChatwootAccess(supabase, profile.organizationId);
                if (!access) {
                    return { response: jsonResponse({ ok: false, error: "Tu cuenta de Chatwoot todavía no está activada." }, { status: 409 }) };
                }
                const column = notice === "off_hours" ? "off_hours_notice_enabled" : "bot_off_notice_enabled";
                // Las dos columnas son de la migración 20261215120000; los tipos generados las conocen cuando llega a producción.
                // deno-lint-ignore no-explicit-any
                const store = supabase as unknown as { from: (table: string) => any };
                const { data: previous } = await store
                    .from("organization_channel_bot_settings")
                    .select(column)
                    .eq("organization_id", profile.organizationId)
                    .eq("chatwoot_account_id", access.accountId)
                    .eq("chatwoot_inbox_id", inboxId)
                    .maybeSingle();
                const previousEnabled = typeof previous?.[column] === "boolean"
                    ? previous[column] as boolean
                    : notice === "off_hours"
                        ? DEFAULT_CHANNEL_NOTICE_SETTINGS.offHoursNoticeEnabled
                        : DEFAULT_CHANNEL_NOTICE_SETTINGS.botOffNoticeEnabled;
                const { error: saveError } = await store
                    .from("organization_channel_bot_settings")
                    .upsert({
                        organization_id: profile.organizationId,
                        chatwoot_account_id: access.accountId,
                        chatwoot_inbox_id: inboxId,
                        [column]: enabled,
                        updated_at: new Date().toISOString(),
                        updated_by: profile.userId,
                    }, { onConflict: "organization_id,chatwoot_account_id,chatwoot_inbox_id" });
                if (saveError) throw saveError;
                return {
                    resourceType: "channel",
                    resourceId: String(inboxId),
                    previousValue: { notice, enabled: previousEnabled },
                    newValue: { notice, enabled, channelName: cleanText(body.channelName) || null },
                    response: jsonResponse({ ok: true, inboxId, notice, enabled }),
                };
            });
        }

        // Invitación a WhatsApp del canal «Sitio web» (2026-12-15): mensaje editable + enlace de WhatsApp que el
        // asistente manda UNA vez, en el primer mensaje de cada conversación nueva del widget
        // (`chatwoot-label-webhook`). El dominio valida: solo wa.me o api.whatsapp.com/send, mensaje de hasta 300
        // caracteres y sin HTML. Guardar no toca los demás interruptores del canal.
        if (action === "set_website_whatsapp_invite") {
            return await auditedAction(orgActionAuditCtx(), async () => {
                if (!requireOrgAdmin(profile)) {
                    return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede cambiar la invitación a WhatsApp." }, { status: 403 }) };
                }
                const inboxId = normalizeAccountId(body.inboxId);
                if (!inboxId) {
                    return { response: jsonResponse({ ok: false, error: "inboxId es obligatorio." }, { status: 400 }) };
                }
                const validation = validateWebsiteWhatsAppInvite({
                    enabled: body.enabled,
                    message: body.message,
                    whatsappUrl: body.whatsappUrl,
                });
                if (!validation.ok) {
                    return { response: jsonResponse({ ok: false, error: validation.error }, { status: 400 }) };
                }
                const invite = validation.value;
                const access = await resolveOrgChatwootAccess(supabase, profile.organizationId);
                if (!access) {
                    return { response: jsonResponse({ ok: false, error: "Tu cuenta de Chatwoot todavía no está activada." }, { status: 409 }) };
                }
                const inboxes = await listChatwootInboxes(access.baseUrl, access.accountId, access.apiToken);
                const target = inboxes.find((inbox) => inbox.id === inboxId);
                if (!target || resolveChannelSlug(target.channelType) !== "web_widget") {
                    return { response: jsonResponse({ ok: false, error: "La invitación a WhatsApp solo aplica al canal Sitio web." }, { status: 400 }) };
                }
                // Las tres columnas son de la migración 20261215140000; los tipos generados las conocen cuando llega a producción.
                // deno-lint-ignore no-explicit-any
                const store = supabase as unknown as { from: (table: string) => any };
                const { data: previous } = await store
                    .from("organization_channel_bot_settings")
                    .select("website_whatsapp_invite_enabled, website_whatsapp_invite_message, website_whatsapp_invite_url")
                    .eq("organization_id", profile.organizationId)
                    .eq("chatwoot_account_id", access.accountId)
                    .eq("chatwoot_inbox_id", inboxId)
                    .maybeSingle();
                const { error: saveError } = await store
                    .from("organization_channel_bot_settings")
                    .upsert({
                        organization_id: profile.organizationId,
                        chatwoot_account_id: access.accountId,
                        chatwoot_inbox_id: inboxId,
                        website_whatsapp_invite_enabled: invite.enabled,
                        website_whatsapp_invite_message: invite.message || null,
                        website_whatsapp_invite_url: invite.whatsappUrl || null,
                        updated_at: new Date().toISOString(),
                        updated_by: profile.userId,
                    }, { onConflict: "organization_id,chatwoot_account_id,chatwoot_inbox_id" });
                if (saveError) throw saveError;
                return {
                    resourceType: "channel",
                    resourceId: String(inboxId),
                    previousValue: {
                        enabled: previous?.website_whatsapp_invite_enabled === true,
                        whatsappUrl: typeof previous?.website_whatsapp_invite_url === "string" ? previous.website_whatsapp_invite_url : null,
                    },
                    newValue: { enabled: invite.enabled, whatsappUrl: invite.whatsappUrl || null, channelName: cleanText(body.channelName) || null },
                    response: jsonResponse({ ok: true, inboxId, invite }),
                };
            });
        }

        // Facebook, Instagram, TikTok y WhatsApp Embedded Signup no se crean
        // por API: Chatwoot exige su propio OAuth. "prepare" entrega un enlace
        // que ya deja al navegador con sesión activa en la cuenta administradora
        // que Simplia ya tiene en ese Chatwoot (SSO de Platform API en
        // self-hosted, sin password; esa misma cuenta reutilizada/elevada como
        // agente en Cloud — nunca se crea un agente nuevo) y devuelve el enlace
        // real a Chatwoot; "claim" relee los inboxes al volver y reclama los
        // nuevos.
        if (action === "prepare_channel_oauth_handoff") {
            return await auditedAction(orgActionAuditCtx(), async () => {
                if (!requireOrgAdmin(profile)) {
                    return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede conectar canales." }, { status: 403 }) };
                }
                const slug = cleanText(body.channelType) as ChannelSlug;
                if (!OAUTH_HANDOFF_SLUGS.has(slug)) {
                    return { response: jsonResponse({ ok: false, error: "Ese canal no usa este mecanismo de conexión." }, { status: 400 }) };
                }
                const handoffGate = profile.isPlatformAdmin ? null : await enforceChannelPlanGate(supabase, profile.organizationId, slug);
                if (handoffGate) return { response: handoffGate };

                const access = await resolveOrgChatwootAccess(supabase, profile.organizationId);
                if (!access) {
                    return { response: jsonResponse({ ok: false, error: "Tu cuenta de Chatwoot todavía no está activada." }, { status: 409 }) };
                }
                if (!isOauthHandoffReady(access, slug)) {
                    return {
                        response: jsonResponse({
                            ok: false,
                            error: "Este canal todavía no está habilitado para tu cuenta. Escríbenos desde Ayuda para activarlo.",
                        }, { status: 409 }),
                    };
                }
                // Reutiliza SIEMPRE la cuenta administradora que Simplia ya
                // tiene en este Chatwoot (la misma con la que se aprovisionaron
                // etiquetas/atributos/webhooks al activar) — nunca se crea un
                // agente nuevo por conexión ni se liga a quien pulsó el botón.
                const adminEmail = access.adminEmail;
                if (!adminEmail) {
                    return {
                        response: jsonResponse({
                            ok: false,
                            error: "Falta configurar el correo del administrador de Chatwoot de este negocio. Escríbenos desde Ayuda.",
                        }, { status: 409 }),
                    };
                }

                // Self-hosted: SSO de Platform API, sin password — Chatwoot
                // documenta esto como exclusivo de self-hosted (no existe para
                // Cloud compartido).
                if (access.isSelfHosted) {
                    const { data: platformApiKeyValue } = await supabase.rpc("get_organization_secret", {
                        p_organization_id: profile.organizationId,
                        p_secret_key: "chatwoot_platform_api_key",
                    });
                    const platformApiKey = cleanText(platformApiKeyValue);
                    if (!platformApiKey) {
                        return {
                            response: jsonResponse({
                                ok: false,
                                error: "Falta configurar el acceso de Platform API de esta instancia de Chatwoot. Escríbenos desde Ayuda.",
                            }, { status: 409 }),
                        };
                    }
                    const platformUser = await ensurePlatformUser(access.baseUrl, platformApiKey, adminEmail);
                    const ssoUrl = await getPlatformSsoLoginUrl(access.baseUrl, platformApiKey, platformUser.id);
                    return {
                        resourceType: "channel_oauth_handoff",
                        resourceId: slug,
                        newValue: { mechanism: "platform_sso", adminEmail },
                        response: jsonResponse({
                            ok: true,
                            inboxWizardUrl: ssoUrl,
                            agentEmail: adminEmail,
                            isNewAgent: false,
                        }),
                    };
                }

                // Cloud: no hay Platform API. Se asegura que esa cuenta
                // administradora ya sea agente de ESTE account (puede no
                // serlo si Simplia nunca la añadió a este sub-account en
                // particular) y se queda como administrador de forma
                // permanente — nunca se degrada ni se crea una cuenta nueva
                // en conexiones futuras.
                let agent = await findChatwootAgentByEmail(access.baseUrl, access.accountId, access.apiToken, adminEmail);
                let isNewAgent = false;
                if (!agent) {
                    agent = await createChatwootAgent(access.baseUrl, access.accountId, access.apiToken, {
                        name: adminEmail,
                        email: adminEmail,
                        role: "administrator",
                    });
                    isNewAgent = true;
                } else if (agent.role !== "administrator") {
                    agent = await updateChatwootAgentRole(access.baseUrl, access.accountId, access.apiToken, agent.id, "administrator");
                }

                // Cloud no tiene SSO sin password (ver §2.2 del runbook): quien
                // conecta -- el propio negocio, no solo Simplia -- puede
                // necesitar escribirlo a mano la primera vez que Chatwoot
                // reta el login en un navegador nuevo. Se entrega listo para
                // copiar/pegar en vez de obligar a un paso asistido por
                // Simplia en cada negocio/navegador nuevo -- decisión
                // explícita del negocio (2026-10-13): esa cuenta de Chatwoot
                // solo contiene los datos de ESTE negocio, que ya controla
                // todo lo que representa desde su propio dashboard.
                const { data: adminPasswordValue } = await supabase.rpc("get_organization_secret", {
                    p_organization_id: profile.organizationId,
                    p_secret_key: "chatwoot_admin_password",
                });
                const adminPasswordForDisplay = cleanText(adminPasswordValue) || null;

                return {
                    resourceType: "channel_oauth_handoff",
                    resourceId: slug,
                    newValue: { mechanism: "cloud_admin_login", adminEmail, isNewAgent },
                    response: jsonResponse({
                        ok: true,
                        inboxWizardUrl: buildInboxWizardUrl(access.baseUrl, access.accountId),
                        agentEmail: adminEmail,
                        adminPasswordForDisplay,
                        isNewAgent,
                    }),
                };
            });
        }

        if (action === "claim_channel_oauth_handoff") {
            return await auditedAction(orgActionAuditCtx(), async () => {
                if (!requireOrgAdmin(profile)) {
                    return { response: jsonResponse({ ok: false, error: "Solo el administrador del negocio puede conectar canales." }, { status: 403 }) };
                }
                const slug = cleanText(body.channelType) as ChannelSlug;
                if (!OAUTH_HANDOFF_SLUGS.has(slug)) {
                    return { response: jsonResponse({ ok: false, error: "Ese canal no usa este mecanismo de conexión." }, { status: 400 }) };
                }
                const access = await resolveOrgChatwootAccess(supabase, profile.organizationId);
                if (!access) {
                    return { response: jsonResponse({ ok: false, error: "Tu cuenta de Chatwoot todavía no está activada." }, { status: 409 }) };
                }

                const inboxes = await listChatwootInboxes(access.baseUrl, access.accountId, access.apiToken);
                const { data: provenanceRows } = await supabase
                    .from("organization_channels")
                    .select("chatwoot_inbox_id")
                    .eq("organization_id", profile.organizationId)
                    .eq("chatwoot_account_id", access.accountId);
                const provenanceInboxIds = new Set(((provenanceRows ?? []) as UnknownRecord[]).map((row) => Number(row.chatwoot_inbox_id)));

                const newlyFound = inboxes.filter((inbox) =>
                    resolveChannelSlug(inbox.channelType) === slug && !provenanceInboxIds.has(inbox.id));

                if (newlyFound.length) {
                    const { error: insertError } = await supabase.from("organization_channels").insert(
                        newlyFound.map((inbox) => ({
                            organization_id: profile.organizationId,
                            chatwoot_account_id: access.accountId,
                            chatwoot_inbox_id: inbox.id,
                            channel_type: slug,
                            created_by: profile.userId,
                        })),
                    );
                    if (insertError) throw new Error(insertError.message);
                    for (const inbox of newlyFound) {
                        await seedNewChannelNoticeSettings(supabase, {
                            organizationId: profile.organizationId,
                            chatwootAccountId: access.accountId,
                            inboxId: inbox.id,
                            userId: profile.userId,
                        });
                        const agentIds = await listChatwootAgentIds(access.baseUrl, access.accountId, access.apiToken);
                        await assignInboxAgents(access.baseUrl, access.accountId, access.apiToken, inbox.id, agentIds);
                    }
                }

                // No se degrada ningún rol: la cuenta administradora que se usó
                // para conectar es la MISMA que Simplia ya tiene siempre en
                // este Chatwoot (self-hosted no crea agente alguno — usa SSO de
                // Platform API; Cloud la deja de administrador para siempre),
                // así que no hay ninguna ventana de privilegio temporal que cerrar.

                return {
                    resourceType: "channel_oauth_handoff",
                    resourceId: slug,
                    newValue: { claimedCount: newlyFound.length },
                    response: jsonResponse({
                        ok: true,
                        claimed: newlyFound.map((inbox) => ({ id: inbox.id, name: inbox.name, channelType: slug })),
                    }),
                };
            });
        }

        // ------------------------------------------------------------------
        // Internal portal actions (Simplia staff only)
        // ------------------------------------------------------------------
        if (action.startsWith("admin_")) {
            if (!profile.isPlatformAdmin) {
                return jsonResponse({ ok: false, error: "Solo el equipo de Simplia puede usar esta acción." }, { status: 403 });
            }
            try {
                requireCapabilityForAction(await resolveEffectiveCapabilities(supabase, profile.userId), action, ORG_INTEGRATIONS_ACTION_CAPABILITIES);
            } catch (capabilityError) {
                const message = capabilityError instanceof Error ? capabilityError.message : "Tu rol interno no tiene permiso para esta acción.";
                return jsonResponse({ ok: false, error: message }, { status: 403 });
            }
        }

        if (action === "admin_search_contact_purge_candidates") {
            const query = cleanText(body.query);
            const offset = Math.max(0, Math.trunc(Number(body.offset) || 0));
            if (query.length === 1) {
                return jsonResponse({ ok: false, error: "Escribe al menos 2 caracteres o un ID completo." }, { status: 400 });
            }
            if (!adminViewOrganizationId || profile.organizationId !== adminViewOrganizationId) {
                return jsonResponse({ ok: false, error: "Entra primero al negocio desde Entrar como administrador." }, { status: 403 });
            }
            const pageSize = 20;
            const { data, error } = await supabase.rpc("admin_search_contact_purge_candidates" as never, {
                p_organization_id: profile.organizationId,
                p_query: query,
                p_limit: pageSize + 1,
                p_offset: offset,
            } as never);
            if (error) throw new Error(error.message);
            const rows = (data ?? []) as UnknownRecord[];
            const hasMore = rows.length > pageSize;
            return jsonResponse({
                ok: true,
                items: rows.slice(0, pageSize),
                nextOffset: hasMore ? offset + pageSize : null,
            });
        }

        if (action === "admin_preview_contact_purge") {
            const chatwootContactId = normalizeContactId(body.chatwootContactId);
            if (!adminViewOrganizationId || profile.organizationId !== adminViewOrganizationId) {
                return jsonResponse({ ok: false, error: "Entra primero al negocio desde Entrar como administrador." }, { status: 403 });
            }
            if (!chatwootContactId) {
                return jsonResponse({ ok: false, error: "chatwootContactId es obligatorio." }, { status: 400 });
            }
            const { data, error } = await supabase.rpc("preview_contact_purge" as never, {
                p_organization_id: profile.organizationId,
                p_chatwoot_contact_id: chatwootContactId,
            } as never);
            if (error) throw new Error(error.message);
            const { data: profileData, error: profileError } = await supabase.rpc("get_contact_purge_profile" as never, {
                p_organization_id: profile.organizationId,
                p_chatwoot_contact_id: chatwootContactId,
            } as never);
            if (profileError) throw new Error(profileError.message);
            const purgeProfile = (profileData ?? {}) as UnknownRecord;
            return jsonResponse({
                ok: true,
                preview: {
                    ...((data ?? {}) as UnknownRecord),
                    leadProfile: purgeProfile.leadProfile ?? null,
                    latestConversation: purgeProfile.latestConversation ?? null,
                },
            });
        }

        if (action === "admin_execute_contact_purge") {
            const chatwootContactId = normalizeContactId(body.chatwootContactId);
            const confirmation = cleanText(body.confirmation);
            const stepUpChallengeId = cleanText(body.stepUpChallengeId);
            const reason = cleanText(body.reason);
            if (!adminViewOrganizationId || profile.organizationId !== adminViewOrganizationId) {
                return jsonResponse({ ok: false, error: "Entra primero al negocio desde Entrar como administrador." }, { status: 403 });
            }
            if (!chatwootContactId) {
                return jsonResponse({ ok: false, error: "El contacto de destino es inválido." }, { status: 400 });
            }
            const organizationId = profile.organizationId;
            if (confirmation !== `BORRAR ${chatwootContactId}`) {
                return jsonResponse({ ok: false, error: `Escribe exactamente BORRAR ${chatwootContactId}.` }, { status: 400 });
            }
            if (!stepUpChallengeId) {
                return jsonResponse({ ok: false, error: "Falta la reautenticación reforzada para esta acción." }, { status: 400 });
            }
            if (reason.length < 10) {
                return jsonResponse({ ok: false, error: "Explica el motivo del borrado con al menos 10 caracteres." }, { status: 400 });
            }

            const { data: previewValue, error: previewError } = await supabase.rpc("preview_contact_purge" as never, {
                p_organization_id: organizationId,
                p_chatwoot_contact_id: chatwootContactId,
            } as never);
            if (previewError) throw new Error(previewError.message);
            const preview = (previewValue ?? {}) as UnknownRecord;
            if (preview.contactExists !== true) {
                return jsonResponse({ ok: false, error: "El contacto ya no existe en este negocio." }, { status: 404 });
            }
            if (preview.blockedByFinancialRecords === true) {
                return jsonResponse({
                    ok: false,
                    error: "Este contacto tiene pagos finalizados o documentos emitidos. El borrado operativo está bloqueado para no destruir registros contables.",
                }, { status: 409 });
            }

            const resourceId = `${organizationId}:${chatwootContactId}`;
            const approvalPayload = { organizationId, chatwootContactId };
            await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, {
                actionType: "purge_contact",
                resourceType: "chatwoot_contact",
                resourceId,
                payload: approvalPayload,
            });
            const result = await executeContactPurge(
                supabase,
                approvalPayload,
                profile.userId,
                reason,
            );
            return jsonResponse({ ok: true, purged: true, result });
        }

        if (action === "admin_list_trials") {
            const { data: trials, error: trialsError } = await supabase
                .from("organization_trials")
                .select("*, organizations(name)")
                .order("created_at", { ascending: false });
            if (trialsError) throw new Error(trialsError.message);
            const trialRows = (trials ?? []) as UnknownRecord[];
            const organizationIds = trialRows.map((row) => cleanText(row.organization_id)).filter(Boolean);
            const { data: checkouts } = organizationIds.length
                ? await supabase
                    .from("checkout_intents")
                    .select("organization_id,status,created_at,payment_intents(status)")
                    .eq("checkout_kind", "trial_conversion")
                    .in("organization_id", organizationIds)
                    .order("created_at", { ascending: false })
                : { data: [] as UnknownRecord[] };
            // projectId/chatwootConfigured habilitan «Ver onboarding» y «Entrar como
            // administrador». El tipo del frontend ya los esperaba, pero esta acción nunca
            // los devolvía y los dos botones quedaban deshabilitados en toda prueba (2026-10-27).
            const { data: trialProjects } = organizationIds.length
                ? await supabase.schema("bre").from("projects")
                    .select("id,organization_id,created_at")
                    .in("organization_id", organizationIds)
                    .order("created_at", { ascending: false })
                : { data: [] as UnknownRecord[] };
            const items = await Promise.all(trialRows.map(async (trial) => {
                const organizationId = cleanText(trial.organization_id);
                const latestCheckout = ((checkouts ?? []) as UnknownRecord[])
                    .find((checkout) => cleanText(checkout.organization_id) === organizationId);
                const project = ((trialProjects ?? []) as UnknownRecord[])
                    .find((row) => cleanText(row.organization_id) === organizationId);
                const { data: chatwootTokenSet } = await supabase.rpc("has_organization_secret", {
                    p_organization_id: organizationId,
                    p_secret_key: "chatwoot_api_token",
                });
                return {
                    organizationId,
                    organizationName: cleanText((trial.organizations as UnknownRecord | null)?.name) || "Negocio sin nombre",
                    adminEmail: await getOrganizationOwnerEmail(supabase, organizationId),
                    status: cleanText(trial.status),
                    onboardingStartedAt: trial.onboarding_started_at ?? null,
                    onboardingDueAt: trial.onboarding_due_at ?? null,
                    activationRequestedAt: trial.activation_requested_at ?? null,
                    trialStartedAt: trial.trial_started_at ?? null,
                    trialEndsAt: trial.trial_ends_at ?? null,
                    paymentGraceEndsAt: trial.payment_grace_ends_at ?? null,
                    convertedAt: trial.converted_at ?? null,
                    cleanupStartedAt: trial.cleanup_started_at ?? null,
                    latestCheckout: latestCheckout ?? null,
                    projectId: project ? cleanText(project.id) : null,
                    chatwootConfigured: Boolean(chatwootTokenSet),
                };
            }));
            return jsonResponse({ ok: true, items });
        }

        if (action === "admin_extend_onboarding") {
            const targetOrganizationId = cleanText(body.targetOrganizationId);
            const hours = Math.max(1, Math.min(720, Number(body.hours ?? 24)));
            if (!targetOrganizationId) {
                return jsonResponse({ ok: false, error: "targetOrganizationId es obligatorio." }, { status: 400 });
            }
            const { data: currentTrial, error: currentTrialError } = await supabase
                .from("organization_trials")
                .select("onboarding_due_at,trial_started_at,status")
                .eq("organization_id", targetOrganizationId)
                .maybeSingle();
            if (currentTrialError) throw new Error(currentTrialError.message);
            if (
                !currentTrial ||
                (currentTrial as UnknownRecord).trial_started_at ||
                ["converted", "cleanup_pending"].includes(cleanText((currentTrial as UnknownRecord).status))
            ) {
                throw new Error("La prueba no admite extensión de onboarding.");
            }
            const currentDue = new Date(cleanText((currentTrial as UnknownRecord).onboarding_due_at) || Date.now()).getTime();
            const { data, error } = await supabase
                .from("organization_trials")
                .update({
                    status: "onboarding",
                    onboarding_due_at: new Date(
                        Math.max(Date.now(), Number.isFinite(currentDue) ? currentDue : Date.now()) +
                        hours * 60 * 60 * 1000,
                    ).toISOString(),
                    extended_at: new Date().toISOString(),
                    extended_by: profile.userId,
                })
                .eq("organization_id", targetOrganizationId)
                .is("trial_started_at", null)
                .not("status", "in", "(converted,cleanup_pending)")
                .select("onboarding_due_at")
                .maybeSingle();
            if (error) throw new Error(error.message);
            if (!data) throw new Error("La prueba no admite extensión de onboarding.");
            return jsonResponse({ ok: true, onboardingDueAt: data.onboarding_due_at });
        }

        if (action === "admin_reactivate_trial") {
            const targetOrganizationId = cleanText(body.targetOrganizationId);
            const rawEmail = cleanText(body.email).toLowerCase();
            if (!targetOrganizationId && rawEmail) {
                const normalizedEmail = normalizeAntiAbuseEmail(rawEmail);
                if (!normalizedEmail) throw new Error("El correo no es válido.");
                const fingerprint = await trialEmailFingerprint(normalizedEmail.normalized);
                const { data: registry, error: registryError } = await supabase
                    .from("trial_identity_registry")
                    .select("id,organization_id,metadata")
                    .eq("email_fingerprint", fingerprint)
                    .maybeSingle();
                if (registryError) throw new Error(registryError.message);
                if (!registry) throw new Error("No existe un historial de prueba para este correo.");
                if (cleanText((registry as UnknownRecord).organization_id)) {
                    throw new Error("Este correo todavía tiene organización; reactívala desde su fila.");
                }
                const metadata = ((registry as UnknownRecord).metadata ?? {}) as UnknownRecord;
                const { error: overrideError } = await supabase
                    .from("trial_identity_registry")
                    .update({
                        state: "admin_reactivated",
                        admin_override_at: new Date().toISOString(),
                        admin_override_by: profile.userId,
                        last_outcome: "new_registration_authorized",
                        metadata: { ...metadata, allow_next_registration: true, pii_stored: false },
                    })
                    .eq("id", cleanText((registry as UnknownRecord).id));
                if (overrideError) throw new Error(overrideError.message);
                await supabase.from("trial_lifecycle_events").insert({
                    identity_fingerprint: fingerprint,
                    event_name: "admin_registration_override_granted",
                    details: { pii_stored: false },
                });
                return jsonResponse({ ok: true, registrationOverrideGranted: true });
            }
            if (!targetOrganizationId) {
                return jsonResponse({ ok: false, error: "targetOrganizationId o email es obligatorio." }, { status: 400 });
            }
            const { data: setting } = await supabase
                .from("billing_settings")
                .select("value")
                .eq("key", "free_trial")
                .maybeSingle();
            const onboardingHours = Number(
                ((setting as UnknownRecord | null)?.value as UnknownRecord | undefined)?.onboarding_hours ?? 168,
            );
            const startedAt = new Date();
            const { data: trial, error } = await supabase
                .from("organization_trials")
                .update({
                    status: "onboarding",
                    onboarding_started_at: startedAt.toISOString(),
                    onboarding_due_at: new Date(startedAt.getTime() + onboardingHours * 60 * 60 * 1000).toISOString(),
                    activation_requested_at: null,
                    cleanup_started_at: null,
                    extended_at: startedAt.toISOString(),
                    extended_by: profile.userId,
                })
                .eq("organization_id", targetOrganizationId)
                .is("trial_started_at", null)
                .not("status", "in", "(converted,cleanup_pending)")
                .select("email_fingerprint,onboarding_due_at")
                .maybeSingle();
            if (error) throw new Error(error.message);
            if (!trial) throw new Error("La prueba no se puede reactivar.");
            await supabase
                .from("trial_identity_registry")
                .update({
                    state: "admin_reactivated",
                    admin_override_at: startedAt.toISOString(),
                    admin_override_by: profile.userId,
                    last_outcome: "onboarding_reactivated",
                })
                .eq("email_fingerprint", cleanText((trial as UnknownRecord).email_fingerprint));
            return jsonResponse({ ok: true, onboardingDueAt: (trial as UnknownRecord).onboarding_due_at });
        }

        if (action === "admin_retry_trial_activation") {
            const targetOrganizationId = cleanText(body.targetOrganizationId);
            if (!targetOrganizationId) {
                return jsonResponse({ ok: false, error: "targetOrganizationId es obligatorio." }, { status: 400 });
            }
            await assertTrialActivationReady(supabase, supabaseUrl, targetOrganizationId);
            const trial = await syncAndStartTrial(supabase, supabaseUrl, serviceRoleKey, targetOrganizationId);
            try {
                const ownerEmail = await getOrganizationOwnerEmail(supabase, targetOrganizationId);
                if (hasEmailCredentials() && ownerEmail && trial?.trialEndsAt) {
                    const { data: organization } = await supabase
                        .from("organizations")
                        .select("name")
                        .eq("id", targetOrganizationId)
                        .maybeSingle();
                    const organizationName = cleanText((organization as UnknownRecord | null)?.name) || "tu negocio";
                    const appBaseUrl = resolveAppBaseUrl();
                    await sendSimpliaEmail({
                        role: "default",
                        to: [ownerEmail],
                        subject: `Tu prueba ya comenzó — ${organizationName}`,
                        html: renderSimpliaEmail({
                            templateId: "TRL-STARTED",
                            audience: "customer",
                            preheader: "Tu dashboard está listo y la prueba ya está en curso.",
                            eyebrow: "PRUEBA ACTIVA",
                            brandMode: "customer",
                            title: "Tu dashboard está activo",
                            paragraphsHtml: [
                                `La sincronización inicial de <strong>${organizationName}</strong> terminó correctamente.`,
                                `Tu prueba termina exactamente el <strong>${new Date(cleanText(trial.trialEndsAt)).toLocaleString("es-EC", { timeZone: "America/Guayaquil" })}</strong>.`,
                            ],
                            ...(appBaseUrl ? { cta: { label: "Entrar a mi dashboard", url: `${appBaseUrl}/login` } } : {}),
                        }),
                    });
                }
            } catch (emailError) {
                console.error("No se pudo enviar el correo tras reintentar la activación:", emailError);
            }
            return jsonResponse({ ok: true, trial });
        }

        if (action === "admin_purge_trial") {
            const targetOrganizationId = cleanText(body.targetOrganizationId);
            const confirmName = cleanText(body.confirmName);
            const { data: organization } = await supabase
                .from("organizations")
                .select("name")
                .eq("id", targetOrganizationId)
                .maybeSingle();
            if (!organization || cleanText((organization as UnknownRecord).name) !== confirmName) {
                return jsonResponse({ ok: false, error: "La confirmación no coincide con el nombre del negocio." }, { status: 400 });
            }
            const cleanupResponse = await fetch(`${supabaseUrl}/functions/v1/cleanup-expired-trials`, {
                method: "POST",
                headers: {
                    ...supabaseKeyHeaders(serviceRoleKey),
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    organization_id: targetOrganizationId,
                    force_admin: true,
                    requested_by: profile.userId,
                }),
            });
            const cleanupPayload = await cleanupResponse.json().catch(() => ({})) as UnknownRecord;
            if (!cleanupResponse.ok || cleanupPayload.ok !== true) {
                throw new Error(errorMessage(cleanupPayload.error ?? "No se pudo purgar la prueba."));
            }
            return jsonResponse({ ok: true, result: cleanupPayload });
        }

        if (action === "admin_list_pending_activations") {
            const bre = supabase.schema("bre");
            const { data: projects, error: projectsError } = await bre
                .from("projects")
                .select("id, name, organization_id, operational_completed_at")
                .eq("status", "ready_for_technical_review")
                .order("operational_completed_at", { ascending: true });
            if (projectsError) throw new Error(projectsError.message);

            const items: UnknownRecord[] = [];
            for (const project of (projects ?? []) as UnknownRecord[]) {
                const organizationId = cleanText(project.organization_id);
                if (!organizationId) continue;

                const [
                    { data: org },
                    ownerEmail,
                    { data: reviewRow },
                    orgStatus,
                    { data: trialState },
                    { data: lastActivationFailure },
                ] = await Promise.all([
                    supabase.from("organizations").select("name, metadata").eq("id", organizationId).maybeSingle(),
                    getOrganizationOwnerEmail(supabase, organizationId),
                    bre.from("technical_review_queue")
                        .select("review_status")
                        .eq("project_id", project.id)
                        .order("created_at", { ascending: false })
                        .limit(1)
                        .maybeSingle(),
                    getStatusForOrg(supabase, supabaseUrl, organizationId),
                    supabase
                        .from("organization_trials")
                        .select("status,activation_requested_at,trial_started_at")
                        .eq("organization_id", organizationId)
                        .maybeSingle(),
                    supabase
                        .from("trial_lifecycle_events")
                        .select("created_at")
                        .eq("organization_id", organizationId)
                        .eq("event_name", "activation_sync_failed")
                        .order("created_at", { ascending: false })
                        .limit(1)
                        .maybeSingle(),
                ]);

                // A saved token only means that technical work began. Trial
                // activations stay visible until the initial sync actually
                // starts the 120-hour trial. Legacy (non-trial) activations
                // keep their previous token-based completion rule.
                const typedTrial = (trialState as UnknownRecord | null);
                const orgMetadata = (((org as UnknownRecord | null)?.metadata ?? {}) as UnknownRecord);
                const activationRequested = typedTrial
                    ? Boolean(typedTrial.activation_requested_at)
                    : Boolean(orgMetadata.activation_requested_at);
                if (!activationRequested) {
                    continue;
                }
                if (
                    (typedTrial?.trial_started_at)
                    || ["trial_active", "converted"].includes(cleanText(typedTrial?.status))
                    || (!typedTrial && orgStatus.chatwootConfigured)
                ) {
                    continue;
                }

                items.push({
                    organizationId,
                    organizationName: cleanText((org as UnknownRecord | null)?.name) || "Negocio sin nombre",
                    projectId: project.id,
                    projectName: cleanText(project.name),
                    adminEmail: ownerEmail,
                    completedAt: project.operational_completed_at ?? null,
                    reviewStatus: cleanText((reviewRow as UnknownRecord | null)?.review_status) || "pending_review",
                    isTrial: Boolean(typedTrial),
                    // En trial la key del bot la carga Simplia al activar; en
                    // altas pagadas debe venir del cliente. Correo y avisos son
                    // opcionales desde 2026-10-26.
                    clientIntegrationsReady: Boolean(typedTrial || orgStatus.openaiBotConfigured),
                    schedulingIntegrationConnected: isSchedulingIntegrationSatisfied(orgStatus, orgStatus.operationalObjective),
                    // Informativo para Simplia: si el negocio dejó Meta listo en
                    // el onboarding, se copiará a cw.* al guardar Chatwoot.
                    metaAdsConfigured: orgStatus.metaAdsConfigured,
                    metaCapiConfigured: orgStatus.metaCapiConfigured,
                    chatwootCredentialSaved: orgStatus.chatwootConfigured,
                    // Clave del bot: la puso el negocio. Clave de la app: la
                    // pone Simplia en este mismo formulario de activación.
                    openaiBotConfigured: orgStatus.openaiBotConfigured,
                    openaiAppConfigured: orgStatus.openaiAppConfigured,
                    webhookConfigured: orgStatus.webhookConfigured,
                    lastActivationFailedAt: (lastActivationFailure as UnknownRecord | null)?.created_at ?? null,
                });
            }

            return jsonResponse({ ok: true, items });
        }

        if (action === "admin_get_status") {
            const targetOrganizationId = cleanText(body.targetOrganizationId);
            if (!targetOrganizationId) {
                return jsonResponse({ ok: false, error: "targetOrganizationId es obligatorio." }, { status: 400 });
            }
            const status = await getStatusForOrg(supabase, supabaseUrl, targetOrganizationId);
            return jsonResponse({ ok: true, status });
        }

        if (action === "admin_save_app_openai_key") {
            const targetOrganizationId = cleanText(body.targetOrganizationId);
            const apiKey = cleanText(body.apiKey);
            if (!targetOrganizationId || !apiKey) {
                return jsonResponse({ ok: false, error: "targetOrganizationId y apiKey son obligatorios." }, { status: 400 });
            }
            if (!apiKey.startsWith("sk-") || apiKey.length < 20) {
                return jsonResponse({ ok: false, error: "La API key de OpenAI no tiene el formato esperado (debe empezar con \"sk-\")." }, { status: 400 });
            }
            const { data: organization } = await supabase
                .from("organizations")
                .select("id")
                .eq("id", targetOrganizationId)
                .maybeSingle();
            if (!organization) return jsonResponse({ ok: false, error: "La organización no existe." }, { status: 404 });

            const { error } = await supabase.rpc("set_organization_secret", {
                p_organization_id: targetOrganizationId,
                p_secret_key: "openai_api_key_app",
                p_secret_value: apiKey,
            });
            if (error) throw new Error(`OpenAI (app): ${error.message}`);
            return jsonResponse({ ok: true });
        }

        // Clave de QA (2026-12-13, pedido del dueño). Opcional y por negocio. La usa el asistente SOLO en las
        // conversaciones marcadas como prueba silenciosa (`simplia_prueba = silenciosa`, la marca que pone el arnés
        // de QA), que es donde antes se gastaba la clave del propio negocio: una corrida sobre Prodeseg o Test 3
        // reales le cobraba al cliente. Sin clave de QA todo sigue igual, cayendo en `openai_api_key_bot`.
        // Quien la elige es `Resolve Business` en n8n (citas y reuniones): ver N8N_WORKFLOW.md.
        if (action === "admin_save_qa_openai_key") {
            const targetOrganizationId = cleanText(body.targetOrganizationId);
            const apiKey = cleanText(body.apiKey);
            if (!targetOrganizationId || !apiKey) {
                return jsonResponse({ ok: false, error: "targetOrganizationId y apiKey son obligatorios." }, { status: 400 });
            }
            if (!apiKey.startsWith("sk-") || apiKey.length < 20) {
                return jsonResponse({ ok: false, error: "La API key de OpenAI no tiene el formato esperado (debe empezar con \"sk-\")." }, { status: 400 });
            }
            const { data: organization } = await supabase
                .from("organizations")
                .select("id")
                .eq("id", targetOrganizationId)
                .maybeSingle();
            if (!organization) return jsonResponse({ ok: false, error: "La organización no existe." }, { status: 404 });

            // Misma prueba que la clave del bot: una clave que OpenAI rechaza no se guarda, y la anterior sigue.
            const keyCheck = await probeOpenAiKey(apiKey);
            if (keyCheck === "invalid_key") {
                return jsonResponse({
                    ok: false,
                    keyCheck,
                    error: "OpenAI rechazó esta API key: no existe, fue revocada o está incompleta. Cópiala de nuevo desde platform.openai.com/api-keys.",
                }, { status: 400 });
            }
            const { error } = await supabase.rpc("set_organization_secret", {
                p_organization_id: targetOrganizationId,
                p_secret_key: "openai_api_key_qa",
                p_secret_value: apiKey,
            });
            if (error) throw new Error(`OpenAI (QA): ${error.message}`);
            return jsonResponse({ ok: true, keyCheck });
        }

        if (action === "admin_remove_qa_openai_key") {
            const targetOrganizationId = cleanText(body.targetOrganizationId);
            if (!targetOrganizationId) {
                return jsonResponse({ ok: false, error: "targetOrganizationId es obligatorio." }, { status: 400 });
            }
            const { error } = await supabase.rpc("delete_organization_secret", {
                p_organization_id: targetOrganizationId,
                p_secret_key: "openai_api_key_qa",
            });
            if (error) throw new Error(`OpenAI (QA): ${error.message}`);
            return jsonResponse({ ok: true });
        }

        if (action === "admin_save_whatsapp_group") {
            const targetOrganizationId = cleanText(body.targetOrganizationId);
            const destination = cleanText(body.destination);
            if (!targetOrganizationId || !destination) {
                return jsonResponse({ ok: false, error: "targetOrganizationId y destination son obligatorios." }, { status: 400 });
            }
            if (!/^https:\/\//i.test(destination)) {
                return jsonResponse({ ok: false, error: "El grupo de WhatsApp debe usar un enlace HTTPS." }, { status: 400 });
            }

            const { data: organization } = await supabase
                .from("organizations")
                .select("id, name")
                .eq("id", targetOrganizationId)
                .maybeSingle();
            if (!organization) return jsonResponse({ ok: false, error: "La organización no existe." }, { status: 404 });

            const { data: currentGroup, error: currentGroupError } = await supabase
                .from("support_channels")
                .select("id")
                .eq("organization_id", targetOrganizationId)
                .eq("channel_type", "whatsapp_group")
                .eq("status", "active")
                .maybeSingle();
            if (currentGroupError) throw new Error(currentGroupError.message);

            const payload = {
                organization_id: targetOrganizationId,
                channel_type: "whatsapp_group",
                label: `Grupo de WhatsApp · ${cleanText((organization as UnknownRecord).name) || "negocio"}`,
                destination,
                status: "active",
                migrated_at: null,
            };
            const query = currentGroup
                ? supabase.from("support_channels").update(payload).eq("id", currentGroup.id)
                : supabase.from("support_channels").insert(payload);
            const { error } = await query;
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true });
        }

        if (action === "admin_remove_whatsapp_group") {
            const targetOrganizationId = cleanText(body.targetOrganizationId);
            if (!targetOrganizationId) {
                return jsonResponse({ ok: false, error: "targetOrganizationId es obligatorio." }, { status: 400 });
            }
            const { error } = await supabase
                .from("support_channels")
                .update({ status: "archived", migrated_at: new Date().toISOString() })
                .eq("organization_id", targetOrganizationId)
                .eq("channel_type", "whatsapp_group")
                .eq("status", "active");
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true });
        }

        if (action === "admin_save_chatwoot_credentials") {
            const targetOrganizationId = cleanText(body.targetOrganizationId);
            const apiToken = cleanText(body.apiToken);
            const accountId = normalizeAccountId(body.accountId);
            const botOpenAiKey = cleanText(body.botOpenAiKey);
            // Clave de OpenAI de la app: la crea Simplia en el Project propio
            // de este cliente (Simplia Leads SaaS - <Negocio>) y cubre reportes + Ajustes -> Bot.
            // Obligatoria SOLO en la primera activación (sin ella el dashboard
            // queda sin IA); al reconectar Chatwoot de un negocio que ya la
            // tiene guardada, se deja vacía y se conserva la existente sin
            // volver a pedirla.
            const appOpenAiKey = cleanText(body.appOpenAiKey);
            if (!targetOrganizationId || !apiToken || !accountId) {
                return jsonResponse({ ok: false, error: "targetOrganizationId, apiToken y accountId son obligatorios." }, { status: 400 });
            }
            if (appOpenAiKey && (!appOpenAiKey.startsWith("sk-") || appOpenAiKey.length < 20)) {
                return jsonResponse({ ok: false, error: "La API key de OpenAI de la app no tiene el formato esperado (debe empezar con \"sk-\")." }, { status: 400 });
            }
            if (botOpenAiKey && (!botOpenAiKey.startsWith("sk-") || botOpenAiKey.length < 20)) {
                return jsonResponse({ ok: false, error: "La API key temporal de OpenAI del bot no tiene el formato esperado (debe empezar con \"sk-\")." }, { status: 400 });
            }

            const { data: org, error: orgError } = await supabase
                .from("organizations")
                .select("name")
                .eq("id", targetOrganizationId)
                .maybeSingle();
            if (orgError) throw new Error(orgError.message);
            if (!org) {
                return jsonResponse({ ok: false, error: "La organización no existe." }, { status: 404 });
            }

            // Solo un negocio EN prueba se activa como demo: pide la clave
            // temporal del bot y, más abajo, arranca su prueba. Una fila
            // `converted` en organization_trials es un negocio que ya paga, y
            // reconectar su Chatwoot no le pide nada de eso (2026-12-12: así
            // fallaban los negocios convertidos al conectarlos en pruebas).
            const isTrialActivation = (await resolveOrgPlanTierOrThrow(supabase, targetOrganizationId)) === "trial";

            if (botOpenAiKey) {
                const { error: botKeyError } = await supabase.rpc("set_organization_secret", {
                    p_organization_id: targetOrganizationId,
                    p_secret_key: "openai_api_key_bot",
                    p_secret_value: botOpenAiKey,
                });
                if (botKeyError) throw new Error(`OpenAI (bot temporal): ${botKeyError.message}`);
                const { error: sourceError } = await (supabase as any)
                    .from("organization_openai_bot_key_state")
                    .upsert({
                        organization_id: targetOrganizationId,
                        key_source: "simplia_trial",
                        updated_by: profile.userId,
                    }, { onConflict: "organization_id" });
                if (sourceError) throw new Error(`Procedencia OpenAI (bot): ${sourceError.message}`);
            } else if (isTrialActivation) {
                const { data: existingBotKey } = await supabase.rpc("get_organization_secret", {
                    p_organization_id: targetOrganizationId,
                    p_secret_key: "openai_api_key_bot",
                });
                if (!existingBotKey) {
                    return jsonResponse({ ok: false, error: "La API key temporal de OpenAI del bot es obligatoria para activar una cuenta demo." }, { status: 400 });
                }
            }

            if (appOpenAiKey) {
                const { error: appKeyError } = await supabase.rpc("set_organization_secret", {
                    p_organization_id: targetOrganizationId,
                    p_secret_key: "openai_api_key_app",
                    p_secret_value: appOpenAiKey,
                });
                if (appKeyError) throw new Error(`OpenAI (app): ${appKeyError.message}`);
            } else {
                const { data: existingAppKey } = await supabase.rpc("get_organization_secret", {
                    p_organization_id: targetOrganizationId,
                    p_secret_key: "openai_api_key_app",
                });
                if (!existingAppKey) {
                    return jsonResponse({ ok: false, error: "La API key de OpenAI de la app es obligatoria para activar el negocio." }, { status: 400 });
                }
            }

            const { webhookUrl, webhookConfigured, warnings } = await saveChatwootCredentialsForOrg(
                supabase, supabaseUrl, targetOrganizationId, chatwootBaseUrl, apiToken, accountId,
            );

            const channelWarnings = await provisionPendingOnboardingChannels(
                supabase,
                targetOrganizationId,
                profile.userId,
                { baseUrl: chatwootBaseUrl, accountId, apiToken },
            );
            warnings.push(...channelWarnings);

            // El cliente PUDO guardar su Meta durante el onboarding en staging
            // (la cuenta de Chatwoot no existía todavía). Ahora que existe, se
            // copia a las tablas reales, keyed por NEGOCIO (nunca por account_id:
            // dos Chatwoot self-hosted pueden compartir la cuenta 1, incidente 2026-09-24).
            //
            // Meta es opcional (SL-PMO-014): que no haya nada en staging es un
            // caso normal y no genera ni advertencia ni error. Lo que sí se
            // avisa es una configuración A MEDIAS, porque suele significar que
            // el negocio empezó y se quedó a mitad, y desde /integraciones
            // puede terminarla.
            let metaCopySucceeded = true;
            try {
                const pendingMeta = await getPendingMetaConfig(supabase, targetOrganizationId);
                const hasStagedToken = Boolean(cleanText(pendingMeta?.access_token));
                const hasStagedAds = Boolean(cleanText(pendingMeta?.ad_account_id));
                const hasStagedCapi = Boolean(cleanText(pendingMeta?.dataset_id));
                if (hasStagedToken && hasStagedAds !== hasStagedCapi) {
                    warnings.push(
                        `Configuración Meta parcial en el onboarding: solo ${hasStagedAds ? "Meta Ads Insights" : "Meta CAPI"}. `
                        + "El negocio puede completarla desde Integraciones cuando quiera.",
                    );
                }
                const cw = supabase.schema("cw");
                if (cleanText(pendingMeta?.ad_account_id) && cleanText(pendingMeta?.access_token)) {
                    const { error: adsError } = await cw.from("meta_ads_configs").upsert({
                        organization_id: targetOrganizationId,
                        account_id: accountId,
                        ad_account_id: cleanText(pendingMeta!.ad_account_id),
                        access_token: cleanText(pendingMeta!.access_token),
                        token_last_four: cleanText(pendingMeta!.access_token).slice(-4),
                        enabled: true,
                        configured_at: new Date().toISOString(),
                    }, { onConflict: "organization_id" });
                    if (adsError) throw new Error(`Meta Ads: ${adsError.message}`);
                }
                if (cleanText(pendingMeta?.dataset_id) && cleanText(pendingMeta?.access_token)) {
                    const pendingEventSourceUrl = normalizeMetaEventSourceUrl(pendingMeta!.event_source_url);
                    if (!pendingEventSourceUrl) throw new Error("El sitio web de Meta CAPI no es válido; revísalo en Integraciones.");
                    // Si el negocio dejo su cuenta de WhatsApp en el onboarding, aqui se resuelve
                    // su conjunto de datos de mensajeria: es el momento en que ya existe el token
                    // y la cuenta de Chatwoot. Que falle no debe tumbar la activacion, asi que
                    // solo se avisa; desde Integraciones se puede reintentar guardando de nuevo.
                    const whatsappBusinessAccountId = cleanText(pendingMeta!.whatsapp_business_account_id);
                    let messagingDatasetId = "";
                    if (whatsappBusinessAccountId) {
                        const resolved = await ensureMessagingDataset({
                            accessToken: cleanText(pendingMeta!.access_token),
                            whatsappBusinessAccountId,
                        });
                        messagingDatasetId = resolved.datasetId;
                        if (!resolved.datasetId && resolved.error) {
                            warnings.push(`Atribucion de WhatsApp: ${resolved.error}`);
                        }
                    }
                    const { error: capiError } = await cw.from("meta_capi_configs").upsert({
                        organization_id: targetOrganizationId,
                        account_id: accountId,
                        dataset_id: cleanText(pendingMeta!.dataset_id),
                        access_token: cleanText(pendingMeta!.access_token),
                        token_last_four: cleanText(pendingMeta!.access_token).slice(-4),
                        event_source_url: pendingEventSourceUrl,
                        system_name: cleanText(pendingMeta!.system_name) || "Simplia Leads",
                        whatsapp_business_account_id: whatsappBusinessAccountId,
                        messaging_dataset_id: messagingDatasetId,
                        enabled: true,
                        configured_at: new Date().toISOString(),
                    }, { onConflict: "organization_id" });
                    if (capiError) throw new Error(`Meta CAPI: ${capiError.message}`);
                }
            } catch (metaCopyError) {
                metaCopySucceeded = false;
                warnings.push(`Copia de configuración Meta: ${errorMessage(metaCopyError)}`);
            }

            // Activation implies the technical review is done for this org's
            // projects still sitting in the queue.
            const bre = supabase.schema("bre");
            const { data: orgProjects } = await bre
                .from("projects")
                .select("id")
                .eq("organization_id", targetOrganizationId)
                .eq("status", "ready_for_technical_review");
            const projectIds = ((orgProjects ?? []) as UnknownRecord[]).map((row) => row.id).filter(Boolean);
            let technicalReviewSucceeded = true;
            if (projectIds.length) {
                const { error: reviewError } = await bre
                    .from("technical_review_queue")
                    .update({ review_status: "approved" })
                    .in("project_id", projectIds)
                    .in("review_status", ["pending_review", "in_review"]);
                if (reviewError) {
                    technicalReviewSucceeded = false;
                    warnings.push(`Revisión técnica: ${reviewError.message}`);
                }
            }

            // Una prueba solo comienza después de una sincronización inicial
            // dirigida y exitosa. Guardar las credenciales por sí solo nunca
            // consume las 120 horas. Un negocio que ya paga (fila `converted`)
            // no pasa por aquí: el cron lo sincroniza como a cualquier otro.
            let trialActivation: UnknownRecord | null = null;
            if (isTrialActivation) {
                // pendingMetaComplete salió de esta condición en SL-PMO-014:
                // Meta es opcional y su ausencia no puede impedir que arranque
                // la prueba. metaCopySucceeded SÍ sigue: si el negocio dejó
                // configuración Meta y la copia falló, hay que corregirlo antes
                // de dar por buena la activación.
                if (!webhookConfigured || !metaCopySucceeded || !technicalReviewSucceeded) {
                    throw new Error(
                        "Las credenciales se guardaron, pero no se completaron el webhook, la copia de la configuración Meta o la revisión técnica. La prueba no comenzó; corrige la advertencia y reintenta.",
                    );
                }
                await assertTrialActivationReady(supabase, supabaseUrl, targetOrganizationId);
                trialActivation = await syncAndStartTrial(
                    supabase,
                    supabaseUrl,
                    serviceRoleKey,
                    targetOrganizationId,
                );
            }

            // Tell the business their dashboard is live. Never fail the
            // activation because of the email.
            try {
                if (hasEmailCredentials()) {
                    const ownerEmail = await getOrganizationOwnerEmail(supabase, targetOrganizationId);
                    const { data: billingProfile } = await supabase
                        .from("organization_billing_profiles")
                        .select("billing_email")
                        .eq("organization_id", targetOrganizationId)
                        .maybeSingle();
                    const recipients = Array.from(new Set(
                        [ownerEmail, cleanText((billingProfile as UnknownRecord | null)?.billing_email)].filter(Boolean),
                    ));
                    if (recipients.length) {
                        const orgName = cleanText((org as UnknownRecord).name) || "tu negocio";
                        const appBaseUrl = resolveAppBaseUrl();
                        await sendSimpliaEmail({
                            role: "default",
                            to: recipients,
                            subject: `Tu dashboard ya está activo — ${orgName}`,
                            html: renderSimpliaEmail({
                                templateId: "ACT-DASHBOARD-ACTIVE",
                                audience: "customer",
                                preheader: "La configuración terminó y ya puedes entrar a tu dashboard.",
                                eyebrow: "ACTIVACIÓN COMPLETADA",
                                brandMode: "customer",
                                title: "Tu dashboard está activo",
                                paragraphsHtml: [
                                    `La configuración de <strong>${orgName}</strong> terminó correctamente.`,
                                    trialActivation?.trialEndsAt
                                        ? `Tu prueba gratuita ya comenzó y termina exactamente el <strong>${new Date(cleanText(trialActivation.trialEndsAt)).toLocaleString("es-EC", { timeZone: "America/Guayaquil" })}</strong>.`
                                        : "Ya puedes entrar con tu correo administrativo y tu contraseña para ver tus leads, tu asistente y tus métricas.",
                                ],
                                ...(appBaseUrl ? { cta: { label: "Entrar a mi dashboard", url: `${appBaseUrl}/login` } } : {}),
                                footnote: "Si algo no se ve como esperabas, respóndenos a este correo y lo revisamos.",
                            }),
                        });
                    }
                }
            } catch (emailError) {
                warnings.push(`Correo de activación: ${errorMessage(emailError)}`);
            }

            return jsonResponse({
                ok: true,
                status: {
                    chatwootConfigured: true,
                    chatwootAccountId: accountId,
                    chatwootBaseUrl,
                    dashboardActive: isTrialActivation ? Boolean(trialActivation?.trialStartedAt) : true,
                    webhookConfigured,
                    webhookUrl: webhookConfigured ? webhookUrl : null,
                    trial: trialActivation,
                },
                warning: warnings.length ? warnings.join(" ") : undefined,
            });
        }

        // Marca que Simplia ya registró la Meta App/TikTok App de una instancia
        // self-hosted en su propio /super_admin -- es el único lugar donde eso
        // se registra. Para Cloud compartido no hace falta nunca marcarlo (ya
        // viene listo). No hay llamada a Chatwoot aquí: es solo el flag.
        if (action === "admin_update_chatwoot_oauth_apps_status") {
            const targetOrganizationId = cleanText(body.targetOrganizationId);
            if (!targetOrganizationId) {
                return jsonResponse({ ok: false, error: "targetOrganizationId es obligatorio." }, { status: 400 });
            }
            const update: UnknownRecord = {};
            if (typeof body.metaOauthAppReady === "boolean") update.meta_oauth_app_ready = body.metaOauthAppReady;
            if (typeof body.tiktokOauthAppReady === "boolean") update.tiktok_oauth_app_ready = body.tiktokOauthAppReady;
            if (!Object.keys(update).length) {
                return jsonResponse({ ok: false, error: "metaOauthAppReady y/o tiktokOauthAppReady son obligatorios." }, { status: 400 });
            }
            const { error } = await supabase
                .from("organization_chatwoot_accounts")
                .update(update as never)
                .eq("organization_id", targetOrganizationId);
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true });
        }

        // Guarda el correo (y, según el tipo de instancia, el password o la
        // clave de Platform API) de la cuenta administradora que Simplia YA
        // tiene en el Chatwoot de este negocio — la misma con la que se
        // aprovisionaron etiquetas/atributos/webhooks al activar. Nunca se
        // crea una cuenta nueva: esto solo registra la que ya existe para que
        // /integraciones pueda usarla al conectar Facebook/Instagram/TikTok/
        // WhatsApp Embedded Signup sin crear ningún agente.
        if (action === "admin_save_chatwoot_admin_login") {
            const targetOrganizationId = cleanText(body.targetOrganizationId);
            const adminEmail = cleanText(body.adminEmail).toLowerCase();
            const adminPassword = cleanText(body.adminPassword);
            const platformApiKey = cleanText(body.platformApiKey);
            if (!targetOrganizationId || !adminEmail) {
                return jsonResponse({ ok: false, error: "targetOrganizationId y adminEmail son obligatorios." }, { status: 400 });
            }
            const { error: emailError } = await supabase
                .from("organization_chatwoot_accounts")
                .update({ chatwoot_admin_email: adminEmail } as never)
                .eq("organization_id", targetOrganizationId);
            if (emailError) throw new Error(emailError.message);
            if (adminPassword) {
                const { error } = await supabase.rpc("set_organization_secret", {
                    p_organization_id: targetOrganizationId,
                    p_secret_key: "chatwoot_admin_password",
                    p_secret_value: adminPassword,
                });
                if (error) throw new Error(`Password del admin de Chatwoot: ${error.message}`);
            }
            if (platformApiKey) {
                const { error } = await supabase.rpc("set_organization_secret", {
                    p_organization_id: targetOrganizationId,
                    p_secret_key: "chatwoot_platform_api_key",
                    p_secret_value: platformApiKey,
                });
                if (error) throw new Error(`Clave de Platform API: ${error.message}`);
            }
            return jsonResponse({ ok: true });
        }

        if (action === "admin_list_subscriptions") {
            const { data: subs, error: subsError } = await supabase
                .from("organization_subscriptions")
                .select("id, organization_id, status, subscribed_at, current_period_start, next_renewal_at, organizations(name), subscription_plans(code, name, included_qualified_leads, monthly_price_usd, extra_lead_price_usd, included_whatsapp_messages, extra_whatsapp_message_price_usd)")
                .order("subscribed_at", { ascending: true });
            if (subsError) throw new Error(subsError.message);

            // N+1 fix: previously this looped over every subscription doing 5
            // sequential per-row queries (qualified-leads count, WhatsApp RPC,
            // 2x has_organization_secret RPC, bre.projects lookup). Replaced
            // with a fixed number of batched queries (Promise.all below, plus
            // one follow-up owner-email lookup), independent of subscription
            // count.
            const orgIds = ((subs ?? []) as UnknownRecord[]).map((sub) => cleanText(sub.organization_id)).filter(Boolean);

            const [
                { data: billingProfiles },
                { data: owners },
                { data: qualifiedLeadRows },
                { data: whatsappRows },
                { data: secretRows },
                { data: latestProjects },
            ] = await Promise.all([
                supabase.from("organization_billing_profiles").select("organization_id, tax_id, tax_id_country").in("organization_id", orgIds),
                supabase.from("organization_members").select("organization_id, user_id").in("organization_id", orgIds).eq("role", "company_owner"),
                supabase.from("billing_qualified_leads").select("organization_id, first_qualified_at").in("organization_id", orgIds),
                supabase.rpc("count_whatsapp_messages_for_subscriptions"),
                supabase.from("organization_integration_secrets").select("organization_id, secret_key").in("organization_id", orgIds).in("secret_key", ["chatwoot_api_token", "openai_api_key_app", "openai_api_key_bot"]),
                supabase.schema("bre").from("projects").select("id, organization_id").in("organization_id", orgIds).order("updated_at", { ascending: false }),
            ]);

            // Resolver el correo real del owner (mismo dato que hoy calcula
            // getOrganizationOwnerEmail por-organización, aquí batcheado en 2
            // consultas fijas): organization_id -> user_id -> email.
            const ownerUserIds = ((owners ?? []) as UnknownRecord[]).map((row) => cleanText(row.user_id)).filter(Boolean);
            const { data: ownerProfiles } = ownerUserIds.length
                ? await supabase.from("user_profiles").select("id, email").in("id", ownerUserIds)
                : { data: [] as UnknownRecord[] };
            const emailByUserId = new Map(((ownerProfiles ?? []) as UnknownRecord[]).map((row) => [cleanText(row.id), cleanText(row.email)]));
            const adminEmailByOrg = new Map(
                ((owners ?? []) as UnknownRecord[]).map((row) => [cleanText(row.organization_id), emailByUserId.get(cleanText(row.user_id)) ?? ""]),
            );

            const taxIdByOrg = new Map(
                ((billingProfiles ?? []) as UnknownRecord[]).map((row) => [cleanText(row.organization_id), cleanText(row.tax_id)]),
            );
            const taxIdCountryByOrg = new Map(
                ((billingProfiles ?? []) as UnknownRecord[]).map((row) => [cleanText(row.organization_id), cleanText(row.tax_id_country) || "EC"]),
            );

            // Same semantics as the old per-row `.gte("first_qualified_at",
            // sub.current_period_start)` count: group all rows by org, then
            // filter/count client-side against each sub's own period start.
            const qualifiedLeadDatesByOrg = new Map<string, string[]>();
            for (const row of (qualifiedLeadRows ?? []) as UnknownRecord[]) {
                const orgId = cleanText(row.organization_id);
                if (!orgId) continue;
                const dates = qualifiedLeadDatesByOrg.get(orgId) ?? [];
                dates.push(cleanText(row.first_qualified_at));
                qualifiedLeadDatesByOrg.set(orgId, dates);
            }

            const whatsappByOrg = new Map(
                ((whatsappRows ?? []) as UnknownRecord[]).map((row) => [cleanText(row.organization_id), Number(row.whatsapp_messages_count ?? 0)]),
            );

            const secretKeysByOrg = new Map<string, Set<string>>();
            for (const row of (secretRows ?? []) as UnknownRecord[]) {
                const orgId = cleanText(row.organization_id);
                if (!orgId) continue;
                const keys = secretKeysByOrg.get(orgId) ?? new Set<string>();
                keys.add(cleanText(row.secret_key));
                secretKeysByOrg.set(orgId, keys);
            }

            // latestProjects arrives ordered by updated_at desc, so the first
            // row seen per org is the latest one.
            const projectIdByOrg = new Map<string, string>();
            for (const row of (latestProjects ?? []) as UnknownRecord[]) {
                const orgId = cleanText(row.organization_id);
                if (!orgId || projectIdByOrg.has(orgId)) continue;
                projectIdByOrg.set(orgId, cleanText(row.id));
            }

            const items = ((subs ?? []) as UnknownRecord[]).map((sub) => {
                const organizationId = cleanText(sub.organization_id);
                const periodStartMs = new Date(cleanText(sub.current_period_start)).getTime();
                const currentPeriodQualifiedLeads = (qualifiedLeadDatesByOrg.get(organizationId) ?? [])
                    .filter((date) => new Date(date).getTime() >= periodStartMs).length;
                const secretKeys = secretKeysByOrg.get(organizationId);

                return {
                    organizationId,
                    organizationName: cleanText(sub.organizations?.name) || "Negocio sin nombre",
                    status: sub.status,
                    subscribedAt: sub.subscribed_at,
                    currentPeriodStart: sub.current_period_start,
                    nextRenewalAt: sub.next_renewal_at,
                    planCode: cleanText(sub.subscription_plans?.code),
                    planName: cleanText(sub.subscription_plans?.name),
                    includedQualifiedLeads: Number(sub.subscription_plans?.included_qualified_leads ?? 0),
                    monthlyPriceUsd: Number(sub.subscription_plans?.monthly_price_usd ?? 0),
                    extraLeadPriceUsd: Number(sub.subscription_plans?.extra_lead_price_usd ?? 0),
                    includedWhatsappMessages: Number(sub.subscription_plans?.included_whatsapp_messages ?? 0),
                    extraWhatsappMessagePriceUsd: Number(sub.subscription_plans?.extra_whatsapp_message_price_usd ?? 0),
                    currentPeriodQualifiedLeads,
                    currentPeriodWhatsappMessages: whatsappByOrg.get(organizationId) ?? 0,
                    openaiAppConfigured: Boolean(secretKeys?.has("openai_api_key_app")),
                    openaiBotConfigured: Boolean(secretKeys?.has("openai_api_key_bot")),
                    chatwootConfigured: Boolean(secretKeys?.has("chatwoot_api_token")),
                    projectId: projectIdByOrg.get(organizationId) ?? null,
                    adminEmail: adminEmailByOrg.get(organizationId) ?? "",
                    taxId: taxIdByOrg.get(organizationId) ?? "",
                    taxIdCountry: taxIdCountryByOrg.get(organizationId) ?? "EC",
                };
            });

            return jsonResponse({ ok: true, items });
        }

        // N3 (máximo riesgo, irreversible): pasa por maker/checker desde la
        // extensión de Fase D — ya NO borra al llamarla, crea una solicitud
        // de aprobación. El ejecutor real vive arriba, junto a serve().
        if (action === "admin_delete_organization") {
            const targetOrganizationId = cleanText(body.targetOrganizationId);
            const confirmName = cleanText(body.confirmName);
            const stepUpChallengeId = cleanText(body.stepUpChallengeId);
            const reason = cleanText(body.reason);
            if (!targetOrganizationId || !confirmName) {
                return jsonResponse({ ok: false, error: "targetOrganizationId y confirmName son obligatorios." }, { status: 400 });
            }
            if (!stepUpChallengeId) return jsonResponse({ ok: false, error: "Falta la reautenticación reforzada para esta acción." }, { status: 400 });
            if (reason.length < 4) return jsonResponse({ ok: false, error: "Debes indicar el motivo de la solicitud (mínimo 4 caracteres)." }, { status: 400 });

            const { data: org } = await supabase
                .from("organizations")
                .select("name")
                .eq("id", targetOrganizationId)
                .maybeSingle();
            if (!org) {
                return jsonResponse({ ok: false, error: "La organización no existe." }, { status: 404 });
            }
            if (cleanText((org as UnknownRecord).name) !== confirmName) {
                return jsonResponse({ ok: false, error: "El nombre de confirmación no coincide con el nombre del negocio." }, { status: 400 });
            }

            await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, {
                actionType: "delete_organization",
                resourceType: "organization",
                resourceId: targetOrganizationId,
                payload: { confirmName },
            });
            const request = await createApprovalRequest(supabase, profile.userId, {
                actionType: "delete_organization",
                resourceType: "organization",
                resourceId: targetOrganizationId,
                payload: { confirmName },
                riskLevel: "N3",
                reason,
                requestStepUpChallengeId: stepUpChallengeId,
                evidence: { organizationName: cleanText((org as UnknownRecord).name) },
            });
            await logAuditEvent(supabase, {
                actorUserId: profile.userId,
                action: "organization.delete_requested",
                resourceType: "organization",
                resourceId: targetOrganizationId,
                organizationId: targetOrganizationId,
                reason,
                riskLevel: "N3",
                approvalRequestId: request.approvalRequestId,
                ip: resolveRequestIp(req),
            });
            return jsonResponse({ ok: true, pending: true, ...request });
        }

        if (action === "admin_update_subscription") {
            const targetOrganizationId = cleanText(body.targetOrganizationId);
            if (!targetOrganizationId) {
                return jsonResponse({ ok: false, error: "targetOrganizationId es obligatorio." }, { status: 400 });
            }

            const updates: UnknownRecord = {};
            const newStatus = cleanText(body.status);
            if (newStatus) {
                if (!SUBSCRIPTION_STATUSES.includes(newStatus)) {
                    return jsonResponse({ ok: false, error: `Estado inválido: ${newStatus}` }, { status: 400 });
                }
                updates.status = newStatus;
            }
            const planCode = cleanText(body.planCode);
            if (planCode) {
                const { data: plan } = await supabase
                    .from("subscription_plans")
                    .select("id")
                    .eq("code", planCode)
                    .eq("is_active", true)
                    .maybeSingle();
                if (!plan) {
                    return jsonResponse({ ok: false, error: `Plan inválido o inactivo: ${planCode}` }, { status: 400 });
                }
                // Mid-period plan changes take effect immediately for access,
                // but the period is billed with the plan active at close time.
                updates.plan_id = (plan as UnknownRecord).id;
            }
            if (!Object.keys(updates).length) {
                return jsonResponse({ ok: false, error: "Nada que actualizar: envía status y/o planCode." }, { status: 400 });
            }

            const { error: updateError } = await supabase
                .from("organization_subscriptions")
                .update(asInsert<PublicUpdate<"organization_subscriptions">>(updates))
                .eq("organization_id", targetOrganizationId);
            if (updateError) throw new Error(updateError.message);

            return jsonResponse({ ok: true });
        }

        // Facturas tab (/admin): read-only list of closed billing period
        // snapshots across all organizations, newest first.
        if (action === "admin_list_billing_periods") {
            const { data, error } = await supabase
                .from("organization_billing_periods")
                .select("id, organization_id, period_start, period_end, plan_code, qualified_leads_count, extra_leads, base_price_usd, extras_amount_usd, whatsapp_messages_count, extra_whatsapp_messages, whatsapp_extras_amount_usd, total_amount_usd, payment_status, paid_at, paid_by, payment_note, created_at, organizations(name)")
                .order("period_start", { ascending: false });
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true, items: data ?? [] });
        }

        // Facturas tab (/admin): manual payment marker, since there is no
        // automated charge for recurring billing periods yet. Pasa por
        // maker/checker (podría usarse para ocultar fraudulentamente un
        // período impago como pagado/exonerado) — el ejecutor con todos los
        // efectos en cascada (dunning, suscripción, correo) vive junto a
        // serve(), registrado como "update_billing_period_payment".
        if (action === "admin_update_billing_period_payment") {
            const billingPeriodId = cleanText(body.billingPeriodId);
            const paymentStatus = cleanText(body.paymentStatus);
            const paymentNote = cleanText(body.paymentNote);
            const stepUpChallengeId = cleanText(body.stepUpChallengeId);
            const reason = cleanText(body.reason);
            if (!billingPeriodId || !["pending", "paid", "waived"].includes(paymentStatus)) {
                return jsonResponse({ ok: false, error: "billingPeriodId y paymentStatus (pending|paid|waived) son obligatorios." }, { status: 400 });
            }
            if (!stepUpChallengeId) return jsonResponse({ ok: false, error: "Falta la reautenticación reforzada para esta acción." }, { status: 400 });
            if (reason.length < 4) return jsonResponse({ ok: false, error: "Debes indicar el motivo de la solicitud (mínimo 4 caracteres)." }, { status: 400 });

            const { data: billingPeriod, error: periodError } = await supabase
                .from("organization_billing_periods")
                .select("id, organization_id")
                .eq("id", billingPeriodId)
                .maybeSingle();
            if (periodError) throw new Error(periodError.message);
            if (!billingPeriod) {
                return jsonResponse({ ok: false, error: "No se encontró el período." }, { status: 404 });
            }

            const payload = { paymentStatus, paymentNote: paymentNote || null };
            await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, {
                actionType: "update_billing_period_payment",
                resourceType: "organization_billing_period",
                resourceId: billingPeriodId,
                payload,
            });
            const request = await createApprovalRequest(supabase, profile.userId, {
                actionType: "update_billing_period_payment",
                resourceType: "organization_billing_period",
                resourceId: billingPeriodId,
                payload,
                riskLevel: "N2",
                reason,
                requestStepUpChallengeId: stepUpChallengeId,
            });
            await logAuditEvent(supabase, {
                actorUserId: profile.userId,
                action: "billing_period.payment_update_requested",
                resourceType: "organization_billing_period",
                resourceId: billingPeriodId,
                organizationId: cleanText((billingPeriod as UnknownRecord).organization_id),
                newValue: payload,
                reason,
                riskLevel: "N2",
                approvalRequestId: request.approvalRequestId,
                ip: resolveRequestIp(req),
            });
            return jsonResponse({ ok: true, pending: true, ...request });
        }

        // ============================================================
        // Métricas Financieras tab (/admin → Finanzas → Métricas). Todas de
        // solo lectura (FINANCE_READ) — ninguna pasa por maker/checker. La
        // lógica de cálculo vive en _shared/finance-metrics.ts (funciones
        // puras, testeadas directo vía jiti en
        // tests/features/financeMetrics.test.mjs).
        // ============================================================

        // Descuento recurrente vigente del periodo en curso (SIMPLIA100, PRODESEG4,
        // FUNDADOR15…): misma regla que close_due_billing_periods(). Con alcance
        // «total» o «base», el MRR (que no incluye extras) se descuenta igual.
        const currentRecurringDiscountPercent = (row: UnknownRecord) => resolveRecurringDiscount(
            row.discount_snapshot as never,
            cleanText(row.current_period_start) || new Date().toISOString(),
            1,
            0,
        ).percent;

        if (action === "admin_finance_get_mrr_snapshot") {
            const { data, error } = await supabase
                .from("organization_subscriptions")
                .select("organization_id, status, billing_cycle, current_period_start, discount_snapshot, subscription_plans(monthly_price_usd, annual_price_usd, annual_discount_percent)");
            if (error) throw new Error(error.message);
            const rows = ((data ?? []) as UnknownRecord[]).map((row) => {
                const plan = (row.subscription_plans ?? {}) as UnknownRecord;
                return {
                    organizationId: cleanText(row.organization_id),
                    status: cleanText(row.status) as any,
                    billingCycle: (cleanText(row.billing_cycle) || "monthly") as any,
                    monthlyPriceUsd: Number(plan.monthly_price_usd ?? 0),
                    annualPriceUsd: plan.annual_price_usd === null || plan.annual_price_usd === undefined ? null : Number(plan.annual_price_usd),
                    annualDiscountPercent: Number(plan.annual_discount_percent ?? 0),
                    recurringDiscountPercent: currentRecurringDiscountPercent(row),
                };
            });
            return jsonResponse({ ok: true, snapshot: computeMrrArrSnapshot(rows) });
        }

        if (action === "admin_finance_get_revenue_trend") {
            const dateFrom = cleanText(body.dateFrom);
            const dateTo = cleanText(body.dateTo);
            const { data, error } = await supabase
                .from("organization_billing_periods")
                .select("period_end, base_price_usd, extras_amount_usd, whatsapp_extras_amount_usd, total_amount_usd, payment_status")
                .order("period_end", { ascending: true });
            if (error) throw new Error(error.message);
            const rows = ((data ?? []) as UnknownRecord[]).map((row) => ({
                periodEnd: cleanText(row.period_end),
                basePriceUsd: Number(row.base_price_usd ?? 0),
                extrasAmountUsd: Number(row.extras_amount_usd ?? 0),
                whatsappExtrasAmountUsd: Number(row.whatsapp_extras_amount_usd ?? 0),
                totalAmountUsd: Number(row.total_amount_usd ?? 0),
                paymentStatus: (cleanText(row.payment_status) || "pending") as any,
            }));
            const points = computeRevenueTrend(rows, { fromIso: dateFrom || undefined, toIso: dateTo || undefined });
            return jsonResponse({ ok: true, points });
        }

        // Alimenta también la tabla "Marcar pago" embebida en Cobranza —
        // pendingPeriods trae el mismo shape que admin_list_billing_periods
        // para poder reutilizar BillingPeriodPaymentDialog sin duplicarlo.
        if (action === "admin_finance_get_receivables_aging") {
            const { data, error } = await supabase
                .from("organization_billing_periods")
                .select("id, organization_id, period_start, period_end, plan_code, qualified_leads_count, extra_leads, base_price_usd, extras_amount_usd, whatsapp_messages_count, extra_whatsapp_messages, whatsapp_extras_amount_usd, total_amount_usd, payment_status, paid_at, paid_by, payment_note, created_at, organizations(name)")
                .eq("payment_status", "pending")
                .order("period_end", { ascending: true });
            if (error) throw new Error(error.message);
            const rawRows = (data ?? []) as UnknownRecord[];
            const agingInput = rawRows.map((row) => ({
                id: cleanText(row.id),
                organizationId: cleanText(row.organization_id),
                organizationName: cleanText((row.organizations as UnknownRecord | null)?.name) || "—",
                periodEnd: cleanText(row.period_end),
                totalAmountUsd: Number(row.total_amount_usd ?? 0),
                paymentStatus: (cleanText(row.payment_status) || "pending") as any,
            }));
            return jsonResponse({ ok: true, aging: computeReceivablesAging(agingInput), pendingPeriods: rawRows });
        }

        if (action === "admin_finance_get_subscription_distribution") {
            const topNRaw = Number(body.topN);
            const { data, error } = await supabase
                .from("organization_subscriptions")
                .select("organization_id, status, billing_cycle, current_period_start, discount_snapshot, organizations(name), subscription_plans(code, name, monthly_price_usd, annual_price_usd, annual_discount_percent)");
            if (error) throw new Error(error.message);
            const rows = ((data ?? []) as UnknownRecord[]).map((row) => {
                const plan = (row.subscription_plans ?? {}) as UnknownRecord;
                const org = (row.organizations ?? {}) as UnknownRecord;
                return {
                    organizationId: cleanText(row.organization_id),
                    organizationName: cleanText(org.name) || "—",
                    status: cleanText(row.status) as any,
                    billingCycle: (cleanText(row.billing_cycle) || "monthly") as any,
                    monthlyPriceUsd: Number(plan.monthly_price_usd ?? 0),
                    annualPriceUsd: plan.annual_price_usd === null || plan.annual_price_usd === undefined ? null : Number(plan.annual_price_usd),
                    annualDiscountPercent: Number(plan.annual_discount_percent ?? 0),
                    planCode: cleanText(plan.code) || "—",
                    planName: cleanText(plan.name) || "—",
                    recurringDiscountPercent: currentRecurringDiscountPercent(row),
                };
            });
            const distribution = computeSubscriptionDistribution(rows, Number.isFinite(topNRaw) && topNRaw > 0 ? topNRaw : undefined);
            return jsonResponse({ ok: true, distribution });
        }

        if (action === "admin_finance_get_trial_funnel") {
            const { data, error } = await supabase.from("organization_trials").select("status");
            if (error) throw new Error(error.message);
            const rows = ((data ?? []) as UnknownRecord[]).map((row) => ({ status: cleanText(row.status) as any }));
            return jsonResponse({ ok: true, funnel: computeTrialFunnel(rows) });
        }

        if (action === "admin_finance_get_usage_and_discounts") {
            const dateFrom = cleanText(body.dateFrom);
            const dateTo = cleanText(body.dateTo);
            let periodsQuery = supabase
                .from("organization_billing_periods")
                .select("included_qualified_leads, qualified_leads_count, extra_leads, extras_amount_usd, included_whatsapp_messages, whatsapp_messages_count, extra_whatsapp_messages, whatsapp_extras_amount_usd, period_end");
            if (dateFrom) periodsQuery = periodsQuery.gte("period_end", dateFrom);
            if (dateTo) periodsQuery = periodsQuery.lte("period_end", dateTo);

            const [periodsResult, subscriptionsResult, discountsResult] = await Promise.all([
                periodsQuery,
                supabase.from("organization_subscriptions").select("organization_id, discount_snapshot"),
                supabase.from("billing_discounts").select("id, code, label, discount_type, value, applies_to, is_active, redeemed_count, max_redemptions"),
            ]);
            if (periodsResult.error) throw new Error(periodsResult.error.message);
            if (subscriptionsResult.error) throw new Error(subscriptionsResult.error.message);
            if (discountsResult.error) throw new Error(discountsResult.error.message);

            const periods = ((periodsResult.data ?? []) as UnknownRecord[]).map((row) => ({
                includedQualifiedLeads: Number(row.included_qualified_leads ?? 0),
                qualifiedLeadsCount: Number(row.qualified_leads_count ?? 0),
                extraLeads: Number(row.extra_leads ?? 0),
                extrasAmountUsd: Number(row.extras_amount_usd ?? 0),
                includedWhatsappMessages: Number(row.included_whatsapp_messages ?? 0),
                whatsappMessagesCount: Number(row.whatsapp_messages_count ?? 0),
                extraWhatsappMessages: Number(row.extra_whatsapp_messages ?? 0),
                whatsappExtrasAmountUsd: Number(row.whatsapp_extras_amount_usd ?? 0),
            }));

            const discountSnapshots = ((subscriptionsResult.data ?? []) as UnknownRecord[]).map((row) => {
                const snapshot = (row.discount_snapshot ?? {}) as UnknownRecord;
                return {
                    organizationId: cleanText(row.organization_id),
                    discountCode: snapshot.code ? cleanText(snapshot.code) : null,
                    discountLabel: snapshot.label ? cleanText(snapshot.label) : null,
                    amountUsd: Number(snapshot.amount_usd ?? 0),
                };
            });

            const discountCatalog = ((discountsResult.data ?? []) as UnknownRecord[]).map((row) => ({
                id: cleanText(row.id),
                code: row.code ? cleanText(row.code) : null,
                label: cleanText(row.label) || "—",
                discountType: cleanText(row.discount_type) || "percent",
                value: Number(row.value ?? 0),
                appliesTo: cleanText(row.applies_to) || "initial_total",
                isActive: Boolean(row.is_active),
                redeemedCount: Number(row.redeemed_count ?? 0),
                maxRedemptions: row.max_redemptions === null || row.max_redemptions === undefined ? null : Number(row.max_redemptions),
            }));

            const usage = computeUsageAndDiscountImpact(periods, discountSnapshots, discountCatalog);
            return jsonResponse({ ok: true, usage });
        }

        if (action === "admin_finance_get_tax_documents_status") {
            const { data, error } = await supabase.from("tax_documents").select("status, document_type, total_usd, created_at");
            if (error) throw new Error(error.message);
            const rows = ((data ?? []) as UnknownRecord[]).map((row) => ({
                status: cleanText(row.status) as any,
                documentType: cleanText(row.document_type) || "invoice",
                totalUsd: Number(row.total_usd ?? 0),
                createdAt: cleanText(row.created_at),
            }));
            return jsonResponse({ ok: true, taxDocuments: computeTaxDocumentStatus(rows) });
        }

        // Planes tab (/admin): full subscription_plans catalog including
        // inactive ones — unlike the public frontend's fetchActivePlans(),
        // which filters is_active.
        if (action === "admin_list_plans") {
            const { data, error } = await supabase
                .from("subscription_plans")
                .select("*")
                .order("display_order", { ascending: true });
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true, items: data ?? [] });
        }

        // Partial patch of an existing plan. The numeric ranges validated
        // here mirror the real CHECK constraints on subscription_plans
        // (20260706122000_subscription_billing_model.sql:107-110 for the
        // >= 0 checks, 20260710120000_payments_onboarding_gate.sql:12-16 for
        // annual_discount_percent [0,100] and annual_price_usd >= 0 or null)
        // so callers get a readable Spanish error before Postgres would
        // reject the raw CHECK violation. Cambiar el precio de un plan en
        // vivo afecta a todos sus suscriptores — pasa por maker/checker; el
        // ejecutor "update_plan" (junto a serve()) hace el UPDATE real.
        if (action === "admin_update_plan") {
            const planId = cleanText(body.planId);
            const stepUpChallengeId = cleanText(body.stepUpChallengeId);
            const reason = cleanText(body.reason);
            if (!planId) return jsonResponse({ ok: false, error: "planId es obligatorio." }, { status: 400 });
            if (!stepUpChallengeId) return jsonResponse({ ok: false, error: "Falta la reautenticación reforzada para esta acción." }, { status: 400 });
            if (reason.length < 4) return jsonResponse({ ok: false, error: "Debes indicar el motivo de la solicitud (mínimo 4 caracteres)." }, { status: 400 });

            const updates: UnknownRecord = {};
            const numericFields = [
                "monthly_price_usd",
                "included_qualified_leads",
                "extra_lead_price_usd",
                "included_whatsapp_messages",
                "extra_whatsapp_message_price_usd",
                "display_order",
            ];
            for (const field of numericFields) {
                if (body[field] !== undefined) {
                    const value = Number(body[field]);
                    if (!Number.isFinite(value) || value < 0) {
                        return jsonResponse({ ok: false, error: `${field} debe ser un número mayor o igual a 0.` }, { status: 400 });
                    }
                    updates[field] = value;
                }
            }
            if (body.annual_discount_percent !== undefined) {
                const value = Number(body.annual_discount_percent);
                if (!Number.isFinite(value) || value < 0 || value > 100) {
                    return jsonResponse({ ok: false, error: "annual_discount_percent debe estar entre 0 y 100." }, { status: 400 });
                }
                updates.annual_discount_percent = value;
            }
            if (body.annual_price_usd !== undefined) {
                if (body.annual_price_usd === null) {
                    updates.annual_price_usd = null;
                } else {
                    const value = Number(body.annual_price_usd);
                    if (!Number.isFinite(value) || value < 0) {
                        return jsonResponse({ ok: false, error: "annual_price_usd debe ser un número mayor o igual a 0 (o null)." }, { status: 400 });
                    }
                    updates.annual_price_usd = value;
                }
            }
            if (body.name !== undefined) {
                const name = cleanText(body.name);
                if (!name) return jsonResponse({ ok: false, error: "name no puede estar vacío." }, { status: 400 });
                updates.name = name;
            }
            if (body.is_popular !== undefined) updates.is_popular = Boolean(body.is_popular);
            if (body.is_active !== undefined) updates.is_active = Boolean(body.is_active);
            if (Array.isArray(body.features)) {
                updates.features = body.features.map((item: unknown) => cleanText(item)).filter(Boolean);
            }

            if (!Object.keys(updates).length) {
                return jsonResponse({ ok: false, error: "Nada que actualizar." }, { status: 400 });
            }

            await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, {
                actionType: "update_plan",
                resourceType: "subscription_plan",
                resourceId: planId,
                payload: updates,
            });
            const request = await createApprovalRequest(supabase, profile.userId, {
                actionType: "update_plan",
                resourceType: "subscription_plan",
                resourceId: planId,
                payload: updates,
                riskLevel: "N2",
                reason,
                requestStepUpChallengeId: stepUpChallengeId,
            });
            await logAuditEvent(supabase, {
                actorUserId: profile.userId,
                action: "plan.update_requested",
                resourceType: "subscription_plan",
                resourceId: planId,
                newValue: updates,
                reason,
                riskLevel: "N2",
                approvalRequestId: request.approvalRequestId,
                ip: resolveRequestIp(req),
            });
            return jsonResponse({ ok: true, pending: true, ...request });
        }

        // Creates a new plan. code/name/monthly_price_usd/
        // included_qualified_leads/extra_lead_price_usd are NOT NULL with no
        // default on subscription_plans (20260706122000_subscription_billing_model.sql:103-119)
        // — same for included_whatsapp_messages/extra_whatsapp_message_price_usd,
        // which are NOT NULL DEFAULT 0 since 20260707120000_pricing_option_b.sql:23-25
        // but are still required here since they're core to the Opción B
        // pricing model, not an incidental knob. Every other NOT NULL column
        // (iva_included, support_level, features, is_popular, display_order,
        // is_active, metadata, annual_discount_percent, created_at,
        // updated_at) has a DB default and is either left out or set
        // explicitly below to match the seeded rows' shape.
        // Crear un plan pasa por maker/checker igual que editarlo — por
        // consistencia con el resto del catálogo de Planes/Descuentos, no
        // porque el riesgo sea alto (un plan nuevo no afecta a nadie
        // todavía). El ejecutor "create_plan" calcula display_order al
        // momento de ejecutar, no al solicitar, para no quedar desfasado si
        // otro plan cambia de orden mientras la solicitud está pendiente.
        if (action === "admin_create_plan") {
            const code = cleanText(body.code).toLowerCase().replace(/[^a-z0-9_-]/g, "");
            const name = cleanText(body.name);
            const stepUpChallengeId = cleanText(body.stepUpChallengeId);
            const reason = cleanText(body.reason);
            if (!code || !name) return jsonResponse({ ok: false, error: "code y name son obligatorios." }, { status: 400 });
            if (!stepUpChallengeId) return jsonResponse({ ok: false, error: "Falta la reautenticación reforzada para esta acción." }, { status: 400 });
            if (reason.length < 4) return jsonResponse({ ok: false, error: "Debes indicar el motivo de la solicitud (mínimo 4 caracteres)." }, { status: 400 });

            const requiredNumeric: Record<string, number> = {
                monthly_price_usd: Number(body.monthly_price_usd),
                included_qualified_leads: Number(body.included_qualified_leads),
                extra_lead_price_usd: Number(body.extra_lead_price_usd),
                included_whatsapp_messages: Number(body.included_whatsapp_messages),
                extra_whatsapp_message_price_usd: Number(body.extra_whatsapp_message_price_usd),
            };
            for (const [field, value] of Object.entries(requiredNumeric)) {
                if (!Number.isFinite(value) || value < 0) {
                    return jsonResponse({ ok: false, error: `${field} debe ser un número mayor o igual a 0.` }, { status: 400 });
                }
            }

            const payload = { code, name, ...requiredNumeric };
            await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, {
                actionType: "create_plan",
                resourceType: "subscription_plan",
                payload,
            });
            const request = await createApprovalRequest(supabase, profile.userId, {
                actionType: "create_plan",
                resourceType: "subscription_plan",
                payload,
                riskLevel: "N1",
                reason,
                requestStepUpChallengeId: stepUpChallengeId,
            });
            await logAuditEvent(supabase, {
                actorUserId: profile.userId,
                action: "plan.create_requested",
                resourceType: "subscription_plan",
                newValue: payload,
                reason,
                riskLevel: "N1",
                approvalRequestId: request.approvalRequestId,
                ip: resolveRequestIp(req),
            });
            return jsonResponse({ ok: true, pending: true, ...request });
        }

        // Descuentos tab (/admin, dentro de Planes): full billing_discounts
        // catalog. This table is already read (read-only) by
        // payments-onboarding-api's createCheckoutIntent — these 3 actions
        // add the missing admin CRUD surface. They never touch
        // redeemed_count: that's incremented via the
        // increment_discount_redemption RPC from the checkout flow itself
        // (Task 5, a different file), not from here.
        if (action === "admin_list_discounts") {
            const { data, error } = await supabase
                .from("billing_discounts")
                .select("*")
                .order("created_at", { ascending: false });
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true, items: data ?? [] });
        }

        // Creates a new discount code. code/label/discount_type/value are
        // NOT NULL on billing_discounts
        // (20260710120000_payments_onboarding_gate.sql:159-175); code itself
        // is nullable+unique at the DB level, but every discount managed
        // from this admin surface is meant to be a redeemable code, so it's
        // required here as a server-side business rule. discount_type's
        // CHECK is ('percent', 'fixed_amount') (line 163) and applies_to's
        // CHECK is ('onboarding', 'subscription', 'annual', 'initial_total')
        // (lines 165-166) — mirrored exactly below. value >= 0 is the real
        // CHECK (line 164); the extra <=100 cap for percent discounts is a
        // business rule the DB doesn't enforce. max_redemptions is nullable
        // with CHECK (is null or > 0) (line 169).
        if (action === "admin_create_discount") {
            const code = cleanText(body.code).toUpperCase();
            const label = cleanText(body.label);
            const discountType = cleanText(body.discount_type);
            const value = Number(body.value);
            const appliesTo = cleanText(body.applies_to) || "initial_total";
            const stepUpChallengeId = cleanText(body.stepUpChallengeId);
            const reason = cleanText(body.reason);
            if (!code || !label) return jsonResponse({ ok: false, error: "code y label son obligatorios." }, { status: 400 });
            if (!stepUpChallengeId) return jsonResponse({ ok: false, error: "Falta la reautenticación reforzada para esta acción." }, { status: 400 });
            if (reason.length < 4) return jsonResponse({ ok: false, error: "Debes indicar el motivo de la solicitud (mínimo 4 caracteres)." }, { status: 400 });
            if (!["percent", "fixed_amount"].includes(discountType)) {
                return jsonResponse({ ok: false, error: "discount_type debe ser percent o fixed_amount." }, { status: 400 });
            }
            if (!["onboarding", "subscription", "annual", "initial_total"].includes(appliesTo)) {
                return jsonResponse({ ok: false, error: "applies_to inválido." }, { status: 400 });
            }
            if (!Number.isFinite(value) || value < 0) {
                return jsonResponse({ ok: false, error: "value debe ser un número mayor o igual a 0." }, { status: 400 });
            }
            if (discountType === "percent" && value > 100) {
                return jsonResponse({ ok: false, error: "value inválido para el tipo de descuento seleccionado." }, { status: 400 });
            }
            const maxRedemptions = body.max_redemptions !== undefined && body.max_redemptions !== null
                ? Number(body.max_redemptions) : null;
            if (maxRedemptions !== null && (!Number.isInteger(maxRedemptions) || maxRedemptions <= 0)) {
                return jsonResponse({ ok: false, error: "max_redemptions debe ser un entero positivo." }, { status: 400 });
            }
            const onboardingPriceUsd = body.onboarding_price_usd !== undefined && body.onboarding_price_usd !== null
                ? Number(body.onboarding_price_usd) : null;
            const recurringPlanDiscountPercent = body.recurring_plan_discount_percent !== undefined
                ? Number(body.recurring_plan_discount_percent) : 0;
            if (onboardingPriceUsd !== null && (!Number.isFinite(onboardingPriceUsd) || onboardingPriceUsd < 0)) {
                return jsonResponse({ ok: false, error: "onboarding_price_usd debe ser un número mayor o igual a 0." }, { status: 400 });
            }
            if (!Number.isFinite(recurringPlanDiscountPercent) || recurringPlanDiscountPercent < 0 || recurringPlanDiscountPercent > 100) {
                return jsonResponse({ ok: false, error: "recurring_plan_discount_percent debe estar entre 0 y 100." }, { status: 400 });
            }

            // Guarda las fechas TAL COMO las manda el frontend (sin convertir
            // a ISO todavía) — el hash de step-up se calcula sobre este mismo
            // objeto, y el frontend no puede predecir una conversión que
            // solo ocurre aquí. El ejecutor (junto a serve()) hace la
            // conversión a ISO justo antes de insertar.
            const payload = {
                code, label, discount_type: discountType, value, applies_to: appliesTo,
                onboarding_price_usd: onboardingPriceUsd,
                onboarding_fee_option_code: onboardingPriceUsd !== null ? "single" : null,
                recurring_plan_discount_percent: recurringPlanDiscountPercent,
                starts_at: body.starts_at ? cleanText(body.starts_at) : null,
                ends_at: body.ends_at ? cleanText(body.ends_at) : null,
                max_redemptions: maxRedemptions,
            };
            await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, {
                actionType: "create_discount",
                resourceType: "billing_discount",
                resourceId: null,
                payload,
            });
            const request = await createApprovalRequest(supabase, profile.userId, {
                actionType: "create_discount",
                resourceType: "billing_discount",
                payload,
                riskLevel: "N2",
                reason,
                requestStepUpChallengeId: stepUpChallengeId,
            });
            await logAuditEvent(supabase, {
                actorUserId: profile.userId,
                action: "discount.create_requested",
                resourceType: "billing_discount",
                newValue: payload,
                reason,
                riskLevel: "N2",
                approvalRequestId: request.approvalRequestId,
                ip: resolveRequestIp(req),
            });
            return jsonResponse({ ok: true, pending: true, ...request });
        }

        // Partial patch of an existing discount by discountId. Same
        // validation as admin_create_discount, applied only to the fields
        // present in the body — same conditional pattern as
        // admin_update_plan above. Never touches redeemed_count.
        if (action === "admin_update_discount") {
            const discountId = cleanText(body.discountId);
            const stepUpChallengeId = cleanText(body.stepUpChallengeId);
            const reason = cleanText(body.reason);
            if (!discountId) return jsonResponse({ ok: false, error: "discountId es obligatorio." }, { status: 400 });
            if (!stepUpChallengeId) return jsonResponse({ ok: false, error: "Falta la reautenticación reforzada para esta acción." }, { status: 400 });
            if (reason.length < 4) return jsonResponse({ ok: false, error: "Debes indicar el motivo de la solicitud (mínimo 4 caracteres)." }, { status: 400 });

            const updates: UnknownRecord = {};

            if (body.code !== undefined) {
                const code = cleanText(body.code).toUpperCase();
                if (!code) return jsonResponse({ ok: false, error: "code no puede estar vacío." }, { status: 400 });
                updates.code = code;
            }
            if (body.label !== undefined) {
                const label = cleanText(body.label);
                if (!label) return jsonResponse({ ok: false, error: "label no puede estar vacío." }, { status: 400 });
                updates.label = label;
            }
            if (body.discount_type !== undefined) {
                const discountType = cleanText(body.discount_type);
                if (!["percent", "fixed_amount"].includes(discountType)) {
                    return jsonResponse({ ok: false, error: "discount_type debe ser percent o fixed_amount." }, { status: 400 });
                }
                updates.discount_type = discountType;
                // Symmetric case to the value-block lookup below: discount_type
                // is being patched to "percent" but value isn't part of this
                // same patch. Fetch the row's current value so the <=100 cap
                // still applies against the value that will actually end up
                // persisted (otherwise a fixed_amount discount with value=500
                // could be flipped to percent with no rejection).
                if (discountType === "percent" && body.value === undefined) {
                    const { data: currentRow, error: currentRowError } = await supabase
                        .from("billing_discounts")
                        .select("value")
                        .eq("id", discountId)
                        .maybeSingle();
                    if (currentRowError) throw new Error(currentRowError.message);
                    const currentValue = Number((currentRow as UnknownRecord | null)?.value);
                    if (Number.isFinite(currentValue) && currentValue > 100) {
                        return jsonResponse({ ok: false, error: "value inválido para el tipo de descuento seleccionado." }, { status: 400 });
                    }
                }
            }
            if (body.applies_to !== undefined) {
                const appliesTo = cleanText(body.applies_to);
                if (!["onboarding", "subscription", "annual", "initial_total"].includes(appliesTo)) {
                    return jsonResponse({ ok: false, error: "applies_to inválido." }, { status: 400 });
                }
                updates.applies_to = appliesTo;
            }
            if (body.value !== undefined) {
                const value = Number(body.value);
                if (!Number.isFinite(value) || value < 0) {
                    return jsonResponse({ ok: false, error: "value debe ser un número mayor o igual a 0." }, { status: 400 });
                }
                // Percent discounts can't exceed 100% — a business rule, not
                // a DB CHECK. If discount_type isn't part of this same
                // patch, fetch the row's current type so the cap still
                // applies against the value actually being persisted.
                let effectiveType = cleanText(updates.discount_type);
                if (!effectiveType) {
                    const { data: currentRow, error: currentRowError } = await supabase
                        .from("billing_discounts")
                        .select("discount_type")
                        .eq("id", discountId)
                        .maybeSingle();
                    if (currentRowError) throw new Error(currentRowError.message);
                    effectiveType = cleanText((currentRow as UnknownRecord | null)?.discount_type);
                }
                if (effectiveType === "percent" && value > 100) {
                    return jsonResponse({ ok: false, error: "value inválido para el tipo de descuento seleccionado." }, { status: 400 });
                }
                updates.value = value;
            }
            // Igual que en admin_create_discount: se guarda la fecha cruda
            // (sin ISO todavía) para que el hash de step-up coincida con lo
            // que el frontend puede predecir; la conversión pasa en el
            // ejecutor "update_discount", justo antes de actualizar.
            if (body.starts_at !== undefined) {
                updates.starts_at = body.starts_at ? cleanText(body.starts_at) : null;
            }
            if (body.ends_at !== undefined) {
                updates.ends_at = body.ends_at ? cleanText(body.ends_at) : null;
            }
            if (body.max_redemptions !== undefined) {
                const maxRedemptions = body.max_redemptions === null ? null : Number(body.max_redemptions);
                if (maxRedemptions !== null && (!Number.isInteger(maxRedemptions) || maxRedemptions <= 0)) {
                    return jsonResponse({ ok: false, error: "max_redemptions debe ser un entero positivo." }, { status: 400 });
                }
                updates.max_redemptions = maxRedemptions;
            }
            if (body.is_active !== undefined) updates.is_active = Boolean(body.is_active);

            if (!Object.keys(updates).length) {
                return jsonResponse({ ok: false, error: "Nada que actualizar." }, { status: 400 });
            }

            await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, {
                actionType: "update_discount",
                resourceType: "billing_discount",
                resourceId: discountId,
                payload: updates,
            });
            const request = await createApprovalRequest(supabase, profile.userId, {
                actionType: "update_discount",
                resourceType: "billing_discount",
                resourceId: discountId,
                payload: updates,
                riskLevel: "N2",
                reason,
                requestStepUpChallengeId: stepUpChallengeId,
            });
            await logAuditEvent(supabase, {
                actorUserId: profile.userId,
                action: "discount.update_requested",
                resourceType: "billing_discount",
                resourceId: discountId,
                newValue: updates,
                reason,
                riskLevel: "N2",
                approvalRequestId: request.approvalRequestId,
                ip: resolveRequestIp(req),
            });
            return jsonResponse({ ok: true, pending: true, ...request });
        }

        // Código de descuento asignado a un negocio (2026-10-26,
        // docs/admin/CODIGOS_DESCUENTO_INTERNOS.md). Asignar o quitar pasa por
        // maker/checker igual que crear o editar un descuento: cambia lo que
        // ese negocio paga cada mes.
        if (action === "admin_get_organization_discount") {
            const organizationId = cleanText(body.organizationId);
            if (!organizationId) return jsonResponse({ ok: false, error: "Falta el negocio." }, { status: 400 });
            const { data: assigned, error: assignedError } = await supabase
                .from("organization_assigned_discounts")
                .select("assigned_at, note, billing_discounts(code, label, recurring_plan_discount_percent, recurring_discount_scope, recurring_ends_at)")
                .eq("organization_id", organizationId)
                .maybeSingle();
            if (assignedError) throw new Error(assignedError.message);
            const discount = (assigned as UnknownRecord | null)?.billing_discounts as UnknownRecord | null | undefined;
            const pending = await pendingOrganizationDiscountRequest(supabase, organizationId);
            return jsonResponse({
                ok: true,
                assigned: assigned && discount
                    ? {
                        code: discount.code,
                        label: discount.label,
                        percent: Number(discount.recurring_plan_discount_percent ?? 0),
                        scope: discount.recurring_discount_scope === "total" ? "total" : "base",
                        endsAt: discount.recurring_ends_at ?? null,
                        assignedAt: (assigned as UnknownRecord).assigned_at,
                        note: (assigned as UnknownRecord).note ?? null,
                    }
                    : null,
                pending: pending === undefined ? null : { code: pending },
            });
        }

        if (action === "admin_set_organization_discount") {
            const organizationId = cleanText(body.organizationId);
            const code = cleanText(body.code).toUpperCase();
            const reason = cleanText(body.reason);
            const stepUpChallengeId = cleanText(body.stepUpChallengeId);
            if (!organizationId) return jsonResponse({ ok: false, error: "Falta el negocio." }, { status: 400 });
            if (reason.length < 4) return jsonResponse({ ok: false, error: "Escribe el motivo de la solicitud." }, { status: 400 });
            if (!stepUpChallengeId) return jsonResponse({ ok: false, error: "Falta la reautenticación reforzada para esta acción." }, { status: 400 });
            if (code) {
                const { data: discount, error } = await supabase
                    .from("billing_discounts")
                    .select("is_active, recurring_plan_discount_percent")
                    .eq("code", code)
                    .maybeSingle();
                if (error) throw new Error(error.message);
                if (!discount) return jsonResponse({ ok: false, error: `El código ${code} no existe.` }, { status: 400 });
                if (!discount.is_active) return jsonResponse({ ok: false, error: `El código ${code} está desactivado.` }, { status: 400 });
                if (!(Number(discount.recurring_plan_discount_percent ?? 0) > 0)) {
                    return jsonResponse({ ok: false, error: `El código ${code} no tiene descuento mensual; solo sirve en el checkout.` }, { status: 400 });
                }
            }
            if ((await pendingOrganizationDiscountRequest(supabase, organizationId)) !== undefined) {
                return jsonResponse({ ok: false, error: "Ya hay una solicitud de código pendiente para este negocio." }, { status: 409 });
            }
            const payload = { code: code || null };
            await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, {
                actionType: "set_organization_discount",
                resourceType: "organization",
                resourceId: organizationId,
                payload,
            });
            const request = await createApprovalRequest(supabase, profile.userId, {
                actionType: "set_organization_discount",
                resourceType: "organization",
                resourceId: organizationId,
                payload: { ...payload, note: reason },
                riskLevel: "N2",
                reason,
                requestStepUpChallengeId: stepUpChallengeId,
            });
            await logAuditEvent(supabase, {
                actorUserId: profile.userId,
                action: "organization.discount_change_requested",
                resourceType: "organization",
                resourceId: organizationId,
                newValue: payload,
                reason,
                riskLevel: "N2",
                approvalRequestId: request.approvalRequestId,
                ip: resolveRequestIp(req),
            });
            return jsonResponse({ ok: true, pending: true, ...request });
        }

        // Portal interno (/admin): correo(s) que reciben los avisos internos de
        // Simplia (activación pendiente, etc.) — antes solo editable por SQL
        // directo contra billing_settings.
        if (action === "admin_get_notification_emails") {
            const { data, error } = await supabase
                .from("billing_settings")
                .select("value")
                .eq("key", "admin_notification_email")
                .maybeSingle();
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true, emails: parseNotificationEmails((data as UnknownRecord | null)?.value) });
        }

        if (action === "admin_update_notification_emails") {
            const emails = Array.isArray(body.emails)
                ? (body.emails as unknown[]).map((item) => cleanText(item)).filter(Boolean)
                : [];
            if (!emails.length) {
                return jsonResponse({ ok: false, error: "Agrega al menos un correo." }, { status: 400 });
            }
            const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            const invalidEmail = emails.find((email) => !emailPattern.test(email));
            if (invalidEmail) {
                return jsonResponse({ ok: false, error: `Correo inválido: ${invalidEmail}` }, { status: 400 });
            }
            const { error } = await supabase
                .from("billing_settings")
                .upsert({ key: "admin_notification_email", value: { email: emails[0], emails } }, { onConflict: "key" });
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true });
        }

        // Finanzas → Tarifas de WhatsApp (docs/campaigns/COSTOS_Y_TARIFAS_WHATSAPP.md).
        // Edición manual por país o por mercado, o importación del CSV de Meta.
        // Nunca sobrescribe: admin_set_whatsapp_prices cierra la fila vigente e
        // inserta otra, y lo ya enviado conserva su instantánea de precio.
        if (action === "admin_update_whatsapp_prices") {
            const stepUpChallengeId = cleanText(body.stepUpChallengeId);
            const reason = cleanText(body.reason);
            const source = cleanText(body.source) === "meta_csv" ? "meta_csv" : "manual";
            // Congelado tal cual llegó: el hash del step-up se calculó sobre esto.
            const changes = body.changes as unknown;
            if (!stepUpChallengeId) return jsonResponse({ ok: false, error: "Falta la reautenticación reforzada para esta acción." }, { status: 400 });
            if (reason.length < 4) return jsonResponse({ ok: false, error: "Debes indicar el motivo del cambio (mínimo 4 caracteres)." }, { status: 400 });
            const priceError = validateWhatsappPriceChanges(changes);
            if (priceError) return jsonResponse({ ok: false, error: priceError }, { status: 400 });

            await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, {
                actionType: "update_whatsapp_prices",
                resourceType: "whatsapp_message_prices",
                resourceId: null,
                payload: { changes, source },
            });
            const { data: changedRows, error } = await supabase.rpc("admin_set_whatsapp_prices", {
                p_changes: toJson(changes),
                p_reason: reason,
                p_source: source,
                p_actor: profile.userId,
                p_actor_email: profile.email,
            });
            if (error) throw new Error(error.message);
            await logAuditEvent(supabase, {
                actorUserId: profile.userId,
                action: "whatsapp_prices.updated",
                resourceType: "whatsapp_message_prices",
                resourceId: null,
                newValue: { changes, source, changedRows },
                reason,
                riskLevel: "N2",
                ip: resolveRequestIp(req),
            });
            return jsonResponse({ ok: true, changedRows: Number(changedRows ?? 0) });
        }

        // /admin → Legal: los textos legales que el cliente acepta (decisión del dueño, 2026-12-23; docs/legal/README.md,
        // «Editar desde /admin»). Publicar crea una versión nueva y archiva la vigente, nunca sobrescribe: la versión que
        // un cliente aceptó es la evidencia de lo que leyó. Rige al instante en el entorno donde se publica.
        if (action === "admin_list_terms_documents") {
            const codes = EDITABLE_TERMS_DOCUMENTS.map((document) => document.code);
            const { data, error } = await supabase
                .from("terms_documents")
                .select("id, code, version, title, status, effective_at, created_by, metadata")
                .in("code", codes)
                .in("status", ["active", "archived"])
                .order("effective_at", { ascending: false });
            if (error) throw new Error(error.message);
            const rows = (data ?? []) as UnknownRecord[];
            const activeIds = rows.filter((row) => row.status === "active").map((row) => cleanText(row.id));
            const authorIds = [...new Set(rows.map((row) => cleanText(row.created_by)).filter(Boolean))];
            const [contentResult, authorResult] = await Promise.all([
                activeIds.length
                    ? supabase.from("terms_documents").select("id, content_md").in("id", activeIds)
                    : Promise.resolve({ data: [] as UnknownRecord[], error: null }),
                authorIds.length
                    ? supabase.from("user_profiles").select("id, email, display_name").in("id", authorIds)
                    : Promise.resolve({ data: [] as UnknownRecord[], error: null }),
            ]);
            if (contentResult.error) throw new Error(contentResult.error.message);
            const contentById = new Map(((contentResult.data ?? []) as UnknownRecord[])
                .map((row) => [cleanText(row.id), String(row.content_md ?? "")]));
            const authorById = new Map(((authorResult.data ?? []) as UnknownRecord[])
                .map((row) => [cleanText(row.id), cleanText(row.display_name) || cleanText(row.email)]));
            const describe = (row: UnknownRecord) => {
                const metadata = (row.metadata ?? {}) as UnknownRecord;
                return {
                    id: cleanText(row.id),
                    version: cleanText(row.version),
                    title: cleanText(row.title),
                    status: cleanText(row.status),
                    effectiveAt: row.effective_at ?? null,
                    publishedFromAdmin: cleanText(metadata.published_from) === "admin_editor",
                    publishedBy: authorById.get(cleanText(row.created_by)) || null,
                    reason: cleanText(metadata.reason) || null,
                    // Copiada desde el otro entorno (legal-terms-sync): de cuál.
                    syncedFrom: cleanText(((metadata.synced_from ?? {}) as UnknownRecord).environment) || null,
                };
            };
            // Pruebas y producción, siempre iguales (decisión del dueño, 2026-12-23): lo vigente del otro entorno, para
            // comparar. Si no responde, la pantalla lo dice y lo de aquí se sigue viendo y editando.
            const here = appEnvironment();
            const peerEnvironment = otherEnvironment(here);
            const peerStatus = await callLegalSyncPeer("status");
            const peerDocuments = peerDocumentsByCode(peerStatus.ok ? peerStatus.data : {});
            const documents = await Promise.all(EDITABLE_TERMS_DOCUMENTS.map(async (document) => {
                const versions = rows.filter((row) => row.code === document.code);
                const active = versions.find((row) => row.status === "active") ?? null;
                const contentMd = active ? contentById.get(cleanText(active.id)) ?? "" : "";
                const contentHash = active ? await termsContentHash(cleanText(active.title), contentMd) : "";
                const peer = peerDocuments.get(document.code) ?? null;
                return {
                    ...document,
                    active: active ? { ...describe(active), contentMd, contentHash } : null,
                    history: versions.map(describe),
                    peer: peerStatus.ok
                        ? {
                            state: comparePeerDocument(active ? { version: cleanText(active.version), contentHash } : null, peer),
                            version: peer?.version ?? null,
                            title: peer?.title ?? null,
                            contentHash: peer?.contentHash ?? null,
                            effectiveAt: peer?.effectiveAt ?? null,
                        }
                        : null,
                };
            }));
            return jsonResponse({
                ok: true,
                documents,
                checkoutPhrase: TERMS_ACCEPTANCE_CHECKBOX_TEXT,
                sync: {
                    environment: here,
                    peerEnvironment,
                    peerLabel: environmentLabel(peerEnvironment),
                    available: peerStatus.ok,
                    reason: peerStatus.ok ? null : peerStatus.reason,
                    message: peerStatus.ok ? null : peerStatus.message,
                },
            });
        }

        if (action === "admin_get_terms_document") {
            const documentId = cleanText(body.documentId);
            if (!documentId) return jsonResponse({ ok: false, error: "Falta la versión." }, { status: 400 });
            const { data, error } = await supabase
                .from("terms_documents")
                .select("id, code, version, title, content_md, status, effective_at")
                .eq("id", documentId)
                .maybeSingle();
            if (error) throw new Error(error.message);
            if (!data || !editableTermsDocument(cleanText(data.code))) {
                return jsonResponse({ ok: false, error: "No se encontró esa versión." }, { status: 404 });
            }
            return jsonResponse({
                ok: true,
                document: {
                    id: cleanText(data.id),
                    code: cleanText(data.code),
                    version: cleanText(data.version),
                    title: cleanText(data.title),
                    contentMd: String(data.content_md ?? ""),
                    status: cleanText(data.status),
                    effectiveAt: data.effective_at ?? null,
                },
            });
        }

        if (action === "admin_publish_terms_document") {
            const stepUpChallengeId = cleanText(body.stepUpChallengeId);
            const code = cleanText(body.code);
            const baseDocumentId = cleanText(body.baseDocumentId);
            // Tal cual llegaron: el hash del step-up se calculó sobre estos valores exactos.
            const version = String(body.version ?? "");
            const title = String(body.title ?? "");
            const contentMd = String(body.contentMd ?? "");
            const reason = cleanText(body.reason);
            if (!stepUpChallengeId) return jsonResponse({ ok: false, error: "Falta la reautenticación reforzada para esta acción." }, { status: 400 });
            if (!editableTermsDocument(code)) return jsonResponse({ ok: false, error: "Ese documento no se edita desde aquí." }, { status: 400 });
            if (!baseDocumentId) return jsonResponse({ ok: false, error: "Falta la versión sobre la que editaste." }, { status: 400 });

            const { data: current, error: currentError } = await supabase
                .from("terms_documents")
                .select("id, version, title, content_md")
                .eq("code", code)
                .eq("status", "active")
                .order("effective_at", { ascending: false })
                .limit(1)
                .maybeSingle();
            if (currentError) throw new Error(currentError.message);
            if (!current) return jsonResponse({ ok: false, error: "Ese documento no tiene una versión vigente." }, { status: 404 });
            if (cleanText(current.id) !== baseDocumentId) {
                return jsonResponse({
                    ok: false,
                    error: "Otra persona publicó una versión mientras editabas. Recarga y vuelve a aplicar tus cambios.",
                }, { status: 409 });
            }
            const draftError = termsDraftError(
                { code, version, title, contentMd, reason },
                { version: cleanText(current.version), title: cleanText(current.title), contentMd: String(current.content_md ?? "") },
                TERMS_ACCEPTANCE_CHECKBOX_TEXT,
            );
            if (draftError) return jsonResponse({ ok: false, error: draftError }, { status: 400 });
            // El otro entorno no puede tener ya esa versión (u otra mayor): la copia chocaría y quedarían distintos.
            // Si no responde, se publica igual aquí y la copia se repite después con «Copiar a …».
            const peerBefore = await callLegalSyncPeer("status");
            const peerCurrent = peerBefore.ok ? peerDocumentsByCode(peerBefore.data).get(code) : undefined;
            if (peerCurrent && compareTermsVersions(version.trim(), peerCurrent.version) <= 0) {
                const peerLabel = environmentLabel(otherEnvironment(appEnvironment()));
                return jsonResponse({
                    ok: false,
                    error: `En ${peerLabel} ya rige la versión ${peerCurrent.version}. Usa una versión mayor para que los dos entornos queden iguales.`,
                }, { status: 409 });
            }

            await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, {
                actionType: "publish_terms_document",
                resourceType: "terms_document",
                resourceId: code,
                payload: { code, baseDocumentId, version, title, contentMd },
            });
            // La función SQL es de 20261223140000 y database.types.ts se regenera desde la base: hasta entonces, sin tipos.
            const { data: published, error } = await asUntypedRpcClient(supabase).rpc("admin_publish_terms_document", {
                p_code: code,
                p_base_document_id: baseDocumentId,
                p_version: version.trim(),
                p_title: title.trim(),
                p_content_md: contentMd.replace(/\r\n/g, "\n").trim(),
                p_reason: reason,
                p_actor: profile.userId,
            });
            if (error) {
                if (/Otra persona publicó|Ya existe la versión/.test(error.message)) {
                    return jsonResponse({ ok: false, error: error.message }, { status: 409 });
                }
                throw new Error(error.message);
            }
            await logAuditEvent(supabase, {
                actorUserId: profile.userId,
                action: "terms_document.published",
                resourceType: "terms_document",
                resourceId: code,
                previousValue: { documentId: baseDocumentId, version: cleanText(current.version), title: cleanText(current.title) },
                newValue: { ...((published ?? {}) as UnknownRecord), title: title.trim() },
                reason,
                riskLevel: "N2",
                ip: resolveRequestIp(req),
            });
            // Y el mismo texto, al otro entorno. Nunca se avisa a los clientes.
            const copy = await callLegalSyncPeer("publish", {
                code,
                version: version.trim(),
                title: title.trim(),
                contentMd: normalizeTermsContent(contentMd),
                reason,
                sourceDocumentId: cleanText(((published ?? {}) as UnknownRecord).id) || null,
                sourcePublishedBy: profile.email || null,
            });
            const peerLabel = environmentLabel(otherEnvironment(appEnvironment()));
            return jsonResponse({
                ok: true,
                published,
                sync: copy.ok
                    ? { ok: true, peerLabel, status: cleanText(copy.data.status) || "published", message: null }
                    : { ok: false, peerLabel, status: copy.reason, message: copy.message },
            });
        }

        // «Copiar a …» / «Traer de …»: iguala un documento entre pruebas y producción cuando quedaron distintos (la copia
        // automática falló, o se publicó con una migración en un solo entorno). Step-up atado a la versión y la huella
        // exactas que se ven en pantalla: si cambió mientras tanto, se pide recargar.
        if (action === "admin_sync_terms_document") {
            const stepUpChallengeId = cleanText(body.stepUpChallengeId);
            const code = cleanText(body.code);
            const direction = cleanText(body.direction);
            const version = cleanText(body.version);
            const contentHash = cleanText(body.contentHash);
            if (!stepUpChallengeId) return jsonResponse({ ok: false, error: "Falta la reautenticación reforzada para esta acción." }, { status: 400 });
            if (!editableTermsDocument(code)) return jsonResponse({ ok: false, error: "Ese documento no se edita desde aquí." }, { status: 400 });
            if (direction !== "push" && direction !== "pull") return jsonResponse({ ok: false, error: "Dirección inválida." }, { status: 400 });
            if (!version || !contentHash) return jsonResponse({ ok: false, error: "Falta la versión que se va a copiar." }, { status: 400 });
            const here = appEnvironment();
            const peerEnvironment = otherEnvironment(here);
            const peerLabel = environmentLabel(peerEnvironment);
            const changedMessage = "El documento cambió mientras tanto. Recarga y vuelve a intentarlo.";

            // Lo que se va a copiar, comprobado contra lo que se vio en pantalla.
            let source: { id: string | null; version: string; title: string; contentMd: string; reason: string | null };
            if (direction === "push") {
                const { data: current, error: currentError } = await supabase
                    .from("terms_documents")
                    .select("id, version, title, content_md, metadata")
                    .eq("code", code)
                    .eq("status", "active")
                    .order("effective_at", { ascending: false })
                    .limit(1)
                    .maybeSingle();
                if (currentError) throw new Error(currentError.message);
                if (!current) return jsonResponse({ ok: false, error: "Ese documento no tiene una versión vigente aquí." }, { status: 404 });
                source = {
                    id: cleanText(current.id),
                    version: cleanText(current.version),
                    title: cleanText(current.title),
                    contentMd: String(current.content_md ?? ""),
                    reason: cleanText(((current.metadata ?? {}) as UnknownRecord).reason) || null,
                };
            } else {
                const fetched = await callLegalSyncPeer("get", { code });
                if (!fetched.ok) return jsonResponse({ ok: false, error: fetched.message }, { status: 502 });
                const document = (fetched.data.document ?? {}) as UnknownRecord;
                source = {
                    id: cleanText(document.id) || null,
                    version: cleanText(document.version),
                    title: cleanText(document.title),
                    contentMd: String(document.contentMd ?? ""),
                    reason: cleanText(document.reason) || null,
                };
            }
            if (source.version !== version || await termsContentHash(source.title, source.contentMd) !== contentHash) {
                return jsonResponse({ ok: false, error: changedMessage }, { status: 409 });
            }

            await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, {
                actionType: "sync_terms_document",
                resourceType: "terms_document",
                resourceId: code,
                payload: { code, direction, version, contentHash },
            });

            if (direction === "push") {
                const copy = await callLegalSyncPeer("publish", {
                    code,
                    version: source.version,
                    title: source.title,
                    contentMd: normalizeTermsContent(source.contentMd),
                    reason: source.reason ?? "",
                    sourceDocumentId: source.id,
                    sourcePublishedBy: profile.email || null,
                });
                if (!copy.ok) return jsonResponse({ ok: false, error: copy.message }, { status: copy.status === 409 ? 409 : 502 });
                await logAuditEvent(supabase, {
                    actorUserId: profile.userId,
                    action: "terms_document.sync_requested",
                    resourceType: "terms_document",
                    resourceId: code,
                    newValue: { direction, to: peerEnvironment, version: source.version, status: cleanText(copy.data.status) },
                    riskLevel: "N2",
                    ip: resolveRequestIp(req),
                });
                return jsonResponse({ ok: true, status: cleanText(copy.data.status) || "published", version: source.version, peerLabel });
            }

            const applied = await applySyncedTermsDocument(termsSyncDatabase(supabase), {
                code,
                version: source.version,
                title: source.title,
                contentMd: source.contentMd,
                reason: source.reason ?? "",
                sourceEnvironment: peerEnvironment,
                sourceDocumentId: source.id,
                sourcePublishedBy: null,
                actorUserId: profile.userId,
            });
            if (!applied.ok) return jsonResponse({ ok: false, error: applied.error }, { status: applied.status });
            await logAuditEvent(supabase, {
                actorUserId: profile.userId,
                action: "terms_document.sync_requested",
                resourceType: "terms_document",
                resourceId: code,
                previousValue: { version: applied.previousVersion },
                newValue: { direction, from: peerEnvironment, version: applied.version, status: applied.status, documentId: applied.documentId },
                riskLevel: "N2",
                ip: resolveRequestIp(req),
            });
            return jsonResponse({ ok: true, status: applied.status, version: applied.version, peerLabel });
        }

        // Decide (aprueba/rechaza) las solicitudes creadas por
        // admin_delete_organization/admin_update_plan/admin_create_discount/
        // admin_update_discount/admin_update_billing_period_payment de
        // arriba — mismo motor y misma forma que decide_approval_request en
        // internal-admin-api (Fase C), pero los ejecutores de estas 5
        // acciones solo están registrados EN ESTE archivo (cada Edge
        // Function es un runtime Deno aislado — ver docs/admin/RBAC_INTERNO_SIMPLIALEADS.md §14).
        if (action === "admin_decide_approval_request") {
            const approvalRequestId = cleanText(body.approvalRequestId);
            const decision = cleanText(body.decision);
            const stepUpChallengeId = cleanText(body.stepUpChallengeId);
            if (!approvalRequestId) return jsonResponse({ ok: false, error: "Falta la solicitud de aprobación." }, { status: 400 });
            if (decision !== "approved" && decision !== "rejected") {
                return jsonResponse({ ok: false, error: "Decisión inválida." }, { status: 400 });
            }
            if (!stepUpChallengeId) return jsonResponse({ ok: false, error: "Falta la reautenticación reforzada para esta acción." }, { status: 400 });
            await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, {
                actionType: "decide_approval_request",
                resourceType: "approval_request",
                resourceId: approvalRequestId,
                payload: { decision },
            });

            const result = await decideApprovalRequest(supabase, profile.userId, { approvalRequestId, decision });
            const isBootstrap = Boolean((result as UnknownRecord).selfApprovedBootstrap);
            await logAuditEvent(supabase, {
                actorUserId: profile.userId,
                action: isBootstrap ? `approval_request.self_approved_bootstrap_${decision}` : `approval_request.${decision}`,
                resourceType: "approval_request",
                resourceId: approvalRequestId,
                newValue: result,
                riskLevel: isBootstrap ? "N3" : "N2",
                approvalRequestId,
                ip: resolveRequestIp(req),
            });
            return jsonResponse({ ok: true, ...result });
        }

        return jsonResponse({ ok: false, error: `Acción desconocida: ${action}` }, { status: 400 });
    } catch (error) {
        return jsonResponse({ ok: false, error: errorMessage(error) }, { status: 500 });
    }
});
