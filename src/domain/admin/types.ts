export interface PendingActivationRow {
    organizationId: string;
    organizationName: string;
    projectId: string;
    projectName: string;
    adminEmail: string;
    completedAt: string | null;
    reviewStatus: string;
    /** True cuando Simplia debe financiar temporalmente la key del bot. */
    isTrial: boolean;
    /** El cliente ya completó Google + su API key de OpenAI del bot (las obligatorias). */
    clientIntegrationsReady: boolean;
    /**
     * Meta es OPCIONAL desde SL-PMO-014: informativo para Simplia, nunca
     * retiene una activación. Si viene en true, esa configuración se copia a
     * cw.meta_*_configs al guardar las credenciales de Chatwoot.
     */
    metaAdsConfigured: boolean;
    metaCapiConfigured: boolean;
    /** Las credenciales se guardaron, pero esto no implica que la sincronización inicial haya terminado. */
    chatwootCredentialSaved: boolean;
    /** Clave de OpenAI del bot: propia del cliente o temporal de Simplia durante el trial. */
    openaiBotConfigured: boolean;
    /** Clave de OpenAI de la app: la carga Simplia en este mismo formulario de activación. */
    openaiAppConfigured: boolean;
    webhookConfigured: boolean;
    lastActivationFailedAt: string | null;
}

export interface AdminContactPurgeCandidate {
    organizationId: string;
    organizationName: string;
    chatwootAccountId: number;
    chatwootContactId: number;
    contactName: string | null;
    email: string | null;
    phoneNumber: string | null;
    identifier: string | null;
    lastActivityAt: string | null;
    conversationIds: number[];
    conversationCount: number;
    latestConversationId: number | null;
    latestConversationStatus: string | null;
    latestChannel: string | null;
    latestInboxName: string | null;
}

export interface AdminContactPurgePage {
    items: AdminContactPurgeCandidate[];
    nextOffset: number | null;
}

export interface AdminContactPurgeLeadProfile {
    contactId: number;
    name: string | null;
    email: string | null;
    phoneNumber: string | null;
    identifier: string | null;
    availabilityStatus: string | null;
    additionalAttributes: Record<string, unknown>;
    customAttributes: Record<string, unknown>;
}

export interface AdminContactPurgeConversationProfile {
    conversationId: number;
    status: string | null;
    channel: string | null;
    inboxName: string | null;
    labels: string[];
    businessStage: string | null;
    lastActivityAt: string | null;
    additionalAttributes: Record<string, unknown>;
    customAttributes: Record<string, unknown>;
    contactCustomAttributes: Record<string, unknown>;
}

export interface AdminContactPurgePreview {
    contactExists: boolean;
    conversationIds: number[];
    conversations: number;
    messages: number;
    memoryRows: number;
    appointments: number;
    qualificationRequests: number;
    operationalRows: number;
    privateFiles: number;
    paymentIntents: number;
    finalizedPayments: number;
    issuedDocuments: number;
    blockedByFinancialRecords: boolean;
    leadProfile: AdminContactPurgeLeadProfile | null;
    latestConversation: AdminContactPurgeConversationProfile | null;
}

export type AdminSubscriptionStatus = "active" | "past_due" | "suspended" | "canceled";

export interface AdminSubscriptionRow {
    organizationId: string;
    organizationName: string;
    status: AdminSubscriptionStatus;
    subscribedAt: string;
    currentPeriodStart: string;
    nextRenewalAt: string;
    planCode: string;
    planName: string;
    includedQualifiedLeads: number;
    monthlyPriceUsd: number;
    extraLeadPriceUsd: number;
    includedWhatsappMessages: number;
    extraWhatsappMessagePriceUsd: number;
    currentPeriodQualifiedLeads: number;
    currentPeriodWhatsappMessages: number;
    /** Clave de OpenAI de la app (Simplia, Project por cliente). */
    openaiAppConfigured: boolean;
    /** Clave de OpenAI del bot (la trae y paga el propio negocio). */
    openaiBotConfigured: boolean;
    chatwootConfigured: boolean;
    projectId: string | null;
    adminEmail: string;
    taxId: string;
    taxIdCountry: string;
}

export interface AdminTrialRow {
    organizationId: string;
    organizationName: string;
    adminEmail: string;
    status: "onboarding" | "activation_pending" | "trial_active" | "payment_due" | "payment_review" | "converted" | "expired" | "cleanup_pending";
    onboardingStartedAt: string | null;
    onboardingDueAt: string | null;
    activationRequestedAt: string | null;
    trialStartedAt: string | null;
    trialEndsAt: string | null;
    paymentGraceEndsAt: string | null;
    convertedAt: string | null;
    cleanupStartedAt: string | null;
    latestCheckout: Record<string, unknown> | null;
    /** Proyecto BRE más reciente del negocio, para el link "Ver onboarding". */
    projectId: string | null;
    /** Si ya tiene Chatwoot conectado, para habilitar el link "Ver dashboard". */
    chatwootConfigured: boolean;
}

export type BillingPeriodPaymentStatus = "pending" | "paid" | "waived";

export interface AdminBillingPeriodRow {
    id: string;
    organizationId: string;
    organizationName: string;
    periodStart: string;
    periodEnd: string;
    planCode: string;
    qualifiedLeadsCount: number;
    extraLeads: number;
    basePriceUsd: number;
    extrasAmountUsd: number;
    whatsappMessagesCount: number;
    extraWhatsappMessages: number;
    whatsappExtrasAmountUsd: number;
    totalAmountUsd: number;
    paymentStatus: BillingPeriodPaymentStatus;
    paidAt: string | null;
    paymentNote: string | null;
}

/** Fila unificada para el módulo Facturas — une pago inicial y período recurrente. */
export interface InvoiceRow {
    kind: "initial_payment" | "billing_period";
    id: string;
    organizationId: string;
    organizationName: string;
    date: string;
    amountUsd: number;
    /** Solo aplica a kind === "billing_period"; kind === "initial_payment" usa su propio estado de payment_intents. */
    paymentStatus: BillingPeriodPaymentStatus | null;
    /** Estado crudo: PaymentIntentStatus si es pago inicial, BillingPeriodPaymentStatus si es período. */
    rawStatus: string;
}

export type DiscountType = "percent" | "fixed_amount";
export type DiscountAppliesTo = "onboarding" | "subscription" | "annual" | "initial_total";

export interface AdminPlanRow {
    id: string;
    code: string;
    name: string;
    monthlyPriceUsd: number;
    includedQualifiedLeads: number;
    extraLeadPriceUsd: number;
    includedWhatsappMessages: number;
    extraWhatsappMessagePriceUsd: number;
    annualDiscountPercent: number;
    annualPriceUsd: number | null;
    isPopular: boolean;
    isActive: boolean;
    displayOrder: number;
    features: string[];
}

export interface AdminDiscountRow {
    id: string;
    code: string;
    label: string;
    discountType: DiscountType;
    value: number;
    appliesTo: DiscountAppliesTo;
    onboardingPriceUsd: number | null;
    onboardingFeeOptionCode: string | null;
    recurringPlanDiscountPercent: number;
    startsAt: string | null;
    endsAt: string | null;
    maxRedemptions: number | null;
    redeemedCount: number;
    isActive: boolean;
}

/** Navegación/filtro compartido entre los módulos del portal admin. */
export const ADMIN_PORTAL_TABS = ["overview", "companies", "finance", "support", "operations", "marketing", "partners", "legal", "security"] as const;
export const COMPANIES_SUB_TABS = ["subscriptions", "activations", "invoices"] as const;
export const FINANCE_SUB_TABS = ["plans", "metrics", "whatsapp_prices"] as const;
export type AdminPortalTab = (typeof ADMIN_PORTAL_TABS)[number];
export type CompaniesSubTab = (typeof COMPANIES_SUB_TABS)[number];
export type FinanceSubTab = (typeof FINANCE_SUB_TABS)[number];
export type ActivationsSubTab = "payments" | "chatwoot";

export interface OrgFilter {
    organizationId: string;
    organizationName: string;
}

/** "X de Y leads" usage label shown in the subscriptions table. */
export const formatUsageLabel = (row: Pick<AdminSubscriptionRow, "currentPeriodQualifiedLeads" | "includedQualifiedLeads">): string =>
    `${row.currentPeriodQualifiedLeads} de ${row.includedQualifiedLeads}`;

/** Extra leads beyond the plan quota in the current period (never negative). */
export const computeExtraLeads = (row: Pick<AdminSubscriptionRow, "currentPeriodQualifiedLeads" | "includedQualifiedLeads">): number =>
    Math.max(0, row.currentPeriodQualifiedLeads - row.includedQualifiedLeads);

/** "X de Y mensajes" WhatsApp usage label for the subscriptions table. */
export const formatWhatsappUsageLabel = (row: Pick<AdminSubscriptionRow, "currentPeriodWhatsappMessages" | "includedWhatsappMessages">): string =>
    `${row.currentPeriodWhatsappMessages.toLocaleString("es-EC")} de ${row.includedWhatsappMessages.toLocaleString("es-EC")}`;

/** Extra WhatsApp messages beyond the plan bundle (never negative). */
export const computeExtraWhatsappMessages = (row: Pick<AdminSubscriptionRow, "currentPeriodWhatsappMessages" | "includedWhatsappMessages">): number =>
    Math.max(0, row.currentPeriodWhatsappMessages - row.includedWhatsappMessages);

// ---------------------------------------------------------------------
// Finanzas → Métricas. Contrato de forma de las 7 acciones
// admin_finance_get_* — NO es lógica duplicada (el frontend nunca
// recalcula), solo el tipado de lo que devuelve
// supabase/functions/_shared/finance-metrics.ts. Ver
// docs/admin/METRICAS_FINANCIERAS_SIMPLIALEADS.md.
// ---------------------------------------------------------------------
export interface MrrArrSnapshot {
    mrrUsd: number;
    arrUsd: number;
    activeOrganizationsCount: number;
    monthlyCycleCount: number;
    annualCycleCount: number;
    averageRevenuePerAccountUsd: number;
}

export interface RevenueTrendPoint {
    weekStart: string;
    baseAmountUsd: number;
    extraLeadsAmountUsd: number;
    extraWhatsappAmountUsd: number;
    totalBilledUsd: number;
    totalCollectedUsd: number;
    periodsClosedCount: number;
}

export interface AgingBucket {
    label: string;
    minDays: number;
    maxDays: number | null;
    totalUsd: number;
    count: number;
}

export interface AgingByOrganization {
    organizationId: string;
    organizationName: string;
    totalOutstandingUsd: number;
    periodsCount: number;
    oldestPeriodEnd: string;
    maxDaysPastDue: number;
}

export interface ReceivablesAgingResult {
    totalOutstandingUsd: number;
    totalOutstandingCount: number;
    buckets: AgingBucket[];
    byOrganization: AgingByOrganization[];
}

export interface PlanDistributionRow {
    planCode: string;
    planName: string;
    count: number;
    mrrUsd: number;
}

export interface TopMrrOrganization {
    organizationId: string;
    organizationName: string;
    planCode: string;
    billingCycle: "monthly" | "annual";
    mrrUsd: number;
}

export interface SubscriptionDistributionResult {
    byStatus: Record<AdminSubscriptionStatus, number>;
    byPlan: PlanDistributionRow[];
    topByMrr: TopMrrOrganization[];
}

export type TrialFunnelStatus =
    | "onboarding"
    | "activation_pending"
    | "trial_active"
    | "payment_due"
    | "payment_review"
    | "converted"
    | "expired"
    | "cleanup_pending";

export interface TrialFunnelResult {
    counts: Record<TrialFunnelStatus, number>;
    totalTrials: number;
    conversionRate: number | null;
}

export interface UsageSummary {
    totalIncluded: number;
    totalUsed: number;
    totalExtra: number;
    totalExtraRevenueUsd: number;
    utilizationPercent: number;
}

export interface DiscountCatalogSummary {
    id: string;
    code: string | null;
    label: string;
    discountType: DiscountType;
    value: number;
    appliesTo: DiscountAppliesTo;
    isActive: boolean;
    redeemedCount: number;
    maxRedemptions: number | null;
    utilizationPercent: number | null;
}

export interface UsageAndDiscountResult {
    leads: UsageSummary;
    whatsapp: UsageSummary;
    totalInitialDiscountUsd: number;
    organizationsWithDiscountCount: number;
    catalog: DiscountCatalogSummary[];
}

export type TaxDocumentStatus = "pending_issue" | "issued" | "sent" | "failed" | "voided";

export interface TaxDocumentStatusResult {
    counts: Record<TaxDocumentStatus, number>;
    totalPendingIssueUsd: number;
    totalPendingIssueCount: number;
    oldestPendingIssueAt: string | null;
    byDocumentType: Record<string, number>;
}
