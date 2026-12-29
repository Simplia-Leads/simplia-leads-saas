import { monthlyPaymentPolicyFrom, type MonthlyPaymentPolicy } from "@/domain/billing/monthlyPaymentSchedule";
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
    PaymentOrigin,
    TermsDocument,
    TrialOffer,
    TrialRegistrationResult,
    UploadPaymentProofInput,
    InvoiceListItem,
} from "../model/types";
import type { InvoiceViewModel } from "@/domain/billing/invoice";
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

    /**
     * Objetar un SQL cobrado (SL-LEGAL-002 §9). Devuelve el número del ticket de soporte con el que se atiende, para
     * que el negocio sepa por dónde le llega la respuesta. La respuesta de Simplia se lee en la misma fila.
     */
    async submitSqlObjection(qualifiedLeadId: number, reason: string): Promise<{ ticketNumber: string | null }> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & {
            objectionId: string;
            ticketNumber: string | null;
        }>(FUNCTION_NAME, { action: "submit_sql_objection", qualifiedLeadId, reason });
        return { ticketNumber: ensureOk(response).ticketNumber };
    },

    async startTrialConversionCheckout(
        input: Omit<CreateCheckoutInput, "businessName" | "adminEmail">,
    ): Promise<CheckoutState> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & {
            checkout: CheckoutState;
        }>(FUNCTION_NAME, {
            action: "start_trial_conversion_checkout",
            ...input,
        });
        return ensureOk(response).checkout;
    },

    async getCheckoutCatalog(discountCode?: string): Promise<CheckoutCatalog> {
        const response = await invokePublic<ApiBaseResponse & {
            plans: RawPlan[];
            onboardingFeeOptions: RawOnboardingFeeOption[];
            ivaRate: number;
            annualPlanSettings: CheckoutCatalog["annualPlanSettings"];
            paymentProvider: CheckoutCatalog["paymentProvider"];
            bankAccount: CheckoutCatalog["bankAccount"];
            bankAccounts?: CheckoutCatalog["bankAccounts"];
            terms: RawTerms;
            discount: CheckoutCatalog["discount"];
        }>({ action: "get_checkout_catalog", discountCode: discountCode ?? "" });
        return {
            plans: response.plans.map(mapPlan),
            onboardingFeeOptions: response.onboardingFeeOptions.map(mapFeeOption),
            ivaRate: response.ivaRate,
            annualPlanSettings: response.annualPlanSettings,
            paymentProvider: response.paymentProvider,
            bankAccount: response.bankAccount,
            bankAccounts: response.bankAccounts ?? (response.bankAccount ? [response.bankAccount] : []),
            terms: mapTerms(response.terms),
            discount: response.discount ?? null,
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

    /** Total $0 por código de descuento: el servidor verifica el $0 y aprueba sin pago. */
    async confirmZeroTotalCheckout(token: string): Promise<CheckoutState> {
        const response = await invokePublic<ApiBaseResponse & { checkout: CheckoutState }>({
            action: "confirm_zero_total_checkout",
            token,
        });
        return response.checkout;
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

    // Sin token (la «Url de respuesta» del panel de PayPhone) el servidor registra el pago igual y responde sin checkout.
    async confirmPayphoneCajita(input: { token: string; id: string; clientTransactionId: string; statusCode?: number; transactionStatus?: string; authorizationCode?: string }): Promise<{ paymentStatus: string; checkout: CheckoutState | null }> {
        const response = await invokePublic<ApiBaseResponse & { paymentStatus: string; checkout: CheckoutState | null }>({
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

    async requestCheckoutStatusLink(input: { adminEmail: string; taxId: string }): Promise<{ message: string }> {
        const response = await invokePublic<ApiBaseResponse & { message: string }>({
            action: "request_checkout_status_link",
            adminEmail: input.adminEmail,
            taxId: input.taxId,
        });
        return { message: response.message };
    },

    async adminListPayments(
        statusFilter?: PaymentIntentStatus[],
        origin?: PaymentOrigin | PaymentOrigin[],
    ): Promise<AdminPaymentListItem[]> {
        const origins = Array.isArray(origin) ? origin : origin ? [origin] : [];
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & { items: AdminPaymentListItem[] }>(FUNCTION_NAME, {
            action: "admin_list_payments",
            statusFilter: statusFilter ?? [],
            origins,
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

    /**
     * Ya no aprueba al llamarla: pasa por maker/checker (un solo admin no
     * puede mover dinero unilateralmente) — crea una solicitud pendiente que
     * otra persona debe aprobar en Seguridad → Aprobaciones.
     */
    async adminApprovePayment(
        paymentIntentId: string,
        visibleComment: string,
        internalComment: string | undefined,
        stepUpChallengeId: string,
        reason: string,
    ): Promise<{ approvalRequestId: string; expiresAt: string }> {
        return invokeAuthenticatedFunction<ApiBaseResponse & { approvalRequestId: string; expiresAt: string }>(FUNCTION_NAME, {
            action: "admin_approve_payment",
            paymentIntentId,
            visibleComment,
            internalComment: internalComment ?? "",
            stepUpChallengeId,
            reason,
        }).then(ensureOk);
    },

    async adminRejectPayment(
        paymentIntentId: string,
        visibleComment: string,
        internalComment: string | undefined,
        stepUpChallengeId: string,
        reason: string,
    ): Promise<{ approvalRequestId: string; expiresAt: string }> {
        return invokeAuthenticatedFunction<ApiBaseResponse & { approvalRequestId: string; expiresAt: string }>(FUNCTION_NAME, {
            action: "admin_reject_payment",
            paymentIntentId,
            visibleComment,
            internalComment: internalComment ?? "",
            stepUpChallengeId,
            reason,
        }).then(ensureOk);
    },

    async adminDecidePaymentApprovalRequest(
        approvalRequestId: string,
        decision: "approved" | "rejected",
        stepUpChallengeId: string,
    ): Promise<{ approvalRequestId: string; status: string }> {
        return invokeAuthenticatedFunction<ApiBaseResponse & { approvalRequestId: string; status: string }>(FUNCTION_NAME, {
            action: "admin_decide_approval_request",
            approvalRequestId,
            decision,
            stepUpChallengeId,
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

    async adminReopenPaymentReview(paymentIntentId: string, reason: string): Promise<void> {
        await invokeAuthenticatedFunction<ApiBaseResponse>(FUNCTION_NAME, {
            action: "admin_reopen_payment_review",
            paymentIntentId,
            reason,
        }).then(ensureOk);
    },

    async adminResendPaymentNotification(paymentIntentId: string): Promise<{ deliveryStatus: string }> {
        return invokeAuthenticatedFunction<ApiBaseResponse & { deliveryStatus: string }>(FUNCTION_NAME, {
            action: "admin_resend_payment_notification",
            paymentIntentId,
        }).then(ensureOk);
    },

    // ===== Segunda cuota del onboarding (/admin) =====
    async adminGetOnboardingSecondInstallment(organizationId: string): Promise<OnboardingSecondInstallmentOverview> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & OnboardingSecondInstallmentOverview>(FUNCTION_NAME, {
            action: "admin_get_onboarding_second_installment",
            organizationId,
        });
        return ensureOk(response);
    },

    async adminSendOnboardingSecondInstallment(input: {
        organizationId: string;
        stepUpChallengeId: string;
        note?: string;
    }): Promise<{ created: boolean; alreadyIssued: boolean; emailStatus: string | null; recipientEmail?: string | null }> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & {
            created: boolean;
            alreadyIssued: boolean;
            emailStatus: string | null;
            recipientEmail?: string | null;
        }>(FUNCTION_NAME, {
            action: "admin_send_onboarding_second_installment",
            organizationId: input.organizationId,
            stepUpChallengeId: input.stepUpChallengeId,
            note: input.note ?? "",
        });
        return ensureOk(response);
    },

    async adminVoidOneTimeCharge(input: { chargeId: string; reason: string; stepUpChallengeId: string }): Promise<void> {
        await invokeAuthenticatedFunction<ApiBaseResponse>(FUNCTION_NAME, {
            action: "admin_void_one_time_charge",
            chargeId: input.chargeId,
            reason: input.reason,
            stepUpChallengeId: input.stepUpChallengeId,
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

    // Mismo helper server-side que get_my_invoice_pdf (ensureInvoicePdf), sin filtrar por
    // organización — un platform_admin puede ver el PDF de cualquier negocio.
    async adminGetInvoicePdf(taxDocumentId: string): Promise<{ url: string; fileName: string }> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & { url: string; fileName: string }>(FUNCTION_NAME, {
            action: "admin_get_invoice_pdf",
            taxDocumentId,
        });
        const ok = ensureOk(response);
        return { url: ok.url, fileName: ok.fileName };
    },

    // ===== Cobro recurrente (negocio autenticado) =====
    async listMyBillingPeriods(): Promise<MyBillingOverview> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & Omit<MyBillingOverview, "paymentPolicy"> & { paymentPolicy?: unknown }>(FUNCTION_NAME, {
            action: "list_my_billing_periods",
        });
        const ok = ensureOk(response);
        return {
            periods: ok.periods ?? [],
            oneTimeCharges: ok.oneTimeCharges ?? [],
            bankAccount: ok.bankAccount ?? null,
            bankAccounts: ok.bankAccounts ?? [],
            subscription: ok.subscription ?? null,
            currentEstimate: ok.currentEstimate ?? null,
            // Los días del cobro vienen de billing_settings.recurring_dunning; sin ellos, el respaldo del dominio.
            paymentPolicy: monthlyPaymentPolicyFrom(ok.paymentPolicy),
            paymentMethods: ok.paymentMethods ?? {
                manualBank: true,
                payphoneSingle: false,
                payphoneTokenized: false,
                payphoneBox: false,
            },
        };
    },

    async startRecurringPayment(target: MemberPaymentTarget): Promise<{ paymentIntentId: string; status: string }> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & { paymentIntentId: string; status: string }>(FUNCTION_NAME, {
            action: "start_recurring_payment",
            ...target,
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

    async prepareRecurringPayphonePayment(billingPeriodId: string): Promise<{
        paymentIntentId: string;
        redirectUrl: string;
        clientTransactionId: string;
    }> {
        return invokeAuthenticatedFunction<ApiBaseResponse & {
            paymentIntentId: string;
            redirectUrl: string;
            clientTransactionId: string;
        }>(FUNCTION_NAME, {
            action: "prepare_recurring_payphone_payment",
            billingPeriodId,
        }).then(ensureOk);
    },

    async confirmRecurringPayphonePayment(input: {
        id: string;
        clientTransactionId: string;
    }): Promise<{ paymentStatus: string; billingPeriodId: string }> {
        return invokeAuthenticatedFunction<ApiBaseResponse & {
            paymentStatus: string;
            billingPeriodId: string;
        }>(FUNCTION_NAME, {
            action: "confirm_recurring_payphone_payment",
            id: input.id,
            clientTransactionId: input.clientTransactionId,
        }).then(ensureOk);
    },

    // Tarjeta (Cajita) con sesión: el monto lo decide el servidor; el navegador solo dice qué se paga.
    async prepareMemberPayphoneCajita(target: MemberPaymentTarget): Promise<{ paymentIntentId: string; cajita: Record<string, unknown> }> {
        return invokeAuthenticatedFunction<ApiBaseResponse & { paymentIntentId: string; cajita: Record<string, unknown> }>(FUNCTION_NAME, {
            action: "prepare_member_payphone_cajita",
            ...target,
        }).then(ensureOk);
    },

    async confirmMemberPayphoneCajita(input: {
        id: string;
        clientTransactionId: string;
        statusCode?: number;
        transactionStatus?: string;
        authorizationCode?: string;
    }): Promise<{ paymentStatus: MemberCardPaymentStatus; billingPeriodId?: string; chargeId?: string }> {
        return invokeAuthenticatedFunction<ApiBaseResponse & {
            paymentStatus: MemberCardPaymentStatus;
            billingPeriodId?: string;
            chargeId?: string;
        }>(FUNCTION_NAME, {
            action: "confirm_member_payphone_cajita",
            id: input.id,
            clientTransactionId: input.clientTransactionId,
            statusCode: input.statusCode ?? 0,
            transactionStatus: input.transactionStatus ?? "",
            authorizationCode: input.authorizationCode ?? "",
        }).then(ensureOk);
    },

    async adminPauseBillingDunning(input: {
        billingPeriodId: string;
        reason: string;
        durationDays: number;
    }): Promise<void> {
        await invokeAuthenticatedFunction<ApiBaseResponse>(FUNCTION_NAME, {
            action: "admin_pause_billing_dunning",
            ...input,
        }).then(ensureOk);
    },

    async adminResumeBillingDunning(billingPeriodId: string, reason: string): Promise<void> {
        await invokeAuthenticatedFunction<ApiBaseResponse>(FUNCTION_NAME, {
            action: "admin_resume_billing_dunning",
            billingPeriodId,
            reason,
        }).then(ensureOk);
    },

    async adminListCollectionCases(): Promise<BillingCollectionCase[]> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & { items: BillingCollectionCase[] }>(FUNCTION_NAME, {
            action: "admin_list_collection_cases",
        });
        return ensureOk(response).items ?? [];
    },

    async adminUpdateCollectionCase(input: {
        caseId: string;
        status?: "open" | "in_progress" | "resolved" | "dismissed";
        note?: string;
        assignToSelf?: boolean;
    }): Promise<void> {
        await invokeAuthenticatedFunction<ApiBaseResponse>(FUNCTION_NAME, {
            action: "admin_update_collection_case",
            ...input,
        }).then(ensureOk);
    },

    // ===== Facturas / comprobantes de cobro (negocio autenticado) =====
    async listMyInvoices(): Promise<InvoiceListItem[]> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & { invoices: InvoiceListItem[] }>(FUNCTION_NAME, {
            action: "list_my_invoices",
        });
        return ensureOk(response).invoices ?? [];
    },

    async getMyInvoice(invoiceId: string): Promise<InvoiceViewModel> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & { invoice: InvoiceViewModel }>(FUNCTION_NAME, {
            action: "get_my_invoice",
            invoiceId,
        });
        return ensureOk(response).invoice;
    },

    async getMyInvoicePdf(invoiceId: string): Promise<{ url: string; fileName: string }> {
        const response = await invokeAuthenticatedFunction<ApiBaseResponse & { url: string; fileName: string }>(FUNCTION_NAME, {
            action: "get_my_invoice_pdf",
            invoiceId,
        });
        const ok = ensureOk(response);
        return { url: ok.url, fileName: ok.fileName };
    },
};

export interface BillingCollectionCaseNote {
    id: string;
    note: string;
    author_id: string | null;
    created_at: string;
}

export interface BillingCollectionCase {
    id: string;
    organization_id: string;
    billing_period_id: string;
    stage: "escalation_d15" | "cancellation_review_d30" | "recipient_missing" | "delivery_failed";
    status: "open" | "in_progress" | "resolved" | "dismissed";
    priority: "normal" | "high" | "urgent";
    assigned_to: string | null;
    next_action_at: string | null;
    resolution: string | null;
    created_at: string;
    organizations: { name: string } | { name: string }[] | null;
    organization_billing_periods: {
        period_start: string;
        period_end: string;
        total_amount_usd: number;
        payment_status: string;
    } | {
        period_start: string;
        period_end: string;
        total_amount_usd: number;
        payment_status: string;
    }[] | null;
    billing_collection_case_notes: BillingCollectionCaseNote[];
}

export interface BillingNotificationSummary {
    id: string;
    /** Los avisos previos al cierre (valor aproximado) no tienen período: se unen por `cycle_due_at`. */
    billing_period_id?: string | null;
    cycle_due_at?: string | null;
    event_code: string;
    template_code: string;
    status: string;
    scheduled_for: string;
    sent_at: string | null;
    delivered_at: string | null;
}

export interface BillingDunningHoldSummary {
    id: string;
    hold_type: string;
    status: string;
    reason: string;
    starts_at: string;
    expires_at: string | null;
    /** La pausa vino de revisar un pago con tarjeta: rechazado, se vuelve a pagar (no hay comprobante que corregir). */
    cardPayment?: boolean;
}

export interface MyBillingPeriod {
    id: string;
    period_start: string;
    period_end: string;
    plan_code: string;
    total_amount_usd: number | string;
    payment_status: "pending" | "paid" | "waived";
    payment: { id: string; status: string; provider: string } | null;
    notifications: BillingNotificationSummary[];
    activeHold: BillingDunningHoldSummary | null;
    dunning_policy_version: number;
    // Desglose del período — ya vive en organization_billing_periods
    // (select("*") del backend), solo faltaba declararlo aquí para poder
    // renderizarlo (Video 18 §2, "Facturación tenía datos fiscales pero no
    // explicaba el consumo").
    included_qualified_leads: number;
    qualified_leads_count: number;
    extra_leads: number;
    base_price_usd: number | string;
    extra_lead_price_usd: number | string;
    extras_amount_usd: number | string;
    included_whatsapp_messages: number;
    whatsapp_messages_count: number;
    extra_whatsapp_messages: number;
    extra_whatsapp_message_price_usd: number | string;
    whatsapp_extras_amount_usd: number | string;
    paid_at: string | null;
    payment_note: string | null;
    /** Descuento por código (2026-10-26): total de lista, monto descontado y código. */
    list_total_usd?: number | string | null;
    discount_amount_usd?: number | string | null;
    discount_code?: string | null;
    qualificationRuleBreakdown?: { legacy: number; bookings: number; effectiveAt: string } | null;
}

/** Qué paga el negocio: una mensualidad o un cobro único. El monto nunca viaja desde el navegador. */
export type MemberPaymentTarget = { billingPeriodId: string; chargeId?: undefined } | { chargeId: string; billingPeriodId?: undefined };

export type MemberCardPaymentStatus = "approved" | "verifying" | "already_paid" | "charge_voided" | "canceled" | "undetermined";

export type OneTimeChargeDisplayState = "pending" | "in_review" | "paid" | "overdue" | "void";

export interface MyOneTimeCharge {
    id: string;
    kind: string;
    installment_number: number;
    concept: string;
    subtotal_usd: number | string;
    tax_usd: number | string;
    total_usd: number | string;
    status: "pending" | "in_review" | "paid" | "void";
    displayState: OneTimeChargeDisplayState;
    issued_at: string;
    due_at: string;
    paid_at: string | null;
    payment: {
        id: string;
        status: string;
        provider: string;
        created_at?: string;
        updated_at?: string;
        /** Pago con tarjeta que PayPhone aprobó en el navegador pero que Simplia aún no pudo verificar. */
        cardVerifying: boolean;
    } | null;
}

export interface OnboardingSecondInstallmentCharge {
    id: string;
    status: "pending" | "in_review" | "paid" | "void";
    displayState: OneTimeChargeDisplayState;
    subtotal_usd: number | string;
    tax_usd: number | string;
    total_usd: number | string;
    issued_at: string;
    due_at: string;
    paid_at: string | null;
    voided_at: string | null;
    void_reason: string | null;
    payments?: Array<Record<string, unknown>>;
    notifications?: Array<Record<string, unknown>>;
}

export interface OnboardingSecondInstallmentOverview {
    organizationId: string;
    organizationName: string;
    applies: boolean;
    reason: string | null;
    message: string | null;
    quote: { subtotalUsd: number; taxUsd: number; totalUsd: number; plusIva: boolean; ivaRate: number } | null;
    dueDays: number;
    recipientEmail: string | null;
    charge: OnboardingSecondInstallmentCharge | null;
    history: OnboardingSecondInstallmentCharge[];
    canSend: boolean;
}

export interface MyBillingOverview {
    periods: MyBillingPeriod[];
    oneTimeCharges?: MyOneTimeCharge[];
    bankAccount: Record<string, unknown> | null;
    bankAccounts: Record<string, unknown>[];
    subscription: {
        status: "active" | "past_due" | "suspended" | "canceled";
        current_period_start: string;
        next_renewal_at: string;
        subscription_plans: {
            code: string;
            name: string;
            monthly_price_usd: number | string;
            included_qualified_leads: number;
            extra_lead_price_usd: number | string;
            included_whatsapp_messages: number;
            extra_whatsapp_message_price_usd: number | string;
        } | null;
    } | null;
    currentEstimate: {
        cutoff_at: string;
        next_renewal_at: string;
        plan_code: string;
        plan_name: string;
        included_qualified_leads: number;
        qualified_leads_count: number;
        extra_leads: number;
        extra_lead_price_usd: number;
        included_whatsapp_messages: number;
        whatsapp_messages_count: number;
        extra_whatsapp_messages: number;
        extra_whatsapp_message_price_usd: number;
        base_price_usd: number;
        lead_extras_usd: number;
        whatsapp_extras_usd: number;
        /** Total antes del descuento y descuento por código (2026-10-26). */
        list_amount_usd?: number;
        discount_code?: string | null;
        discount_amount_usd?: number;
        estimated_amount_usd: number;
        qualificationRuleBreakdown?: { legacy: number; bookings: number; effectiveAt: string } | null;
    } | null;
    /** Días del cobro (avisos previos, mora y suspensión), ya leídos con `monthlyPaymentPolicyFrom`. */
    paymentPolicy: MonthlyPaymentPolicy;
    paymentMethods: {
        manualBank: boolean;
        payphoneSingle: boolean;
        payphoneTokenized: boolean;
        /** Cajita de PayPhone con sesión (mensualidades y cobros únicos). */
        payphoneBox: boolean;
    };
}

export const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ""));
        reader.onerror = () => reject(reader.error ?? new Error("No se pudo leer el archivo."));
        reader.readAsDataURL(file);
    });
