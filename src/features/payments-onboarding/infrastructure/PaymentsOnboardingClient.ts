import { supabase } from "@/lib/supabase";
import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";
import type {
    AdminPaymentDetail,
    AdminPaymentListItem,
    CheckoutCatalog,
    CheckoutPlan,
    CheckoutState,
    CreateTrialRegistrationInput,
    CreateCheckoutInput,
    OnboardingFeeOption,
    PaymentIntentStatus,
    TermsDocument,
    TrialOffer,
    TrialRegistrationResult,
    UploadPaymentProofInput,
} from "../model/types";
import type { OrganizationAccessState } from "@/domain/billing/trialLifecycle";

const FUNCTION_NAME = "payments-onboarding-api";

interface ApiBaseResponse {
    ok: boolean;
    error?: string;
}

interface RawPlan {
    id: string;
    code: string;
    name: string;
    monthly_price_usd: number | string;
    iva_included: boolean;
    included_qualified_leads: number;
    extra_lead_price_usd: number | string;
    included_whatsapp_messages: number;
    extra_whatsapp_message_price_usd: number | string;
    support_level: string | null;
    features: unknown;
    is_popular: boolean;
    display_order: number;
    annual_discount_percent: number | string;
    annual_price_usd: number | string | null;
}

interface RawTerms {
    id: string;
    code: string;
    version: string;
    title: string;
    content_md: string;
    effective_at: string;
}

interface RawOnboardingFeeOption {
    code: string;
    payments: number;
    amount_usd?: number | string;
    amountUsd?: number | string;
    plus_iva?: boolean;
    plusIva?: boolean;
    label: string;
}

const toStringArray = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

const mapPlan = (row: RawPlan): CheckoutPlan => ({
    id: row.id,
    code: row.code,
    name: row.name,
    monthlyPriceUsd: Number(row.monthly_price_usd),
    ivaIncluded: row.iva_included,
    includedQualifiedLeads: row.included_qualified_leads,
    extraLeadPriceUsd: Number(row.extra_lead_price_usd),
    includedWhatsappMessages: row.included_whatsapp_messages,
    extraWhatsappMessagePriceUsd: Number(row.extra_whatsapp_message_price_usd),
    supportLevel: row.support_level ?? "",
    features: toStringArray(row.features),
    isPopular: row.is_popular,
    displayOrder: row.display_order,
    annualDiscountPercent: Number(row.annual_discount_percent ?? 0),
    annualPriceUsd: row.annual_price_usd === null ? null : Number(row.annual_price_usd),
});

const mapTerms = (row: RawTerms): TermsDocument => ({
    id: row.id,
    code: row.code,
    version: row.version,
    title: row.title,
    contentMd: row.content_md,
    effectiveAt: row.effective_at,
});

const mapFeeOption = (row: RawOnboardingFeeOption): OnboardingFeeOption => ({
    code: row.code,
    payments: Number(row.payments ?? 1),
    amountUsd: Number(row.amountUsd ?? row.amount_usd ?? 0),
    plusIva: Boolean(row.plusIva ?? row.plus_iva),
    label: row.label,
});

const ensureOk = <T extends ApiBaseResponse>(response: T): T => {
    if (!response.ok) throw new Error(response.error || "No se pudo ejecutar la acción solicitada.");
    return response;
};

// supabase-js entrega un mensaje genérico ("Edge Function returned a non-2xx status code")
// cuando la función responde 4xx/5xx; el detalle real (p. ej. el motivo exacto que devolvió
// PayPhone) viaja en el body JSON del Response adjunto en error.context. Lo extraemos para
// mostrarlo al usuario en vez del mensaje genérico.
const extractFunctionError = async (error: { message?: string; context?: unknown }): Promise<string> => {
    const context = error.context;
    if (context instanceof Response) {
        try {
            const parsed = (await context.json()) as { error?: unknown };
            if (typeof parsed?.error === "string" && parsed.error.trim()) return parsed.error;
        } catch {
            // body no-JSON: caemos al mensaje genérico
        }
    }
    return error.message || "No se pudo contactar el servicio de pagos.";
};

const invokePublic = async <T extends ApiBaseResponse>(body: Record<string, unknown>): Promise<T> => {
    const { data, error } = await supabase.functions.invoke<T>(FUNCTION_NAME, { body });
    if (error) throw new Error(await extractFunctionError(error));
    return ensureOk(data as T);
};

export const paymentsOnboardingClient = {
    async getTrialOffer(): Promise<TrialOffer> {
        const response = await invokePublic<ApiBaseResponse & Omit<TrialOffer, "terms"> & { terms: RawTerms }>({
            action: "get_trial_offer",
        });
        return {
            enabled: response.enabled,
            onboardingHours: response.onboardingHours,
            trialHours: response.trialHours,
            paymentGraceHours: response.paymentGraceHours,
            unconfirmedRegistrationHours: response.unconfirmedRegistrationHours,
            terms: mapTerms(response.terms),
        };
    },

    async createTrialRegistration(input: CreateTrialRegistrationInput): Promise<TrialRegistrationResult> {
        const response = await invokePublic<ApiBaseResponse & TrialRegistrationResult>({
            action: "create_trial_registration",
            ...input,
        });
        return response;
    },

    async getMyAccessState(): Promise<OrganizationAccessState> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & {
            accessState: OrganizationAccessState;
        }>(FUNCTION_NAME, { action: "get_my_access_state" });
        return ensureOk(response).accessState;
    },

    async startTrialConversionCheckout(
        input: Omit<CreateCheckoutInput, "businessName" | "ruc" | "adminEmail">,
    ): Promise<CheckoutState> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & {
            checkout: CheckoutState;
        }>(FUNCTION_NAME, {
            action: "start_trial_conversion_checkout",
            ...input,
        });
        return ensureOk(response).checkout;
    },

    async getCheckoutCatalog(): Promise<CheckoutCatalog> {
        const response = await invokePublic<ApiBaseResponse & {
            plans: RawPlan[];
            onboardingFeeOptions: RawOnboardingFeeOption[];
            ivaRate: number;
            annualPlanSettings: CheckoutCatalog["annualPlanSettings"];
            paymentProvider: CheckoutCatalog["paymentProvider"];
            bankAccount: CheckoutCatalog["bankAccount"];
            bankAccounts?: CheckoutCatalog["bankAccounts"];
            terms: RawTerms;
        }>({ action: "get_checkout_catalog" });
        return {
            plans: response.plans.map(mapPlan),
            onboardingFeeOptions: response.onboardingFeeOptions.map(mapFeeOption),
            ivaRate: response.ivaRate,
            annualPlanSettings: response.annualPlanSettings,
            paymentProvider: response.paymentProvider,
            bankAccount: response.bankAccount,
            bankAccounts: response.bankAccounts ?? (response.bankAccount ? [response.bankAccount] : []),
            terms: mapTerms(response.terms),
        };
    },

    async createCheckoutIntent(input: CreateCheckoutInput): Promise<CheckoutState> {
        const response = await invokePublic<ApiBaseResponse & { checkout: CheckoutState }>({
            action: "create_checkout_intent",
            ...input,
        });
        return response.checkout;
    },

    async acceptTerms(token: string, termsDocumentId: string): Promise<CheckoutState> {
        const response = await invokePublic<ApiBaseResponse & { checkout: CheckoutState }>({
            action: "accept_terms",
            token,
            termsDocumentId,
        });
        return response.checkout;
    },

    async createManualBankPayment(token: string): Promise<CheckoutState> {
        const response = await invokePublic<ApiBaseResponse & { checkout: CheckoutState }>({
            action: "create_manual_bank_payment",
            token,
        });
        return response.checkout;
    },

    async uploadPaymentProof(input: UploadPaymentProofInput): Promise<CheckoutState> {
        const response = await invokePublic<ApiBaseResponse & { checkout: CheckoutState }>({
            action: "upload_payment_proof",
            ...input,
        });
        return response.checkout;
    },

    async submitPaymentForReview(token: string): Promise<CheckoutState> {
        const response = await invokePublic<ApiBaseResponse & { checkout: CheckoutState }>({
            action: "submit_payment_for_review",
            token,
        });
        return response.checkout;
    },

    async getCheckoutStatus(token: string): Promise<CheckoutState> {
        const response = await invokePublic<ApiBaseResponse & { checkout: CheckoutState }>({
            action: "get_checkout_status",
            token,
        });
        return response.checkout;
    },

    async preparePayphonePayment(token: string): Promise<{ redirectUrl: string; clientTransactionId: string; checkout: CheckoutState }> {
        const response = await invokePublic<ApiBaseResponse & { redirectUrl: string; clientTransactionId: string; checkout: CheckoutState }>({
            action: "prepare_payphone_payment",
            token,
        });
        return { redirectUrl: response.redirectUrl, clientTransactionId: response.clientTransactionId, checkout: response.checkout };
    },

    async confirmPayphonePayment(input: { token: string; id: string; clientTransactionId: string }): Promise<CheckoutState> {
        const response = await invokePublic<ApiBaseResponse & { checkout: CheckoutState }>({
            action: "confirm_payphone_payment",
            token: input.token,
            id: input.id,
            clientTransactionId: input.clientTransactionId,
        });
        return response.checkout;
    },

    // Cajita client-side (puente ante el geo-bloqueo): el backend entrega la config para renderizar
    // la Cajita en el navegador; el pago y la confirmación ocurren client-side (IP del cliente).
    async preparePayphoneCajita(token: string): Promise<{ cajita: Record<string, unknown>; checkout: CheckoutState }> {
        const response = await invokePublic<ApiBaseResponse & { cajita: Record<string, unknown>; checkout: CheckoutState }>({
            action: "prepare_payphone_cajita",
            token,
        });
        return { cajita: response.cajita, checkout: response.checkout };
    },

    async confirmPayphoneCajita(input: { token: string; id: string; clientTransactionId: string; statusCode?: number; transactionStatus?: string; authorizationCode?: string }): Promise<{ paymentStatus: string; checkout: CheckoutState }> {
        const response = await invokePublic<ApiBaseResponse & { paymentStatus: string; checkout: CheckoutState }>({
            action: "confirm_payphone_cajita",
            token: input.token,
            id: input.id,
            clientTransactionId: input.clientTransactionId,
            statusCode: input.statusCode ?? 0,
            transactionStatus: input.transactionStatus ?? "",
            authorizationCode: input.authorizationCode ?? "",
        });
        return { paymentStatus: response.paymentStatus, checkout: response.checkout };
    },

    async requestCheckoutStatusLink(input: { adminEmail: string; ruc: string }): Promise<{ message: string }> {
        const response = await invokePublic<ApiBaseResponse & { message: string }>({
            action: "request_checkout_status_link",
            adminEmail: input.adminEmail,
            ruc: input.ruc,
        });
        return { message: response.message };
    },

    async adminListPayments(statusFilter?: PaymentIntentStatus[]): Promise<AdminPaymentListItem[]> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & { items: AdminPaymentListItem[] }>(FUNCTION_NAME, {
            action: "admin_list_payments",
            statusFilter: statusFilter ?? [],
        });
        return ensureOk(response).items ?? [];
    },

    async adminGetPaymentDetail(paymentIntentId: string): Promise<AdminPaymentDetail> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & AdminPaymentDetail>(FUNCTION_NAME, {
            action: "admin_get_payment_detail",
            paymentIntentId,
        });
        return ensureOk(response);
    },

    async adminApprovePayment(paymentIntentId: string, internalComment?: string): Promise<void> {
        await invokeAuthenticatedFunction<ApiBaseResponse>(FUNCTION_NAME, {
            action: "admin_approve_payment",
            paymentIntentId,
            internalComment: internalComment ?? "",
        }).then(ensureOk);
    },

    async adminRejectPayment(paymentIntentId: string, visibleComment: string, internalComment?: string): Promise<void> {
        await invokeAuthenticatedFunction<ApiBaseResponse>(FUNCTION_NAME, {
            action: "admin_reject_payment",
            paymentIntentId,
            visibleComment,
            internalComment: internalComment ?? "",
        }).then(ensureOk);
    },

    async adminRequestInformation(paymentIntentId: string, visibleComment: string, internalComment?: string): Promise<void> {
        await invokeAuthenticatedFunction<ApiBaseResponse>(FUNCTION_NAME, {
            action: "admin_request_information",
            paymentIntentId,
            visibleComment,
            internalComment: internalComment ?? "",
        }).then(ensureOk);
    },

    async adminMarkTaxDocumentIssued(input: {
        taxDocumentId: string;
        documentNumber: string;
        sriAccessKey?: string;
        sriAuthorizationNumber?: string;
        issueDate?: string;
    }): Promise<void> {
        await invokeAuthenticatedFunction<ApiBaseResponse>(FUNCTION_NAME, {
            action: "admin_mark_tax_document_issued",
            taxDocumentId: input.taxDocumentId,
            documentNumber: input.documentNumber,
            sriAccessKey: input.sriAccessKey ?? "",
            sriAuthorizationNumber: input.sriAuthorizationNumber ?? "",
            issueDate: input.issueDate ?? "",
        }).then(ensureOk);
    },

    // ===== Cobro recurrente (negocio autenticado) =====
    async listMyBillingPeriods(): Promise<{ periods: MyBillingPeriod[]; bankAccount: Record<string, unknown> | null }> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & { periods: MyBillingPeriod[]; bankAccount: Record<string, unknown> | null }>(FUNCTION_NAME, {
            action: "list_my_billing_periods",
        });
        const ok = ensureOk(response);
        return { periods: ok.periods ?? [], bankAccount: ok.bankAccount ?? null };
    },

    async startRecurringPayment(billingPeriodId: string): Promise<{ paymentIntentId: string; status: string }> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & { paymentIntentId: string; status: string }>(FUNCTION_NAME, {
            action: "start_recurring_payment",
            billingPeriodId,
        });
        const ok = ensureOk(response);
        return { paymentIntentId: ok.paymentIntentId, status: ok.status };
    },

    async uploadRecurringProof(input: {
        paymentIntentId: string;
        fileName: string;
        contentType: string;
        fileBase64: string;
        amountDeclaredUsd?: number;
        transferDate?: string;
        sourceBank?: string;
        transferReference?: string;
        comment?: string;
    }): Promise<void> {
        await invokeAuthenticatedFunction<ApiBaseResponse>(FUNCTION_NAME, {
            action: "upload_recurring_proof",
            ...input,
        }).then(ensureOk);
    },

    async submitRecurringForReview(paymentIntentId: string): Promise<void> {
        await invokeAuthenticatedFunction<ApiBaseResponse>(FUNCTION_NAME, {
            action: "submit_recurring_for_review",
            paymentIntentId,
        }).then(ensureOk);
    },
};

export interface MyBillingPeriod {
    id: string;
    period_start: string;
    period_end: string;
    plan_code: string;
    total_amount_usd: number | string;
    payment_status: "pending" | "paid" | "waived";
    payment: { id: string; status: string; provider: string } | null;
}

export const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ""));
        reader.onerror = () => reject(reader.error ?? new Error("No se pudo leer el archivo."));
        reader.readAsDataURL(file);
    });
