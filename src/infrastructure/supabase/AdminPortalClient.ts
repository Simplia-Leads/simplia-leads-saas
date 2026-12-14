import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";
import type { OrganizationIntegrationsStatus } from "@/infrastructure/supabase/OrganizationIntegrationsClient";
import type {
    AdminBillingPeriodRow,
    AdminContactPurgeCandidate,
    AdminContactPurgePage,
    AdminContactPurgePreview,
    AdminDiscountRow,
    AdminPlanRow,
    AdminSubscriptionRow,
    AdminTrialRow,
    BillingPeriodPaymentStatus,
    MrrArrSnapshot,
    PendingActivationRow,
    ReceivablesAgingResult,
    RevenueTrendPoint,
    SubscriptionDistributionResult,
    TaxDocumentStatusResult,
    TrialFunnelResult,
    UsageAndDiscountResult,
} from "@/features/admin/model/types";

const FUNCTION_NAME = "organization-integrations-api";

interface BaseResponse {
    ok: boolean;
    error?: string;
    warning?: string;
}

/**
 * Respuesta de las 5 acciones financieras/destructivas de este archivo que
 * pasan por maker/checker (extensión de Fase D,
 * docs/admin/RBAC_INTERNO_SIMPLIALEADS.md §14): ya no ejecutan al llamarlas,
 * crean una solicitud pendiente de aprobación de otra persona.
 */
export interface PendingApproval {
    pending: true;
    approvalRequestId: string;
    expiresAt: string;
}

/** Aprueba/rechaza una solicitud creada por una de las 5 acciones de arriba. */
export const adminDecideOrgApprovalRequest = async (
    approvalRequestId: string,
    decision: "approved" | "rejected",
    stepUpChallengeId: string,
): Promise<{ approvalRequestId: string; status: string }> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { approvalRequestId: string; status: string }>(FUNCTION_NAME, {
        action: "admin_decide_approval_request",
        approvalRequestId,
        decision,
        stepUpChallengeId,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo decidir la solicitud.");
    return result;
};

interface RawBillingPeriod {
    id: string;
    organization_id: string;
    organizations?: { name?: string };
    period_start: string;
    period_end: string;
    plan_code: string;
    qualified_leads_count: number | string;
    extra_leads: number | string;
    base_price_usd: number | string;
    extras_amount_usd: number | string;
    whatsapp_messages_count: number | string;
    extra_whatsapp_messages: number | string;
    whatsapp_extras_amount_usd: number | string;
    total_amount_usd: number | string;
    payment_status: BillingPeriodPaymentStatus;
    paid_at: string | null;
    payment_note: string | null;
}

interface RawPlanRow {
    id: string;
    code: string;
    name: string;
    monthly_price_usd: number | string;
    included_qualified_leads: number | string;
    extra_lead_price_usd: number | string;
    included_whatsapp_messages: number | string;
    extra_whatsapp_message_price_usd: number | string;
    annual_discount_percent: number | string;
    annual_price_usd: number | string | null;
    is_popular: boolean;
    is_active: boolean;
    display_order: number | string;
    features: unknown;
}

interface RawDiscountRow {
    id: string;
    code: string | null;
    label: string;
    discount_type: string;
    value: number | string;
    applies_to: string;
    onboarding_price_usd: number | string | null;
    onboarding_fee_option_code: string | null;
    recurring_plan_discount_percent: number | string;
    starts_at: string | null;
    ends_at: string | null;
    max_redemptions: number | string | null;
    redeemed_count: number | string;
    is_active: boolean;
}

const toStringArray = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

const mapBillingPeriod = (row: RawBillingPeriod): AdminBillingPeriodRow => ({
    id: row.id,
    organizationId: row.organization_id,
    organizationName: row.organizations?.name || "Negocio sin nombre",
    periodStart: row.period_start,
    periodEnd: row.period_end,
    planCode: row.plan_code,
    qualifiedLeadsCount: Number(row.qualified_leads_count),
    extraLeads: Number(row.extra_leads),
    basePriceUsd: Number(row.base_price_usd),
    extrasAmountUsd: Number(row.extras_amount_usd),
    whatsappMessagesCount: Number(row.whatsapp_messages_count),
    extraWhatsappMessages: Number(row.extra_whatsapp_messages),
    whatsappExtrasAmountUsd: Number(row.whatsapp_extras_amount_usd),
    totalAmountUsd: Number(row.total_amount_usd),
    paymentStatus: row.payment_status,
    paidAt: row.paid_at,
    paymentNote: row.payment_note,
});

const mapPlanRow = (row: RawPlanRow): AdminPlanRow => ({
    id: row.id,
    code: row.code,
    name: row.name,
    monthlyPriceUsd: Number(row.monthly_price_usd),
    includedQualifiedLeads: Number(row.included_qualified_leads),
    extraLeadPriceUsd: Number(row.extra_lead_price_usd),
    includedWhatsappMessages: Number(row.included_whatsapp_messages),
    extraWhatsappMessagePriceUsd: Number(row.extra_whatsapp_message_price_usd),
    annualDiscountPercent: Number(row.annual_discount_percent ?? 0),
    annualPriceUsd: row.annual_price_usd === null ? null : Number(row.annual_price_usd),
    isPopular: row.is_popular,
    isActive: row.is_active,
    displayOrder: Number(row.display_order),
    features: toStringArray(row.features),
});

const mapDiscountRow = (row: RawDiscountRow): AdminDiscountRow => ({
    id: row.id,
    code: row.code ?? "",
    label: row.label,
    discountType: row.discount_type as AdminDiscountRow["discountType"],
    value: Number(row.value),
    appliesTo: row.applies_to as AdminDiscountRow["appliesTo"],
    onboardingPriceUsd: row.onboarding_price_usd === null || row.onboarding_price_usd === undefined
        ? null
        : Number(row.onboarding_price_usd),
    onboardingFeeOptionCode: row.onboarding_fee_option_code ?? null,
    recurringPlanDiscountPercent: Number(row.recurring_plan_discount_percent ?? 0),
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    maxRedemptions: row.max_redemptions === null || row.max_redemptions === undefined ? null : Number(row.max_redemptions),
    redeemedCount: Number(row.redeemed_count),
    isActive: row.is_active,
});

export const listPendingActivations = async (): Promise<PendingActivationRow[]> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { items: PendingActivationRow[] }>(FUNCTION_NAME, {
        action: "admin_list_pending_activations",
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron cargar las activaciones pendientes.");
    return result.items ?? [];
};

export const getOrganizationStatus = async (targetOrganizationId: string): Promise<OrganizationIntegrationsStatus> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { status: OrganizationIntegrationsStatus }>(FUNCTION_NAME, {
        action: "admin_get_status",
        targetOrganizationId,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo obtener el estado de la organización.");
    return result.status;
};

export const adminSaveChatwootCredentials = async (
    targetOrganizationId: string,
    apiToken: string,
    accountId: number,
    chatwootBaseUrl?: string | null,
    /** Solo se usa durante la primera activación desde Activaciones. */
    appOpenAiKey?: string,
    /** Solo para demo: clave temporal del bot financiada por Simplia. */
    botOpenAiKey?: string,
): Promise<{ warning: string | null; dashboardActive: boolean }> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & {
        status?: { dashboardActive?: boolean };
    }>(FUNCTION_NAME, {
        action: "admin_save_chatwoot_credentials",
        targetOrganizationId,
        apiToken,
        accountId,
        appOpenAiKey,
        botOpenAiKey,
        // Optional: for a self-hosted Chatwoot the backend needs the instance
        // base URL (parsed from the pasted settings URL); when omitted it falls
        // back to the shared default.
        ...(chatwootBaseUrl ? { chatwootBaseUrl } : {}),
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron guardar las credenciales de Chatwoot.");
    return {
        warning: result.warning ?? null,
        dashboardActive: Boolean(result.status?.dashboardActive),
    };
};

/**
 * Marca que Simplia ya registró la Meta App/TikTok App de una instancia
 * self-hosted en su propio /super_admin -- habilita el enlace a Chatwoot para
 * Facebook/Instagram/TikTok/WhatsApp Embedded Signup en /integraciones. En
 * Cloud compartido no hace falta nunca marcarlo (ya viene listo).
 */
export const adminUpdateChatwootOauthAppsStatus = async (
    targetOrganizationId: string,
    flags: { metaOauthAppReady?: boolean; tiktokOauthAppReady?: boolean },
): Promise<void> => {
    const result = await invokeAuthenticatedFunction<BaseResponse>(FUNCTION_NAME, {
        action: "admin_update_chatwoot_oauth_apps_status",
        targetOrganizationId,
        ...flags,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo actualizar el estado de las Apps de OAuth.");
};

/**
 * Guarda el correo (y, según el tipo de instancia, el password de Cloud o la
 * clave de Platform API de self-hosted) de la cuenta administradora que
 * Simplia YA tiene en el Chatwoot de este negocio — nunca crea una cuenta
 * nueva. Habilita /integraciones a conectar Facebook/Instagram/TikTok/
 * WhatsApp Embedded Signup sin crear ningún agente de Chatwoot.
 */
export const adminSaveChatwootAdminLogin = async (
    targetOrganizationId: string,
    adminEmail: string,
    secrets: { adminPassword?: string; platformApiKey?: string },
): Promise<void> => {
    const result = await invokeAuthenticatedFunction<BaseResponse>(FUNCTION_NAME, {
        action: "admin_save_chatwoot_admin_login",
        targetOrganizationId,
        adminEmail,
        ...(secrets.adminPassword ? { adminPassword: secrets.adminPassword } : {}),
        ...(secrets.platformApiKey ? { platformApiKey: secrets.platformApiKey } : {}),
    });
    if (!result.ok) throw new Error(result.error || "No se pudo guardar la cuenta administradora de Chatwoot.");
};

/** Guarda o reemplaza únicamente la clave OpenAI de la aplicación de Simplia. */
export const adminSaveAppOpenAiKey = async (
    targetOrganizationId: string,
    apiKey: string,
): Promise<void> => {
    const result = await invokeAuthenticatedFunction<BaseResponse>(FUNCTION_NAME, {
        action: "admin_save_app_openai_key",
        targetOrganizationId,
        apiKey,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo guardar la API key de OpenAI de la app.");
};

/**
 * Guarda o reemplaza la clave de OpenAI de QA del negocio. Es opcional: puesta, el asistente la usa solo en las
 * conversaciones marcadas como prueba silenciosa, así una corrida de QA sobre un negocio real no le cobra al cliente.
 */
export const adminSaveQaOpenAiKey = async (
    targetOrganizationId: string,
    apiKey: string,
): Promise<void> => {
    const result = await invokeAuthenticatedFunction<BaseResponse>(FUNCTION_NAME, {
        action: "admin_save_qa_openai_key",
        targetOrganizationId,
        apiKey,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo guardar la API key de OpenAI de QA.");
};

/** Quita la clave de OpenAI de QA: las pruebas vuelven a cobrar a la clave del negocio. */
export const adminRemoveQaOpenAiKey = async (targetOrganizationId: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<BaseResponse>(FUNCTION_NAME, {
        action: "admin_remove_qa_openai_key",
        targetOrganizationId,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo quitar la API key de OpenAI de QA.");
};

/** Guarda o reemplaza el enlace del grupo de WhatsApp de soporte de la empresa. */
export const adminSaveWhatsappGroup = async (
    targetOrganizationId: string,
    destination: string,
): Promise<void> => {
    const result = await invokeAuthenticatedFunction<BaseResponse>(FUNCTION_NAME, {
        action: "admin_save_whatsapp_group",
        targetOrganizationId,
        destination,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo guardar el grupo de WhatsApp.");
};

/** Archiva el grupo actual; conserva el registro para auditoría e historial. */
export const adminRemoveWhatsappGroup = async (targetOrganizationId: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<BaseResponse>(FUNCTION_NAME, {
        action: "admin_remove_whatsapp_group",
        targetOrganizationId,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo retirar el grupo de WhatsApp.");
};

/**
 * Borra COMPLETAMENTE un negocio (BDD + storage). Irreversible — pasa por
 * maker/checker: ya no ejecuta aquí, crea una solicitud que otra persona
 * debe aprobar (Seguridad → Aprobaciones).
 */
export const adminDeleteOrganization = async (
    targetOrganizationId: string,
    confirmName: string,
    stepUpChallengeId: string,
    reason: string,
): Promise<PendingApproval> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & PendingApproval>(FUNCTION_NAME, {
        action: "admin_delete_organization",
        targetOrganizationId,
        confirmName,
        stepUpChallengeId,
        reason,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo solicitar la eliminación de la organización.");
    return result;
};

interface RawContactPurgeCandidate {
    organization_id: string;
    organization_name: string;
    chatwoot_account_id: number | string;
    chatwoot_contact_id: number | string;
    contact_name: string | null;
    email: string | null;
    phone_number: string | null;
    identifier: string | null;
    last_activity_at: string | null;
    conversation_ids: Array<number | string> | null;
    conversation_count: number | string;
    latest_conversation_id: number | string | null;
    latest_conversation_status: string | null;
    latest_channel: string | null;
    latest_inbox_name: string | null;
}

const mapContactPurgeCandidate = (row: RawContactPurgeCandidate): AdminContactPurgeCandidate => ({
    organizationId: row.organization_id,
    organizationName: row.organization_name,
    chatwootAccountId: Number(row.chatwoot_account_id),
    chatwootContactId: Number(row.chatwoot_contact_id),
    contactName: row.contact_name,
    email: row.email,
    phoneNumber: row.phone_number,
    identifier: row.identifier,
    lastActivityAt: row.last_activity_at,
    conversationIds: (row.conversation_ids ?? []).map(Number).filter(Number.isFinite),
    conversationCount: Number(row.conversation_count),
    latestConversationId: row.latest_conversation_id == null ? null : Number(row.latest_conversation_id),
    latestConversationStatus: row.latest_conversation_status,
    latestChannel: row.latest_channel,
    latestInboxName: row.latest_inbox_name,
});

export const adminSearchContactPurgeCandidates = async (
    query: string,
    offset = 0,
): Promise<AdminContactPurgePage> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { items: RawContactPurgeCandidate[]; nextOffset: number | null }>(FUNCTION_NAME, {
        action: "admin_search_contact_purge_candidates",
        query,
        offset,
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron buscar contactos.");
    return {
        items: (result.items ?? []).map(mapContactPurgeCandidate),
        nextOffset: typeof result.nextOffset === "number" ? result.nextOffset : null,
    };
};

export const adminPreviewContactPurge = async (
    chatwootContactId: number,
): Promise<AdminContactPurgePreview> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { preview: AdminContactPurgePreview }>(FUNCTION_NAME, {
        action: "admin_preview_contact_purge",
        chatwootContactId,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo calcular el alcance del borrado.");
    return result.preview;
};

export const adminExecuteContactPurge = async (
    chatwootContactId: number,
    confirmation: string,
    stepUpChallengeId: string,
    reason: string,
): Promise<void> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { purged?: boolean }>(FUNCTION_NAME, {
        action: "admin_execute_contact_purge",
        chatwootContactId,
        confirmation,
        stepUpChallengeId,
        reason,
    });
    if (!result.ok || result.purged !== true) throw new Error(result.error || "No se pudo borrar el contacto.");
};

export const listSubscriptions = async (): Promise<AdminSubscriptionRow[]> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { items: AdminSubscriptionRow[] }>(FUNCTION_NAME, {
        action: "admin_list_subscriptions",
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron cargar las suscripciones.");
    return result.items ?? [];
};

export const listTrials = async (): Promise<AdminTrialRow[]> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { items: AdminTrialRow[] }>(FUNCTION_NAME, {
        action: "admin_list_trials",
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron cargar las pruebas.");
    return result.items ?? [];
};

export const adminExtendOnboarding = async (
    targetOrganizationId: string,
    hours = 24,
): Promise<void> => {
    const result = await invokeAuthenticatedFunction<BaseResponse>(FUNCTION_NAME, {
        action: "admin_extend_onboarding",
        targetOrganizationId,
        hours,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo extender el onboarding.");
};

export const adminRetryTrialActivation = async (targetOrganizationId: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<BaseResponse>(FUNCTION_NAME, {
        action: "admin_retry_trial_activation",
        targetOrganizationId,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo reintentar la activación.");
};

export const adminReactivateTrial = async (targetOrganizationId: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<BaseResponse>(FUNCTION_NAME, {
        action: "admin_reactivate_trial",
        targetOrganizationId,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo reactivar la prueba.");
};

export const adminAuthorizeTrialRegistrationByEmail = async (email: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<BaseResponse>(FUNCTION_NAME, {
        action: "admin_reactivate_trial",
        email,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo autorizar otra alta para el correo.");
};

export const adminPurgeTrial = async (
    targetOrganizationId: string,
    confirmName: string,
): Promise<void> => {
    const result = await invokeAuthenticatedFunction<BaseResponse>(FUNCTION_NAME, {
        action: "admin_purge_trial",
        targetOrganizationId,
        confirmName,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo purgar la prueba.");
};

export const adminUpdateSubscription = async (
    targetOrganizationId: string,
    updates: { planCode?: string; status?: string },
): Promise<void> => {
    const result = await invokeAuthenticatedFunction<BaseResponse>(FUNCTION_NAME, {
        action: "admin_update_subscription",
        targetOrganizationId,
        ...updates,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo actualizar la suscripción.");
};

export const listBillingPeriods = async (): Promise<AdminBillingPeriodRow[]> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { items: RawBillingPeriod[] }>(FUNCTION_NAME, {
        action: "admin_list_billing_periods",
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron cargar los períodos de facturación.");
    return (result.items ?? []).map(mapBillingPeriod);
};

export const adminUpdateBillingPeriodPayment = async (
    billingPeriodId: string,
    updates: { paymentStatus: BillingPeriodPaymentStatus; paymentNote?: string },
    stepUpChallengeId: string,
    reason: string,
): Promise<PendingApproval> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & PendingApproval>(FUNCTION_NAME, {
        action: "admin_update_billing_period_payment",
        billingPeriodId,
        paymentStatus: updates.paymentStatus,
        paymentNote: updates.paymentNote,
        stepUpChallengeId,
        reason,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo solicitar la actualización del pago del período.");
    return result;
};

// ---------------------------------------------------------------------
// Finanzas → Métricas — 7 lecturas agregadas, ninguna pasa por
// maker/checker. "Marcar pago" reutiliza adminUpdateBillingPeriodPayment
// de arriba sobre las filas de getFinanceReceivablesAging.
// ---------------------------------------------------------------------
export const getFinanceMrrSnapshot = async (): Promise<MrrArrSnapshot> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { snapshot: MrrArrSnapshot }>(FUNCTION_NAME, {
        action: "admin_finance_get_mrr_snapshot",
    });
    if (!result.ok) throw new Error(result.error || "No se pudo cargar el MRR/ARR.");
    return result.snapshot;
};

export const getFinanceRevenueTrend = async (range?: { dateFrom?: string; dateTo?: string }): Promise<RevenueTrendPoint[]> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { points: RevenueTrendPoint[] }>(FUNCTION_NAME, {
        action: "admin_finance_get_revenue_trend",
        ...range,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo cargar la tendencia de ingresos.");
    return result.points ?? [];
};

export const getFinanceReceivablesAging = async (): Promise<{ aging: ReceivablesAgingResult; pendingPeriods: AdminBillingPeriodRow[] }> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { aging: ReceivablesAgingResult; pendingPeriods: RawBillingPeriod[] }>(FUNCTION_NAME, {
        action: "admin_finance_get_receivables_aging",
    });
    if (!result.ok) throw new Error(result.error || "No se pudo cargar la cartera vencida.");
    return { aging: result.aging, pendingPeriods: (result.pendingPeriods ?? []).map(mapBillingPeriod) };
};

export const getFinanceSubscriptionDistribution = async (topN?: number): Promise<SubscriptionDistributionResult> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { distribution: SubscriptionDistributionResult }>(FUNCTION_NAME, {
        action: "admin_finance_get_subscription_distribution",
        topN,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo cargar la distribución de suscripciones.");
    return result.distribution;
};

export const getFinanceTrialFunnel = async (): Promise<TrialFunnelResult> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { funnel: TrialFunnelResult }>(FUNCTION_NAME, {
        action: "admin_finance_get_trial_funnel",
    });
    if (!result.ok) throw new Error(result.error || "No se pudo cargar el embudo de pruebas.");
    return result.funnel;
};

export const getFinanceUsageAndDiscounts = async (range?: { dateFrom?: string; dateTo?: string }): Promise<UsageAndDiscountResult> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { usage: UsageAndDiscountResult }>(FUNCTION_NAME, {
        action: "admin_finance_get_usage_and_discounts",
        ...range,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo cargar el uso facturable.");
    return result.usage;
};

export const getFinanceTaxDocumentsStatus = async (): Promise<TaxDocumentStatusResult> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { taxDocuments: TaxDocumentStatusResult }>(FUNCTION_NAME, {
        action: "admin_finance_get_tax_documents_status",
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron cargar los documentos fiscales.");
    return result.taxDocuments;
};

export const listAllPlans = async (): Promise<AdminPlanRow[]> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { items: RawPlanRow[] }>(FUNCTION_NAME, {
        action: "admin_list_plans",
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron cargar los planes.");
    return (result.items ?? []).map(mapPlanRow);
};

export const adminUpdatePlan = async (
    planId: string,
    updates: Partial<Record<string, unknown>>,
    stepUpChallengeId: string,
    reason: string,
): Promise<PendingApproval> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & PendingApproval>(FUNCTION_NAME, {
        action: "admin_update_plan",
        planId,
        ...updates,
        stepUpChallengeId,
        reason,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo solicitar la actualización del plan.");
    return result;
};

export const adminCreatePlan = async (
    input: Record<string, unknown>,
    stepUpChallengeId: string,
    reason: string,
): Promise<PendingApproval> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & PendingApproval>(FUNCTION_NAME, {
        action: "admin_create_plan",
        ...input,
        stepUpChallengeId,
        reason,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo solicitar la creación del plan.");
    return result;
};

/**
 * Finanzas → Tarifas de WhatsApp. `changes` y `source` deben ser EXACTAMENTE
 * el payload con que se creó el step-up (el backend recalcula su hash).
 * Cada cambio: {countryCodes: ["EC"]} o {market: "Rest of Latin America"} + prices.
 */
export interface WhatsappPriceChange {
    countryCodes?: string[];
    market?: string;
    prices: Partial<Record<"marketing" | "utility" | "authentication" | "service", number>>;
}

export const adminUpdateWhatsappPrices = async (input: {
    changes: WhatsappPriceChange[];
    source: "manual" | "meta_csv";
    reason: string;
    stepUpChallengeId: string;
}): Promise<{ changedRows: number }> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { changedRows?: number }>(FUNCTION_NAME, {
        action: "admin_update_whatsapp_prices",
        changes: input.changes,
        source: input.source,
        reason: input.reason,
        stepUpChallengeId: input.stepUpChallengeId,
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron guardar las tarifas.");
    return { changedRows: Number(result.changedRows ?? 0) };
};

export const listDiscounts = async (): Promise<AdminDiscountRow[]> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { items: RawDiscountRow[] }>(FUNCTION_NAME, {
        action: "admin_list_discounts",
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron cargar los descuentos.");
    return (result.items ?? []).map(mapDiscountRow);
};

export const adminCreateDiscount = async (
    input: Record<string, unknown>,
    stepUpChallengeId: string,
    reason: string,
): Promise<PendingApproval> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & PendingApproval>(FUNCTION_NAME, {
        action: "admin_create_discount",
        ...input,
        stepUpChallengeId,
        reason,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo solicitar la creación del descuento.");
    return result;
};

export const adminUpdateDiscount = async (
    discountId: string,
    updates: Record<string, unknown>,
    stepUpChallengeId: string,
    reason: string,
): Promise<PendingApproval> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & PendingApproval>(FUNCTION_NAME, {
        action: "admin_update_discount",
        discountId,
        ...updates,
        stepUpChallengeId,
        reason,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo solicitar la actualización del descuento.");
    return result;
};

export interface OrganizationDiscountState {
    assigned: {
        code: string;
        label: string;
        percent: number;
        scope: "base" | "total";
        endsAt: string | null;
        assignedAt: string;
        note: string | null;
    } | null;
    /** Solicitud aún sin decidir: `code` null significa «quitar el código». */
    pending: { code: string | null } | null;
}

/** Código de descuento asignado a un negocio (docs/admin/CODIGOS_DESCUENTO_INTERNOS.md). */
export const getOrganizationDiscount = async (organizationId: string): Promise<OrganizationDiscountState> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & OrganizationDiscountState>(FUNCTION_NAME, {
        action: "admin_get_organization_discount",
        organizationId,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo cargar el código de descuento del negocio.");
    return { assigned: result.assigned ?? null, pending: result.pending ?? null };
};

/** Pide asignar (`code`) o quitar (`null`) el código del negocio; lo aprueba otra persona. */
export const adminSetOrganizationDiscount = async (
    organizationId: string,
    code: string | null,
    stepUpChallengeId: string,
    reason: string,
): Promise<PendingApproval> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & PendingApproval>(FUNCTION_NAME, {
        action: "admin_set_organization_discount",
        organizationId,
        code: code ?? "",
        stepUpChallengeId,
        reason,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo solicitar el cambio de código.");
    return result;
};

/** Correo(s) internos de Simplia que reciben avisos (ej. "negocio listo para activar"). */
export const getNotificationEmails = async (): Promise<string[]> => {
    const result = await invokeAuthenticatedFunction<BaseResponse & { emails: string[] }>(FUNCTION_NAME, {
        action: "admin_get_notification_emails",
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron cargar los correos de notificación.");
    return result.emails ?? [];
};

export const adminUpdateNotificationEmails = async (emails: string[]): Promise<void> => {
    const result = await invokeAuthenticatedFunction<BaseResponse>(FUNCTION_NAME, {
        action: "admin_update_notification_emails",
        emails,
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron guardar los correos de notificación.");
};
