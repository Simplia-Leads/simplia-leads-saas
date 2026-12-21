import type { PaymentIntentStatus } from "@/features/payments-onboarding/model/types";
import type {
    AdminSubscriptionStatus,
    BillingPeriodPaymentStatus,
    DiscountAppliesTo,
    DiscountType,
    TaxDocumentStatus,
    TrialFunnelStatus,
} from "@/features/admin/model/types";
import type { PartnerPublicProfileStatus, PartnerRewardStatus } from "@/features/partners/model/types";

/**
 * Status/label vocabulary used ONLY by the admin portal (`/admin`). Centralized here
 * so tabs don't duplicate inline dictionaries. `src/pages/CheckoutStatusPage.tsx`'s
 * `STATUS_COPY` is a separate, customer-facing vocabulary with its own tone — do not
 * merge it into this file.
 */

export const SUBSCRIPTION_STATUS_LABELS: Record<AdminSubscriptionStatus, string> = {
    active: "Activa",
    past_due: "Pago pendiente",
    suspended: "Suspendida",
    canceled: "Cancelada",
};

export const subscriptionStatusVariant = (status: AdminSubscriptionStatus): "default" | "secondary" | "destructive" => {
    if (status === "active") return "default";
    if (status === "past_due") return "secondary";
    return "destructive";
};

export const REVIEW_STATUS_LABELS: Record<string, string> = {
    pending_review: "Pendiente de revisión",
    in_review: "En revisión",
    approved: "Aprobada",
    rejected: "Rechazada",
};

export const reviewStatusBadgeClassName = (status: string): string => {
    if (status === "approved") return "bg-green-100 text-green-800 hover:bg-green-100";
    if (status === "rejected") return "bg-red-100 text-red-800 hover:bg-red-100";
    return "";
};

export const PAYMENT_INTENT_STATUS_LABELS: Record<PaymentIntentStatus, string> = {
    created: "Creado",
    awaiting_payment: "Esperando pago",
    proof_uploaded: "Comprobante cargado",
    pending_review: "Pendiente revisión",
    requires_information: "Falta info",
    rejected: "Rechazado",
    approved: "Aprobado",
    canceled: "Cancelado",
    expired: "Expirado",
};

export const paymentIntentStatusVariant = (status: PaymentIntentStatus): "default" | "secondary" | "destructive" => {
    if (status === "pending_review" || status === "proof_uploaded" || status === "created" || status === "awaiting_payment") return "secondary";
    if (status === "approved") return "default";
    return "destructive";
};

export const BILLING_PERIOD_PAYMENT_STATUS_LABELS: Record<BillingPeriodPaymentStatus, string> = {
    pending: "No pagado",
    paid: "Pagado",
    waived: "Exonerado",
};

export const DISCOUNT_TYPE_LABELS: Record<DiscountType, string> = {
    percent: "Porcentaje",
    fixed_amount: "Monto fijo",
};

export const DISCOUNT_APPLIES_TO_LABELS: Record<DiscountAppliesTo, string> = {
    onboarding: "Fee de onboarding",
    subscription: "Suscripción mensual",
    annual: "Plan anual",
    initial_total: "Total del pago inicial",
};

export const TRIAL_STATUS_LABELS: Record<TrialFunnelStatus, string> = {
    onboarding: "Onboarding",
    activation_pending: "Activación Simplia",
    trial_active: "Prueba activa",
    payment_due: "Pago pendiente",
    payment_review: "Pago en revisión",
    converted: "Convertida",
    expired: "Vencida",
    cleanup_pending: "Limpieza pendiente",
};

export const TAX_DOCUMENT_STATUS_LABELS: Record<TaxDocumentStatus, string> = {
    pending_issue: "Pendiente de emitir",
    issued: "Emitido",
    sent: "Enviado",
    failed: "Fallido",
    voided: "Anulado",
};

export const PARTNER_REWARD_STATUS_LABELS: Record<PartnerRewardStatus, string> = {
    linked: "Vinculado",
    flagged: "Recompensa por decidir",
    pending_payment: "Va a pagarse",
    paid: "Pagado",
    rejected: "Rechazado",
};

export const partnerRewardStatusVariant = (status: PartnerRewardStatus): "default" | "secondary" | "destructive" => {
    if (status === "flagged") return "secondary";
    if (status === "paid" || status === "pending_payment") return "default";
    if (status === "rejected") return "destructive";
    return "secondary";
};

export const PARTNER_PUBLIC_PROFILE_STATUS_LABELS: Record<PartnerPublicProfileStatus, string> = {
    pending_review: "Pendiente de revisión",
    published: "Publicado",
    hidden: "Oculto",
    rejected: "Rechazado",
};

export const partnerPublicProfileStatusVariant = (status: PartnerPublicProfileStatus): "default" | "secondary" | "destructive" => {
    if (status === "published") return "default";
    if (status === "rejected") return "destructive";
    return "secondary";
};

export const PAYMENT_PROVIDER_LABELS: Record<string, string> = {
    manual_bank: "Transferencia bancaria",
    payphone: "PayPhone",
    kushki: "Kushki",
    stripe: "Stripe",
    ppm: "PPM",
};

export const PAYMENT_ORIGIN_LABELS: Record<"initial" | "recurring" | "one_time_charge", string> = {
    initial: "Pago inicial",
    recurring: "Mensualidad",
    one_time_charge: "Segunda cuota de onboarding",
};
