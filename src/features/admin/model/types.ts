export interface PendingActivationRow {
    organizationId: string;
    organizationName: string;
    projectId: string;
    projectName: string;
    adminEmail: string;
    completedAt: string | null;
    reviewStatus: string;
    /** El cliente ya completó OpenAI + Meta Ads + Meta CAPI. */
    clientIntegrationsReady: boolean;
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
    openaiConfigured: boolean;
    chatwootConfigured: boolean;
    projectId: string | null;
    adminEmail: string;
    ruc: string;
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
    startsAt: string | null;
    endsAt: string | null;
    maxRedemptions: number | null;
    redeemedCount: number;
    isActive: boolean;
}

/** Navegación/filtro compartido entre los 4 módulos del portal admin (Task 7 los consume desde AdminPortalPage.tsx, Task 8/9/10 desde sus tabs). Viven aquí, no en AdminPortalPage.tsx, para que las features no importen tipos desde un componente de página. */
export type AdminPortalTab = "subscriptions" | "activations" | "invoices" | "plans";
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
