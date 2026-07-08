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
}

export const SUBSCRIPTION_STATUS_LABELS: Record<AdminSubscriptionStatus, string> = {
    active: "Activa",
    past_due: "Pago pendiente",
    suspended: "Suspendida",
    canceled: "Cancelada",
};

export const REVIEW_STATUS_LABELS: Record<string, string> = {
    pending_review: "Pendiente de revisión",
    in_review: "En revisión",
    approved: "Aprobada",
    rejected: "Rechazada",
};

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
