export type CheckoutStatus =
    | "checkout_created"
    | "terms_accepted"
    | "awaiting_payment"
    | "proof_uploaded"
    | "pending_review"
    | "approved"
    | "rejected"
    | "requires_information"
    | "converted"
    | "canceled"
    | "expired";

export type PaymentIntentStatus =
    | "created"
    | "awaiting_payment"
    | "proof_uploaded"
    | "pending_review"
    | "approved"
    | "rejected"
    | "requires_information"
    | "canceled"
    | "expired";

export type BillingCycle = "monthly" | "annual";

export interface CheckoutPlan {
    id: string;
    code: string;
    name: string;
    monthlyPriceUsd: number;
    ivaIncluded: boolean;
    includedQualifiedLeads: number;
    extraLeadPriceUsd: number;
    includedWhatsappMessages: number;
    extraWhatsappMessagePriceUsd: number;
    supportLevel: string;
    features: string[];
    isPopular: boolean;
    displayOrder: number;
    annualDiscountPercent: number;
    annualPriceUsd: number | null;
}

export interface OnboardingFeeOption {
    code: string;
    payments: number;
    amountUsd: number;
    plusIva: boolean;
    label: string;
}

export interface TermsDocument {
    id: string;
    code: string;
    version: string;
    title: string;
    contentMd: string;
    effectiveAt: string;
}

export interface BankAccountPublic {
    id?: string;
    country_code?: string;
    region_code?: string;
    region?: string;
    bank?: string;
    account_type?: string;
    account_number?: string;
    holder?: string;
    account_holder?: string;
    holder_id?: string;
    tax_id?: string;
    currency?: string;
    email?: string;
    phone?: string;
    instructions?: string;
}

export interface TrialOffer {
    enabled: boolean;
    onboardingHours: number;
    trialHours: number;
    paymentGraceHours: number;
    unconfirmedRegistrationHours: number;
    terms: TermsDocument;
}

export interface CreateTrialRegistrationInput {
    businessName: string;
    adminEmail: string;
    termsDocumentId: string;
    /** Cloudflare Turnstile token. Empty string while the widget hasn't verified yet — the backend only enforces it once billing_settings.free_trial.turnstile_required is true. */
    turnstileToken: string;
}

export interface TrialRegistrationResult {
    registrationToken: string;
    registrationRequestId: string;
    expiresAt: string;
    businessName: string;
    adminEmail: string;
}

export interface CheckoutCatalog {
    plans: CheckoutPlan[];
    onboardingFeeOptions: OnboardingFeeOption[];
    ivaRate: number;
    annualPlanSettings: {
        enabled?: boolean;
        default_discount_percent?: number;
        label?: string;
    };
    paymentProvider: {
        active?: string;
        online?: string[];
        prepared?: string[];
        stripe?: string;
    };
    bankAccount: BankAccountPublic | null;
    bankAccounts: BankAccountPublic[];
    terms: TermsDocument;
    /** Descuento resuelto server-side cuando el checkout se abre con ?discount=CODIGO; null si el
     * código no existe/no está activo/expiró — el catálogo igual carga, sólo sin descuento en el preview. */
    discount: CheckoutDiscountTerms | null;
}

export interface CheckoutDiscountTerms {
    code: string;
    label: string;
    discountType: "percent" | "fixed_amount";
    value: number;
    appliesTo: "onboarding" | "subscription" | "annual" | "initial_total";
    onboardingPriceUsd: number | null;
    onboardingFeeOptionCode: string | null;
    recurringPlanDiscountPercent: number;
    /** Override de SQLs incluidos por plan-code en minúsculas. Ej: {"starter": 100}. */
    planLeadsOverrides: Record<string, number> | null;
    /** Override de monto por cuota de onboarding, por fee-option-code. Ej: {"single": 300, "two_payments": 150}. */
    onboardingFeeOverrides: Record<string, number> | null;
}

export interface PaymentProofSummary {
    id: string;
    original_file_name: string;
    content_type: string;
    file_size_bytes: number;
    amount_declared_usd: number | null;
    transfer_date: string | null;
    source_bank: string | null;
    transfer_reference: string | null;
    comment: string | null;
    status: string;
    uploaded_at: string;
}

export interface CheckoutPaymentSummary {
    id: string;
    provider: string;
    status: PaymentIntentStatus;
    providerReference: string;
    amountSubtotalUsd: number;
    taxUsd: number;
    totalAmountUsd: number;
    approvedAt: string | null;
    rejectedAt: string | null;
}

export interface CheckoutState {
    token?: string;
    id: string;
    status: CheckoutStatus;
    checkoutKind?: "legacy_prepaid_signup" | "trial_conversion";
    organizationId?: string | null;
    businessName: string;
    taxId: string;
    taxIdCountry: string;
    razonSocial: string;
    direccion: string | null;
    telefono: string | null;
    adminEmail: string;
    billingEmail: string | null;
    planCode: string;
    planName: string;
    billingCycle: BillingCycle;
    onboardingFeeOptionCode: string;
    onboardingFeeSnapshot: Record<string, unknown>;
    discountSnapshot: Record<string, unknown>;
    annualDiscountPercent: number;
    currency: string;
    amountSubtotalUsd: number;
    taxUsd: number;
    totalAmountUsd: number;
    convertedAt: string | null;
    payment: CheckoutPaymentSummary | null;
    proofs: PaymentProofSummary[];
    latestReview: {
        review_status?: string;
        visible_comment?: string | null;
        reviewed_at?: string;
    } | null;
    bankAccount: BankAccountPublic | null;
    bankAccounts: BankAccountPublic[];
    paymentProvider: Record<string, unknown> | null;
}

export interface CreateCheckoutInput {
    businessName: string;
    taxId: string;
    taxIdCountry: string;
    razonSocial: string;
    direccion?: string;
    telefono?: string;
    adminEmail: string;
    billingEmail?: string;
    planCode: string;
    billingCycle: BillingCycle;
    onboardingFeeOptionCode: string;
    discountCode?: string;
}

export interface UploadPaymentProofInput {
    token: string;
    fileName: string;
    contentType: string;
    fileBase64: string;
    amountDeclaredUsd?: number;
    transferDate?: string;
    sourceBank?: string;
    transferReference?: string;
    comment?: string;
}

export type PaymentOrigin = "initial" | "recurring" | "one_time_charge";

export interface AdminPaymentListItem {
    id: string;
    checkout_intent_id: string | null;
    billing_period_id: string | null;
    organization_id: string | null;
    origin: PaymentOrigin;
    one_time_charge_id?: string | null;
    one_time_charge?: {
        id?: string;
        installment_number?: number;
        status?: string;
        total_usd?: number | string;
        due_at?: string;
    } | null;
    provider: string;
    status: PaymentIntentStatus;
    provider_reference: string;
    total_amount_usd: number;
    created_at: string;
    updated_at: string;
    organization?: { id?: string; name?: string } | null;
    billing_profile?: {
        razon_social?: string;
        tax_id?: string;
        tax_id_country?: string;
        billing_email?: string;
    } | null;
    organization_billing_periods?: {
        id?: string;
        organization_id?: string;
        period_start?: string;
        period_end?: string;
        plan_code?: string;
        total_amount_usd?: number;
        payment_status?: string;
    } | null;
    checkout_intents?: {
        business_name?: string;
        razon_social?: string;
        tax_id?: string;
        tax_id_country?: string;
        admin_email?: string;
        billing_email?: string;
        plan_name_snapshot?: string;
        billing_cycle?: BillingCycle;
        total_amount_usd?: number;
        status?: CheckoutStatus;
        created_at?: string;
    };
}

export interface AdminPaymentDetail {
    payment: Record<string, unknown>;
    /** Los demás pagos del mismo cobro (mensualidad o segunda cuota), del más nuevo al más viejo. */
    relatedPayments?: Array<{
        id: string;
        status: string;
        provider: string;
        provider_reference?: string | null;
        external_transaction_id?: string | null;
        total_amount_usd?: number | string | null;
        created_at?: string | null;
    }>;
    proofs: Array<Record<string, unknown> & { signedUrl?: string | null }>;
    reviews: Record<string, unknown>[];
    terms: Record<string, unknown>[];
    taxDocuments: Record<string, unknown>[];
    billingContext?: {
        origin: PaymentOrigin;
        organization?: Record<string, unknown> | null;
        billingProfile?: Record<string, unknown> | null;
        period?: Record<string, unknown> | null;
        charge?: Record<string, unknown> | null;
        deliveries?: Record<string, unknown>[];
        holds?: Record<string, unknown>[];
        chargeAttempts?: Record<string, unknown>[];
    };
}

export interface InvoiceListItem {
    id: string;
    invoiceNumber: string;
    stage: "receipt" | "invoice";
    title: string;
    issueDate: string | null;
    dueDate: string | null;
    concept: string;
    totalUsd: number;
    status: string;
    paymentStatus: string | null;
    hasPdf: boolean;
}
