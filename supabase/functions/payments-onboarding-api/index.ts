import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database, Json } from "../_shared/database.types.ts";
import { paymentConfirmationTemplate, renderBillingTransactionalEmail, renderInitialPaymentReceiptEmail, renderInvoiceAvailableEmail, renderOneTimeChargeEmail } from "../_shared/billing-emails.ts";
import { sendAuditedBillingEmail } from "../_shared/audited-billing-email.ts";
import { hasEmailCredentials, renderSimpliaEmail, sendSimpliaEmail } from "../_shared/ses-email.ts";
import { resolveClientIp } from "../_shared/client-ip.ts";
import { splitIvaFromTotal as sharedSplitIvaFromTotal } from "../_shared/billing-math.ts";
import { isValidTaxIdShape } from "../_shared/tax-id.ts";
import { buildInvoiceViewModel } from "../_shared/invoice-model.ts";
import { renderInvoicePdf } from "../_shared/pdf/invoicePdf.ts";
import { verifyServiceCaller } from "../_shared/service-caller.ts";
import { TERMS_ACCEPTANCE_CHECKBOX_TEXT } from "../_shared/terms-acceptance.ts";
import { ticketDueDates } from "../_shared/support-sla.ts";
import { requireCapabilityForAction, resolveEffectiveCapabilities } from "../_shared/internal-auth.ts";
import type { InternalCapability } from "../_shared/internal-permissions.ts";
import { requireVerifiedStepUp } from "../_shared/step-up.ts";
import { createApprovalRequest, decideApprovalRequest, registerApprovalExecutor } from "../_shared/approvals.ts";
import { logAuditEvent } from "../_shared/audit-log.ts";
import { auditedAction, logOrgActionEvent } from "../_shared/organization-action-log.ts";
import {
    ONBOARDING_INSTALLMENT_KIND,
    SECOND_INSTALLMENT_CONCEPT,
    SECOND_INSTALLMENT_NUMBER,
    oneTimeChargeDisplayState,
    resolveMemberPaymentTarget,
    resolveSecondInstallment,
    secondInstallmentSkipMessage,
} from "../_shared/onboarding-installment.ts";
import {
    clientCardReportFrom,
    serverCardCheckFrom,
    decideMemberCardConfirmation,
    cardReviewConflictPlan,
    transferStartPlan,
    CARD_START_BLOCKING_STATUSES,
    UNPAID_CARD_INTENT_STATUSES,
    type CardIntentStatus,
    type ClientCardReport,
    type ServerCardCheck,
} from "../_shared/member-card-confirmation.ts";
import {
    decideCheckoutCardConfirmation,
    shouldReportLateDecline,
    checkoutCardPaymentStatus,
} from "../_shared/checkout-card-confirmation.ts";
import { recordCronHeartbeat } from "../_shared/cron-heartbeat.ts";
import { sellerFromSnapshot } from "../_shared/invoice-seller.ts";
import { resolveIncludedLeads, resolveRecurringDiscount } from "../_shared/recurring-discount.ts";
import { resolveAppBaseUrl } from "../_shared/environment.ts";
import { supabaseServiceKey, supabasePublicKey } from "../_shared/supabase-keys.ts";
import { cleanText, lowerText, toJson, asNumber, sha256Hex, randomToken, getSettings, getActiveTerms } from "./common.ts";
import type { SupabaseClient, UnknownRecord } from "./common.ts";
import { getTrialOffer, createTrialRegistration } from "./trial-registration.ts";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-view-account, x-admin-view-organization",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type CheckoutRow = Database["public"]["Tables"]["checkout_intents"]["Row"];
type PaymentIntentRow = Database["public"]["Tables"]["payment_intents"]["Row"];
type CollectionCaseUpdate = Database["public"]["Tables"]["billing_collection_cases"]["Update"];

const PUBLIC_ACTIONS = new Set([
    "get_trial_offer",
    "create_trial_registration",
    "get_checkout_catalog",
    "create_checkout_intent",
    "request_checkout_status_link",
    "accept_terms",
    "create_manual_bank_payment",
    "upload_payment_proof",
    "submit_payment_for_review",
    "get_checkout_status",
    "prepare_payphone_payment",
    "confirm_payphone_payment",
    // Total $0 por un código de descuento (SIMPLIA100, PRODESEG4…). Estaba despachada pero NO listada aquí, así que
    // «Confirmar sin pago» devolvía «Acción desconocida» (2026-10-29). El servidor vuelve a verificar el $0.
    "confirm_zero_total_checkout",
    "prepare_payphone_cajita",
    "confirm_payphone_cajita",
    "create_payphone_link",
    "receive_payphone_webhook",
    "NotificacionPago",
]);

const ADMIN_ACTIONS = new Set([
    "admin_list_payments",
    "admin_get_payment_detail",
    "admin_approve_payment",
    "admin_reject_payment",
    "admin_request_information",
    "admin_reopen_payment_review",
    "admin_resend_payment_notification",
    "admin_convert_checkout_to_registration",
    "admin_mark_tax_document_issued",
    "admin_get_invoice_pdf",
    "reconcile_payphone_payment",
    "admin_pause_billing_dunning",
    "admin_resume_billing_dunning",
    "admin_list_collection_cases",
    "admin_update_collection_case",
    "admin_decide_approval_request",
    "admin_get_onboarding_second_installment",
    "admin_send_onboarding_second_installment",
    "admin_void_one_time_charge",
]);

// Fase D del RBAC interno: todo lo de este archivo es dominio Finanzas —
// finance_admin administra, cualquiera con view_analytics solo consulta. Ver
// docs/admin/RBAC_INTERNO_SIMPLIALEADS.md.
const FINANCE_READ: InternalCapability[] = ["manage_finance", "manage_plans", "manage_discounts", "view_analytics"];
const FINANCE_WRITE: InternalCapability[] = ["manage_finance", "manage_plans", "manage_discounts"];
const PAYMENTS_ADMIN_ACTION_CAPABILITIES: Record<string, InternalCapability[]> = {
    admin_list_payments: FINANCE_READ,
    admin_get_payment_detail: FINANCE_READ,
    admin_approve_payment: FINANCE_WRITE,
    admin_reject_payment: FINANCE_WRITE,
    admin_request_information: FINANCE_WRITE,
    admin_reopen_payment_review: FINANCE_WRITE,
    admin_resend_payment_notification: FINANCE_WRITE,
    admin_convert_checkout_to_registration: FINANCE_WRITE,
    admin_mark_tax_document_issued: FINANCE_WRITE,
    admin_get_invoice_pdf: FINANCE_READ,
    reconcile_payphone_payment: FINANCE_WRITE,
    admin_pause_billing_dunning: FINANCE_WRITE,
    admin_resume_billing_dunning: FINANCE_WRITE,
    admin_list_collection_cases: FINANCE_READ,
    admin_update_collection_case: FINANCE_WRITE,
    admin_get_onboarding_second_installment: FINANCE_READ,
    admin_send_onboarding_second_installment: FINANCE_WRITE,
    admin_void_one_time_charge: FINANCE_WRITE,
    // Decide (aprueba/rechaza) las solicitudes de admin_approve_payment/
    // admin_reject_payment de abajo — ver el ejecutor "review_payment" junto
    // a reviewPayment. Extensión de Fase D, docs/admin/RBAC_INTERNO_SIMPLIALEADS.md §14.
    admin_decide_approval_request: ["approve_critical_action"],
};

// Acciones del NEGOCIO autenticado (cobro recurrente): resueltas por su JWT/organización.
const MEMBER_ACTIONS = new Set([
    "get_my_access_state",
    "start_trial_conversion_checkout",
    "list_my_billing_periods",
    "start_recurring_payment",
    "upload_recurring_proof",
    "submit_recurring_for_review",
    "prepare_recurring_payphone_payment",
    "confirm_recurring_payphone_payment",
    "prepare_member_payphone_cajita",
    "confirm_member_payphone_cajita",
    "list_my_invoices",
    "submit_sql_objection",
    "get_my_invoice",
    "get_my_invoice_pdf",
]);

// Acción de pg_cron (billing-generate-invoices, 05:20 UTC), autenticada con una
// llave de servicio comprobada (verifyServiceCaller) — NUNCA por PUBLIC_ACTIONS/
// ADMIN_ACTIONS/MEMBER_ACTIONS.
const CRON_ACTIONS = new Set(["generate_pending_invoices"]);

const ALLOWED_PROOF_TYPES = new Set(["image/png", "image/jpeg", "application/pdf"]);
const MAX_PROOF_BYTES = 10 * 1024 * 1024;
const MAX_PROOF_TOTAL_BYTES = 20 * 1024 * 1024;
const MAX_PROOFS_PER_PAYMENT = 5;
const CHECKOUT_ACCESS_TOKEN_TTL_DAYS = 14;

const jsonResponse = (payload: UnknownRecord, init?: ResponseInit) =>
    new Response(JSON.stringify(payload), {
        ...init,
        headers: { ...corsHeaders, "Content-Type": "application/json", ...(init?.headers || {}) },
    });

const payphoneResponse = (payload: UnknownRecord, init?: ResponseInit) =>
    new Response(JSON.stringify(payload), {
        ...init,
        headers: { ...corsHeaders, "Content-Type": "application/json", ...(init?.headers || {}) },
    });

const errorMessage = (error: unknown) => {
    if (error instanceof Error) return error.message;
    if (typeof error === "string") return error;
    try {
        return JSON.stringify(error);
    } catch {
        return String(error);
    }
};

const money = (value: number) => Math.round(value * 100) / 100;
// La app de este entorno (_shared/environment.ts). El origen del navegador ya
// no decide a dónde vuelve PayPhone: en pruebas tiene que ser la app de pruebas.
const publicOrigin = (_req?: Request) => resolveAppBaseUrl();

const serviceClient = (): SupabaseClient => {
    const url = Deno.env.get("SUPABASE_URL");
    const key = supabaseServiceKey();
    if (!url || !key) throw new Error("SUPABASE_URL y la llave de servicio son obligatorios.");
    return createClient(url, key, { auth: { persistSession: false } });
};

const paymentReference = () => {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    return `SL${Array.from(bytes).map((byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
};

// --- PayPhone (Botón de pago por redirección + Confirm) -------------------------------------
// Se usa el flujo de redirección server-side ("Botón de Pago"), no la Cajita client-side, para
// que el Token de PayPhone nunca viaje al frontend (principio SL-PMO-002 §10): el backend llama
// Prepare con el Token en Authorization, PayPhone hospeda el formulario y, al volver, el backend
// llama Confirm. Ninguna aprobación confía en el payload crudo: siempre se Confirma contra PayPhone.
const PAYPHONE_PREPARE_URL = "https://pay.payphonetodoesposible.com/api/button/Prepare";
const PAYPHONE_CONFIRM_URL = "https://pay.payphonetodoesposible.com/api/button/V2/Confirm";
// Confirm de la CAJITA (endpoint distinto al del Botón). PayPhone lo expone con CORS abierto para
// que el navegador pueda confirmar; se usa como puente ante el geo-bloqueo (SL-PMO-003, Opción C):
// el pago y la confirmación ocurren desde el navegador del cliente (IP de Ecuador). El backend
// además lo intenta best-effort para verificar del lado servidor (por si no está geo-bloqueado).
const PAYPHONE_CAJITA_CONFIRM_URL = "https://paymentbox.payphonetodoesposible.com/api/confirm";

const payphoneEnv = () => {
    const token = cleanText(Deno.env.get("PAYPHONE_TOKEN"));
    const storeId = cleanText(Deno.env.get("PAYPHONE_STORE_ID"));
    if (!token || !storeId) {
        throw Object.assign(new Error("PayPhone no está configurado (faltan PAYPHONE_TOKEN/PAYPHONE_STORE_ID)."), { status: 503 });
    }
    return { token, storeId };
};

const toCents = (usd: unknown) => Math.round(asNumber(usd) * 100);

// PayPhone exige que amount = amountWithoutTax + amountWithTax + tax + service + tip (en centavos).
// Enviamos el total como monto SIN impuestos: el desglose de IVA fiscal vive en la factura
// electrónica SRI (tax_documents), no en el voucher de PayPhone. Enviar un desglose mixto
// (parte gravada + parte no gravada) hacía que el Prepare de PayPhone respondiera 500 (Runtime
// Error de su servidor). El total cobrado es idéntico.
const payphoneAmounts = (_taxUsd: unknown, totalUsd: unknown, _ivaRate: number) => {
    const totalCents = toCents(totalUsd);
    return { amount: totalCents, amountWithoutTax: totalCents, amountWithTax: 0, tax: 0 };
};

// PayPhone a veces responde errores con cuerpo no-JSON (HTML/texto plano). Leemos el texto crudo
// para no perder el detalle y poder diagnosticar; si es JSON, extraemos message/Message.
const payphoneFetch = async (url: string, payload: UnknownRecord, label: string) => {
    const { token } = payphoneEnv();
    const targetHeaders: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=utf-8",
        Accept: "application/json",
        "User-Agent": "SimpliaLeads/1.0",
    };
    // PROXY (SL-PMO-003/004 Paso 4): si PAYPHONE_PROXY_URL está seteado, las llamadas a PayPhone
    // salen por el servidor puente (IP de Ecuador) para esquivar el geo-bloqueo y volver a verificar
    // server-side (obligatorio para el cobro recurrente tokenizado, que no tiene navegador). El
    // proxy es un relay tonto autenticado por PAYPHONE_PROXY_SECRET que reenvía verbatim a PayPhone.
    // Sin la env: comportamiento idéntico al actual (llamada directa). Ver infra/payphone-proxy/.
    const proxyUrl = cleanText(Deno.env.get("PAYPHONE_PROXY_URL"));
    let res: Response;
    if (proxyUrl) {
        res = await fetch(proxyUrl, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-Proxy-Secret": cleanText(Deno.env.get("PAYPHONE_PROXY_SECRET")),
            },
            body: JSON.stringify({ targetUrl: url, method: "POST", headers: targetHeaders, body: payload }),
        });
    } else {
        res = await fetch(url, { method: "POST", headers: targetHeaders, body: JSON.stringify(payload) });
    }
    const raw = await res.text();
    let data: UnknownRecord = {};
    try {
        data = raw ? (JSON.parse(raw) as UnknownRecord) : {};
    } catch {
        // respuesta no-JSON
    }
    if (!res.ok) {
        const detail = cleanText(data.message) || cleanText(data.Message) || cleanText(raw).slice(0, 200) || "sin detalle";
        throw new Error(`PayPhone ${label} falló (${res.status}): ${detail}`);
    }
    return data;
};

const payphonePrepare = async (payload: UnknownRecord) => payphoneFetch(PAYPHONE_PREPARE_URL, payload, "Prepare");

const payphoneConfirm = async (transactionId: string, clientTxId: string) =>
    payphoneFetch(PAYPHONE_CONFIRM_URL, { id: Number(transactionId), clientTxId }, "Confirm");

const payphoneCajitaConfirm = async (transactionId: string, clientTxId: string) =>
    payphoneFetch(PAYPHONE_CAJITA_CONFIRM_URL, { id: Number(transactionId), clientTxId }, "Cajita Confirm");

const decodeBase64 = (value: string) => {
    const clean = value.includes(",") ? value.split(",").pop() || "" : value;
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
};

const hasValidProofMagic = (bytes: Uint8Array, contentType: string) => {
    if (contentType === "image/png") {
        return bytes.length >= 8
            && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
            && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
    }
    if (contentType === "image/jpeg") {
        return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    }
    if (contentType === "application/pdf") {
        return bytes.length >= 5
            && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
    }
    return false;
};

const mapBankAccount = (row: UnknownRecord) => ({
    id: cleanText(row.id),
    country_code: cleanText(row.country_code),
    region_code: cleanText(row.region_code),
    region: cleanText(row.region_label),
    bank: cleanText(row.bank_name),
    account_type: cleanText(row.account_type),
    account_number: cleanText(row.account_number),
    holder: cleanText(row.holder_name),
    account_holder: cleanText(row.holder_name),
    holder_id: cleanText(row.holder_tax_id),
    tax_id: cleanText(row.holder_tax_id),
    currency: cleanText(row.currency) || "USD",
    email: cleanText(row.email),
    phone: cleanText(row.phone),
    instructions: cleanText(row.instructions),
});

const getActiveBankAccounts = async (supabase: SupabaseClient) => {
    const { data, error } = await supabase
        .from("payment_bank_accounts")
        .select("id, country_code, region_code, region_label, bank_name, account_type, account_number, holder_name, holder_tax_id, currency, email, phone, instructions, sort_order")
        .eq("is_active", true)
        .order("country_code", { ascending: true })
        .order("sort_order", { ascending: true })
        .order("bank_name", { ascending: true });
    if (error) throw new Error(error.message);
    return ((data ?? []) as UnknownRecord[]).map(mapBankAccount);
};

// FUNDADOR100 (docs/admin/CODIGOS_DESCUENTO_INTERNOS.md) tiene su propio contrato —
// "sin permanencia mínima" contradice la regla general de 3 meses — así que el
// checkout muestra y acepta ese documento en vez de "simplialeads-mvp" cuando el
// descuento resuelto para ESTE checkout es exactamente FUNDADOR100. FUNDADOR15 y el
// resto siguen bajo el contrato general. Usado en getCheckoutCatalog (con el código
// de la URL) y acceptTerms (con discount_snapshot.code, ya fijado al crear el
// checkout), para que ambos siempre resuelvan al mismo documento.
const resolveCheckoutTermsCode = (discountCode?: string | null) =>
    cleanText(discountCode).toUpperCase() === "FUNDADOR100" ? "simplialeads-fundador100" : "simplialeads-mvp";

const checkoutAccessExpiresAt = () => new Date(Date.now() + CHECKOUT_ACCESS_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

const createCheckoutAccessToken = async (
    supabase: SupabaseClient,
    checkoutId: string,
    purpose: "status" | "registration",
    metadata: Json = {},
) => {
    const token = randomToken();
    const tokenHash = await sha256Hex(token);
    const { error } = await supabase.from("checkout_access_tokens").insert({
        checkout_intent_id: checkoutId,
        token_hash: tokenHash,
        purpose,
        expires_at: checkoutAccessExpiresAt(),
        metadata,
    });
    if (error) throw new Error(error.message);
    return token;
};

const findCheckoutByToken = async (supabase: SupabaseClient, token: string) => {
    const tokenHash = await sha256Hex(token);
    const { data, error } = await supabase
        .from("checkout_intents")
        .select("*")
        .eq("public_token_hash", tokenHash)
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (data) return data;

    const { data: accessToken, error: accessError } = await supabase
        .from("checkout_access_tokens")
        .select("id, used_at, checkout_intents(*)")
        .eq("token_hash", tokenHash)
        .gt("expires_at", new Date().toISOString())
        .maybeSingle();
    if (accessError) throw new Error(accessError.message);
    const checkout = (accessToken as UnknownRecord | null)?.checkout_intents as CheckoutRow | undefined;
    if (!accessToken || !checkout) throw new Error("El checkout no existe o el enlace no es válido.");
    if (!(accessToken as UnknownRecord).used_at) {
        await supabase.from("checkout_access_tokens").update({ used_at: new Date().toISOString() }).eq("id", cleanText((accessToken as UnknownRecord).id));
    }
    return checkout;
};

const latestPaymentForCheckout = async (supabase: SupabaseClient, checkoutId: string) => {
    const { data, error } = await supabase
        .from("payment_intents")
        .select("*")
        .eq("checkout_intent_id", checkoutId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
    if (error) throw new Error(error.message);
    return data;
};

const getAuthProfile = async (supabase: SupabaseClient, authHeader: string | null) => {
    const jwt = cleanText(authHeader).replace(/^Bearer\s+/i, "");
    if (!jwt) return null;
    const { data: userData, error: userError } = await supabase.auth.getUser(jwt);
    if (userError || !userData.user) return null;

    const { data: profile, error: profileError } = await supabase
        .from("user_profiles")
        .select("role,current_organization_id")
        .eq("id", userData.user.id)
        .maybeSingle();
    if (profileError) return null;

    return {
        userId: userData.user.id,
        email: userData.user.email ?? "",
        role: cleanText((profile as UnknownRecord | null)?.role),
    };
};

const requirePlatformAdmin = async (supabase: SupabaseClient, req: Request) => {
    const profile = await getAuthProfile(supabase, req.headers.get("authorization"));
    if (!profile || profile.role !== "platform_admin") {
        throw Object.assign(new Error("Solo platform_admin puede ejecutar esta acción."), { status: 403 });
    }
    return profile;
};

const sendBestEffortEmail = async (params: {
    templateId: string;
    to: string[];
    subject: string;
    title: string;
    paragraphsHtml: string[];
    cta?: { label: string; url: string };
    audience?: "customer" | "internal";
    senderRole?: "default" | "billing" | "operations";
    brandMode?: "customer" | "internal" | "billing";
    eyebrow?: string;
}) => {
    try {
        if (!hasEmailCredentials() || !params.to.length) return;
        await sendSimpliaEmail({
            role: params.senderRole ?? "default",
            to: Array.from(new Set(params.to.filter(Boolean))),
            subject: params.subject,
            html: renderSimpliaEmail({
                templateId: params.templateId,
                audience: params.audience ?? "customer",
                preheader: params.paragraphsHtml[0]?.replace(/<[^>]+>/g, "") || params.title,
                eyebrow: params.eyebrow ?? (params.audience === "internal" ? "OPERACIÓN · ACCIÓN REQUERIDA" : "PAGOS Y ACTIVACIÓN"),
                senderRole: params.senderRole ?? "default",
                brandMode: params.brandMode ?? (params.audience === "internal" ? "internal" : "customer"),
                title: params.title,
                paragraphsHtml: params.paragraphsHtml,
                cta: params.cta,
                footnote: "Si tienes dudas, responde a este correo o contacta a tu asesor de Simplia.",
            }),
        });
    } catch (error) {
        console.error("payments-onboarding-api email warning:", errorMessage(error));
    }
};

const resolveAdminNotificationEmails = async (supabase: SupabaseClient) => {
    const settings = await getSettings(supabase, ["admin_notification_email"]);
    const setting = (settings.get("admin_notification_email") as UnknownRecord | undefined) ?? {};
    const configured = [
        cleanText(setting.email),
        ...(Array.isArray(setting.emails) ? setting.emails.map(cleanText) : []),
    ]
        .map((email) => email.toLowerCase())
        .filter(Boolean);
    return Array.from(new Set(configured));
};

/**
 * Cómo se aprobó un pago, en palabras. El aviso «Pago confirmado» decía solo «Fuente: payphone_cajita_client», sin
 * explicar que esa tarjeta no la había comprobado nadie (C2, docs/payments-qa/PAGOS_CON_TARJETA_QUE_FALLAN.md §5). Ahora
 * una tarjeta solo se aprueba sola si el servidor la confirmó con PayPhone, y el aviso lo dice.
 */
const paymentSourceLabel = (source: string) => {
    if (source === "admin_approved") return "Lo aprobó Simplia en /admin.";
    if (source === "zero_total_discount") return "Total $0 por un código de descuento: no hubo cobro.";
    if (source.startsWith("payphone_")) return "PayPhone confirmó el cobro a nuestro servidor: no hace falta revisarlo en su panel.";
    return "";
};

const sendInternalPaymentAlert = async (params: {
    supabase: SupabaseClient;
    req?: Request;
    event: "proof_received" | "payment_confirmed";
    origin: "initial" | "trial_conversion" | "recurring" | "one_time_charge";
    businessName: string;
    amountUsd: unknown;
    provider: string;
    providerReference?: string;
    externalTransactionId?: string;
    paymentIntentId: string;
    billingPeriodId?: string;
    oneTimeChargeId?: string;
    checkoutIntentId?: string;
    source?: string;
}) => {
    try {
        const recipients = await resolveAdminNotificationEmails(params.supabase);
        if (!recipients.length) return;
        const appBaseUrl = publicOrigin(params.req);
        const amount = `$${asNumber(params.amountUsd).toFixed(2)}`;
        const isConfirmed = params.event === "payment_confirmed";
        const originLabel: Record<"initial" | "trial_conversion" | "recurring" | "one_time_charge", string> = {
            initial: "pago inicial",
            trial_conversion: "conversión de prueba",
            recurring: "mensualidad recurrente",
            one_time_charge: "segunda cuota del onboarding",
        };
        const providerLabel = cleanText(params.provider) === "payphone" ? "PayPhone" : "transferencia bancaria";
        const references = [
            params.providerReference ? `Referencia interna: <strong>${cleanText(params.providerReference)}</strong>.` : "",
            params.externalTransactionId ? `Transacción externa: <strong>${cleanText(params.externalTransactionId)}</strong>.` : "",
            `Payment intent: <strong>${cleanText(params.paymentIntentId)}</strong>.`,
            params.billingPeriodId ? `Período: <strong>${cleanText(params.billingPeriodId)}</strong>.` : "",
            params.oneTimeChargeId ? `Cobro: <strong>${cleanText(params.oneTimeChargeId)}</strong>.` : "",
            params.checkoutIntentId ? `Checkout: <strong>${cleanText(params.checkoutIntentId)}</strong>.` : "",
        ].filter(Boolean);
        const templateId = isConfirmed
            ? "PAY-INTERNAL-PAYMENT-CONFIRMED"
            : params.origin === "recurring" || params.origin === "one_time_charge"
                ? "PAY-RECURRING-INTERNAL-REVIEW"
                : "PAY-INITIAL-INTERNAL-REVIEW";

        await sendBestEffortEmail({
            templateId,
            to: recipients,
            subject: isConfirmed
                ? `[SimpliaLeads][Pago confirmado] ${cleanText(params.businessName)} · ${amount}`
                : `[SimpliaLeads][Pago en revisión] ${cleanText(params.businessName)} · ${amount}`,
            audience: "internal",
            senderRole: "billing",
            brandMode: "internal",
            eyebrow: isConfirmed ? "PAGOS · CONFIRMADO" : "PAGOS · REVISIÓN PENDIENTE",
            title: isConfirmed ? "Pago confirmado" : "Nuevo comprobante por revisar",
            paragraphsHtml: [
                `<strong>${cleanText(params.businessName) || "Negocio sin nombre"}</strong> ${isConfirmed ? "tiene un pago confirmado" : "envió un comprobante para revisión"} por <strong>${amount}</strong>.`,
                `Origen: <strong>${originLabel[params.origin]}</strong>. Medio: <strong>${providerLabel}</strong>.`,
                isConfirmed ? paymentSourceLabel(cleanText(params.source)) : "",
                params.source ? `Fuente: <strong>${cleanText(params.source)}</strong>.` : "",
                ...references,
            ].filter(Boolean),
            ...(appBaseUrl ? { cta: { label: "Revisar en /admin", url: `${appBaseUrl}/admin` } } : {}),
        });
    } catch (error) {
        console.error("payments-onboarding-api internal payment alert warning:", errorMessage(error));
    }
};

// Mismo patrón que sendBestEffortEmail (fire-and-forget, sin outbox/auditoría) pero recibe el
// html YA renderizado — necesario para el comprobante del pago inicial, que usa su propio
// render (renderInitialPaymentReceiptEmail) en vez de construir el cuerpo desde paragraphsHtml.
const sendBestEffortRenderedEmail = async (params: {
    to: string[];
    subject: string;
    html: string;
    templateId: string;
    audience?: "customer" | "internal";
    senderRole?: "default" | "billing" | "operations";
    brandMode?: "customer" | "internal" | "billing";
}) => {
    try {
        if (!hasEmailCredentials() || !params.to.length) return;
        await sendSimpliaEmail({
            role: params.senderRole ?? "billing",
            to: Array.from(new Set(params.to.filter(Boolean))),
            subject: params.subject,
            html: params.html,
        });
    } catch (error) {
        console.error("payments-onboarding-api email warning:", errorMessage(error));
    }
};

const resolveBillingContact = async (supabase: SupabaseClient, organizationId: string) => {
    const [{ data: organization }, { data: billingProfile }, { data: owner }] = await Promise.all([
        supabase.from("organizations").select("name").eq("id", organizationId).maybeSingle(),
        supabase.from("organization_billing_profiles").select("billing_email").eq("organization_id", organizationId).maybeSingle(),
        supabase
            .from("organization_members")
            .select("user_profiles(email)")
            .eq("organization_id", organizationId)
            .eq("role", "company_owner")
            .eq("status", "active")
            .limit(1)
            .maybeSingle(),
    ]);
    const ownerRelation = (owner as UnknownRecord | null)?.user_profiles;
    const ownerProfile = (Array.isArray(ownerRelation) ? ownerRelation[0] : ownerRelation) as UnknownRecord | undefined;
    const billingEmail = lowerText((billingProfile as UnknownRecord | null)?.billing_email);
    const ownerEmail = lowerText(ownerProfile?.email);
    return {
        organizationName: cleanText((organization as UnknownRecord | null)?.name),
        email: billingEmail || ownerEmail,
        billingEmail,
        ownerEmail,
    };
};

const sendBillingBestEffort = async (params: {
    supabase: SupabaseClient;
    organizationId: string;
    billingPeriodId?: string;
    oneTimeChargeId?: string;
    cycleDueAt: string;
    to: string;
    fallbackEmail?: string;
    templateCode: "COB-09" | "COB-10" | "COB-11" | "COB-12" | "COB-13";
    eventCode?: string;
    organizationName?: string;
    amountUsd?: unknown;
    visibleComment?: string;
    oneTimeCharge?: boolean;
    stillSuspended?: boolean;
    cardPayment?: boolean;
    idempotencyKey: string;
}) => {
    try {
        if (!params.to) return;
        const rendered = renderBillingTransactionalEmail({
            templateCode: params.templateCode,
            organizationName: params.organizationName,
            amountUsd: params.amountUsd,
            visibleComment: params.visibleComment,
            oneTimeCharge: params.oneTimeCharge ?? Boolean(params.oneTimeChargeId),
            stillSuspended: params.stillSuspended,
            cardPayment: params.cardPayment,
            appBaseUrl: resolveAppBaseUrl(),
        });
        return await sendAuditedBillingEmail({
            supabase: params.supabase,
            organizationId: params.organizationId,
            billingPeriodId: params.billingPeriodId,
            oneTimeChargeId: params.oneTimeChargeId,
            cycleDueAt: params.cycleDueAt,
            eventCode: params.eventCode ?? params.templateCode.toLowerCase(),
            templateCode: params.templateCode,
            recipientEmail: params.to,
            fallbackEmail: params.fallbackEmail,
            recipientSource: "billing_profile",
            subject: rendered.subject,
            html: rendered.html,
            idempotencyKey: params.idempotencyKey,
        });
    } catch (error) {
        console.error("payments-onboarding-api billing email warning:", errorMessage(error));
        return null;
    }
};

/** Un pago con tarjeta (la Cajita de PayPhone), no una transferencia con comprobante. */
const isCardPaymentIntent = (payment: UnknownRecord) => cleanText(payment.provider) === "payphone";

/**
 * La pausa activa de una mensualidad, como la ve el negocio: sin la metadata interna, con la marca de que vino de
 * revisar un pago con tarjeta (rechazado, se vuelve a pagar; no hay comprobante que corregir). Codex, PR #171.
 */
const memberHoldView = (hold: UnknownRecord | undefined) => {
    if (!hold) return null;
    const { metadata, ...rest } = hold;
    return { ...rest, cardPayment: (metadata as UnknownRecord | null)?.card_payment === true };
};

/**
 * El estado de la suscripción después de `suspend_overdue_subscriptions`, para decidir si el pago la reactivó
 * (`paymentConfirmationTemplate`). `null` si no se pudo leer: entonces nunca se promete la reactivación.
 */
const subscriptionStatusAfterReconcile = async (supabase: SupabaseClient, organizationId: string): Promise<string | null> => {
    if (!organizationId) return null;
    const { data, error } = await supabase
        .from("organization_subscriptions")
        .select("status")
        .eq("organization_id", organizationId)
        .maybeSingle();
    if (error) {
        console.error("payments-onboarding-api subscription status warning:", error.message);
        return null;
    }
    return cleanText((data as UnknownRecord | null)?.status) || null;
};

const checkoutEmailRecipients = (checkout: UnknownRecord) =>
    [cleanText(checkout.admin_email), cleanText(checkout.billing_email)].filter(Boolean);

const sendCheckoutAccessEmail = async (params: {
    supabase: SupabaseClient;
    req: Request;
    checkout: UnknownRecord;
    purpose: "status" | "registration";
    subject: string;
    title: string;
    paragraphsHtml: string[];
    ctaLabel: string;
    source: string;
    templateId: string;
}) => {
    const appBaseUrl = publicOrigin(params.req);
    const checkoutId = cleanText(params.checkout.id);
    const token = await createCheckoutAccessToken(params.supabase, checkoutId, params.purpose, { source: params.source });
    const path = params.purpose === "registration" ? `/register/${token}` : `/checkout/status/${token}`;
    const url = appBaseUrl ? `${appBaseUrl}${path}` : "";
    await sendBestEffortEmail({
        templateId: params.templateId,
        to: checkoutEmailRecipients(params.checkout),
        subject: params.subject,
        title: params.title,
        paragraphsHtml: params.paragraphsHtml,
        ...(url ? { cta: { label: params.ctaLabel, url } } : {}),
    });
    return { token, url };
};

const buildCheckoutDto = async (supabase: SupabaseClient, checkout: UnknownRecord, token?: string) => {
    const checkoutId = cleanText(checkout.id);
    const payment = await latestPaymentForCheckout(supabase, checkoutId);
    const paymentId = cleanText(payment?.id);

    let proofs: UnknownRecord[] = [];
    let latestReview: UnknownRecord | null = null;
    if (paymentId) {
        const [{ data: proofRows, error: proofError }, { data: reviewRows, error: reviewError }] = await Promise.all([
            supabase.from("payment_proofs")
                .select("id, original_file_name, content_type, file_size_bytes, amount_declared_usd, transfer_date, source_bank, transfer_reference, comment, status, uploaded_at")
                .eq("payment_intent_id", paymentId)
                .order("uploaded_at", { ascending: false }),
            supabase.from("payment_reviews")
                .select("review_status, visible_comment, reviewed_at")
                .eq("payment_intent_id", paymentId)
                .order("reviewed_at", { ascending: false })
                .limit(1),
        ]);
        if (proofError) throw new Error(proofError.message);
        if (reviewError) throw new Error(reviewError.message);
        proofs = (proofRows ?? []) as UnknownRecord[];
        latestReview = ((reviewRows ?? []) as UnknownRecord[])[0] ?? null;
    }

    const [settings, bankAccounts] = await Promise.all([
        getSettings(supabase, ["payment_bank_account_public", "active_payment_provider"]),
        getActiveBankAccounts(supabase),
    ]);
    const fallbackBankAccount = settings.get("payment_bank_account_public") ?? null;
    return {
        token,
        id: checkout.id,
        status: checkout.status,
        checkoutKind: checkout.checkout_kind || "legacy_prepaid_signup",
        organizationId: checkout.organization_id || null,
        businessName: checkout.business_name,
        taxId: checkout.tax_id,
        taxIdCountry: checkout.tax_id_country ?? "EC",
        razonSocial: checkout.razon_social,
        direccion: checkout.direccion,
        telefono: checkout.telefono,
        adminEmail: checkout.admin_email,
        billingEmail: checkout.billing_email,
        planCode: checkout.plan_code_snapshot,
        planName: checkout.plan_name_snapshot,
        billingCycle: checkout.billing_cycle,
        onboardingFeeOptionCode: checkout.onboarding_fee_option_code,
        onboardingFeeSnapshot: checkout.onboarding_fee_snapshot,
        discountSnapshot: checkout.discount_snapshot,
        annualDiscountPercent: checkout.annual_discount_percent,
        currency: checkout.currency,
        amountSubtotalUsd: checkout.amount_subtotal_usd,
        taxUsd: checkout.tax_usd,
        totalAmountUsd: checkout.total_amount_usd,
        convertedAt: checkout.converted_at,
        payment: payment ? {
            id: payment.id,
            provider: payment.provider,
            status: payment.status,
            providerReference: payment.provider_reference,
            amountSubtotalUsd: payment.amount_subtotal_usd,
            taxUsd: payment.tax_usd,
            totalAmountUsd: payment.total_amount_usd,
            approvedAt: payment.approved_at,
            rejectedAt: payment.rejected_at,
        } : null,
        proofs,
        latestReview,
        bankAccount: bankAccounts[0] ?? fallbackBankAccount,
        bankAccounts,
        paymentProvider: settings.get("active_payment_provider") ?? null,
    };
};

// Resuelve un código de descuento activo (is_active + dentro de starts_at/ends_at), sin efectos
// secundarios (NO incrementa redeemed_count — eso sólo ocurre al crear el checkout de verdad en
// createCheckoutIntent). Devuelve null si el código no existe/no está activo/expiró; nunca lanza,
// para que el catálogo (usado también sólo para pintar el preview) siga cargando igual.
const resolveActiveDiscount = async (supabase: SupabaseClient, discountCode: string): Promise<UnknownRecord | null> => {
    if (!discountCode) return null;
    const nowIso = new Date().toISOString();
    const { data: discountRow, error: discountError } = await supabase
        .from("billing_discounts")
        .select("*")
        .eq("code", discountCode)
        .eq("is_active", true)
        .or(`starts_at.is.null,starts_at.lte.${nowIso}`)
        .or(`ends_at.is.null,ends_at.gte.${nowIso}`)
        .maybeSingle();
    if (discountError) throw new Error(discountError.message);
    const typedDiscount = (discountRow as UnknownRecord | null) ?? null;
    if (!typedDiscount) return null;
    const maxRedemptions = typedDiscount.max_redemptions === null || typedDiscount.max_redemptions === undefined
        ? null
        : asNumber(typedDiscount.max_redemptions);
    if (maxRedemptions !== null && asNumber(typedDiscount.redeemed_count) >= maxRedemptions) return null;
    return typedDiscount;
};

const getCheckoutCatalog = async (supabase: SupabaseClient, discountCode = "") => {
    // El descuento se resuelve ANTES de pedir los términos: FUNDADOR100 cambia cuál
    // documento se muestra (resolveCheckoutTermsCode), así que no puede ir en el
    // mismo Promise.all que getActiveTerms.
    const discountRow = await resolveActiveDiscount(supabase, discountCode);
    const [{ data: plans, error: plansError }, terms, settings, bankAccounts] = await Promise.all([
        supabase.from("subscription_plans")
            .select("id, code, name, monthly_price_usd, iva_included, included_qualified_leads, extra_lead_price_usd, included_whatsapp_messages, extra_whatsapp_message_price_usd, support_level, features, is_popular, display_order, annual_discount_percent, annual_price_usd")
            .eq("is_active", true)
            .order("display_order", { ascending: true }),
        getActiveTerms(supabase, resolveCheckoutTermsCode(cleanText(discountRow?.code))),
        getSettings(supabase, ["onboarding_fee_options", "iva_rate", "annual_plan_settings", "active_payment_provider", "payment_bank_account_public"]),
        getActiveBankAccounts(supabase),
    ]);
    if (plansError) throw new Error(plansError.message);
    const fallbackBankAccount = settings.get("payment_bank_account_public") ?? null;
    return {
        ok: true,
        plans: plans ?? [],
        onboardingFeeOptions: settings.get("onboarding_fee_options") ?? [],
        ivaRate: asNumber((settings.get("iva_rate") as UnknownRecord | undefined)?.rate, 0.15),
        annualPlanSettings: settings.get("annual_plan_settings") ?? { enabled: false, default_discount_percent: 0 },
        paymentProvider: settings.get("active_payment_provider") ?? { active: "manual_bank", prepared: ["payphone"] },
        bankAccount: bankAccounts[0] ?? fallbackBankAccount,
        bankAccounts,
        terms,
        discount: discountRow
            ? {
                code: cleanText(discountRow.code),
                label: cleanText(discountRow.label),
                discountType: cleanText(discountRow.discount_type),
                value: asNumber(discountRow.value),
                appliesTo: cleanText(discountRow.applies_to) || "initial_total",
                onboardingPriceUsd: discountRow.onboarding_price_usd === null || discountRow.onboarding_price_usd === undefined
                    ? null
                    : asNumber(discountRow.onboarding_price_usd),
                onboardingFeeOptionCode: cleanText(discountRow.onboarding_fee_option_code) || null,
                recurringPlanDiscountPercent: asNumber(discountRow.recurring_plan_discount_percent),
                planLeadsOverrides: (discountRow.plan_leads_overrides ?? null) as Record<string, number> | null,
                onboardingFeeOverrides: (discountRow.onboarding_fee_overrides ?? null) as Record<string, number> | null,
            }
            : null,
    };
};

type CheckoutCreationContext = {
    checkoutKind?: "legacy_prepaid_signup" | "trial_conversion";
    organizationId?: string | null;
    businessName?: string;
    taxId?: string;
    taxIdCountry?: string;
    adminEmail?: string;
};

const createCheckoutIntent = async (
    supabase: SupabaseClient,
    body: UnknownRecord,
    context: CheckoutCreationContext = {},
) => {
    const businessName = cleanText(context.businessName || body.businessName);
    const taxIdCountry = (cleanText(context.taxIdCountry || body.taxIdCountry) || "EC").toUpperCase();
    // Bug fixed here: this used to be `context.ruc ?? body.ruc` — `??` only
    // falls through on undefined/null, so a trial-conversion caller passing
    // `taxId: ""` (empty on purpose, before this field existed on trials)
    // would silently store an empty tax id. `||` falls through on any falsy
    // value, which is what every other field on this line already does.
    const taxId = cleanText(context.taxId || body.taxId).toUpperCase().replace(taxIdCountry === "EC" ? /\D/g : /[^A-Z0-9-]/g, "");
    const razonSocial = cleanText(body.razonSocial) || businessName;
    const direccion = cleanText(body.direccion);
    const telefono = cleanText(body.telefono);
    const adminEmail = lowerText(context.adminEmail || body.adminEmail);
    const billingEmail = lowerText(body.billingEmail) || adminEmail;
    const planCode = cleanText(body.planCode) || "starter";
    const billingCycle = cleanText(body.billingCycle) === "annual" ? "annual" : "monthly";
    const onboardingFeeOptionCode = cleanText(body.onboardingFeeOptionCode);
    let discountCode = cleanText(body.discountCode);
    // Código asignado al negocio (organization_assigned_discounts, 2026-10-26): al
    // convertir una prueba se aplica solo si el negocio no escribió otro código.
    if (!discountCode && context.organizationId) {
        const { data: assigned } = await supabase.from("organization_assigned_discounts")
            .select("billing_discounts(code)").eq("organization_id", context.organizationId).maybeSingle();
        discountCode = cleanText(((assigned as UnknownRecord | null)?.billing_discounts as UnknownRecord | undefined)?.code);
    }

    if (businessName.length < 2) throw new Error("Nombre del negocio obligatorio.");
    if (!adminEmail.includes("@")) throw new Error("Correo administrativo inválido.");

    const { data: taxIdValid, error: taxIdError } = await supabase.rpc("is_valid_tax_id", { p_tax_id: taxId, p_country: taxIdCountry });
    if (taxIdError) throw new Error(taxIdError.message);
    if (!taxIdValid) throw new Error("El número de identificación ingresado no es válido.");

    const { data: plan, error: planError } = await supabase
        .from("subscription_plans")
        .select("*")
        .eq("code", planCode)
        .eq("is_active", true)
        .maybeSingle();
    if (planError) throw new Error(planError.message);
    if (!plan) throw new Error("El plan seleccionado no existe o está inactivo.");

    const settings = await getSettings(supabase, ["onboarding_fee_options", "iva_rate", "annual_plan_settings"]);
    const feeOptions = Array.isArray(settings.get("onboarding_fee_options")) ? settings.get("onboarding_fee_options") as UnknownRecord[] : [];
    const fee = feeOptions.find((option) => cleanText(option.code) === onboardingFeeOptionCode) ?? feeOptions[0];
    if (!fee) throw new Error("No hay opciones de onboarding configuradas.");

    const annualSettings = (settings.get("annual_plan_settings") ?? {}) as UnknownRecord;
    const annualEnabled = Boolean(annualSettings.enabled);
    if (billingCycle === "annual" && !annualEnabled) throw new Error("El plan anual no está habilitado.");

    const ivaRate = asNumber((settings.get("iva_rate") as UnknownRecord | undefined)?.rate, 0.15);
    const monthlyPrice = asNumber((plan as UnknownRecord).monthly_price_usd);
    const planAnnualDiscount = asNumber((plan as UnknownRecord).annual_discount_percent, asNumber(annualSettings.default_discount_percent));
    const annualDiscountPercent = billingCycle === "annual" ? planAnnualDiscount : 0;
    const annualPrice = asNumber((plan as UnknownRecord).annual_price_usd) || money(monthlyPrice * 12 * (1 - annualDiscountPercent / 100));
    const listSubscriptionAmount = billingCycle === "annual" ? annualPrice : monthlyPrice;
    const listOnboardingAmount = asNumber(fee.amount_usd);

    let discount: UnknownRecord | null = null;
    // Mapa {fee_option_code: monto_por_cuota}: cuando está presente y no vacío, SOLO
    // esos códigos son elegibles para este descuento (reemplaza, por código, al viejo
    // onboarding_fee_option_code que sólo podía forzar UNA modalidad). FUNDADOR15 y
    // FUNDADOR100 lo usan para ofrecer single Y two_payments con sus propios montos
    // ($300 / $150 por cuota) en vez de forzar una sola a $300.
    let feeOverrides: Record<string, number> | null = null;
    if (discountCode) {
        discount = await resolveActiveDiscount(supabase, discountCode);
        if (!discount) throw new Error("El descuento no existe, no está activo o agotó sus usos.");
        feeOverrides = discount.onboarding_fee_overrides && typeof discount.onboarding_fee_overrides === "object"
            ? discount.onboarding_fee_overrides as Record<string, number>
            : null;
        if (feeOverrides && Object.keys(feeOverrides).length > 0) {
            if (!Object.prototype.hasOwnProperty.call(feeOverrides, cleanText(fee.code))) {
                throw new Error("Este código promocional solo admite las modalidades de onboarding de la oferta.");
            }
        } else {
            const requiredFeeCode = cleanText(discount.onboarding_fee_option_code);
            if (requiredFeeCode && cleanText(fee.code) !== requiredFeeCode) {
                throw new Error("Este código promocional requiere la modalidad de onboarding indicada en la oferta.");
            }
        }
    }

    const recurringPlanDiscountPercent = Math.min(100, Math.max(0, asNumber(discount?.recurring_plan_discount_percent)));
    const recurringDiscountAmount = money(listSubscriptionAmount * recurringPlanDiscountPercent / 100);
    const subscriptionAmount = money(listSubscriptionAmount - recurringDiscountAmount);
    const feeOverrideForCode = feeOverrides && Object.prototype.hasOwnProperty.call(feeOverrides, cleanText(fee.code))
        ? asNumber(feeOverrides[cleanText(fee.code)])
        : undefined;
    const onboardingPriceOverride = feeOverrideForCode !== undefined ? feeOverrideForCode : discount?.onboarding_price_usd;
    const onboardingAmount = onboardingPriceOverride === null || onboardingPriceOverride === undefined
        ? listOnboardingAmount
        : money(Math.max(0, Math.min(listOnboardingAmount, asNumber(onboardingPriceOverride))));
    const onboardingDiscountAmount = money(listOnboardingAmount - onboardingAmount);
    const onboardingTax = fee.plus_iva === true ? money(onboardingAmount * ivaRate) : 0;

    let legacyDiscountAmount = 0;
    if (discount) {
        const base = cleanText(discount.applies_to) === "onboarding"
            ? onboardingAmount
            : cleanText(discount.applies_to) === "subscription" || cleanText(discount.applies_to) === "annual"
                ? subscriptionAmount
                : subscriptionAmount + onboardingAmount + onboardingTax;
        legacyDiscountAmount = cleanText(discount.discount_type) === "percent"
            ? money(base * asNumber(discount.value) / 100)
            : money(Math.min(base, asNumber(discount.value)));
    }

    if (discount) {
        const { error: redemptionError } = await supabase.rpc("increment_discount_redemption", { p_discount_id: cleanText(discount.id) });
        if (redemptionError) console.error("No se pudo incrementar redeemed_count:", redemptionError.message);
    }

    const total = money(Math.max(0, subscriptionAmount + onboardingAmount + onboardingTax - legacyDiscountAmount));
    const subtotal = money(Math.max(0, subscriptionAmount + onboardingAmount - legacyDiscountAmount));
    const totalDiscountAmount = money(recurringDiscountAmount + onboardingDiscountAmount + legacyDiscountAmount);
    const token = randomToken();
    const tokenHash = await sha256Hex(token);

    const { data: checkout, error: insertError } = await supabase
        .from("checkout_intents")
        .insert({
            public_token_hash: tokenHash,
            checkout_kind: context.checkoutKind ?? "legacy_prepaid_signup",
            organization_id: context.organizationId ?? null,
            plan_id: cleanText((plan as UnknownRecord).id),
            plan_code_snapshot: cleanText((plan as UnknownRecord).code),
            plan_name_snapshot: cleanText((plan as UnknownRecord).name),
            billing_cycle: billingCycle,
            onboarding_fee_option_code: cleanText(fee.code),
            // amount_usd del monto realmente cobrado (puede venir de feeOverrides), no
            // del precio de lista: un admin que lea esta fila cruda debe ver $150/$300,
            // no el $450/$800 de billing_settings, cuando hay un override aplicado.
            onboarding_fee_snapshot: toJson({ ...fee, amount_usd: onboardingAmount }),
            discount_id: discount ? cleanText(discount.id) || null : null,
            discount_snapshot: toJson(discount ? {
                code: discount.code,
                label: discount.label,
                amount_usd: totalDiscountAmount,
                legacy_amount_usd: legacyDiscountAmount,
                type: discount.discount_type,
                value: discount.value,
                applies_to: discount.applies_to,
                onboarding_price_usd: onboardingAmount,
                onboarding_list_price_usd: listOnboardingAmount,
                onboarding_fee_option_code: cleanText(fee.code),
                recurring_plan_discount_percent: recurringPlanDiscountPercent,
                // «total» (plan + extras, SIMPLIA100/PRODESEG4) o «base» (solo el plan, FUNDADOR15),
                // y hasta cuándo: close_due_billing_periods() lo lee de la suscripción.
                recurring_discount_scope: cleanText(discount.recurring_discount_scope) === "total" ? "total" : "base",
                recurring_ends_at: cleanText(discount.recurring_ends_at) || null,
                recurring_duration: recurringPlanDiscountPercent > 0 ? (cleanText(discount.recurring_ends_at) ? "until_date" : "lifetime") : "none",
                initial_subscription_list_price_usd: listSubscriptionAmount,
                initial_subscription_price_usd: subscriptionAmount,
            } : {}),
            annual_discount_percent: annualDiscountPercent,
            business_name: businessName,
            tax_id: taxId,
            tax_id_country: taxIdCountry,
            razon_social: razonSocial,
            direccion: direccion || null,
            telefono: telefono || null,
            admin_email: adminEmail,
            billing_email: billingEmail || null,
            amount_subtotal_usd: subtotal,
            tax_usd: onboardingTax,
            total_amount_usd: total,
            metadata: {
                // Total de lista (sin ningún descuento): la factura inicial lo muestra
                // tachado junto a la línea «Descuento <código>» (2026-10-26).
                list_total_usd: money(listSubscriptionAmount + listOnboardingAmount + (fee.plus_iva === true ? money(listOnboardingAmount * ivaRate) : 0)),
                subscription_amount_usd: subscriptionAmount,
                onboarding_amount_usd: onboardingAmount,
                discount_amount_usd: totalDiscountAmount,
                recurring_discount_amount_usd: recurringDiscountAmount,
                onboarding_discount_amount_usd: onboardingDiscountAmount,
            },
        })
        .select("*")
        .single();
    if (insertError) throw new Error(insertError.message);

    return { ok: true, checkout: await buildCheckoutDto(supabase, checkout as UnknownRecord, token) };
};

const requestCheckoutStatusLink = async (supabase: SupabaseClient, req: Request, body: UnknownRecord) => {
    const adminEmail = lowerText(body.adminEmail);
    // Deliberately the generic shape-only check (not is_valid_tax_id, which
    // would need a DB round trip and — worse — would let an attacker probe
    // which countries/formats are accepted by watching for a different
    // rejection reason). This endpoint stays enumeration-resistant either way.
    const taxId = cleanText(body.taxId).toUpperCase();
    const generic = {
        ok: true,
        message: "Si encontramos una solicitud vigente con esos datos, enviaremos el enlace al correo administrativo.",
    };
    if (!adminEmail.includes("@") || !isValidTaxIdShape(taxId)) return generic;

    const { data: checkout, error } = await supabase
        .from("checkout_intents")
        .select("*")
        .eq("admin_email", adminEmail)
        .eq("tax_id", taxId)
        .gt("expires_at", new Date().toISOString())
        .in("status", ["checkout_created", "terms_accepted", "awaiting_payment", "proof_uploaded", "pending_review", "approved", "rejected", "requires_information", "expired"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (!checkout) return generic;

    await sendCheckoutAccessEmail({
        supabase,
        req,
        checkout: checkout as UnknownRecord,
        purpose: "status",
        subject: "Consulta el estado de tu pago",
        title: "Consulta el estado de tu pago",
        paragraphsHtml: [
            `Encontramos una solicitud de contratación para <strong>${cleanText((checkout as UnknownRecord).business_name)}</strong>.`,
            "Usa el enlace seguro para consultar el estado, reenviar comprobantes si hace falta o crear tu cuenta cuando el pago sea aprobado.",
        ],
        ctaLabel: "Ver estado del pago",
        source: "status_link_request",
        templateId: "PAY-STATUS-LINK",
    });

    return generic;
};

const acceptTerms = async (supabase: SupabaseClient, req: Request, body: UnknownRecord) => {
    const token = cleanText(body.token);
    const termsDocumentId = cleanText(body.termsDocumentId);
    if (!token || !termsDocumentId) throw new Error("token y termsDocumentId son obligatorios.");
    const checkout = await findCheckoutByToken(supabase, token);
    // El mismo código que fijó discount_snapshot al crear el checkout (no la URL
    // actual): así acceptTerms valida siempre contra el documento que el catalog le
    // mostró a ESTE checkout, aunque el cliente haya recargado /checkout sin ?discount.
    const checkoutDiscountCode = cleanText((checkout.discount_snapshot as UnknownRecord | null)?.code);
    const activeTerms = await getActiveTerms(supabase, resolveCheckoutTermsCode(checkoutDiscountCode));
    if (cleanText(activeTerms.id) !== termsDocumentId) {
        throw new Error("La versión legal aceptada ya no está vigente. Recarga el checkout.");
    }
    if (!["checkout_created", "terms_accepted", "awaiting_payment", "proof_uploaded", "rejected", "requires_information"].includes(cleanText(checkout.status))) {
        throw new Error("Este checkout ya no permite aceptar T&C.");
    }

    const { error: upsertError } = await supabase.from("terms_acceptances").upsert({
        checkout_intent_id: checkout.id,
        terms_document_id: termsDocumentId,
        ip_address: resolveClientIp(req),
        user_agent: req.headers.get("user-agent") || null,
        // El registro mínimo de aceptación (SL-LEGAL-001 §49) exige conservar la
        // versión leída y el texto exacto de la casilla, no sólo el id del documento.
        metadata: {
            source: "public_checkout",
            document_code: cleanText(activeTerms.code),
            document_version: cleanText(activeTerms.version),
            acceptance_text: TERMS_ACCEPTANCE_CHECKBOX_TEXT,
        },
    }, { onConflict: "checkout_intent_id,terms_document_id" });
    if (upsertError) throw new Error(upsertError.message);

    const { count: legalCount, error: legalCountError } = await supabase
        .from("legal_acceptances")
        .select("id", { count: "exact", head: true })
        .eq("source", "checkout")
        .eq("source_reference", cleanText(checkout.id))
        .eq("terms_document_id", termsDocumentId);
    if (legalCountError) throw new Error(legalCountError.message);
    if (!legalCount) {
        const { error: legalError } = await supabase.from("legal_acceptances").insert({
            terms_document_id: termsDocumentId,
            organization_id: checkout.organization_id || null,
            source: "checkout",
            source_reference: cleanText(checkout.id),
            purpose: cleanText(checkout.checkout_kind) === "trial_conversion"
                ? "trial_plan_conversion"
                : "prepaid_signup",
            ip_address: resolveClientIp(req),
            user_agent: req.headers.get("user-agent") || null,
            metadata: {
                checkout_kind: cleanText(checkout.checkout_kind) || "legacy_prepaid_signup",
                document_code: cleanText(activeTerms.code),
                document_version: cleanText(activeTerms.version),
                acceptance_text: TERMS_ACCEPTANCE_CHECKBOX_TEXT,
            },
        });
        if (legalError) throw new Error(legalError.message);
    }

    const { data: updated, error: updateError } = await supabase
        .from("checkout_intents")
        .update({ status: "terms_accepted" })
        .eq("id", checkout.id)
        .in("status", ["checkout_created"])
        .select("*")
        .maybeSingle();
    if (updateError) throw new Error(updateError.message);
    return { ok: true, checkout: await buildCheckoutDto(supabase, (updated || checkout) as UnknownRecord, token) };
};

const createManualBankPayment = async (supabase: SupabaseClient, body: UnknownRecord) => {
    const token = cleanText(body.token);
    if (!token) throw new Error("token es obligatorio.");
    const checkout = await findCheckoutByToken(supabase, token);
    const status = cleanText(checkout.status);
    if (status === "checkout_created") throw new Error("Debes aceptar los Términos y Condiciones antes de generar el pago.");
    if (["approved", "converted", "canceled", "expired"].includes(status)) throw new Error("Este checkout ya no permite generar nuevos pagos.");

    const current = await latestPaymentForCheckout(supabase, cleanText(checkout.id));
    if (current && cleanText(current.provider) === "payphone") {
        const currentStatus = cleanText(current.status);
        // C5: una tarjeta en verificación la decide Simplia primero; pagar también por transferencia sería pagar dos veces.
        if ((CARD_START_BLOCKING_STATUSES as readonly string[]).includes(currentStatus)) {
            throw new Error("Tu pago con tarjeta está en verificación. Espera a que lo revisemos antes de pagar por transferencia: te avisamos por correo.");
        }
        // Una ventana de tarjeta que nunca se cobró le cede el lugar a la transferencia. Antes la transferencia la reusaba
        // y el comprobante quedaba colgado de un pago con tarjeta. Si la tarjeta se cobró igual, su retorno la rescata.
        if (["created", "awaiting_payment"].includes(currentStatus)) {
            const { error: cancelError } = await supabase.from("payment_intents")
                .update({ status: "canceled" })
                .eq("id", cleanText(current.id))
                .in("status", ["created", "awaiting_payment"]);
            if (cancelError) throw new Error(cancelError.message);
        }
    } else if (current && !["rejected", "requires_information", "canceled", "expired"].includes(cleanText(current.status))) {
        return { ok: true, checkout: await buildCheckoutDto(supabase, checkout, token) };
    }

    const reference = paymentReference();
    const { error: insertError } = await supabase.from("payment_intents").insert({
        checkout_intent_id: checkout.id,
        provider: "manual_bank",
        status: "awaiting_payment",
        provider_reference: reference,
        currency: checkout.currency,
        amount_subtotal_usd: checkout.amount_subtotal_usd,
        tax_usd: checkout.tax_usd,
        total_amount_usd: checkout.total_amount_usd,
        due_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        metadata: { source: "manual_bank_checkout" },
    });
    if (insertError) throw new Error(insertError.message);

    const { data: updated, error: updateError } = await supabase
        .from("checkout_intents")
        .update({ status: "awaiting_payment" })
        .eq("id", checkout.id)
        .select("*")
        .single();
    if (updateError) throw new Error(updateError.message);
    return { ok: true, checkout: await buildCheckoutDto(supabase, updated as UnknownRecord, token) };
};

const uploadPaymentProof = async (supabase: SupabaseClient, body: UnknownRecord) => {
    const token = cleanText(body.token);
    if (!token) throw new Error("token es obligatorio.");
    const checkout = await findCheckoutByToken(supabase, token);
    if (["approved", "converted", "canceled", "expired"].includes(cleanText(checkout.status))) {
        throw new Error("Este checkout ya no permite subir comprobantes.");
    }
    const payment = await latestPaymentForCheckout(supabase, cleanText(checkout.id));
    // Un comprobante nunca cuelga de un pago con tarjeta: en /admin se vería como una tarjeta (sin «Pedir info»).
    if (!payment || cleanText(payment.status) !== "awaiting_payment" || cleanText(payment.provider) === "payphone") {
        throw new Error("Primero genera o reinicia el pago por transferencia.");
    }

    const { data: existingProofs, error: countError } = await supabase
        .from("payment_proofs")
        .select("id,file_size_bytes")
        .eq("payment_intent_id", payment.id);
    if (countError) throw new Error(countError.message);
    if ((existingProofs?.length ?? 0) >= MAX_PROOFS_PER_PAYMENT) {
        throw new Error(`Solo puedes subir hasta ${MAX_PROOFS_PER_PAYMENT} comprobantes por intento de pago.`);
    }

    const fileName = cleanText(body.fileName) || "comprobante";
    const contentType = cleanText(body.contentType);
    const fileBase64 = cleanText(body.fileBase64);
    if (!ALLOWED_PROOF_TYPES.has(contentType)) throw new Error("Formato no permitido. Usa PNG, JPG/JPEG o PDF.");
    if (!fileBase64) throw new Error("Archivo requerido.");
    const bytes = decodeBase64(fileBase64);
    if (!bytes.byteLength || bytes.byteLength > MAX_PROOF_BYTES) throw new Error("El archivo debe pesar máximo 10 MB.");
    if (!hasValidProofMagic(bytes, contentType)) throw new Error("El contenido real del archivo no coincide con PNG, JPG o PDF.");
    const existingBytes = (existingProofs ?? []).reduce(
        (sum, proof) => sum + asNumber((proof as UnknownRecord).file_size_bytes),
        0,
    );
    if (existingBytes + bytes.byteLength > MAX_PROOF_TOTAL_BYTES) {
        throw new Error("Los comprobantes no pueden superar 20 MB en total.");
    }

    const safeName = fileName.replace(/[^\w.-]+/g, "_").slice(0, 120) || "comprobante";
    const storagePath = `${checkout.id}/${payment.id}/${crypto.randomUUID()}-${safeName}`;
    const { error: storageError } = await supabase.storage.from("payment-proofs").upload(storagePath, bytes, {
        contentType,
        upsert: false,
    });
    if (storageError) throw new Error(storageError.message);

    const { error: proofError } = await supabase.rpc("register_payment_proof", {
        p_payment_intent_id: payment.id,
        p_checkout_intent_id: checkout.id,
        p_organization_id: checkout.organization_id || null,
        p_storage_path: storagePath,
        p_original_file_name: fileName,
        p_content_type: contentType,
        p_file_size_bytes: bytes.byteLength,
        p_amount_declared_usd: body.amountDeclaredUsd === undefined ? null : asNumber(body.amountDeclaredUsd),
        p_transfer_date: cleanText(body.transferDate) || null,
        p_source_bank: cleanText(body.sourceBank) || null,
        p_transfer_reference: cleanText(body.transferReference) || null,
        p_comment: cleanText(body.comment) || null,
        p_status: "uploaded",
        p_metadata: {},
    });
    if (proofError) {
        await supabase.storage.from("payment-proofs").remove([storagePath]);
        throw new Error(proofError.message);
    }

    const [{ error: paymentError }, { data: updated, error: checkoutError }] = await Promise.all([
        supabase.from("payment_intents").update({ status: "proof_uploaded" }).eq("id", payment.id),
        supabase.from("checkout_intents").update({ status: "proof_uploaded" }).eq("id", checkout.id).select("*").single(),
    ]);
    if (paymentError) throw new Error(paymentError.message);
    if (checkoutError) throw new Error(checkoutError.message);
    return { ok: true, checkout: await buildCheckoutDto(supabase, updated as UnknownRecord, token) };
};

const submitPaymentForReview = async (supabase: SupabaseClient, req: Request, body: UnknownRecord) => {
    const token = cleanText(body.token);
    const checkout = await findCheckoutByToken(supabase, token);
    const payment = await latestPaymentForCheckout(supabase, cleanText(checkout.id));
    if (!payment || cleanText(payment.status) !== "proof_uploaded") {
        throw new Error("Sube al menos un comprobante antes de enviar a revisión.");
    }
    let updated: UnknownRecord;
    if (cleanText(checkout.checkout_kind) === "trial_conversion") {
        const { error: submitError } = await supabase.rpc("submit_trial_payment_for_review", {
            p_checkout_id: cleanText(checkout.id),
            p_payment_intent_id: cleanText(payment.id),
        });
        if (submitError) throw new Error(submitError.message);
        const { data, error } = await supabase
            .from("checkout_intents")
            .select("*")
            .eq("id", checkout.id)
            .single();
        if (error) throw new Error(error.message);
        updated = data as UnknownRecord;
    } else {
        const [{ error: proofError }, { error: paymentError }, { data, error: checkoutError }] = await Promise.all([
            supabase.from("payment_proofs").update({ status: "under_review" }).eq("payment_intent_id", payment.id).eq("status", "uploaded"),
            supabase.from("payment_intents").update({ status: "pending_review" }).eq("id", payment.id),
            supabase.from("checkout_intents").update({ status: "pending_review" }).eq("id", checkout.id).select("*").single(),
        ]);
        if (proofError) throw new Error(proofError.message);
        if (paymentError) throw new Error(paymentError.message);
        if (checkoutError) throw new Error(checkoutError.message);
        updated = data as UnknownRecord;
    }

    await sendInternalPaymentAlert({
        supabase,
        req,
        event: "proof_received",
        origin: cleanText(checkout.checkout_kind) === "trial_conversion" ? "trial_conversion" : "initial",
        businessName: cleanText(checkout.business_name),
        amountUsd: payment.total_amount_usd,
        provider: cleanText(payment.provider) || "manual_bank",
        providerReference: cleanText(payment.provider_reference),
        paymentIntentId: cleanText(payment.id),
        checkoutIntentId: cleanText(checkout.id),
        source: "submit_payment_for_review",
    });

    await sendCheckoutAccessEmail({
        supabase,
        req,
        checkout,
        purpose: "status",
        subject: "Recibimos tu comprobante",
        title: "Comprobante recibido",
        paragraphsHtml: [
            `Recibimos el comprobante de <strong>${cleanText(checkout.business_name)}</strong> y quedó pendiente de revisión por el equipo de Simplia.`,
            "Todavía no necesitas usuario ni contraseña. Puedes consultar el estado con el enlace seguro de este correo.",
        ],
        ctaLabel: "Ver estado del pago",
        source: "proof_submitted",
        templateId: "PAY-INITIAL-PROOF-RECEIVED",
    });

    return { ok: true, checkout: await buildCheckoutDto(supabase, updated as UnknownRecord, token) };
};

const getCheckoutStatus = async (supabase: SupabaseClient, body: UnknownRecord) => {
    const token = cleanText(body.token);
    if (!token) throw new Error("token es obligatorio.");
    const checkout = await findCheckoutByToken(supabase, token);
    return { ok: true, checkout: await buildCheckoutDto(supabase, checkout, token) };
};

// Estados que NO son un pago que el admin deba revisar ni una factura real: intent recién creado,
// pago generado pero aún no enviado/pagado, o intento cancelado/reemplazado. Se ocultan por
// defecto (así un cliente que abre el checkout y no paga —o un intento PayPhone abandonado— no
// ensucia la cola de Revisión de pago ni Facturas). Si el admin filtra explícitamente por uno de
// estos estados, se respeta el filtro y sí se muestran.
const NON_ACTIONABLE_PAYMENT_STATUSES = ["created", "awaiting_payment", "canceled"];

// Cancela intents PayPhone vencidos (due_at pasado) que quedaron colgados en
// created/awaiting_payment (pestaña cerrada / prepare abandonado). Espejo del
// public.expire_stale_payphone_intents() que corre por cron; se llama lazy al
// listar para que la cola de Revisión de pago siempre refleje la realidad, sin
// esperar al cron. Cancelar no bloquea una aprobación tardía (reconcilia por ref).
const expireStalePayphoneIntents = async (supabase: SupabaseClient) => {
    await supabase
        .from("payment_intents")
        .update({ status: "canceled" })
        .eq("provider", "payphone")
        .in("status", ["created", "awaiting_payment"])
        .lt("due_at", new Date().toISOString());
};

const listPayments = async (supabase: SupabaseClient, body: UnknownRecord) => {
    await expireStalePayphoneIntents(supabase);
    const statusFilter = Array.isArray(body.statusFilter)
        ? (body.statusFilter as unknown[]).map((value) => cleanText(value)).filter(Boolean)
        : [];
    const origin = cleanText(body.origin);
    const originFilters: Record<string, string> = {
        initial: "checkout_intent_id.not.is.null",
        recurring: "billing_period_id.not.is.null",
        one_time_charge: "one_time_charge_id.not.is.null",
    };
    // `origins` pide varios a la vez (la revisión de pagos muestra el inicial y la segunda cuota juntos).
    const requestedOrigins = (Array.isArray(body.origins) ? body.origins as unknown[] : [origin])
        .map((value) => cleanText(value)).filter((value) => value in originFilters);
    let query = supabase
        .from("payment_intents")
        .select("*, checkout_intents(id, status, business_name, razon_social, tax_id, tax_id_country, admin_email, billing_email, plan_code_snapshot, plan_name_snapshot, billing_cycle, total_amount_usd, created_at), organization_billing_periods(id, organization_id, period_start, period_end, plan_code, total_amount_usd, payment_status)")
        .order("updated_at", { ascending: false });
    if (requestedOrigins.length) query = query.or(requestedOrigins.map((value) => originFilters[value]).join(","));
    if (statusFilter.length) {
        query = query.in("status", statusFilter);
    } else {
        query = query.not("status", "in", `(${NON_ACTIONABLE_PAYMENT_STATUSES.join(",")})`);
    }
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as UnknownRecord[];
    const organizationIds = Array.from(new Set(rows.map((row) => cleanText(row.organization_id)).filter(Boolean)));
    const [{ data: organizations }, { data: billingProfiles }] = organizationIds.length
        ? await Promise.all([
            supabase.from("organizations").select("id,name").in("id", organizationIds),
            supabase.from("organization_billing_profiles").select("organization_id,razon_social,tax_id,tax_id_country,billing_email").in("organization_id", organizationIds),
        ])
        : [{ data: [] as UnknownRecord[] }, { data: [] as UnknownRecord[] }];
    const organizationById = new Map(((organizations ?? []) as UnknownRecord[]).map((row) => [cleanText(row.id), row]));
    const billingProfileById = new Map(((billingProfiles ?? []) as UnknownRecord[]).map((row) => [cleanText(row.organization_id), row]));
    const chargeIds = Array.from(new Set(rows.map((row) => cleanText(row.one_time_charge_id)).filter(Boolean)));
    const { data: chargeRows } = chargeIds.length
        ? await supabase.from(CHARGES_TABLE).select("id,organization_id,installment_number,status,total_usd,due_at,issued_at").in("id", chargeIds)
        : { data: [] as UnknownRecord[] };
    const chargeById = new Map(((chargeRows ?? []) as unknown as UnknownRecord[]).map((row) => [cleanText(row.id), row]));
    return {
        ok: true,
        items: rows.map((row) => {
            const organizationId = cleanText(row.organization_id);
            return {
                ...row,
                origin: cleanText(row.one_time_charge_id) ? "one_time_charge" : cleanText(row.billing_period_id) ? "recurring" : "initial",
                one_time_charge: chargeById.get(cleanText(row.one_time_charge_id)) ?? null,
                organization: organizationById.get(organizationId) ?? null,
                billing_profile: billingProfileById.get(organizationId) ?? null,
            };
        }),
    };
};

const getAdminPaymentDetail = async (supabase: SupabaseClient, body: UnknownRecord) => {
    const paymentIntentId = cleanText(body.paymentIntentId);
    if (!paymentIntentId) throw new Error("paymentIntentId es obligatorio.");
    const { data: payment, error: paymentError } = await supabase
        .from("payment_intents")
        .select("*, checkout_intents(*), organization_billing_periods(*)")
        .eq("id", paymentIntentId)
        .maybeSingle();
    if (paymentError) throw new Error(paymentError.message);
    if (!payment) throw new Error("El pago no existe.");

    const typedPayment = payment as UnknownRecord;
    const recurringPeriod = typedPayment.organization_billing_periods as UnknownRecord | undefined;
    const detailChargeId = cleanText(typedPayment.one_time_charge_id);
    const detailCharge = detailChargeId ? await fetchCharge(supabase, detailChargeId) : null;
    const recurringOrganizationId = cleanText(typedPayment.organization_id) || cleanText(recurringPeriod?.organization_id) || cleanText(detailCharge?.organization_id);
    // Los demás pagos del mismo cobro: si una tarjeta quedó apartada por un comprobante en revisión (o al revés),
    // Simplia tiene que poder abrir los dos desde aquí (Codex, PR #167).
    const detailPeriodId = cleanText(typedPayment.billing_period_id);
    const RELATED_PAYMENT_COLUMNS = "id,status,provider,provider_reference,external_transaction_id,total_amount_usd,created_at";
    const relatedPaymentsQuery = detailPeriodId
        ? supabase.from("payment_intents").select(RELATED_PAYMENT_COLUMNS).eq("billing_period_id", detailPeriodId).neq("id", paymentIntentId).order("created_at", { ascending: false })
        : detailChargeId
            ? supabase.from("payment_intents").select(RELATED_PAYMENT_COLUMNS).eq("one_time_charge_id" as never, detailChargeId).neq("id", paymentIntentId).order("created_at", { ascending: false })
            : Promise.resolve({ data: [] as UnknownRecord[], error: null });
    const [{ data: proofs, error: proofsError }, { data: reviews, error: reviewsError }, { data: terms, error: termsError }, { data: taxDocs, error: taxError }, { data: organization }, { data: billingProfile }, { data: deliveries }, { data: holds }, { data: attempts }, { data: relatedPayments, error: relatedError }] = await Promise.all([
        supabase.from("payment_proofs").select("*").eq("payment_intent_id", paymentIntentId).order("uploaded_at", { ascending: false }),
        supabase.from("payment_reviews").select("*").eq("payment_intent_id", paymentIntentId).order("reviewed_at", { ascending: false }),
        cleanText((payment as UnknownRecord).checkout_intent_id)
            ? supabase.from("terms_acceptances").select("*, terms_documents(code, version, title)").eq("checkout_intent_id", cleanText((payment as UnknownRecord).checkout_intent_id))
            : Promise.resolve({ data: [] as UnknownRecord[], error: null }),
        recurringPeriod
            ? supabase.from("tax_documents").select("*").or(`payment_intent_id.eq.${paymentIntentId},billing_period_id.eq.${cleanText(recurringPeriod.id)}`).order("created_at", { ascending: false })
            : supabase.from("tax_documents").select("*").eq("payment_intent_id", paymentIntentId).order("created_at", { ascending: false }),
        recurringOrganizationId
            ? supabase.from("organizations").select("id,name").eq("id", recurringOrganizationId).maybeSingle()
            : Promise.resolve({ data: null }),
        recurringOrganizationId
            ? supabase.from("organization_billing_profiles").select("*").eq("organization_id", recurringOrganizationId).maybeSingle()
            : Promise.resolve({ data: null }),
        recurringPeriod
            ? supabase.from("billing_notification_deliveries").select("*").eq("billing_period_id", cleanText(recurringPeriod.id)).order("created_at", { ascending: false })
            : detailCharge
                ? supabase.from("billing_notification_deliveries").select("*").eq("one_time_charge_id" as never, detailChargeId).order("created_at", { ascending: false })
                : Promise.resolve({ data: [] as UnknownRecord[] }),
        recurringPeriod
            ? supabase.from("billing_dunning_holds").select("*").eq("billing_period_id", cleanText(recurringPeriod.id)).order("created_at", { ascending: false })
            : Promise.resolve({ data: [] as UnknownRecord[] }),
        recurringPeriod
            ? supabase.from("billing_charge_attempts").select("*").eq("billing_period_id", cleanText(recurringPeriod.id)).order("attempt_number")
            : Promise.resolve({ data: [] as UnknownRecord[] }),
        relatedPaymentsQuery,
    ]);
    if (proofsError) throw new Error(proofsError.message);
    if (relatedError) throw new Error(relatedError.message);
    if (reviewsError) throw new Error(reviewsError.message);
    if (termsError) throw new Error(termsError.message);
    if (taxError) throw new Error(taxError.message);

    const proofsWithUrls = [];
    for (const proof of (proofs ?? []) as UnknownRecord[]) {
        const path = cleanText(proof.storage_path);
        const { data: signed } = await supabase.storage.from(cleanText(proof.storage_bucket) || "payment-proofs").createSignedUrl(path, 60 * 10);
        proofsWithUrls.push({ ...proof, signedUrl: signed?.signedUrl ?? null });
    }

    return {
        ok: true,
        payment,
        proofs: proofsWithUrls,
        reviews: reviews ?? [],
        terms: terms ?? [],
        taxDocuments: taxDocs ?? [],
        relatedPayments: relatedPayments ?? [],
        billingContext: recurringPeriod ? {
            origin: "recurring",
            organization,
            billingProfile,
            period: recurringPeriod,
            deliveries: deliveries ?? [],
            holds: holds ?? [],
            chargeAttempts: attempts ?? [],
        } : detailCharge ? {
            origin: "one_time_charge",
            organization,
            billingProfile,
            charge: chargeWithState(detailCharge),
            deliveries: deliveries ?? [],
        } : { origin: "initial" },
    };
};

// Registro manual de la factura electrónica SRI emitida (MVP de facturación, SL-PMO-002 §16): el
// contador/Simplia emite la factura por su sistema/SRI y aquí se registra su trazabilidad (número,
// clave de acceso, autorización, fecha), marcando el tax_document como `issued`. La emisión
// automática contra el SRI vía Dátil/Contífico es fase posterior.
const markTaxDocumentIssued = async (supabase: SupabaseClient, reviewerUserId: string, body: UnknownRecord) => {
    const taxDocumentId = cleanText(body.taxDocumentId);
    if (!taxDocumentId) throw new Error("taxDocumentId es obligatorio.");
    const documentNumber = cleanText(body.documentNumber);
    const accessKey = cleanText(body.sriAccessKey).replace(/\s+/g, "");
    const authorizationNumber = cleanText(body.sriAuthorizationNumber).replace(/\s+/g, "");
    const issueDate = cleanText(body.issueDate);
    if (!documentNumber) throw new Error("El número de factura es obligatorio.");
    if (accessKey && !/^\d{49}$/.test(accessKey)) throw new Error("La clave de acceso del SRI debe tener 49 dígitos numéricos.");
    if (issueDate && !/^\d{4}-\d{2}-\d{2}$/.test(issueDate)) throw new Error("La fecha de emisión debe tener formato AAAA-MM-DD.");

    const { data: existing, error: fetchError } = await supabase
        .from("tax_documents")
        .select("id, status, metadata, invoice_number")
        .eq("id", taxDocumentId)
        .maybeSingle();
    if (fetchError) throw new Error(fetchError.message);
    if (!existing) throw new Error("El documento tributario no existe.");
    if (cleanText((existing as UnknownRecord).status) === "voided") throw new Error("Un documento anulado no puede marcarse como emitido.");

    const metadata = { ...(((existing as UnknownRecord).metadata as UnknownRecord) ?? {}), issued_by: reviewerUserId, issued_at: new Date().toISOString() };
    const { error } = await supabase
        .from("tax_documents")
        .update({
            status: "issued",
            document_number: documentNumber,
            sri_access_key: accessKey || null,
            sri_authorization_number: authorizationNumber || null,
            issue_date: issueDate || new Date().toISOString().slice(0, 10),
            issued_at: new Date().toISOString(),
            // Clearing the stored PDF forces ensureInvoicePdf to re-render on
            // the next fetch — the title flips "Comprobante de cobro" ->
            // "Factura" (resolveInvoiceStage) now that document_number is
            // set. Deliberately does NOT re-trigger the COB-14 email: the
            // customer already has the comprobante, this only updates it.
            pdf_storage_path: null,
            metadata,
        })
        .eq("id", taxDocumentId);
    if (error) throw new Error(error.message);
    return { ok: true, invoiceNumber: cleanText((existing as UnknownRecord).invoice_number), stage: "invoice" };
};

// Efectos secundarios de un pago APROBADO, compartidos por la revisión manual del admin y la
// confirmación automática de PayPhone. Idempotente en tax_documents: si el intent ya tiene una
// factura registrada (p. ej. el navegador confirmó y luego llegó el webhook), no se duplica.
/**
 * Factura inicial con descuento (2026-10-26): guarda en metadata.discount el total
 * de lista y lo descontado, para que pantalla y PDF muestren el precio real tachado
 * y la línea «Descuento <código>». Best-effort: nunca bloquea la aprobación.
 */
const attachDiscountToInitialInvoice = async (supabase: SupabaseClient, paymentIntentId: string, checkout: UnknownRecord) => {
    try {
        const snapshot = (checkout.discount_snapshot ?? {}) as UnknownRecord;
        const meta = (checkout.metadata ?? {}) as UnknownRecord;
        const code = cleanText(snapshot.code);
        const listTotal = asNumber(meta.list_total_usd);
        const total = asNumber(checkout.total_amount_usd);
        if (!code || listTotal <= total) return;
        const { data: doc } = await supabase.from("tax_documents").select("id, metadata")
            .eq("payment_intent_id", paymentIntentId).maybeSingle();
        if (!doc) return;
        const typed = doc as UnknownRecord;
        await supabase.from("tax_documents").update({
            metadata: toJson({
                ...((typed.metadata ?? {}) as UnknownRecord),
                discount: { code, list_total_usd: listTotal, discount_amount_usd: money(listTotal - total) },
            }),
        }).eq("id", cleanText(typed.id));
    } catch (error) {
        console.error(`No se pudo marcar el descuento en la factura de ${paymentIntentId}:`, errorMessage(error));
    }
};

const approveCheckoutPayment = async (
    supabase: SupabaseClient,
    req: Request,
    typedPayment: UnknownRecord,
    checkout: UnknownRecord,
    opts: {
        source: string;
        reviewerUserId?: string | null;
        visibleComment?: string;
        internalComment?: string;
        providerPatch?: UnknownRecord;
    },
) => {
    const paymentIntentId = cleanText(typedPayment.id);
    if (cleanText(checkout.checkout_kind) === "trial_conversion") {
        const { data: conversion, error: conversionError } = await supabase.rpc(
            "approve_trial_conversion_payment",
            {
                p_payment_intent_id: paymentIntentId,
                p_source: opts.source,
                p_reviewer_user_id: opts.reviewerUserId ?? undefined,
                p_visible_comment: opts.visibleComment || undefined,
                p_internal_comment: opts.internalComment || undefined,
                p_provider_patch: toJson(opts.providerPatch ?? {}),
            },
        );
        if (conversionError) throw new Error(conversionError.message);
        // Otro retorno de la misma tarjeta (o Simplia) ya convirtió la prueba con este pago: no se repiten los correos.
        if ((conversion as UnknownRecord | null)?.idempotent === true) {
            return { token: "", url: "", conversion, alreadyApproved: true };
        }
        const appBaseUrl = publicOrigin(req);
        const url = appBaseUrl ? `${appBaseUrl}/` : "";
        await sendBestEffortEmail({
            templateId: "PAY-TRIAL-CONVERSION-ACTIVE",
            to: checkoutEmailRecipients(checkout),
            subject: "Tu plan está activo",
            title: "Pago aprobado y plan activado",
            paragraphsHtml: [
                `Aprobamos el primer pago de <strong>${cleanText(checkout.business_name)}</strong>.`,
                "Tu prueba terminó y el período pagado comenzó desde la fecha de aprobación. Ya puedes continuar usando el dashboard.",
            ],
            ...(url ? { cta: { label: "Ir al dashboard", url } } : {}),
        });

        // Mismo comprobante separado que el pago inicial (ver más abajo): aquí la organización
        // SÍ existe ya (viene de un trial en curso), pero se mantiene el mismo envío best-effort
        // sin outbox por consistencia con el correo anterior de esta misma rama.
        try {
            const { data: taxDoc } = await supabase
                .from("tax_documents")
                .select("id, invoice_number, total_usd")
                .eq("payment_intent_id", paymentIntentId)
                .maybeSingle();
            if (taxDoc) {
                const typedTaxDoc = taxDoc as UnknownRecord;
                const pdfUrl = await ensureInvoicePdf(supabase, typedTaxDoc, 60 * 60 * 48);
                const rendered = renderInitialPaymentReceiptEmail({
                    organizationName: cleanText(checkout.business_name),
                    invoiceNumber: cleanText(typedTaxDoc.invoice_number),
                    totalUsd: asNumber(typedTaxDoc.total_usd),
                    pdfUrl,
                });
                await sendBestEffortRenderedEmail({
                    to: checkoutEmailRecipients(checkout),
                    subject: rendered.subject,
                    html: rendered.html,
                    templateId: "PAY-INITIAL-RECEIPT",
                });
            }
        } catch (error) {
            console.error(`No se pudo enviar el comprobante por correo para payment_intent ${paymentIntentId}:`, errorMessage(error));
        }

        await sendInternalPaymentAlert({
            supabase,
            req,
            event: "payment_confirmed",
            origin: "trial_conversion",
            businessName: cleanText(checkout.business_name),
            amountUsd: typedPayment.total_amount_usd,
            provider: cleanText(typedPayment.provider),
            providerReference: cleanText(typedPayment.provider_reference),
            externalTransactionId: cleanText(opts.providerPatch?.external_transaction_id) || cleanText(typedPayment.external_transaction_id),
            paymentIntentId,
            checkoutIntentId: cleanText(typedPayment.checkout_intent_id),
            source: opts.source,
        });

        await attachDiscountToInitialInvoice(supabase, paymentIntentId, checkout);
        return { token: "", url, conversion };
    }

    const paymentPatch: Database["public"]["Tables"]["payment_intents"]["Update"] = {
        status: "approved",
        approved_at: new Date().toISOString(),
        ...(opts.providerPatch ?? {}),
    };

    const [{ error: paymentUpdateError }, { error: checkoutUpdateError }, { error: reviewError }] = await Promise.all([
        supabase.from("payment_intents").update(paymentPatch).eq("id", paymentIntentId),
        supabase.from("checkout_intents").update({ status: "approved" }).eq("id", cleanText(typedPayment.checkout_intent_id)),
        supabase.from("payment_reviews").insert({
            payment_intent_id: paymentIntentId,
            checkout_intent_id: cleanText(typedPayment.checkout_intent_id),
            reviewed_by: opts.reviewerUserId ?? null,
            review_status: "approved",
            internal_comment: opts.internalComment || null,
            visible_comment: opts.visibleComment || null,
        }),
    ]);
    if (paymentUpdateError) throw new Error(paymentUpdateError.message);
    if (checkoutUpdateError) throw new Error(checkoutUpdateError.message);
    if (reviewError && reviewError.code !== "23505") throw new Error(reviewError.message);

    await supabase.from("payment_proofs").update({ status: "approved" }).eq("payment_intent_id", paymentIntentId);

    const { count: taxCount } = await supabase
        .from("tax_documents")
        .select("id", { count: "exact", head: true })
        .eq("payment_intent_id", paymentIntentId);
    if (!taxCount) {
        // No-bloqueante a propósito (igual que redemptionError arriba): un fallo aquí NO debe
        // impedir que el pago quede aprobado. Pero antes este error se ignoraba en silencio —
        // un descuento cuyo "clamp" deja subtotal=0 y total>0 (ver la asimetría documentada en
        // src/domain/billing/checkoutPricing.ts) viola tax_documents_total_identity_check
        // (total = subtotal + tax) y el insert fallaba sin dejar rastro: el pago quedaba
        // aprobado pero SIN factura, y nadie se enteraba. Ahora queda logueado para poder
        // detectarlo y generar la factura manualmente si hace falta.
        const { error: taxDocumentError } = await supabase.from("tax_documents").insert({
            checkout_intent_id: cleanText(typedPayment.checkout_intent_id) || null,
            payment_intent_id: paymentIntentId,
            organization_id: cleanText(checkout.organization_id) || null,
            status: "pending_issue",
            customer_tax_id: cleanText(checkout.tax_id) || null,
            customer_tax_id_country: cleanText(checkout.tax_id_country) || "EC",
            customer_name: cleanText(checkout.razon_social),
            customer_email: cleanText(checkout.billing_email || checkout.admin_email) || null,
            customer_address: cleanText(checkout.direccion) || null,
            concept: `Pago inicial SimpliaLeads - Plan ${cleanText(checkout.plan_name_snapshot)}`,
            subtotal_usd: asNumber(typedPayment.amount_subtotal_usd),
            tax_usd: asNumber(typedPayment.tax_usd),
            total_usd: asNumber(typedPayment.total_amount_usd),
            seller_snapshot: await invoiceSellerSnapshot(supabase),
            due_date: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
            metadata: { source: opts.source },
        });
        if (taxDocumentError) {
            console.error(`No se pudo crear tax_document para payment_intent ${paymentIntentId}:`, taxDocumentError.message);
        }
    }

    await attachDiscountToInitialInvoice(supabase, paymentIntentId, checkout);

    const link = await sendCheckoutAccessEmail({
        supabase,
        req,
        checkout,
        purpose: "registration",
        subject: "Tu pago fue aprobado",
        title: "Pago aprobado",
        paragraphsHtml: [
            `Validamos el pago inicial de <strong>${cleanText(checkout.business_name)}</strong>.`,
            "Ya puedes crear tu cuenta administrativa y continuar con el onboarding.",
        ],
        ctaLabel: "Crear cuenta",
        source: opts.source,
        templateId: "PAY-INITIAL-APPROVED",
    });

    // Correo SEPARADO del anterior (decisión de producto explícita, 2026-08-19: "Dos correos
    // separados") con el comprobante de cobro. No usa sendAuditedBillingEmail/el outbox de
    // cobranza porque, en este punto del flujo, la organización normalmente NO existe todavía
    // (checkout.organization_id suele venir vacío — el cliente recién va a crear su cuenta) y
    // billing_notification_deliveries.organization_id es NOT NULL. Mismo best-effort sin
    // auditoría que el correo de "crea tu cuenta" de arriba.
    try {
        const { data: taxDoc } = await supabase
            .from("tax_documents")
            .select("id, invoice_number, total_usd")
            .eq("payment_intent_id", paymentIntentId)
            .maybeSingle();
        if (taxDoc) {
            const typedTaxDoc = taxDoc as UnknownRecord;
            const pdfUrl = await ensureInvoicePdf(supabase, typedTaxDoc, 60 * 60 * 48);
            const rendered = renderInitialPaymentReceiptEmail({
                organizationName: cleanText(checkout.business_name),
                invoiceNumber: cleanText(typedTaxDoc.invoice_number),
                totalUsd: asNumber(typedTaxDoc.total_usd),
                pdfUrl,
            });
            await sendBestEffortRenderedEmail({
                to: checkoutEmailRecipients(checkout),
                subject: rendered.subject,
                html: rendered.html,
                templateId: "PAY-INITIAL-RECEIPT",
            });
        }
    } catch (error) {
        console.error(`No se pudo enviar el comprobante por correo para payment_intent ${paymentIntentId}:`, errorMessage(error));
    }

    await sendInternalPaymentAlert({
        supabase,
        req,
        event: "payment_confirmed",
        origin: "initial",
        businessName: cleanText(checkout.business_name),
        amountUsd: typedPayment.total_amount_usd,
        provider: cleanText(typedPayment.provider),
        providerReference: cleanText(typedPayment.provider_reference),
        externalTransactionId: cleanText(opts.providerPatch?.external_transaction_id) || cleanText(typedPayment.external_transaction_id),
        paymentIntentId,
        checkoutIntentId: cleanText(typedPayment.checkout_intent_id),
        source: opts.source,
    });

    return link;
};

const reviewPayment = async (
    supabase: SupabaseClient,
    reviewerUserId: string,
    req: Request,
    body: UnknownRecord,
    status: "approved" | "rejected" | "requires_information",
) => {
    const paymentIntentId = cleanText(body.paymentIntentId);
    const visibleComment = cleanText(body.visibleComment);
    const internalComment = cleanText(body.internalComment);
    if (!paymentIntentId) throw new Error("paymentIntentId es obligatorio.");
    if (status !== "approved" && !visibleComment) throw new Error("El comentario visible es obligatorio al rechazar o solicitar información.");

    const { data: payment, error: paymentError } = await supabase
        .from("payment_intents")
        .select("*, checkout_intents(*), organization_billing_periods(*)")
        .eq("id", paymentIntentId)
        .maybeSingle();
    if (paymentError) throw new Error(paymentError.message);
    if (!payment) throw new Error("El pago no existe.");
    const typedPayment = payment as UnknownRecord;
    const currentPaymentStatus = cleanText(typedPayment.status);
    if (currentPaymentStatus === "approved") {
        throw new Error("Este pago ya fue aprobado y no se puede volver a revisar.");
    }
    if (currentPaymentStatus !== "pending_review") {
        throw new Error("El pago no está pendiente de revisión. El cliente debe enviar un comprobante vigente.");
    }
    // Una tarjeta se decide en el panel de PayPhone: el negocio no tendría cómo responder (Codex, PR #169).
    if (status === "requires_information" && isCardPaymentIntent(typedPayment)) throw new Error("Un pago con tarjeta no admite «Pedir info»: míralo en el panel de PayPhone y apruébalo si se cobró, o recházalo si no.");

    // Origen cobro único (segunda cuota del onboarding): ruta paralela, igual que la recurrente.
    if (cleanText(typedPayment.one_time_charge_id)) {
        const charge = await fetchCharge(supabase, cleanText(typedPayment.one_time_charge_id));
        if (!charge) throw new Error("El cobro de este pago no existe.");
        if (status === "approved") {
            return requireApprovedHere(await approveOneTimeChargePayment(supabase, typedPayment, charge, { reviewerUserId, internalComment, req }));
        }
        return await rejectOneTimeChargePayment(supabase, reviewerUserId, typedPayment, charge, status, { visibleComment, internalComment });
    }

    // Origen recurrente (período): ruta paralela que NO toca el flujo del checkout inicial.
    const recurringPeriod = typedPayment.organization_billing_periods as UnknownRecord | undefined;
    if (cleanText(typedPayment.billing_period_id) && recurringPeriod) {
        if (status === "approved") {
            return requireApprovedHere(await approveRecurringPayment(supabase, typedPayment, recurringPeriod, { reviewerUserId, internalComment, req }));
        }
        await Promise.all([
            supabase.from("payment_intents").update({ status, rejected_at: new Date().toISOString() }).eq("id", paymentIntentId),
            supabase.from("payment_reviews").insert({
                payment_intent_id: paymentIntentId,
                checkout_intent_id: null,
                reviewed_by: reviewerUserId,
                review_status: status,
                internal_comment: internalComment || null,
                visible_comment: visibleComment || null,
            }),
        ]);
        await supabase.from("payment_proofs").update({ status: "rejected" }).eq("payment_intent_id", paymentIntentId);

        const periodId = cleanText(typedPayment.billing_period_id);
        const organizationId = cleanText(typedPayment.organization_id) || cleanText(recurringPeriod.organization_id);
        await supabase
            .from("billing_dunning_holds")
            .update({
                status: "released",
                released_at: new Date().toISOString(),
                released_by: reviewerUserId,
                release_reason: status === "requires_information"
                    ? "Se solicitó información adicional."
                    : "El comprobante fue rechazado.",
            })
            .eq("billing_period_id", periodId)
            .eq("status", "active");

        const graceHours = status === "requires_information" ? 48 : 24;
        await supabase.from("billing_dunning_holds").insert({
            organization_id: organizationId,
            billing_period_id: periodId,
            hold_type: status === "requires_information" ? "requires_information" : "rejected_correction",
            reason: status === "requires_information"
                ? "Información adicional solicitada al cliente."
                : "Ventana de corrección posterior al rechazo.",
            starts_at: new Date().toISOString(),
            expires_at: new Date(Date.now() + graceHours * 60 * 60 * 1000).toISOString(),
            created_by: reviewerUserId,
            // Facturación dice «vuelve a pagar» si era una tarjeta, no «corrige el comprobante» (memberHoldView).
            metadata: { payment_intent_id: paymentIntentId, visible_comment: visibleComment, card_payment: isCardPaymentIntent(typedPayment) },
        });

        const billingContact = await resolveBillingContact(supabase, organizationId);
        await sendBillingBestEffort({
            supabase,
            organizationId,
            billingPeriodId: periodId,
            cycleDueAt: cleanText(recurringPeriod.period_end),
            to: billingContact.email,
            fallbackEmail: billingContact.ownerEmail,
            templateCode: status === "requires_information" ? "COB-10" : "COB-11",
            eventCode: status === "requires_information" ? "proof_requires_information" : "proof_rejected",
            organizationName: billingContact.organizationName,
            amountUsd: recurringPeriod.total_amount_usd,
            visibleComment,
            cardPayment: isCardPaymentIntent(typedPayment),
            idempotencyKey: `billing/payment/${paymentIntentId}/${status}`,
        });
        return { ok: true, registrationUrl: "", statusUrl: "", paymentIntentId, status };
    }

    const checkout = typedPayment.checkout_intents as UnknownRecord | undefined;
    if (!checkout) throw new Error("El pago no tiene checkout asociado.");
    if (status === "approved") {
        // C5: un checkout se paga una sola vez. Si ya tiene otro pago aprobado (una tarjeta y una transferencia, o dos
        // tarjetas), este no se aprueba: se devuelve. Antes se aprobaba y llegaban dos correos «Crear cuenta».
        const { data: approvedOthers, error: othersError } = await supabase.from("payment_intents").select("id")
            .eq("checkout_intent_id", cleanText(typedPayment.checkout_intent_id))
            .eq("status", "approved")
            .neq("id", paymentIntentId)
            .limit(1);
        if (othersError) throw new Error(othersError.message);
        if ((approvedOthers ?? []).length) {
            throw Object.assign(
                new Error("Este checkout ya tiene otro pago aprobado. Este pago no se aprobó: si se cobró, devuélvelo y recházalo."),
                { status: 409 },
            );
        }
        const link = await approveCheckoutPayment(supabase, req, typedPayment, checkout, {
            source: "admin_approved",
            reviewerUserId,
            internalComment,
        });
        return { ok: true, registrationUrl: link.url, statusUrl: "", paymentIntentId, status };
    }

    const [{ error: paymentUpdateError }, { error: checkoutUpdateError }, { error: reviewError }] = await Promise.all([
        supabase.from("payment_intents").update({ status, rejected_at: new Date().toISOString() }).eq("id", paymentIntentId),
        supabase.from("checkout_intents").update({ status }).eq("id", cleanText(typedPayment.checkout_intent_id)),
        supabase.from("payment_reviews").insert({
            payment_intent_id: paymentIntentId,
            checkout_intent_id: cleanText(typedPayment.checkout_intent_id),
            reviewed_by: reviewerUserId,
            review_status: status,
            internal_comment: internalComment || null,
            visible_comment: visibleComment || null,
        }),
    ]);
    if (paymentUpdateError) throw new Error(paymentUpdateError.message);
    if (checkoutUpdateError) throw new Error(checkoutUpdateError.message);
    if (reviewError) throw new Error(reviewError.message);

    await supabase.from("payment_proofs").update({ status: "rejected" }).eq("payment_intent_id", paymentIntentId);

    if (
        cleanText(checkout.checkout_kind) === "trial_conversion" &&
        cleanText(checkout.organization_id)
    ) {
        const { error: graceError } = await supabase.rpc("extend_trial_payment_grace", {
            p_organization_id: cleanText(checkout.organization_id),
            p_reason: status,
        });
        if (graceError) throw new Error(graceError.message);
    }

    // Una tarjeta rechazada no tiene comprobante que corregir: se vuelve a pagar, con tarjeta o por transferencia.
    const cardPayment = isCardPaymentIntent(typedPayment);
    const rejectedTitle = cardPayment ? "No pudimos aprobar tu pago con tarjeta" : "No pudimos validar tu comprobante";
    const link = await sendCheckoutAccessEmail({
        supabase,
        req,
        checkout,
        purpose: "status",
        subject: status === "rejected" ? rejectedTitle : "Necesitamos información para validar tu pago",
        title: status === "rejected" ? rejectedTitle : "Necesitamos información adicional",
        paragraphsHtml: cardPayment
            ? [
                `Revisamos el pago con tarjeta de <strong>${cleanText(checkout.business_name)}</strong> y no pudimos aprobarlo.`,
                visibleComment || "PayPhone no confirmó el cobro de tu tarjeta.",
                "Puedes volver a pagar con tarjeta o por transferencia desde el enlace de este correo.",
            ]
            : [
                `Revisamos el comprobante de <strong>${cleanText(checkout.business_name)}</strong>.`,
                visibleComment || "Por favor revisa la observación y vuelve a subir la información solicitada.",
            ],
        ctaLabel: "Ver estado del pago",
        source: `admin_${status}`,
        templateId: status === "rejected" ? "PAY-INITIAL-REJECTED" : "PAY-INITIAL-INFORMATION",
    });

    return { ok: true, registrationUrl: "", statusUrl: link.url, paymentIntentId, status };
};

// Revierte una solicitud de información/rechazo cuando el administrador
// comprueba que el comprobante existente sí puede revisarse. No aprueba dinero:
// vuelve a pending_review, restaura el comprobante como under_review y retira
// únicamente la pausa correctiva. La aprobación conserva su maker/checker.
const reopenPaymentReview = async (
    supabase: SupabaseClient,
    reviewerUserId: string,
    req: Request,
    body: UnknownRecord,
) => {
    const paymentIntentId = cleanText(body.paymentIntentId);
    const reason = cleanText(body.reason);
    if (!paymentIntentId) throw new Error("paymentIntentId es obligatorio.");
    if (reason.length < 4) throw new Error("Indica por qué reabres la revisión (mínimo 4 caracteres).");

    const { data: reopened, error: reopenError } = await supabase.rpc(
        "admin_reopen_payment_review_state" as never,
        {
            p_payment_intent_id: paymentIntentId,
            p_reviewer_user_id: reviewerUserId,
            p_reason: reason,
        } as never,
    );
    if (reopenError) throw new Error(reopenError.message);
    const result = (reopened ?? {}) as UnknownRecord;
    const previousStatus = cleanText(result.previousStatus);
    const organizationId = cleanText(result.organizationId);

    await logAuditEvent(supabase, {
        actorUserId: reviewerUserId,
        action: "payment.review_reopened",
        resourceType: "payment_intent",
        resourceId: paymentIntentId,
        organizationId: organizationId || null,
        previousValue: { status: previousStatus },
        newValue: { status: "pending_review" },
        reason,
        riskLevel: "N1",
        ip: resolveClientIp(req),
    });
    return { ok: true, paymentIntentId, status: "pending_review" };
};

// Reintenta el correo transaccional correspondiente al estado actual. Sirve
// especialmente para filas legacy suprimidas mientras toda la cobranza estaba
// en dry-run; la idempotencia impide duplicar un correo ya enviado/entregado.
const resendPaymentNotification = async (
    supabase: SupabaseClient,
    reviewerUserId: string,
    req: Request,
    body: UnknownRecord,
) => {
    const paymentIntentId = cleanText(body.paymentIntentId);
    if (!paymentIntentId) throw new Error("paymentIntentId es obligatorio.");
    const { data: payment, error: paymentError } = await supabase
        .from("payment_intents")
        .select("*, organization_billing_periods(*)")
        .eq("id", paymentIntentId).maybeSingle();
    if (paymentError) throw new Error(paymentError.message);
    if (!payment) throw new Error("El pago no existe.");
    const typed = payment as UnknownRecord;
    const status = cleanText(typed.status);
    if (!["requires_information", "rejected"].includes(status)) {
        throw new Error("Este estado no tiene una notificación de corrección para reenviar.");
    }
    const period = typed.organization_billing_periods as UnknownRecord | undefined;
    const periodId = cleanText(typed.billing_period_id);
    const resendCharge = cleanText(typed.one_time_charge_id) ? await fetchCharge(supabase, cleanText(typed.one_time_charge_id)) : null;
    const organizationId = cleanText(typed.organization_id) || cleanText(period?.organization_id) || cleanText(resendCharge?.organization_id);
    if (!organizationId || (!(periodId && period) && !resendCharge)) {
        throw new Error("El reenvío auditable está disponible para mensualidades y cobros únicos.");
    }
    const { data: review, error: reviewError } = await supabase.from("payment_reviews")
        .select("visible_comment").eq("payment_intent_id", paymentIntentId)
        .eq("review_status", status).order("reviewed_at", { ascending: false }).limit(1).maybeSingle();
    if (reviewError) throw new Error(reviewError.message);
    const billingContact = await resolveBillingContact(supabase, organizationId);
    if (!billingContact.email) throw new Error("El negocio no tiene correo de facturación.");
    const templateCode = status === "requires_information" ? "COB-10" : "COB-11";
    const eventCode = status === "requires_information" ? "proof_requires_information" : "proof_rejected";
    const delivery = await sendBillingBestEffort({
        supabase,
        organizationId,
        ...(resendCharge ? { oneTimeChargeId: cleanText(resendCharge.id) } : { billingPeriodId: periodId }),
        cycleDueAt: cleanText(resendCharge ? resendCharge.due_at : period?.period_end),
        to: billingContact.email,
        fallbackEmail: billingContact.ownerEmail,
        templateCode,
        eventCode,
        organizationName: billingContact.organizationName,
        amountUsd: resendCharge ? resendCharge.total_usd : period?.total_amount_usd,
        visibleComment: cleanText((review as UnknownRecord | null)?.visible_comment),
        cardPayment: isCardPaymentIntent(typed),
        idempotencyKey: `billing/payment/${paymentIntentId}/${status}`,
    });
    if (!delivery) throw new Error("No se pudo procesar el correo de cobranza.");
    const deliveryStatus = cleanText((delivery as UnknownRecord).status);
    await logAuditEvent(supabase, {
        actorUserId: reviewerUserId,
        action: "payment.notification_resent",
        resourceType: "payment_intent",
        resourceId: paymentIntentId,
        organizationId,
        newValue: { templateCode, deliveryStatus },
        riskLevel: "N1",
        ip: resolveClientIp(req),
    });
    return { ok: true, paymentIntentId, deliveryStatus };
};

// Ejecutores del motor de aprobaciones maker/checker (_shared/approvals.ts,
// Fase C) — extensión de Fase D (docs/admin/RBAC_INTERNO_SIMPLIALEADS.md
// §14): aprobar/rechazar un pago inicial ya NO ejecuta al llamarlo, crea una
// `approval_requests` congelada (ver admin_approve_payment/admin_reject_payment
// más abajo). `ctx.req` viaja desde admin_decide_approval_request porque
// reviewPayment arma URLs con publicOrigin(req) — ver ApprovalExecutorContext.
registerApprovalExecutor("approve_payment", async (supabase, { resourceId, payload, requestedBy, req }) => {
    if (!resourceId) throw new Error("Solicitud de pago inválida.");
    return await reviewPayment(supabase, requestedBy, req as Request, { paymentIntentId: resourceId, ...payload }, "approved");
});

registerApprovalExecutor("reject_payment", async (supabase, { resourceId, payload, requestedBy, req }) => {
    if (!resourceId) throw new Error("Solicitud de pago inválida.");
    return await reviewPayment(supabase, requestedBy, req as Request, { paymentIntentId: resourceId, ...payload }, "rejected");
});

// Reconciliación PayPhone (aviso automático y /admin): nunca confía en el payload recibido; SIEMPRE Confirma contra
// PayPhone y decide con la misma regla que el retorno de la Cajita (settleCheckoutCardPayment). Idempotente: un intent
// ya aprobado no se reprocesa (evita doble factura/correo).
const reconcilePayphoneTransaction = async (
    supabase: SupabaseClient,
    req: Request,
    params: {
        transactionId: string;
        clientTxId: string;
        source: string;
        /** Lo que dice el aviso automático de PayPhone. No se confía en él: solo sirve para avisar un «no aprobado» tardío. */
        reported?: { statusCode?: unknown; transactionStatus?: unknown };
    },
) => {
    const { data: payment, error } = await supabase
        .from("payment_intents")
        .select("*, checkout_intents(*)")
        .eq("provider_reference", params.clientTxId)
        .eq("provider", "payphone")
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (!payment) throw new Error("No existe un pago PayPhone con esa referencia.");
    const typed = payment as UnknownRecord;
    const checkout = typed.checkout_intents as UnknownRecord | undefined;
    if (!checkout) {
        // Pago de un miembro (mensualidad o segunda cuota): lo confirma el retorno con sesión, no el webhook.
        throw Object.assign(
            new Error("El pago PayPhone es de un miembro del negocio; se confirma al volver a Facturación."),
            { unverifiable: true },
        );
    }
    const paymentIntentId = cleanText(typed.id);
    if (cleanText(typed.status) === "approved") {
        // C5 (§3.11): un «no aprobado» tardío no toca una aprobación que nuestro servidor confirmó con PayPhone. Se avisa a
        // Simplia una sola vez para que lo mire en su panel.
        const metadata = (typed.metadata as UnknownRecord | undefined) ?? {};
        if (shouldReportLateDecline({ intentStatus: "approved", reported: params.reported, alreadyReported: metadata.late_decline_reported === true })) {
            const { error: flagError } = await supabase.from("payment_intents")
                .update({ metadata: toJson({ ...metadata, late_decline_reported: true, late_decline_report: params.reported ?? {} }) } as never)
                .eq("id", paymentIntentId)
                .eq("status", "approved");
            if (flagError) throw new Error(flagError.message);
            await cardAlert({
                supabase,
                origin: "checkout",
                kind: "late_decline",
                businessName: cleanText(checkout.business_name),
                label: checkoutCardLabel(checkout),
                amountUsd: typed.total_amount_usd,
                paymentIntentId,
                providerReference: cleanText(typed.provider_reference),
                transactionId: cleanText(typed.external_transaction_id) || params.transactionId,
                expectedUsd: typed.total_amount_usd,
            });
        }
        return { status: "approved", alreadyProcessed: true, paymentIntentId };
    }

    // SIEMPRE re-Confirma contra PayPhone antes de aprobar; nunca confía en el payload del webhook.
    // MOTIVO (evidencia): PayPhone envía la NotificacionPago con StatusCode=3/"Approved" al AUTORIZAR,
    // incluso cuando la transacción se REVERSA luego por falta de captura (Confirm) — p. ej. la tx
    // 89253927 llegó "Approved" por webhook pero se reversó por no confirmarse a tiempo. Aprobar en
    // base al payload crearía cuentas de pagos reversados. Si el Confirm del servidor no responde, el aviso
    // queda como señal de auditoría no verificable. Falla seguro: sin Confirm, PayPhone reversa a los ~5 min y
    // el intent expira (expire_stale_payphone_intents).
    let confirm: UnknownRecord;
    try {
        confirm = await payphoneConfirm(params.transactionId, params.clientTxId);
    } catch (confirmError) {
        throw Object.assign(
            new Error(`Pago PayPhone no verificable desde la nube (geo-bloqueo del Confirm): ${errorMessage(confirmError)}`),
            { unverifiable: true },
        );
    }
    // Misma regla que el retorno de la Cajita: compara el monto, no aprueba dos veces y escribe solo si el pago sigue como
    // se leyó. Antes aprobaba sin mirar el monto y cancelaba aunque otro retorno acabara de aprobarlo (C4, C5).
    const status = await settleCheckoutCardPayment(supabase, req, {
        payment: typed,
        checkout,
        transactionId: cleanText(confirm.transactionId) || params.transactionId,
        server: serverCardCheckFrom(confirm, params.clientTxId),
        client: "unknown",
        evidence: { payphone_confirm: confirm },
        source: `payphone_${params.source}`,
    });
    return { status, paymentIntentId };
};

/**
 * C5: con un comprobante de transferencia o una tarjeta en revisión, no se abre otro pago con tarjeta: lo decide Simplia
 * primero. Antes se podía pagar dos veces el mismo checkout (el fin de una prueba retoma el mismo checkout en revisión).
 */
const assertNoCheckoutPaymentInReview = async (supabase: SupabaseClient, checkoutId: string) => {
    const { data, error } = await supabase.from("payment_intents").select("id")
        .eq("checkout_intent_id", checkoutId)
        .in("status", [...CARD_START_BLOCKING_STATUSES])
        .limit(1);
    if (error) throw new Error(error.message);
    if ((data ?? []).length) throw new Error("Ya hay un pago en revisión para este checkout. Espera a que lo revisemos: te avisamos por correo.");
};

// Público: crea/reutiliza el payment_intent PayPhone del checkout y pide a PayPhone la URL de pago
// hospedada (Prepare). El frontend redirige el navegador a esa URL. El Token vive solo aquí.
const preparePayphonePayment = async (supabase: SupabaseClient, req: Request, body: UnknownRecord) => {
    const token = cleanText(body.token);
    if (!token) throw new Error("token es obligatorio.");
    const { storeId } = payphoneEnv();
    const checkout = await findCheckoutByToken(supabase, token);
    const status = cleanText(checkout.status);
    if (status === "checkout_created") throw new Error("Debes aceptar los Términos y Condiciones antes de pagar.");
    if (["approved", "converted", "canceled", "expired"].includes(status)) throw new Error("Este checkout ya no permite generar nuevos pagos.");
    await assertNoCheckoutPaymentInReview(supabase, cleanText(checkout.id));

    // clientTransactionId único por intento (PayPhone lo exige por link). Se llama a Prepare ANTES
    // de tocar la base: si Prepare falla, NO queda ningún payment_intent "esperando pago" huérfano
    // en la cola del admin. El intent (y la cancelación de los previos) recién se persiste cuando
    // PayPhone confirma la URL de pago.
    const reference = paymentReference();
    const amounts = payphoneAmounts(checkout.tax_usd, checkout.total_amount_usd, 0.15);

    const appBaseUrl = publicOrigin(req);
    if (!appBaseUrl) throw new Error("No se pudo determinar la URL de retorno.");
    // El token público del checkout resuelve /checkout/status/:token, así que PayPhone puede volver ahí.
    const responseUrl = `${appBaseUrl}/checkout/status/${token}`;

    const prepared = await payphonePrepare({
        ...amounts,
        clientTransactionId: reference,
        storeId,
        currency: cleanText(checkout.currency) || "USD",
        reference: `SimpliaLeads ${cleanText(checkout.business_name)}`.slice(0, 100),
        responseUrl,
        cancellationUrl: responseUrl,
    });
    const redirectUrl = cleanText(prepared.payWithCard) || cleanText(prepared.payWithPayPhone);
    if (!redirectUrl) throw new Error("PayPhone no devolvió una URL de pago.");

    // Prepare OK → recién ahora cancelamos los intents PayPhone previos aún abiertos y creamos el
    // nuevo. Un webhook tardío sobre uno cancelado igual reconcilia por su provider_reference.
    await supabase
        .from("payment_intents")
        .update({ status: "canceled" })
        .eq("checkout_intent_id", checkout.id)
        .eq("provider", "payphone")
        .in("status", ["created", "awaiting_payment", "proof_uploaded"]);

    const { error: insertError } = await supabase
        .from("payment_intents")
        .insert({
            checkout_intent_id: checkout.id,
            provider: "payphone",
            status: "awaiting_payment",
            provider_reference: reference,
            currency: checkout.currency,
            amount_subtotal_usd: checkout.amount_subtotal_usd,
            tax_usd: checkout.tax_usd,
            total_amount_usd: checkout.total_amount_usd,
            due_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
            metadata: { source: "payphone_checkout", payphone_payment_id: cleanText(prepared.paymentId) },
        });
    if (insertError) throw new Error(insertError.message);
    await supabase.from("checkout_intents").update({ status: "awaiting_payment" }).eq("id", checkout.id).in("status", ["terms_accepted"]);

    return {
        ok: true,
        redirectUrl,
        paymentId: cleanText(prepared.paymentId),
        clientTransactionId: reference,
        checkout: await buildCheckoutDto(supabase, checkout, token),
    };
};

// Público: llamado por la página de estado cuando PayPhone redirige de vuelta con id + clientTransactionId.
/**
 * Checkout en $0 por un código de descuento (2026-10-26: SIMPLIA100, PRODESEG4).
 * No hay nada que cobrar, así que no se pide transferencia ni tarjeta: se crea el
 * pago en $0 y se aprueba con la MISMA ruta que el pago manual y PayPhone
 * (approveCheckoutPayment), que crea la cuenta o convierte la prueba, emite la
 * factura (con el precio real tachado) y envía los correos de siempre.
 * El servidor verifica el $0 y el código: el navegador nunca decide el monto.
 */
const confirmZeroTotalCheckout = async (supabase: SupabaseClient, req: Request, body: UnknownRecord) => {
    const token = cleanText(body.token);
    if (!token) throw new Error("token es obligatorio.");
    const checkout = await findCheckoutByToken(supabase, token);
    const status = cleanText(checkout.status);
    if (status === "checkout_created") throw new Error("Debes aceptar los Términos y Condiciones antes de continuar.");
    if (["approved", "converted", "canceled", "expired"].includes(status)) {
        return { ok: true, paymentStatus: "approved", checkout: await buildCheckoutDto(supabase, checkout, token) };
    }
    const code = cleanText(((checkout.discount_snapshot ?? {}) as UnknownRecord).code);
    if (asNumber(checkout.total_amount_usd) > 0 || !code) {
        throw new Error("Este checkout tiene un monto a pagar; elige un método de pago.");
    }
    const { data: payment, error: insertError } = await supabase.from("payment_intents").insert({
        checkout_intent_id: checkout.id,
        provider: "manual_bank",
        status: "pending_review",
        provider_reference: `DESCUENTO-${code}`,
        currency: checkout.currency,
        amount_subtotal_usd: 0,
        tax_usd: 0,
        total_amount_usd: 0,
        due_at: new Date().toISOString(),
        metadata: { source: "zero_total_discount", discount_code: code },
    }).select("*").single();
    if (insertError) throw new Error(insertError.message);
    await approveCheckoutPayment(supabase, req, payment as UnknownRecord, checkout, {
        source: "zero_total_discount",
        internalComment: `Total $0 por el código ${code}: aprobado sin pago.`,
        visibleComment: `Descuento ${code} aplicado: no hay nada que pagar.`,
    });
    const { data: fresh } = await supabase.from("checkout_intents").select("*").eq("id", cleanText(checkout.id)).maybeSingle();
    return { ok: true, paymentStatus: "approved", checkout: await buildCheckoutDto(supabase, (fresh as UnknownRecord | null) ?? checkout, token) };
};

const confirmPayphonePayment = async (supabase: SupabaseClient, req: Request, body: UnknownRecord) => {
    const token = cleanText(body.token);
    const transactionId = cleanText(body.id ?? body.transactionId);
    const clientTxId = cleanText(body.clientTransactionId ?? body.clientTxId);
    if (!token) throw new Error("token es obligatorio.");
    if (!transactionId || !clientTxId) throw new Error("Faltan datos de la transacción PayPhone (id/clientTransactionId).");
    const result = await reconcilePayphoneTransaction(supabase, req, { transactionId, clientTxId, source: "confirm" });
    const { data: fresh } = await supabase.from("checkout_intents").select("*").eq("public_token_hash", await sha256Hex(token)).maybeSingle();
    const checkout = (fresh as UnknownRecord | null) ?? await findCheckoutByToken(supabase, token);
    return { ok: true, paymentStatus: result.status, checkout: await buildCheckoutDto(supabase, checkout, token) };
};

// --- CAJITA client-side (puente ante el geo-bloqueo, SL-PMO-003 Opción C) ---------------------
// Público: crea el payment_intent y devuelve la config para renderizar la Cajita en el navegador
// del cliente. El pago y la confirmación ocurren client-side (IP del cliente en Ecuador), así que
// esquivan la geo-restricción de PayPhone. El Token se entrega al frontend en esta respuesta
// (concesión inherente a la Cajita, SL-PMO-003 §5.3); no está hardcodeado en el bundle.
const preparePayphoneCajita = async (supabase: SupabaseClient, req: Request, body: UnknownRecord) => {
    const token = cleanText(body.token);
    if (!token) throw new Error("token es obligatorio.");
    const { token: payphoneToken, storeId } = payphoneEnv();
    const checkout = await findCheckoutByToken(supabase, token);
    const status = cleanText(checkout.status);
    if (status === "checkout_created") throw new Error("Debes aceptar los Términos y Condiciones antes de pagar.");
    if (["approved", "converted", "canceled", "expired"].includes(status)) throw new Error("Este checkout ya no permite generar nuevos pagos.");
    await assertNoCheckoutPaymentInReview(supabase, cleanText(checkout.id));

    const reference = paymentReference();
    const amounts = payphoneAmounts(checkout.tax_usd, checkout.total_amount_usd, 0.15);
    const appBaseUrl = publicOrigin(req);
    const responseUrl = appBaseUrl ? `${appBaseUrl}/checkout/status/${token}` : "";

    await supabase
        .from("payment_intents")
        .update({ status: "canceled" })
        .eq("checkout_intent_id", checkout.id)
        .eq("provider", "payphone")
        .in("status", ["created", "awaiting_payment", "proof_uploaded"]);
    const { error: insertError } = await supabase
        .from("payment_intents")
        .insert({
            checkout_intent_id: checkout.id,
            provider: "payphone",
            status: "awaiting_payment",
            provider_reference: reference,
            currency: checkout.currency,
            amount_subtotal_usd: checkout.amount_subtotal_usd,
            tax_usd: checkout.tax_usd,
            total_amount_usd: checkout.total_amount_usd,
            due_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
            metadata: { source: "payphone_cajita" },
        });
    if (insertError) throw new Error(insertError.message);
    await supabase.from("checkout_intents").update({ status: "awaiting_payment" }).eq("id", checkout.id).in("status", ["terms_accepted"]);

    return {
        ok: true,
        cajita: {
            token: payphoneToken,
            clientTransactionId: reference,
            ...amounts,
            storeId,
            currency: cleanText(checkout.currency) || "USD",
            reference: `SimpliaLeads ${cleanText(checkout.business_name)}`.slice(0, 100),
            responseUrl,
            email: cleanText(checkout.admin_email),
        },
        checkout: await buildCheckoutDto(supabase, checkout, token),
    };
};

/** Qué pago es, para el aviso a Simplia. */
const checkoutCardLabel = (checkout: UnknownRecord) =>
    cleanText(checkout.checkout_kind) === "trial_conversion" ? "fin de la prueba gratuita (primer pago)" : "primer pago (suscripción nueva)";

/**
 * Mientras Simplia verifica una tarjeta, el checkout queda «En revisión». Si es el fin de una prueba, la prueba también
 * (`submit_trial_payment_for_review`, que acepta la tarjeta desde la migración 20261229120000): así no se borra mientras se
 * decide, el negocio sigue entrando y la app no le vuelve a pedir que pague (C2).
 */
const holdCheckoutForCardReview = async (supabase: SupabaseClient, checkout: UnknownRecord, paymentIntentId: string) => {
    if (cleanText(checkout.checkout_kind) === "trial_conversion") {
        const { error } = await supabase.rpc("submit_trial_payment_for_review", {
            p_checkout_id: cleanText(checkout.id),
            p_payment_intent_id: paymentIntentId,
        });
        // La tarjeta ya quedó en revisión y Simplia recibe el aviso: si la prueba no se pudo marcar, solo se registra.
        if (error) console.error(`No se pudo dejar en revisión la prueba del checkout ${cleanText(checkout.id)}:`, error.message);
        return;
    }
    const { error } = await supabase.from("checkout_intents")
        .update({ status: "pending_review" })
        .eq("id", cleanText(checkout.id))
        .not("status", "in", "(approved,converted)");
    if (error) throw new Error(error.message);
};

/**
 * Registra un pago con tarjeta del checkout con la regla `decideCheckoutCardConfirmation`
 * (docs/payments-qa/PAGOS_CON_TARJETA_QUE_FALLAN.md §5, C2 a C5). Lo usan el retorno de la Cajita (`confirmPayphoneCajita`)
 * y la reconciliación con PayPhone (`reconcilePayphoneTransaction`). Devuelve lo que ve quien pagó: `approved`,
 * `verifying`, `already_paid`, `canceled` o `undetermined` (con este último, el navegador conserva el retorno y reintenta).
 *
 * Toda escritura exige que el pago siga en el estado que se leyó: dos retornos de la misma tarjeta pueden correr a la vez
 * (recargar la página), y el que llega tarde no pisa lo que el otro acaba de decidir. Si fue una aprobación, la respeta.
 */
const settleCheckoutCardPayment = async (
    supabase: SupabaseClient,
    req: Request,
    params: {
        payment: UnknownRecord;
        checkout: UnknownRecord;
        transactionId: string;
        server: ServerCardCheck;
        client: ClientCardReport;
        evidence: UnknownRecord;
        source: string;
    },
): Promise<string> => {
    const { payment, checkout, server } = params;
    const paymentIntentId = cleanText(payment.id);
    const checkoutId = cleanText(checkout.id);
    const organizationId = cleanText(checkout.organization_id);
    const trialConversion = cleanText(checkout.checkout_kind) === "trial_conversion";
    const readStatus = cleanText(payment.status);
    const metadata = (payment.metadata as UnknownRecord | undefined) ?? {};
    const transactionId = cleanText(params.transactionId) || cleanText(payment.external_transaction_id);

    const { data: approvedOthers, error: othersError } = await supabase.from("payment_intents").select("id")
        .eq("checkout_intent_id", checkoutId)
        .eq("status", "approved")
        .neq("id", paymentIntentId)
        .limit(1);
    if (othersError) throw new Error(othersError.message);
    let trialAlreadyConverted = false;
    if (trialConversion && organizationId && readStatus !== "approved") {
        const { data: trial, error: trialError } = await supabase.from("organization_trials").select("status")
            .eq("organization_id", organizationId)
            .maybeSingle();
        if (trialError) throw new Error(trialError.message);
        trialAlreadyConverted = cleanText((trial as UnknownRecord | null)?.status) === "converted";
    }
    const decision = decideCheckoutCardConfirmation({
        intentStatus: readStatus as CardIntentStatus,
        expectedCents: toCents(payment.total_amount_usd),
        server,
        client: params.client,
        checkoutStatus: cleanText(checkout.status),
        otherPaymentApproved: (approvedOthers ?? []).length > 0,
        trialAlreadyConverted,
        knownAmountMismatch: metadata.amount_mismatch === true,
        knownDoublePayment: metadata.possible_double_payment === true,
        knownDeclinedInReview: metadata.payphone_declined_in_review === true,
    });

    const evidence = { ...params.evidence, transaction_id: transactionId, confirmed_at: new Date().toISOString() };
    const confirmedUsd = server.reachable ? server.amountCents / 100 : undefined;
    const writeIntent = async (patch: UnknownRecord) => {
        const { data, error: writeError } = await supabase.from("payment_intents").update({
            ...(transactionId ? { external_transaction_id: transactionId } : {}),
            ...patch,
        } as never).eq("id", paymentIntentId).eq("status", readStatus).select("id");
        if (writeError) throw new Error(writeError.message);
        return (data ?? []).length > 0;
    };
    /** Otro retorno de esta tarjeta cambió el pago: si lo aprobó, se respeta; si no, el navegador reintenta con lo nuevo. */
    const afterConcurrentChange = async () => {
        const { data, error: readError } = await supabase.from("payment_intents").select("status").eq("id", paymentIntentId).maybeSingle();
        if (readError) throw new Error(readError.message);
        if (cleanText((data as UnknownRecord | null)?.status) === "approved") return "approved";
        throw Object.assign(new Error("Este pago con tarjeta se está registrando en otra pestaña. Reintenta en unos segundos."), { status: 409 });
    };
    const alert = (kind: CardAlertKind, alertConfirmedUsd?: number) => cardAlert({
        supabase,
        origin: "checkout",
        kind,
        businessName: cleanText(checkout.business_name),
        label: checkoutCardLabel(checkout),
        amountUsd: payment.total_amount_usd,
        paymentIntentId,
        providerReference: cleanText(payment.provider_reference),
        transactionId,
        expectedUsd: payment.total_amount_usd,
        confirmedUsd: alertConfirmedUsd,
    });
    // La tarjeta se cobró, pero el checkout ya estaba pagado: no se aprueba. Queda con su evidencia y la marca, y Simplia
    // la devuelve (avisada una sola vez).
    const recordDoublePayment = async (notify: boolean, baseMetadata: UnknownRecord) => {
        const written = await writeIntent({
            ...(["created", "awaiting_payment"].includes(readStatus) ? { status: "canceled" } : {}),
            metadata: toJson({ ...baseMetadata, possible_double_payment: true }),
        });
        if (!written) return await afterConcurrentChange();
        if (notify) await alert("double_payment", confirmedUsd);
        return checkoutCardPaymentStatus("possible_double_payment");
    };

    switch (decision.outcome) {
        case "already_approved":
            return "approved";
        case "approve": {
            const approveMetadata = toJson({ ...metadata, ...evidence, verified_by: "server" });
            const approvedAt = new Date().toISOString();
            if (trialConversion) {
                // La conversión bloquea la prueba y decide sola si ya se convirtió (approve_trial_conversion_payment).
                if (!(await writeIntent({ metadata: approveMetadata }))) return await afterConcurrentChange();
            } else if (!(await writeIntent({ status: "approved", approved_at: approvedAt, rejected_at: null, metadata: approveMetadata }))) {
                // El «aprobado» se reclama antes de crear la cuenta: dos retornos de la misma tarjeta no la aprueban dos veces.
                return await afterConcurrentChange();
            }
            try {
                await approveCheckoutPayment(supabase, req, {
                    ...payment,
                    ...(trialConversion ? {} : { status: "approved", approved_at: approvedAt }),
                    external_transaction_id: transactionId,
                    metadata: approveMetadata,
                }, checkout, {
                    source: params.source,
                    reviewerUserId: null,
                    internalComment: `Pago con tarjeta verificado por el servidor con PayPhone. Tx ${transactionId}.`,
                    providerPatch: { external_transaction_id: transactionId, metadata: approveMetadata },
                });
            } catch (approveError) {
                // Otro pago convirtió la prueba mientras se le preguntaba a PayPhone: es un pago doble, no un error para el
                // cliente (la conversión responde «La prueba ya fue convertida con otro pago»).
                if (!trialConversion || !errorMessage(approveError).includes("ya fue convertida con otro pago")) throw approveError;
                return await recordDoublePayment(metadata.possible_double_payment !== true, { ...metadata, ...evidence });
            }
            return "approved";
        }
        case "amount_mismatch":
        case "verifying":
        case "closed_checkout": {
            const mismatch = decision.outcome === "amount_mismatch";
            const closedCheckout = decision.outcome === "closed_checkout";
            const reviewMetadata = mismatch
                ? { ...metadata, ...evidence, verified_by: "none", amount_mismatch: true, confirmed_amount_cents: server.reachable ? server.amountCents : null }
                : closedCheckout
                    ? { ...metadata, ...evidence, verified_by: "server", closed_checkout_capture: true }
                    : { ...metadata, ...evidence, verified_by: "browser", ...(decision.outcome === "verifying" && decision.revive ? { revived_from: readStatus } : {}) };
            const written = await writeIntent({
                status: "pending_review",
                rejected_at: null,
                metadata: toJson(reviewMetadata),
                ...(trialConversion && organizationId ? { organization_id: organizationId } : {}),
            });
            if (!written) return await afterConcurrentChange();
            if (readStatus !== "pending_review") await holdCheckoutForCardReview(supabase, checkout, paymentIntentId);
            if (decision.notify) await alert(decision.outcome, mismatch || closedCheckout ? confirmedUsd : undefined);
            return "verifying";
        }
        case "possible_double_payment":
            return await recordDoublePayment(decision.notify, { ...metadata, ...evidence });
        case "declined_in_review": {
            if (!(await writeIntent({ metadata: toJson({ ...metadata, ...evidence, payphone_declined_in_review: true }) }))) {
                return await afterConcurrentChange();
            }
            if (decision.notify) await alert("declined_in_review");
            return "verifying";
        }
        case "canceled": {
            const written = await writeIntent({
                status: "canceled",
                rejected_at: new Date().toISOString(),
                metadata: toJson({ ...metadata, ...evidence, verified_by: server.reachable ? "server" : "browser" }),
            });
            if (!written) return await afterConcurrentChange();
            return "canceled";
        }
        // Un checkout no se anula como un cobro único: la regla no devuelve `voided_target` aquí.
        case "voided_target":
        case "closed":
            return "canceled";
        case "undetermined": {
            // Nadie supo qué pasó. Si el Confirm del navegador llegó y solo se perdió la respuesta, la tarjeta ya se cobró:
            // se guarda la evidencia (número de transacción, que deja usar «Reabrir revisión») y se avisa a Simplia una
            // sola vez. El navegador conserva el retorno y reintenta (C3).
            const firstTime = metadata.undetermined_return !== true;
            if (!(await writeIntent({ metadata: toJson({ ...metadata, ...evidence, undetermined_return: true }) }))) {
                return await afterConcurrentChange();
            }
            if (firstTime) await alert("undetermined");
            return "undetermined";
        }
    }
};

/** El estado del checkout para la página de quien pagó, si el retorno trae su token y el token es de ESE checkout. */
const checkoutDtoForReturn = async (supabase: SupabaseClient, token: string, checkoutId: string) => {
    if (!token) return null;
    try {
        const fresh = await findCheckoutByToken(supabase, token);
        return cleanText(fresh.id) === checkoutId ? await buildCheckoutDto(supabase, fresh, token) : null;
    } catch (dtoError) {
        // El pago ya quedó registrado: un enlace vencido no debe hacer creer al navegador que falló (reintentaría sin fin).
        console.error("confirm_payphone_cajita: no se pudo armar el estado del checkout:", errorMessage(dtoError));
        return null;
    }
};

// Público: el navegador vuelve de pagar con la Cajita (ya confirmó client-side contra PayPhone) y avisa el resultado. El
// servidor vuelve a preguntarle a PayPhone y lo registra con `settleCheckoutCardPayment`: lo que dice el navegador nunca
// aprueba un pago (C2). Antes, si el servidor no lograba comprobarlo, se aprobaba igual (concesión de SL-PMO-003 §5.3,
// retirada el 2026-12-29). Sin el token del checkout (la «Url de respuesta» del panel cae en /checkout/status y esta
// pestaña no lo guardó) el pago se registra igual y la página pide el enlace por correo.
const confirmPayphoneCajita = async (supabase: SupabaseClient, req: Request, body: UnknownRecord) => {
    const token = cleanText(body.token);
    const transactionId = cleanText(body.id ?? body.transactionId);
    const clientTxId = cleanText(body.clientTransactionId ?? body.clientTxId);
    if (!transactionId || !clientTxId) throw new Error("Faltan datos de la transacción (id/clientTransactionId).");

    const { data: payment, error } = await supabase
        .from("payment_intents")
        .select("*, checkout_intents(*)")
        .eq("provider_reference", clientTxId)
        .eq("provider", "payphone")
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (!payment) throw new Error("No existe un pago PayPhone con esa referencia.");
    const typed = payment as UnknownRecord;
    const checkout = typed.checkout_intents as UnknownRecord | undefined;
    if (!checkout) throw new Error("El pago PayPhone no tiene checkout asociado.");

    let serverConfirm: UnknownRecord | null = null;
    let server: ServerCardCheck = { reachable: false };
    if (cleanText(typed.status) !== "approved") {
        try {
            serverConfirm = await payphoneCajitaConfirm(transactionId, clientTxId);
            server = serverCardCheckFrom(serverConfirm, clientTxId);
        } catch (verifyError) {
            serverConfirm = { serverConfirmError: errorMessage(verifyError) };
        }
    }
    const paymentStatus = await settleCheckoutCardPayment(supabase, req, {
        payment: typed,
        checkout,
        transactionId: cleanText(serverConfirm?.transactionId) || transactionId,
        server,
        client: clientCardReportFrom({ statusCode: body.statusCode, transactionStatus: body.transactionStatus }),
        evidence: {
            payphone_confirm_client: { statusCode: body.statusCode, transactionStatus: body.transactionStatus, authorizationCode: body.authorizationCode },
            payphone_confirm_server: serverConfirm,
        },
        source: "payphone_cajita_verified",
    });
    return { ok: true, paymentStatus, checkout: await checkoutDtoForReturn(supabase, token, cleanText(checkout.id)) };
};

const convertCheckoutToRegistration = async (supabase: SupabaseClient, body: UnknownRecord) => {
    const paymentIntentId = cleanText(body.paymentIntentId);
    if (!paymentIntentId) throw new Error("paymentIntentId es obligatorio.");
    const { data: payment, error } = await supabase
        .from("payment_intents")
        .select("id, status, checkout_intents(status)")
        .eq("id", paymentIntentId)
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (!payment) throw new Error("El pago no existe.");
    if (cleanText((payment as UnknownRecord).status) !== "approved") throw new Error("Solo pagos aprobados pueden continuar a registro.");
    return { ok: true };
};

const receivePayphoneWebhook = async (supabase: SupabaseClient, req: Request, body: UnknownRecord) => {
    const providerReference = cleanText(
        body.ClientTransactionId ||
        body.clientTransactionId ||
        body.Reference ||
        body.reference,
    );
    const transactionId = cleanText(body.TransactionId || body.transactionId || body.id);
    const eventId = transactionId || `${providerReference || "payphone"}-${Date.now()}`;
    const { error } = await supabase.from("provider_webhook_events").insert({
        provider: "payphone",
        event_id: eventId,
        provider_reference: providerReference || null,
        event_type: cleanText(
            body.TransactionStatus ||
            body.transactionStatus ||
            body.StatusCode ||
            body.status ||
            "NotificacionPago",
        ),
        payload: toJson(body),
        headers: Object.fromEntries(req.headers.entries()),
        status: "received",
        error_message: null,
    });
    if (error && !error.message.includes("duplicate")) throw new Error(error.message);
    return { ok: true, status: "received", eventId, providerReference, transactionId };
};

// Registra el evento crudo del webhook y, si trae referencia + id, reconcilia contra PayPhone.
// La reconciliación es best-effort: si falla, el evento queda con status='error' para reintentar
// desde /admin (reconcile_payphone_payment); igual respondemos OK para que PayPhone no reintente
// indefinidamente. La ruta primaria de confirmación es el retorno del navegador (confirm), este
// webhook es el respaldo por si el cliente cierra la pestaña antes de volver.
const handlePayphoneNotification = async (supabase: SupabaseClient, req: Request, body: UnknownRecord) => {
    const logged = await receivePayphoneWebhook(supabase, req, body);
    if (!logged.providerReference || !logged.transactionId) {
        return { ok: true, reconciled: "skipped" };
    }
    try {
        const result = await reconcilePayphoneTransaction(supabase, req, {
            transactionId: logged.transactionId,
            clientTxId: logged.providerReference,
            source: "webhook",
            reported: {
                statusCode: body.StatusCode ?? body.statusCode,
                transactionStatus: body.TransactionStatus ?? body.transactionStatus,
            },
        });
        await supabase
            .from("provider_webhook_events")
            .update({ status: "processed", processed_at: new Date().toISOString() })
            .eq("provider", "payphone")
            .eq("event_id", logged.eventId);
        return { ok: true, reconciled: result.status };
    } catch (error) {
        // Distinguimos "no verificable por geo-bloqueo" (benigno: el pago se resuelve por el confirm
        // client-side o queda para reconciliar con el proxy) de un error real (pago inexistente, BD).
        // Así el webhook de un pago legítimo no aparece como 'error' en la auditoría.
        const unverifiable = Boolean((error as { unverifiable?: boolean })?.unverifiable);
        // 'ignored' = recibido pero deliberadamente NO accionado (no verificable por geo-bloqueo);
        // 'error' se reserva para fallos reales (pago inexistente, BD). Así el webhook de un pago
        // legítimo no aparece como 'error' en la auditoría.
        await supabase
            .from("provider_webhook_events")
            .update({ status: unverifiable ? "ignored" : "error", error_message: errorMessage(error) })
            .eq("provider", "payphone")
            .eq("event_id", logged.eventId);
        // unverifiable → ok:true para que PayPhone no reintente en vano (el geo-bloqueo persiste);
        // error real (BD, etc.) → ok:false para permitir el reintento del webhook.
        return { ok: !unverifiable ? false : true, reconciled: unverifiable ? "ignored" : "error", error: errorMessage(error) };
    }
};

// ============================================================================================
// COBRO RECURRENTE MANUAL (Parte A) — el negocio (autenticado) paga cada período de facturación
// subiendo un comprobante. Reusa la maquinaria del pago inicial: cada período vencido se modela
// como un payment_intents (billing_period_id) y su aprobación marca el período 'paid' + tax_document.
// ============================================================================================

// IVA incluido en el precio del plan (Ecuador 15%): back-out del subtotal para el comprobante fiscal.
const resolveIvaRate = async (supabase: SupabaseClient) => {
    const settings = await getSettings(supabase, ["iva_rate"]);
    return asNumber((settings.get("iva_rate") as UnknownRecord | undefined)?.rate, 0.15);
};

// Autenticación del negocio: resuelve su organización desde el JWT y verifica membresía.
// "Ver dashboard" (view-as, ver src/lib/adminViewContext.ts): un platform_admin
// no tiene organización propia, así que cuando manda x-admin-view-organization
// (solo esa sesión lo hace) se resuelve la organización objetivo directamente,
// sin exigir membership — igual que el mismo patrón ya usado en
// organization-integrations-api/invite-organization-member.
const requireOrganizationMember = async (supabase: SupabaseClient, req: Request) => {
    const jwt = cleanText(req.headers.get("authorization")).replace(/^Bearer\s+/i, "");
    if (!jwt) throw Object.assign(new Error("No autenticado."), { status: 401 });
    const { data: userData, error } = await supabase.auth.getUser(jwt);
    if (error || !userData.user) throw Object.assign(new Error("No autenticado."), { status: 401 });
    const userId = userData.user.id;
    const { data: profile } = await supabase
        .from("user_profiles").select("current_organization_id, role").eq("id", userId).maybeSingle();
    const adminViewOrganizationId = cleanText(req.headers.get("x-admin-view-organization")) || null;
    if (cleanText((profile as UnknownRecord | null)?.role) === "platform_admin" && adminViewOrganizationId) {
        return { userId, email: userData.user.email ?? "", organizationId: adminViewOrganizationId, viaAdminView: true };
    }
    const organizationId = cleanText((profile as UnknownRecord | null)?.current_organization_id);
    if (!organizationId) throw Object.assign(new Error("El usuario no tiene organización activa."), { status: 403 });
    const { data: membership } = await supabase
        .from("organization_members").select("organization_id")
        .eq("user_id", userId).eq("organization_id", organizationId).maybeSingle();
    if (!membership) throw Object.assign(new Error("No perteneces a esta organización."), { status: 403 });
    return { userId, email: userData.user.email ?? "", organizationId, viaAdminView: false };
};

const authenticatedClient = (req: Request): SupabaseClient => {
    const url = cleanText(Deno.env.get("SUPABASE_URL"));
    const anonKey = supabasePublicKey();
    const authorization = cleanText(req.headers.get("authorization"));
    if (!url || !anonKey || !authorization) {
        throw Object.assign(new Error("No se pudo resolver la sesión autenticada."), { status: 401 });
    }
    return createClient(url, anonKey, {
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false },
    });
};

const getMyAccessState = async (req: Request) => {
    const { data, error } = await authenticatedClient(req).rpc("get_my_access_state");
    if (error) throw new Error(error.message);
    return { ok: true, accessState: data as UnknownRecord };
};

const startTrialConversionCheckout = async (
    supabase: SupabaseClient,
    req: Request,
    member: { organizationId: string; email: string },
    body: UnknownRecord,
) => {
    const [{ data: trial, error: trialError }, { data: organization, error: organizationError }] = await Promise.all([
        supabase
            .from("organization_trials")
            .select("*")
            .eq("organization_id", member.organizationId)
            .maybeSingle(),
        supabase
            .from("organizations")
            .select("id,name")
            .eq("id", member.organizationId)
            .maybeSingle(),
    ]);
    if (trialError) throw new Error(trialError.message);
    if (organizationError) throw new Error(organizationError.message);
    if (!trial || !organization) throw new Error("Esta organización no tiene una prueba gratuita.");
    const typedTrial = trial as UnknownRecord;
    if (!cleanText(typedTrial.trial_started_at)) {
        throw new Error("Podrás elegir un plan cuando el dashboard quede activo.");
    }
    if (["converted", "cleanup_pending"].includes(cleanText(typedTrial.status))) {
        throw new Error("Esta prueba ya no admite una nueva conversión.");
    }

    const { data: existing, error: existingError } = await supabase
        .from("checkout_intents")
        .select("*")
        .eq("organization_id", member.organizationId)
        .eq("checkout_kind", "trial_conversion")
        .in("status", [
            "checkout_created",
            "terms_accepted",
            "awaiting_payment",
            "proof_uploaded",
            "pending_review",
            "rejected",
            "requires_information",
        ])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
    if (existingError) throw new Error(existingError.message);
    if (existing) {
        const accessToken = await createCheckoutAccessToken(
            supabase,
            cleanText((existing as UnknownRecord).id),
            "status",
            { source: "trial_conversion_resume" },
        );
        return {
            ok: true,
            resumed: true,
            checkout: await buildCheckoutDto(supabase, existing as UnknownRecord, accessToken),
        };
    }

    const razonSocial = cleanText(body.razonSocial);
    const direccion = cleanText(body.direccion);
    const telefono = cleanText(body.telefono);
    const billingEmail = lowerText(body.billingEmail);
    if (razonSocial.length < 2) throw new Error("Razón social obligatoria.");
    if (direccion.length < 5) throw new Error("Dirección fiscal obligatoria.");
    if (telefono.length < 7) throw new Error("Teléfono obligatorio.");
    if (!billingEmail.includes("@")) throw new Error("Correo de facturación inválido.");

    // The free trial no longer collects a tax id (docs/business/SL-PMO-012),
    // so — unlike the old `ruc: cleanText(typedTrial.ruc)` — it can't be
    // inherited from organization_trials here. The business types it now,
    // for the first time, on this same checkout screen (CheckoutPage.tsx no
    // longer prefills+disables that field for a trial conversion).
    return await createCheckoutIntent(
        supabase,
        { ...body, razonSocial, direccion, telefono, billingEmail },
        {
            checkoutKind: "trial_conversion",
            organizationId: member.organizationId,
            businessName: cleanText((organization as UnknownRecord).name),
            adminEmail: lowerText(member.email),
        },
    );
};

// El intent recurrente "abierto" de un período (o null). Estados terminales no cuentan.
const openRecurringIntentFor = async (supabase: SupabaseClient, billingPeriodId: string) => {
    const { data } = await supabase
        .from("payment_intents").select("*")
        .eq("billing_period_id", billingPeriodId)
        .in("status", ["created", "awaiting_payment", "proof_uploaded", "pending_review", "requires_information", "rejected"])
        .maybeSingle();
    return (data as UnknownRecord | null) ?? null;
};

/** Lo que la pantalla necesita de `recurring_dunning`, en snake_case como en la fila (lo lee monthlyPaymentPolicyFrom). */
const pickPaymentPolicy = (raw: unknown) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const value = raw as UnknownRecord;
    return {
        timezone: value.timezone ?? null,
        preventive_days_before: value.preventive_days_before ?? null,
        past_due_after_days: value.past_due_after_days ?? null,
        suspend_after_days: value.suspend_after_days ?? null,
    };
};

// Lista los períodos del negocio + su intent abierto + datos de transferencia (para /ajustes/facturacion).
/**
 * El negocio objeta un SQL cobrado (SL-LEGAL-002 §9, decisión del dueño 2026-12-22).
 *
 * Ida y vuelta: el negocio objeta una vez, Simplia responde una vez y ahí muere. Son dos escrituras que no se pueden
 * fundir: la objeción la guarda `submit_qualified_sql_objection` con el **cliente del usuario**, porque la función
 * comprueba el rol con `has_organization_role` y firma con `auth.uid()`, que un cliente `service_role` no resuelve; el
 * ticket lo crea `service_role`, porque `support_tickets` no es del negocio. Si el ticket falla, la objeción queda
 * guardada igual y sale en la bandeja de `pending_qualified_sql_objections`: nunca se pierde.
 */
// Una objeción quita plata de una factura: entra como `p1` (4 h hábiles para la primera respuesta,
// 9 para resolverla), no como `p0`, que se reserva para una caída. El valor es de la lista del CHECK
// de `support_tickets.priority`, que NO es la de `billing_collection_cases` ni la de las FAQ.
const OBJECTION_TICKET_PRIORITY = "p1";
const submitSqlObjection = async (
    supabase: SupabaseClient,
    req: Request,
    member: { organizationId: string; userId: string; email: string },
    body: UnknownRecord,
) => {
    const qualifiedLeadId = asNumber(body.qualifiedLeadId);
    const reason = cleanText(body.reason);
    if (!Number.isFinite(qualifiedLeadId) || qualifiedLeadId <= 0) throw new Error("Falta el SQL que quieres objetar.");
    if (reason.length < 10) throw new Error("Cuéntanos por qué no debió cobrarse ese SQL (al menos 10 caracteres).");
    if (reason.length > 2000) throw new Error("El motivo es demasiado largo: resúmelo en 2000 caracteres.");

    const { data: objection, error } = await authenticatedClient(req).rpc("submit_qualified_sql_objection", {
        p_organization_id: member.organizationId,
        p_qualified_lead_id: qualifiedLeadId,
        p_reason: reason,
    });
    if (error) throw new Error(error.message);
    const row = (Array.isArray(objection) ? objection[0] : objection) as UnknownRecord | null;
    if (!row) throw new Error("No se pudo registrar la objeción.");

    const now = new Date();
    // `p1`, no «high»: el CHECK de `support_tickets.priority` solo acepta p0..p3, y `ticketDueDates`
    // indexa por esas mismas claves. Cualquier otra palabra rompe el insert (23514) y, de paso, cae en
    // el plazo de respaldo de un `p2`. Lo vigila `supportTicketPriority.test.mjs`.
    const dueDates = ticketDueDates(now, OBJECTION_TICKET_PRIORITY);
    const { data: organization } = await supabase
        .from("organizations").select("name").eq("id", member.organizationId).maybeSingle();
    const conversationId = asNumber(row.chatwoot_conversation_id);
    const { data: ticket, error: ticketError } = await supabase.from("support_tickets").insert({
        organization_id: member.organizationId,
        requester_user_id: member.userId,
        contact_name: cleanText((organization as UnknownRecord | null)?.name) || "Negocio sin nombre",
        contact_email: cleanText(member.email).slice(0, 240) || null,
        source_channel: "dashboard",
        module: "Facturación",
        category: "billing",
        priority: OBJECTION_TICKET_PRIORITY,
        status: "new",
        title: `Objeción de SQL calificado #${qualifiedLeadId}`,
        description: `El negocio objeta el SQL calificado #${qualifiedLeadId} (conversación ${conversationId}, `
            + `${cleanText(row.qualified_at)}).\n\nMotivo del negocio:\n${reason}\n\n`
            + "Respóndela en /admin → Soporte → Objeciones de SQL: aceptarla quita el SQL del cobro.",
        first_response_due_at: dueDates.firstResponseDueAt,
        resolution_due_at: dueDates.resolutionDueAt,
        created_by: member.userId,
        updated_by: member.userId,
    }).select("id, ticket_number").maybeSingle();
    if (ticketError) {
        // No aborta a propósito (la objeción ya está guardada y sale en la bandeja de Simplia), pero sí
        // deja rastro: descartarlo en silencio fue lo que escondió durante horas una prioridad inválida,
        // que hacía fallar TODOS los tickets de objeción sin un solo síntoma visible.
        console.error("[submit_sql_objection] no se pudo crear el ticket de soporte:", errorMessage(ticketError));
    } else if (ticket) {
        await supabase.from("qualified_sql_objections")
            .update({ support_ticket_id: cleanText((ticket as UnknownRecord).id) })
            .eq("id", cleanText(row.id));
    }
    return {
        objectionId: cleanText(row.id),
        status: cleanText(row.status),
        ticketNumber: cleanText((ticket as UnknownRecord | null)?.ticket_number) || null,
    };
};

const listMyBillingPeriods = async (supabase: SupabaseClient, member: { organizationId: string }) => {
    const { data: periods, error } = await supabase
        .from("organization_billing_periods").select("*")
        .eq("organization_id", member.organizationId)
        .order("period_end", { ascending: false });
    if (error) throw new Error(error.message);
    const ids = ((periods ?? []) as UnknownRecord[]).map((p) => cleanText(p.id));
    const [{ data: payments }, { data: deliveries }, { data: holds }, { data: subscription }, settings, bankAccounts] = await Promise.all([
        ids.length
            ? supabase.from("payment_intents")
                .select("id,billing_period_id,status,provider,created_at,updated_at")
                .in("billing_period_id", ids)
                .order("created_at", { ascending: false })
            : Promise.resolve({ data: [] as UnknownRecord[] }),
        supabase.from("billing_notification_deliveries")
            .select("id,billing_period_id,cycle_due_at,event_code,template_code,status,scheduled_for,sent_at,delivered_at")
            .eq("organization_id", member.organizationId)
            .like("template_code", "COB-%")
            .order("scheduled_for", { ascending: true }),
        ids.length
            ? supabase.from("billing_dunning_holds")
                .select("id,billing_period_id,hold_type,status,reason,starts_at,expires_at,metadata")
                .in("billing_period_id", ids)
                .eq("status", "active")
            : Promise.resolve({ data: [] as UnknownRecord[] }),
        supabase.from("organization_subscriptions")
            .select("status,current_period_start,next_renewal_at,discount_snapshot,subscription_plans(code,name,monthly_price_usd,included_qualified_leads,extra_lead_price_usd,included_whatsapp_messages,extra_whatsapp_message_price_usd)")
            .eq("organization_id", member.organizationId)
            .maybeSingle(),
        getSettings(supabase, ["payment_bank_account_public", "billing_collection_features", "recurring_dunning"]),
        getActiveBankAccounts(supabase),
    ]);
    const openStatuses = ["created", "awaiting_payment", "proof_uploaded", "pending_review", "requires_information"];
    // Los avisos previos al cierre (valor aproximado, COB-01 a COB-03) se encolan antes de que exista el período, sin
    // `billing_period_id`: se reconocen porque su `cycle_due_at` es justo el fin del período.
    const PRE_CLOSE_TEMPLATES = ["COB-01", "COB-02", "COB-03"];
    const deliveryBelongsTo = (delivery: UnknownRecord, period: UnknownRecord) => {
        if (cleanText(delivery.billing_period_id)) return cleanText(delivery.billing_period_id) === cleanText(period.id);
        if (!PRE_CLOSE_TEMPLATES.includes(cleanText(delivery.template_code))) return false;
        const due = new Date(cleanText(delivery.cycle_due_at)).getTime();
        return Number.isFinite(due) && due === new Date(cleanText(period.period_end)).getTime();
    };
    const typedSubscription = (subscription as UnknownRecord | null) ?? null;
    const plan = typedSubscription?.subscription_plans as UnknownRecord | undefined;
    let currentEstimate: UnknownRecord | null = null;
    if (typedSubscription && plan) {
        const [{ count: leadsCount }, { data: whatsappCount }] = await Promise.all([
            supabase
                .from("billing_qualified_leads")
                .select("id", { count: "exact", head: true })
                .eq("organization_id", member.organizationId)
                .gte("first_qualified_at", cleanText(typedSubscription.current_period_start))
                .lt("first_qualified_at", cleanText(typedSubscription.next_renewal_at)),
            supabase.rpc("count_whatsapp_messages", {
                p_organization_id: member.organizationId,
                p_from: cleanText(typedSubscription.current_period_start),
                p_to: new Date().toISOString(),
            }),
        ]);
        const qualifiedLeads = leadsCount ?? 0;
        const whatsappMessages = asNumber(whatsappCount);
        const includedQualifiedLeads = resolveIncludedLeads(
            typedSubscription.discount_snapshot as never,
            String(plan.code),
            asNumber(plan.included_qualified_leads),
        );
        const includedWhatsappMessages = asNumber(plan.included_whatsapp_messages);
        const extraLeads = Math.max(0, qualifiedLeads - includedQualifiedLeads);
        const extraWhatsappMessages = Math.max(0, whatsappMessages - includedWhatsappMessages);
        const basePriceUsd = money(asNumber(plan.monthly_price_usd));
        const leadExtrasUsd = money(extraLeads * asNumber(plan.extra_lead_price_usd));
        const whatsappExtrasUsd = money(extraWhatsappMessages * asNumber(plan.extra_whatsapp_message_price_usd));
        // Mismo descuento recurrente que aplicará close_due_billing_periods() al cerrar.
        const estimateDiscount = resolveRecurringDiscount(
            typedSubscription.discount_snapshot as never,
            cleanText(typedSubscription.current_period_start),
            basePriceUsd,
            money(leadExtrasUsd + whatsappExtrasUsd),
        );
        // Desglose (Video 18 §2, "Próximo pago"): el cliente debe ver base,
        // extras de SQL y extras de WhatsApp por separado, no solo el total.
        currentEstimate = {
            cutoff_at: new Date().toISOString(),
            next_renewal_at: typedSubscription.next_renewal_at,
            plan_code: plan.code,
            plan_name: plan.name,
            included_qualified_leads: includedQualifiedLeads,
            qualified_leads_count: qualifiedLeads,
            extra_leads: extraLeads,
            extra_lead_price_usd: asNumber(plan.extra_lead_price_usd),
            included_whatsapp_messages: includedWhatsappMessages,
            whatsapp_messages_count: whatsappMessages,
            extra_whatsapp_messages: extraWhatsappMessages,
            extra_whatsapp_message_price_usd: asNumber(plan.extra_whatsapp_message_price_usd),
            base_price_usd: basePriceUsd,
            lead_extras_usd: leadExtrasUsd,
            whatsapp_extras_usd: whatsappExtrasUsd,
            list_amount_usd: estimateDiscount.listTotalUsd,
            discount_code: estimateDiscount.code,
            discount_amount_usd: estimateDiscount.discountAmountUsd,
            estimated_amount_usd: estimateDiscount.netTotalUsd,
        };
    }
    // Dos cortes conviven, los dos globales e iguales para todos los negocios: v1 → v2
    // (billing_settings.sql_rule.effective_at) y v2 → v3 (…sql_rule.v3.effective_at, SL-LEGAL-002). Un período que
    // cruza cualquiera de los dos muestra cuántos SQL salieron de cada regla.
    const { data: sqlRule, error: sqlRuleError } = await supabase
        .from("billing_settings")
        .select("value")
        .eq("key", "sql_rule")
        .maybeSingle();
    if (sqlRuleError) throw new Error(sqlRuleError.message);
    const sqlRuleValue = (sqlRule as UnknownRecord | null)?.value as UnknownRecord | undefined;
    const effectiveAt = cleanText(sqlRuleValue?.effective_at);
    const qualifiedSqlFrom = cleanText((sqlRuleValue?.v3 as UnknownRecord | undefined)?.effective_at);
    const crossesCutover = (start: unknown, end: unknown) =>
        [effectiveAt, qualifiedSqlFrom].some((cut) => Boolean(cut
            && cleanText(start) < cut && cut < cleanText(end)));
    const breakdownFor = async (start: unknown, end: unknown) => {
        const { data, error: breakdownError } = await supabase.rpc("qualified_leads_rule_breakdown", {
            p_organization_id: member.organizationId,
            p_from: cleanText(start), p_to: cleanText(end),
        });
        if (breakdownError) throw new Error(breakdownError.message);
        const rows = (data || []) as UnknownRecord[];
        return {
            legacy: asNumber(rows.find((row) => row.rule_source === "legacy_label")?.lead_count),
            bookings: asNumber(rows.find((row) => row.rule_source === "bot_booking")?.lead_count),
            qualified: asNumber(rows.find((row) => row.rule_source === "qualified_sql")?.lead_count),
            effectiveAt,
            qualifiedSqlFrom,
        };
    };
    if (currentEstimate && typedSubscription
        && crossesCutover(typedSubscription.current_period_start, typedSubscription.next_renewal_at)) {
        currentEstimate.qualificationRuleBreakdown = await breakdownFor(
            typedSubscription.current_period_start, typedSubscription.next_renewal_at);
    }
    const periodsWithBreakdown = await Promise.all(((periods ?? []) as UnknownRecord[]).map(async (period) => ({
        ...period,
        id: cleanText(period.id),
        qualificationRuleBreakdown: crossesCutover(period.period_start, period.period_end)
            ? await breakdownFor(period.period_start, period.period_end) : null,
    })));
    const collectionFeatures = (settings.get("billing_collection_features") ?? {}) as UnknownRecord;
    const oneTimeCharges = await listMyOneTimeCharges(supabase, member.organizationId);
    return {
        ok: true,
        oneTimeCharges,
        periods: periodsWithBreakdown.map((p) => ({
            ...p,
            payment: ((payments ?? []) as UnknownRecord[]).find(
                (pi) => cleanText(pi.billing_period_id) === cleanText(p.id) && openStatuses.includes(cleanText(pi.status)),
            ) ?? null,
            notifications: ((deliveries ?? []) as UnknownRecord[]).filter((delivery) => deliveryBelongsTo(delivery, p)),
            activeHold: memberHoldView(((holds ?? []) as UnknownRecord[]).find(
                (hold) => cleanText(hold.billing_period_id) === cleanText(p.id),
            )),
        })),
        bankAccount: bankAccounts[0] ?? settings.get("payment_bank_account_public") ?? null,
        bankAccounts,
        subscription: subscription ?? null,
        currentEstimate,
        // Los días del cobro (avisos previos, mora y suspensión): Facturación arma con ellos el plazo de cada período
        // y «Cómo funciona tu cobro mensual». Nunca se escriben en la pantalla.
        paymentPolicy: pickPaymentPolicy(settings.get("recurring_dunning")),
        paymentMethods: {
            manualBank: true,
            payphoneSingle: collectionFeatures.payphone_single_charge_enabled === true,
            payphoneTokenized: collectionFeatures.payphone_tokenized_enabled === true,
            payphoneBox: collectionFeatures.payphone_box_member_enabled === true,
        },
    };
};

// Abre (o reutiliza) el intent de un período (mensualidad) o de un cobro único (segunda cuota del onboarding)
// para que el negocio pueda pagarlo por transferencia.
const startRecurringPayment = async (supabase: SupabaseClient, member: MemberContext, body: UnknownRecord) => {
    const target = await loadMemberPaymentTarget(supabase, member, body);
    if (target.kind === "one_time_charge") await requireBillingManager(supabase, member);
    if (!target.payable) throw new Error(target.kind === "billing_period" ? "Este período ya no requiere pago." : "Este cobro ya no requiere pago.");

    const existing = await openIntentForTarget(supabase, target);
    const plan = transferStartPlan(existing);
    if (existing && plan === "reuse_transfer") {
        return { ok: true, paymentIntentId: cleanText(existing.id), status: cleanText(existing.status) };
    }
    if (plan === "card_in_review") {
        throw new Error("Ya hay un pago con tarjeta en verificación para este cobro. Espera a que lo revisemos.");
    }
    if (existing && plan === "replace_card") {
        // Una ventana de tarjeta que se cerró sin pagar (regla en transferStartPlan).
        const { error: cancelError } = await supabase.from("payment_intents")
            .update({ status: "canceled" } as never)
            .eq("id", cleanText(existing.id))
            .in("status", [...UNPAID_CARD_INTENT_STATUSES]);
        if (cancelError) throw new Error(cancelError.message);
    }

    const created = await insertTargetIntent(supabase, member, target, {
        provider: "manual_bank",
        dueAt: new Date(Date.now() + ONE_TIME_CHARGE_DUE_DAYS * 24 * 60 * 60 * 1000).toISOString(),
        metadata: { source: target.kind === "billing_period" ? "recurring_manual" : "one_time_manual" },
    });
    return { ok: true, paymentIntentId: created.id, status: "awaiting_payment" };
};

// Sube un comprobante al intent recurrente abierto (reusa el patrón de uploadPaymentProof).
const uploadRecurringProof = async (supabase: SupabaseClient, member: MemberContext, body: UnknownRecord) => {
    const paymentIntentId = cleanText(body.paymentIntentId);
    if (!paymentIntentId) throw new Error("paymentIntentId es obligatorio.");
    const { data: payment } = await supabase
        .from("payment_intents").select("*")
        .eq("id", paymentIntentId).eq("organization_id", member.organizationId).maybeSingle();
    if (!payment) throw new Error("Pago no encontrado.");
    const typed = payment as UnknownRecord;
    const proofChargeId = cleanText(typed.one_time_charge_id);
    if (!cleanText(typed.billing_period_id) && !proofChargeId) throw new Error("Este pago no es de una mensualidad ni de la segunda cuota.");
    if (proofChargeId) await requireBillingManager(supabase, member);
    // Un comprobante solo cuelga de una transferencia, sea mensualidad o cuota: un pago con tarjeta se verifica con PayPhone.
    if (cleanText(typed.provider) !== "manual_bank") throw new Error("Este pago es con tarjeta; no admite comprobantes.");
    if (!["awaiting_payment", "proof_uploaded", "requires_information", "rejected"].includes(cleanText(typed.status))) {
        throw new Error("Este pago no admite comprobantes.");
    }

    const { data: existingProofs, error: existingProofsError } = await supabase.from("payment_proofs")
        .select("id,file_size_bytes").eq("payment_intent_id", paymentIntentId);
    if (existingProofsError) throw new Error(existingProofsError.message);
    if ((existingProofs?.length ?? 0) >= MAX_PROOFS_PER_PAYMENT) {
        throw new Error(`Solo puedes subir hasta ${MAX_PROOFS_PER_PAYMENT} comprobantes por pago.`);
    }

    const fileName = cleanText(body.fileName) || "comprobante";
    const contentType = cleanText(body.contentType);
    const fileBase64 = cleanText(body.fileBase64);
    if (!ALLOWED_PROOF_TYPES.has(contentType)) throw new Error("Formato no permitido. Usa PNG, JPG/JPEG o PDF.");
    if (!fileBase64) throw new Error("Archivo requerido.");
    const bytes = decodeBase64(fileBase64);
    if (!bytes.byteLength || bytes.byteLength > MAX_PROOF_BYTES) throw new Error("El archivo debe pesar máximo 10 MB.");
    if (!hasValidProofMagic(bytes, contentType)) throw new Error("El contenido real del archivo no coincide con PNG, JPG o PDF.");
    const existingBytes = (existingProofs ?? []).reduce(
        (sum, proof) => sum + asNumber((proof as UnknownRecord).file_size_bytes),
        0,
    );
    if (existingBytes + bytes.byteLength > MAX_PROOF_TOTAL_BYTES) {
        throw new Error("Los comprobantes no pueden superar 20 MB en total.");
    }

    const safeName = fileName.replace(/[^\w.-]+/g, "_").slice(0, 120) || "comprobante";
    const storagePath = proofChargeId
        ? `one-time/${proofChargeId}/${paymentIntentId}/${crypto.randomUUID()}-${safeName}`
        : `recurring/${cleanText(typed.billing_period_id)}/${paymentIntentId}/${crypto.randomUUID()}-${safeName}`;
    const { error: storageError } = await supabase.storage.from("payment-proofs").upload(storagePath, bytes, { contentType, upsert: false });
    if (storageError) throw new Error(storageError.message);

    const { error: proofError } = await supabase.rpc("register_payment_proof", {
        p_payment_intent_id: paymentIntentId,
        p_checkout_intent_id: null,
        p_organization_id: member.organizationId,
        p_storage_path: storagePath,
        p_original_file_name: fileName,
        p_content_type: contentType,
        p_file_size_bytes: bytes.byteLength,
        p_amount_declared_usd: body.amountDeclaredUsd === undefined ? null : asNumber(body.amountDeclaredUsd),
        p_transfer_date: cleanText(body.transferDate) || null,
        p_source_bank: cleanText(body.sourceBank) || null,
        p_transfer_reference: cleanText(body.transferReference) || null,
        p_comment: cleanText(body.comment) || null,
        p_status: "uploaded",
        p_metadata: {},
    });
    if (proofError) {
        await supabase.storage.from("payment-proofs").remove([storagePath]);
        throw new Error(proofError.message);
    }
    await supabase.from("payment_intents").update({ status: "proof_uploaded" }).eq("id", paymentIntentId);
    return { ok: true, status: "proof_uploaded" };
};

// Envía el pago recurrente a revisión de Simplia (reusa el correo interno de aviso).
const submitRecurringForReview = async (
    supabase: SupabaseClient,
    req: Request,
    member: MemberContext,
    body: UnknownRecord,
) => {
    const paymentIntentId = cleanText(body.paymentIntentId);
    if (!paymentIntentId) throw new Error("paymentIntentId es obligatorio.");
    const { data: payment } = await supabase
        .from("payment_intents").select("*, organization_billing_periods(*)")
        .eq("id", paymentIntentId).eq("organization_id", member.organizationId).maybeSingle();
    if (!payment) throw new Error("Pago no encontrado.");
    const typed = payment as UnknownRecord;
    if (cleanText(typed.status) !== "proof_uploaded") throw new Error("Sube al menos un comprobante antes de enviar a revisión.");
    if (cleanText(typed.one_time_charge_id)) {
        await requireBillingManager(supabase, member);
        return await submitChargeForReview(supabase, req, member, typed);
    }

    await supabase.from("payment_proofs").update({ status: "under_review" }).eq("payment_intent_id", paymentIntentId).eq("status", "uploaded");
    await supabase.from("payment_intents").update({ status: "pending_review" }).eq("id", paymentIntentId);

    const period = typed.organization_billing_periods as UnknownRecord | undefined;
    const periodId = cleanText(typed.billing_period_id);
    await supabase
        .from("billing_dunning_holds")
        .update({
            status: "released",
            released_at: new Date().toISOString(),
            released_by: member.userId,
            release_reason: "El cliente envió un nuevo comprobante.",
        })
        .eq("billing_period_id", periodId)
        .eq("status", "active")
        .in("hold_type", ["requires_information", "rejected_correction"]);

    const { data: existingHold } = await supabase
        .from("billing_dunning_holds")
        .select("id")
        .eq("billing_period_id", periodId)
        .eq("hold_type", "proof_pending")
        .eq("status", "active")
        .maybeSingle();
    if (!existingHold) {
        await supabase.from("billing_dunning_holds").insert({
            organization_id: member.organizationId,
            billing_period_id: periodId,
            hold_type: "proof_pending",
            reason: "Comprobante cargado en Facturación y pendiente de revisión.",
            created_by: member.userId,
            metadata: { payment_intent_id: paymentIntentId, source: "billing_portal" },
        });
    }

    const billingContact = await resolveBillingContact(supabase, member.organizationId);
    await sendInternalPaymentAlert({
        supabase,
        req,
        event: "proof_received",
        origin: "recurring",
        businessName: billingContact.organizationName,
        amountUsd: typed.total_amount_usd,
        provider: cleanText(typed.provider) || "manual_bank",
        providerReference: cleanText(typed.provider_reference),
        paymentIntentId,
        billingPeriodId: periodId,
        source: "submit_recurring_for_review",
    });
    await sendBillingBestEffort({
        supabase,
        organizationId: member.organizationId,
        billingPeriodId: periodId,
        cycleDueAt: cleanText(period?.period_end),
        to: billingContact.email || lowerText(member.email),
        fallbackEmail: billingContact.ownerEmail || lowerText(member.email),
        templateCode: "COB-09",
        eventCode: "proof_received",
        organizationName: billingContact.organizationName,
        amountUsd: period?.total_amount_usd ?? typed.total_amount_usd,
        idempotencyKey: `billing/proof/${paymentIntentId}/received`,
    });
    return { ok: true, status: "pending_review" };
};

// Envío a revisión de un cobro único (segunda cuota): mismos pasos que una mensualidad, sin retenciones de mora
// (el cobro queda «En revisión», y el recordatorio no lo toca).
const submitChargeForReview = async (
    supabase: SupabaseClient,
    req: Request,
    member: MemberContext,
    typed: UnknownRecord,
) => {
    const paymentIntentId = cleanText(typed.id);
    const chargeId = cleanText(typed.one_time_charge_id);
    const charge = await fetchCharge(supabase, chargeId);
    if (!charge || cleanText(charge.organization_id) !== member.organizationId) throw new Error("Cobro no encontrado.");
    if (cleanText(charge.status) === "paid" || cleanText(charge.status) === "void") throw new Error("Este cobro ya no requiere pago.");

    await supabase.from("payment_proofs").update({ status: "under_review" }).eq("payment_intent_id", paymentIntentId).eq("status", "uploaded");
    await supabase.from("payment_intents").update({ status: "pending_review" }).eq("id", paymentIntentId);
    await supabase.from(CHARGES_TABLE).update({ status: "in_review", dunning_paused_until: null } as never)
        .eq("id", chargeId).eq("status", "pending");

    const billingContact = await resolveBillingContact(supabase, member.organizationId);
    await sendInternalPaymentAlert({
        supabase,
        req,
        event: "proof_received",
        origin: "one_time_charge",
        businessName: billingContact.organizationName,
        amountUsd: typed.total_amount_usd,
        provider: cleanText(typed.provider) || "manual_bank",
        providerReference: cleanText(typed.provider_reference),
        paymentIntentId,
        oneTimeChargeId: chargeId,
        source: "submit_recurring_for_review",
    });
    await sendBillingBestEffort({
        supabase,
        organizationId: member.organizationId,
        oneTimeChargeId: chargeId,
        cycleDueAt: cleanText(charge.due_at),
        to: billingContact.email || lowerText(member.email),
        fallbackEmail: billingContact.ownerEmail || lowerText(member.email),
        templateCode: "COB-09",
        eventCode: "proof_received",
        organizationName: billingContact.organizationName,
        amountUsd: charge.total_usd,
        idempotencyKey: `billing/proof/${paymentIntentId}/received`,
    });
    return { ok: true, status: "pending_review" };
};

// Aprobación admin de un pago recurrente: marca período 'paid' + crea tax_document + reactiva la
// suscripción si estaba suspendida por morosidad + avisa al negocio. Idempotente (intent ya aprobado).
/**
 * `approve_recurring_billing_payment` y `approve_one_time_charge_payment` responden `alreadyApproved` tanto si ESTE
 * intento ya estaba aprobado como si OTRO pago saldó el cobro, y en ese caso no tocan este intento. Las dos aprueban
 * solo mientras el cobro está sin pagar, bajo el bloqueo de sus filas, así que ningún camino aprueba un intento cuyo
 * cobro ya está pagado: si después de esa respuesta este intento no quedó `approved`, el cobro lo pagó otro pago y
 * lo cobrado aquí es un posible pago doble (Codex, PR #167).
 */
const wasSettledByAnotherPayment = async (supabase: SupabaseClient, paymentIntentId: string, result: UnknownRecord) => {
    if (result.alreadyApproved !== true) return false;
    const { data, error } = await supabase.from("payment_intents").select("status").eq("id", paymentIntentId).maybeSingle();
    if (error) throw new Error(error.message);
    return cleanText((data as UnknownRecord | null)?.status) !== "approved";
};

/** «Aprobar» en /admin: si otro pago ya saldó el cobro, este no se aprobó y hay que decirlo, no responder «aprobado». */
const requireApprovedHere = <T extends { paidByAnotherPayment: boolean }>(approval: T): T => {
    if (approval.paidByAnotherPayment) {
        throw Object.assign(
            new Error("Este cobro ya está pagado con otro pago, así que este no se aprobó. Si el negocio pagó dos veces, rechaza este y devuélvele el dinero."),
            { status: 409 },
        );
    }
    return approval;
};

const approveRecurringPayment = async (
    supabase: SupabaseClient,
    typedPayment: UnknownRecord,
    period: UnknownRecord,
    opts: { reviewerUserId?: string | null; internalComment?: string; req?: Request },
) => {
    const paymentIntentId = cleanText(typedPayment.id);
    const { data: approval, error: approvalError } = await supabase.rpc(
        "approve_recurring_billing_payment",
        {
            p_payment_intent_id: paymentIntentId,
            p_reviewer_user_id: opts.reviewerUserId ?? undefined,
            p_internal_comment: opts.internalComment || undefined,
            p_source: cleanText(typedPayment.provider) === "payphone"
                ? "payphone_recurring_single"
                : "recurring_manual",
        },
    );
    if (approvalError) throw new Error(approvalError.message);
    const result = (approval as UnknownRecord | null) ?? {};
    if (await wasSettledByAnotherPayment(supabase, paymentIntentId, result)) {
        // Este intento no se aprobó: ni «pago confirmado» al negocio ni aviso de pago a Simplia. Decide quien llama.
        return { ok: true, paymentIntentId, status: "paid_by_another_payment" as const, paidByAnotherPayment: true };
    }
    const organizationId = cleanText(result.organizationId)
        || cleanText(typedPayment.organization_id)
        || cleanText(period.organization_id);
    const billingPeriodId = cleanText(result.billingPeriodId) || cleanText(period.id);
    const cycleDueAt = cleanText(result.cycleDueAt) || cleanText(period.period_end);
    const wasDunningSuspended = result.wasDunningSuspended === true;

    // Reactiva la suscripción si el cron la había suspendido por morosidad y ya no hay impagos.
    const { error: reconcileError } = await supabase.rpc("suspend_overdue_subscriptions");
    if (reconcileError) throw new Error(reconcileError.message);
    // «Servicio activo nuevamente» solo si de verdad se reactivó: con otra deuda vencida sigue suspendido.
    const confirmation = paymentConfirmationTemplate(
        wasDunningSuspended,
        wasDunningSuspended ? await subscriptionStatusAfterReconcile(supabase, organizationId) : null,
    );

    const billingContact = await resolveBillingContact(supabase, organizationId);
    await sendBillingBestEffort({
        supabase,
        organizationId,
        billingPeriodId,
        cycleDueAt,
        to: billingContact.email,
        fallbackEmail: billingContact.ownerEmail,
        templateCode: confirmation.templateCode,
        eventCode: confirmation.eventCode,
        stillSuspended: confirmation.stillSuspended,
        organizationName: billingContact.organizationName,
        amountUsd: result.totalAmountUsd ?? typedPayment.total_amount_usd ?? period.total_amount_usd,
        idempotencyKey: `billing/payment/${paymentIntentId}/approved`,
    });

    // Un segundo retorno del mismo pago no repite el aviso a Simplia (el correo al negocio ya es idempotente).
    if (result.alreadyApproved !== true) await sendInternalPaymentAlert({
        supabase,
        req: opts.req,
        event: "payment_confirmed",
        origin: "recurring",
        businessName: billingContact.organizationName,
        amountUsd: result.totalAmountUsd ?? typedPayment.total_amount_usd ?? period.total_amount_usd,
        provider: cleanText(typedPayment.provider),
        providerReference: cleanText(typedPayment.provider_reference),
        externalTransactionId: cleanText(typedPayment.external_transaction_id),
        paymentIntentId,
        billingPeriodId,
        source: cleanText(typedPayment.provider) === "payphone" ? "payphone_recurring_single" : "recurring_manual",
    });

    return { ok: true, paymentIntentId, status: "approved" as const, paidByAnotherPayment: false };
};

const requireCollectionFeature = async (supabase: SupabaseClient, key: string) => {
    const settings = await getSettings(supabase, ["billing_collection_features"]);
    const features = (settings.get("billing_collection_features") ?? {}) as UnknownRecord;
    if (features[key] !== true) {
        throw Object.assign(new Error(`La función ${key} todavía no está habilitada en producción.`), { status: 503 });
    }
    return features;
};

const prepareRecurringPayphonePayment = async (
    supabase: SupabaseClient,
    req: Request,
    member: { organizationId: string },
    body: UnknownRecord,
) => {
    await requireCollectionFeature(supabase, "payphone_single_charge_enabled");
    if (!cleanText(Deno.env.get("PAYPHONE_PROXY_URL")) || !cleanText(Deno.env.get("PAYPHONE_PROXY_SECRET"))) {
        throw Object.assign(new Error("El pago mensual PayPhone requiere el proxy ecuatoriano verificado."), { status: 503 });
    }
    const billingPeriodId = cleanText(body.billingPeriodId);
    if (!billingPeriodId) throw new Error("billingPeriodId es obligatorio.");
    const { data: period } = await supabase
        .from("organization_billing_periods")
        .select("*")
        .eq("id", billingPeriodId)
        .eq("organization_id", member.organizationId)
        .maybeSingle();
    if (!period || cleanText((period as UnknownRecord).payment_status) !== "pending") {
        throw new Error("El período no existe o ya está pagado.");
    }
    // La misma regla que la Cajita: un pago en revisión bloquea; cualquier otro abierto se reemplaza. Se buscan todos
    // los abiertos del índice único: sin `requires_information` ni `rejected`, el alta chocaba con él (Codex, PR #167).
    const openPayment = await openRecurringIntentFor(supabase, billingPeriodId);
    if (openPayment && (CARD_START_BLOCKING_STATUSES as readonly string[]).includes(cleanText(openPayment.status))) {
        throw new Error("Ya existe un comprobante en proceso para este período.");
    }

    const reference = paymentReference();
    const typedPeriod = period as UnknownRecord;
    const total = asNumber(typedPeriod.total_amount_usd);
    const { subtotalUsd: subtotal, taxUsd: tax } = sharedSplitIvaFromTotal(total, await resolveIvaRate(supabase));
    const { storeId } = payphoneEnv();
    const appBaseUrl = publicOrigin(req);
    if (!appBaseUrl) throw new Error("No se pudo determinar la URL de retorno.");
    const responseUrl = `${appBaseUrl}/ajustes/facturacion?payphone_return=1&billingPeriodId=${encodeURIComponent(billingPeriodId)}`;
    const prepared = await payphonePrepare({
        ...payphoneAmounts(tax, total, 0.15),
        clientTransactionId: reference,
        storeId,
        currency: "USD",
        reference: `SimpliaLeads mensualidad ${cleanText(typedPeriod.plan_code)}`.slice(0, 100),
        responseUrl,
        cancellationUrl: responseUrl,
    });
    const redirectUrl = cleanText(prepared.payWithCard) || cleanText(prepared.payWithPayPhone);
    if (!redirectUrl) throw new Error("PayPhone no devolvió una URL de pago.");

    // Solo se cancela lo que sigue sin pagar: si el intento anterior se aprobó mientras tanto, no se pisa.
    const { error: cancelError } = await supabase.from("payment_intents")
        .update({ status: "canceled" })
        .eq("billing_period_id", billingPeriodId)
        .in("status", [...UNPAID_CARD_INTENT_STATUSES]);
    if (cancelError) throw new Error(cancelError.message);
    const { data: created, error } = await supabase.from("payment_intents").insert({
        billing_period_id: billingPeriodId,
        organization_id: member.organizationId,
        provider: "payphone",
        status: "awaiting_payment",
        provider_reference: reference,
        currency: "USD",
        amount_subtotal_usd: subtotal,
        tax_usd: tax,
        total_amount_usd: total,
        due_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        metadata: {
            source: "payphone_recurring_single",
            payphone_payment_id: cleanText(prepared.paymentId),
            server_confirmation_required: true,
        },
    }).select("id").single();
    if (error) {
        if (isUniqueViolation(error)) throw new Error("Ya hay un pago abierto para este cobro. Actualiza la página e inténtalo de nuevo.");
        throw new Error(error.message);
    }
    return {
        ok: true,
        paymentIntentId: cleanText((created as UnknownRecord).id),
        redirectUrl,
        clientTransactionId: reference,
    };
};

const confirmRecurringPayphonePayment = async (
    supabase: SupabaseClient,
    req: Request,
    member: { organizationId: string },
    body: UnknownRecord,
) => {
    // Sin el interruptor `payphone_single_charge_enabled`: frena los pagos nuevos (prepare), no la confirmación de uno
    // ya pagado, que PayPhone reversaría a los 5 minutos (Codex, PR #167).
    if (!cleanText(Deno.env.get("PAYPHONE_PROXY_URL")) || !cleanText(Deno.env.get("PAYPHONE_PROXY_SECRET"))) {
        throw Object.assign(new Error("No se puede confirmar PayPhone sin el proxy ecuatoriano."), { status: 503 });
    }
    const transactionId = cleanText(body.id ?? body.transactionId);
    const clientTxId = cleanText(body.clientTransactionId ?? body.clientTxId);
    if (!transactionId || !clientTxId) throw new Error("Faltan id y clientTransactionId de PayPhone.");
    const { data: payment, error } = await supabase
        .from("payment_intents")
        .select("*, organization_billing_periods(*)")
        .eq("provider", "payphone")
        .eq("provider_reference", clientTxId)
        .eq("organization_id", member.organizationId)
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (!payment) throw new Error("No existe el pago recurrente PayPhone.");
    const typed = payment as UnknownRecord;
    const period = typed.organization_billing_periods as UnknownRecord | undefined;
    if (!period) throw new Error("El pago no tiene período recurrente.");
    if (cleanText(typed.status) === "approved") {
        return { ok: true, paymentStatus: "approved", billingPeriodId: period.id };
    }

    const confirm = await payphoneConfirm(transactionId, clientTxId);
    const approved = asNumber(confirm.statusCode) === 3 || lowerText(confirm.transactionStatus) === "approved";
    const externalId = cleanText(confirm.transactionId) || transactionId;
    const metadata = toJson({ ...((typed.metadata as UnknownRecord | undefined) ?? {}), payphone_confirm: confirm, verified_by: "server" });
    if (!approved) {
        // Nunca sobre una aprobación: otro retorno de esta misma transacción pudo aprobarla mientras se esperaba a
        // PayPhone, y un segundo Confirm no siempre responde «aprobado» (Codex, PR #167).
        const { data: rejectedRows, error: rejectError } = await supabase.from("payment_intents").update({
            status: "rejected",
            rejected_at: new Date().toISOString(),
            external_transaction_id: externalId,
            metadata,
        }).eq("id", cleanText(typed.id)).neq("status", "approved").select("id");
        if (rejectError) throw new Error(rejectError.message);
        if (!(rejectedRows ?? []).length) return { ok: true, paymentStatus: "approved", billingPeriodId: period.id };
        await Promise.all([
            supabase.from("billing_charge_attempts").upsert({
                organization_id: member.organizationId,
                billing_period_id: cleanText(period.id),
                payment_intent_id: cleanText(typed.id),
                attempt_number: 0,
                scheduled_for: cleanText(typed.created_at) || new Date().toISOString(),
                executed_at: new Date().toISOString(),
                result: "declined",
                failure_class: "unknown",
                provider_code: cleanText(confirm.statusCode),
                provider_reference: externalId,
                metadata: toJson({ payphone_confirm: confirm, automatic_retry_enabled: false }),
            }, { onConflict: "billing_period_id,attempt_number" }),
        ]);
        return { ok: true, paymentStatus: "rejected", billingPeriodId: period.id };
    }

    await Promise.all([
        supabase.from("payment_intents").update({
            external_transaction_id: externalId,
            metadata,
        }).eq("id", cleanText(typed.id)),
        supabase.from("billing_charge_attempts").upsert({
            organization_id: member.organizationId,
            billing_period_id: cleanText(period.id),
            payment_intent_id: cleanText(typed.id),
            attempt_number: 0,
            scheduled_for: cleanText(typed.created_at) || new Date().toISOString(),
            executed_at: new Date().toISOString(),
            result: "succeeded",
            provider_reference: externalId,
            metadata: toJson({ payphone_confirm: confirm, verified_by: "server" }),
        }, { onConflict: "billing_period_id,attempt_number" }),
    ]);
    const approval = await approveRecurringPayment(supabase, { ...typed, external_transaction_id: externalId, metadata }, period, {
        reviewerUserId: null,
        internalComment: `PayPhone confirmado server-side. Tx ${externalId}.`,
        req,
    });
    if (approval.paidByAnotherPayment) {
        // Otro pago saldó la mensualidad mientras se esperaba a PayPhone: esta tarjeta es un posible pago doble.
        const previous = (typed.metadata as UnknownRecord | undefined) ?? {};
        const { error: doubleError } = await supabase.from("payment_intents").update({
            metadata: toJson({ ...previous, payphone_confirm: confirm, verified_by: "server", possible_double_payment: true }),
        }).eq("id", cleanText(typed.id));
        if (doubleError) throw new Error(doubleError.message);
        if (previous.possible_double_payment !== true) {
            await cardAlert({
                supabase,
                kind: "double_payment",
                businessName: (await resolveBillingContact(supabase, member.organizationId)).organizationName,
                label: `mensualidad ${cleanText(period.plan_code)}`,
                amountUsd: typed.total_amount_usd,
                paymentIntentId: cleanText(typed.id),
                providerReference: clientTxId,
                transactionId: externalId,
                expectedUsd: typed.total_amount_usd,
            });
        }
        return { ok: true, paymentStatus: "already_paid", billingPeriodId: period.id };
    }
    return { ok: true, paymentStatus: "approved", billingPeriodId: period.id };
};

const adminPauseBillingDunning = async (
    supabase: SupabaseClient,
    reviewerUserId: string,
    body: UnknownRecord,
) => {
    const billingPeriodId = cleanText(body.billingPeriodId);
    const reason = cleanText(body.reason);
    const durationDays = Math.floor(asNumber(body.durationDays));
    if (!billingPeriodId) throw new Error("billingPeriodId es obligatorio.");
    if (reason.length < 3) throw new Error("El motivo de la pausa es obligatorio.");
    if (durationDays < 1 || durationDays > 30) throw new Error("La pausa debe durar entre 1 y 30 días.");
    const { data: period } = await supabase
        .from("organization_billing_periods")
        .select("id,organization_id,payment_status")
        .eq("id", billingPeriodId)
        .maybeSingle();
    if (!period || cleanText((period as UnknownRecord).payment_status) !== "pending") {
        throw new Error("Solo se puede pausar un período pendiente.");
    }
    await supabase
        .from("billing_dunning_holds")
        .update({
            status: "released",
            released_at: new Date().toISOString(),
            released_by: reviewerUserId,
            release_reason: "Reemplazada por una nueva pausa administrativa.",
        })
        .eq("billing_period_id", billingPeriodId)
        .eq("hold_type", "manual_admin")
        .eq("status", "active");
    const startsAt = new Date();
    const { data: hold, error } = await supabase.from("billing_dunning_holds").insert({
        organization_id: cleanText((period as UnknownRecord).organization_id),
        billing_period_id: billingPeriodId,
        hold_type: "manual_admin",
        reason,
        starts_at: startsAt.toISOString(),
        expires_at: new Date(startsAt.getTime() + durationDays * 86_400_000).toISOString(),
        created_by: reviewerUserId,
    }).select("*").single();
    if (error) throw new Error(error.message);
    return { ok: true, hold };
};

const adminResumeBillingDunning = async (
    supabase: SupabaseClient,
    reviewerUserId: string,
    body: UnknownRecord,
) => {
    const billingPeriodId = cleanText(body.billingPeriodId);
    const reason = cleanText(body.reason);
    if (!billingPeriodId) throw new Error("billingPeriodId es obligatorio.");
    if (reason.length < 3) throw new Error("El motivo de reanudación es obligatorio.");
    const { data, error } = await supabase
        .from("billing_dunning_holds")
        .update({
            status: "released",
            released_at: new Date().toISOString(),
            released_by: reviewerUserId,
            release_reason: reason,
        })
        .eq("billing_period_id", billingPeriodId)
        .eq("hold_type", "manual_admin")
        .eq("status", "active")
        .select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("No existe una pausa administrativa activa para reanudar.");
    await supabase.rpc("suspend_overdue_subscriptions");
    return { ok: true, releasedCount: data?.length ?? 0 };
};

const adminListCollectionCases = async (supabase: SupabaseClient) => {
    const { data, error } = await supabase
        .from("billing_collection_cases")
        .select("*, organizations(name), organization_billing_periods(period_start,period_end,total_amount_usd,payment_status), billing_collection_case_notes(id,note,author_id,created_at)")
        .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return { ok: true, items: data ?? [] };
};

const adminUpdateCollectionCase = async (
    supabase: SupabaseClient,
    reviewerUserId: string,
    body: UnknownRecord,
) => {
    const caseId = cleanText(body.caseId);
    const status = cleanText(body.status);
    const note = cleanText(body.note);
    const assignToSelf = body.assignToSelf === true;
    if (!caseId) throw new Error("caseId es obligatorio.");
    if (status && !["open", "in_progress", "resolved", "dismissed"].includes(status)) {
        throw new Error("Estado de caso inválido.");
    }
    if (!status && !note && !assignToSelf) throw new Error("No hay cambios para guardar.");
    if (["resolved", "dismissed"].includes(status) && note.length < 3) {
        throw new Error("La resolución o descarte exige una nota auditable.");
    }

    const patch: CollectionCaseUpdate = {};
    if (status) {
        patch.status = status;
        patch.resolved_at = ["resolved", "dismissed"].includes(status) ? new Date().toISOString() : null;
        if (["resolved", "dismissed"].includes(status)) patch.resolution = note;
    }
    if (assignToSelf) patch.assigned_to = reviewerUserId;

    if (Object.keys(patch).length) {
        const { error } = await supabase.from("billing_collection_cases").update(patch).eq("id", caseId);
        if (error) throw new Error(error.message);
    }
    if (note) {
        const { error } = await supabase.from("billing_collection_case_notes").insert({
            collection_case_id: caseId,
            author_id: reviewerUserId,
            note,
        });
        if (error) throw new Error(error.message);
    }
    return { ok: true };
};

// ============================================================
// Customer invoice / comprobante de cobro (WS3). See
// docs/billing/FACTURACION_AL_CLIENTE.md. The tax_documents row is the same
// one create_invoice_for_billing_period()/approve_recurring_billing_payment()
// (20260807140000_customer_invoice_documents.sql) write — this layer only
// assembles the view model (via buildInvoiceViewModel, the same function the
// frontend dialog calls) and lazily renders/stores the PDF.
// ============================================================

const invoiceSellerSnapshot = async (supabase: SupabaseClient) => {
    const settings = await getSettings(supabase, ["invoice_seller"]);
    const seller = (settings.get("invoice_seller") ?? {}) as UnknownRecord;
    return {
        legalName: cleanText(seller.legal_name) || "SIMPLIA SERVICIOS S.A.S.",
        taxId: cleanText(seller.tax_id) || "1793224254001",
        taxIdCountry: cleanText(seller.tax_id_country) || "EC",
        address: cleanText(seller.address) || null,
        email: cleanText(seller.email) || null,
        phone: cleanText(seller.phone) || null,
    };
};

const invoiceViewModelFromDocRow = async (supabase: SupabaseClient, doc: UnknownRecord) => {
    let period = {
        planName: "SimpliaLeads",
        basePriceUsd: asNumber(doc.total_usd),
        extraLeads: 0,
        extraLeadPriceUsd: 0,
        extraLeadsAmountUsd: 0,
        extraWhatsappMessages: 0,
        extraWhatsappMessagePriceUsd: 0,
        extraWhatsappAmountUsd: 0,
        discount: null as { code: string; amountUsd: number } | null,
    };
    let paymentStatus: "pending" | "paid" | "waived" = "pending";
    // Pago inicial con descuento (2026-10-26): el documento guarda el total de lista y el
    // descuento en metadata.discount, así la factura muestra el precio real tachado y $0.
    const docDiscount = ((doc.metadata ?? {}) as UnknownRecord).discount as UnknownRecord | undefined;
    if (docDiscount && asNumber(docDiscount.discount_amount_usd) > 0 && cleanText(docDiscount.code)) {
        period.basePriceUsd = asNumber(docDiscount.list_total_usd);
        period.discount = { code: cleanText(docDiscount.code), amountUsd: asNumber(docDiscount.discount_amount_usd) };
    }

    if (cleanText(doc.billing_period_id)) {
        const { data: periodRow } = await supabase
            .from("organization_billing_periods")
            .select("plan_code, plan_snapshot, base_price_usd, list_total_usd, discount_amount_usd, discount_code, extra_leads, extra_lead_price_usd, extras_amount_usd, extra_whatsapp_messages, extra_whatsapp_message_price_usd, whatsapp_extras_amount_usd, payment_status")
            .eq("id", cleanText(doc.billing_period_id))
            .maybeSingle();
        if (periodRow) {
            const p = periodRow as UnknownRecord;
            const snapshot = (p.plan_snapshot ?? {}) as UnknownRecord;
            const extrasAmount = asNumber(p.extras_amount_usd);
            const whatsappAmount = asNumber(p.whatsapp_extras_amount_usd);
            // Descuento: columnas nuevas (2026-10-26) o, en periodos anteriores con
            // FUNDADOR15, el plan_snapshot. Con descuento la línea del plan va a precio de lista.
            const discountAmount = asNumber(p.discount_amount_usd) || asNumber(snapshot.recurring_discount_amount_usd);
            const discountCode = cleanText(p.discount_code) || cleanText(snapshot.discount_code);
            const hasDiscount = discountAmount > 0 && Boolean(discountCode);
            const listTotal = asNumber(p.list_total_usd);
            const listBase = listTotal > 0
                ? money(listTotal - extrasAmount - whatsappAmount)
                : asNumber(snapshot.list_base_price_usd) || money(asNumber(p.base_price_usd) + discountAmount);
            period = {
                planName: cleanText(p.plan_code) || "SimpliaLeads",
                basePriceUsd: hasDiscount ? listBase : asNumber(p.base_price_usd),
                extraLeads: asNumber(p.extra_leads),
                extraLeadPriceUsd: asNumber(p.extra_lead_price_usd),
                extraLeadsAmountUsd: extrasAmount,
                extraWhatsappMessages: asNumber(p.extra_whatsapp_messages),
                extraWhatsappMessagePriceUsd: asNumber(p.extra_whatsapp_message_price_usd),
                extraWhatsappAmountUsd: whatsappAmount,
                discount: hasDiscount ? { code: discountCode, amountUsd: discountAmount } : null,
            };
            const status = cleanText(p.payment_status);
            paymentStatus = (status === "paid" || status === "waived" ? status : "pending") as typeof paymentStatus;
        }
    } else if (cleanText(doc.one_time_charge_id)) {
        // Segunda cuota del onboarding: el documento solo existe una vez aprobado el pago.
        period.planName = "Onboarding SimpliaLeads";
        const charge = await fetchCharge(supabase, cleanText(doc.one_time_charge_id));
        paymentStatus = cleanText(charge?.status) === "paid" ? "paid" : "pending";
    } else if (cleanText(doc.checkout_intent_id)) {
        const { data: checkoutRow } = await supabase
            .from("checkout_intents")
            .select("plan_name_snapshot")
            .eq("id", cleanText(doc.checkout_intent_id))
            .maybeSingle();
        if (checkoutRow) period.planName = cleanText((checkoutRow as UnknownRecord).plan_name_snapshot) || "SimpliaLeads";
        if (cleanText(doc.payment_intent_id)) {
            const { data: paymentRow } = await supabase
                .from("payment_intents").select("status").eq("id", cleanText(doc.payment_intent_id)).maybeSingle();
            paymentStatus = cleanText((paymentRow as UnknownRecord | null)?.status) === "approved" ? "paid" : "pending";
        }
    }

    // El emisor congelado al crear la factura (camelCase o snake_case, según quién la creó), completado campo por
    // campo con el de hoy solo donde no tiene dato (_shared/invoice-seller.ts).
    const sellerSnapshot = sellerFromSnapshot(doc.seller_snapshot, await invoiceSellerSnapshot(supabase));

    const ivaRate = await resolveIvaRate(supabase);

    return buildInvoiceViewModel({
        document: {
            invoiceNumber: cleanText(doc.invoice_number),
            issueDate: cleanText(doc.issue_date) || null,
            dueDate: cleanText(doc.due_date) || null,
            periodStart: cleanText(doc.period_start) || null,
            periodEnd: cleanText(doc.period_end) || null,
            concept: cleanText(doc.concept),
            planCode: period.planName,
            currency: cleanText(doc.currency) || "USD",
            totalUsd: asNumber(doc.total_usd),
            paymentStatus,
            sriDocumentNumber: cleanText(doc.document_number) || null,
            sriAuthorizationNumber: cleanText(doc.sri_authorization_number) || null,
        },
        seller: sellerSnapshot,
        customer: {
            legalName: cleanText(doc.customer_name),
            taxId: cleanText(doc.customer_tax_id || doc.customer_ruc),
            taxIdCountry: cleanText(doc.customer_tax_id_country) || "EC",
            address: cleanText(doc.customer_address) || null,
            email: cleanText(doc.customer_email) || null,
        },
        period,
        ivaRate,
    });
};

const listMyInvoices = async (supabase: SupabaseClient, member: { organizationId: string }) => {
    const { data, error } = await supabase
        .from("tax_documents")
        .select("*, organization_billing_periods(payment_status)")
        .eq("organization_id", member.organizationId)
        .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return {
        ok: true,
        invoices: ((data ?? []) as UnknownRecord[]).map((row) => {
            const stage = cleanText(row.document_number) || cleanText(row.sri_authorization_number) ? "invoice" : "receipt";
            const period = row.organization_billing_periods as UnknownRecord | null;
            return {
                id: cleanText(row.id),
                invoiceNumber: cleanText(row.invoice_number),
                stage,
                title: stage === "invoice" ? "Factura" : "Comprobante de cobro",
                issueDate: row.issue_date ?? null,
                dueDate: row.due_date ?? null,
                concept: cleanText(row.concept),
                totalUsd: asNumber(row.total_usd),
                status: cleanText(row.status),
                paymentStatus: cleanText(period?.payment_status) || (cleanText(row.one_time_charge_id) ? "paid" : null),
                hasPdf: Boolean(cleanText(row.pdf_storage_path)),
            };
        }),
    };
};

const findMyTaxDocument = async (supabase: SupabaseClient, organizationId: string, invoiceId: string) => {
    const { data: doc, error } = await supabase
        .from("tax_documents").select("*")
        .eq("id", invoiceId).eq("organization_id", organizationId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!doc) throw new Error("El comprobante no existe.");
    return doc as UnknownRecord;
};

const getMyInvoice = async (supabase: SupabaseClient, member: { organizationId: string }, body: UnknownRecord) => {
    const invoiceId = cleanText(body.invoiceId);
    if (!invoiceId) throw new Error("invoiceId es obligatorio.");
    const doc = await findMyTaxDocument(supabase, member.organizationId, invoiceId);
    return { ok: true, invoice: await invoiceViewModelFromDocRow(supabase, doc) };
};

/**
 * Renders (only if not already stored) and returns a signed URL for the PDF.
 * `expiresInSeconds` defaults to 10 min (the portal/dashboard case, where the
 * caller reopens the link on demand); the initial-payment receipt email uses
 * a much longer window since the customer may not open the email right away
 * and has no account yet to re-request the link from.
 */
const ensureInvoicePdf = async (supabase: SupabaseClient, doc: UnknownRecord, expiresInSeconds = 60 * 10): Promise<string> => {
    let storagePath = cleanText(doc.pdf_storage_path);
    if (!storagePath) {
        const viewModel = await invoiceViewModelFromDocRow(supabase, doc);
        const bytes = renderInvoicePdf(viewModel);
        storagePath = `${cleanText(doc.organization_id)}/${cleanText(doc.id)}.pdf`;
        const { error: uploadError } = await supabase.storage.from("tax-documents").upload(storagePath, bytes, {
            contentType: "application/pdf",
            upsert: true,
        });
        if (uploadError) throw new Error(uploadError.message);
        const { error: updateError } = await supabase
            .from("tax_documents").update({ pdf_storage_path: storagePath }).eq("id", cleanText(doc.id));
        if (updateError) throw new Error(updateError.message);
        doc.pdf_storage_path = storagePath;
    }
    const { data: signed, error: signError } = await supabase.storage.from("tax-documents").createSignedUrl(storagePath, expiresInSeconds);
    if (signError) throw new Error(signError.message);
    return cleanText(signed?.signedUrl);
};

const getMyInvoicePdf = async (supabase: SupabaseClient, member: { organizationId: string }, body: UnknownRecord) => {
    const invoiceId = cleanText(body.invoiceId);
    if (!invoiceId) throw new Error("invoiceId es obligatorio.");
    const doc = await findMyTaxDocument(supabase, member.organizationId, invoiceId);
    const url = await ensureInvoicePdf(supabase, doc);
    return { ok: true, url, fileName: `${cleanText(doc.invoice_number) || "comprobante"}.pdf`, expiresInSeconds: 600 };
};

// Portal /admin (platform_admin): mismo helper ensureInvoicePdf que ya usa el cliente vía
// get_my_invoice_pdf, sin el filtro por organization_id — un platform_admin puede ver el PDF
// de cualquier negocio. Hasta ahora /admin sólo veía datos tabulares (concepto/estado/total)
// de tax_documents, nunca el PDF en sí.
const adminGetInvoicePdf = async (supabase: SupabaseClient, body: UnknownRecord) => {
    const taxDocumentId = cleanText(body.taxDocumentId);
    if (!taxDocumentId) throw new Error("taxDocumentId es obligatorio.");
    const { data: doc, error } = await supabase.from("tax_documents").select("*").eq("id", taxDocumentId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!doc) throw new Error("El comprobante no existe.");
    const typedDoc = doc as UnknownRecord;
    const url = await ensureInvoicePdf(supabase, typedDoc);
    return { ok: true, url, fileName: `${cleanText(typedDoc.invoice_number) || "comprobante"}.pdf`, expiresInSeconds: 600 };
};

// Cron (billing-generate-invoices, 05:20 UTC): renders/stores pending PDFs
// and emails the ones tied to a billing period. Batched (default 25) so a
// slow render never risks the function's wall clock; `remaining` tells the
// caller whether another pass is still needed. A Resend outage here can
// never block close_due_billing_periods() — invoice CREATION already
// happened synchronously at period close; this only catches PDF/email
// stragglers.
const generatePendingInvoices = async (supabase: SupabaseClient, body: UnknownRecord) => {
    const limit = Math.min(100, Math.max(1, asNumber(body.limit, 25)));
    const dryRun = body.dryRun === true;
    const appBaseUrl = resolveAppBaseUrl();

    const { data: pendingDocs, error } = await supabase
        .from("tax_documents")
        .select("*, organizations(name)")
        .is("pdf_storage_path", null)
        .order("created_at", { ascending: true })
        .limit(limit);
    if (error) throw new Error(error.message);

    let generated = 0;
    let emailed = 0;
    const errors: string[] = [];

    for (const row of (pendingDocs ?? []) as UnknownRecord[]) {
        try {
            if (dryRun) {
                generated += 1;
                continue;
            }
            await ensureInvoicePdf(supabase, row);
            generated += 1;

            if (cleanText(row.billing_period_id) && !cleanText(row.emailed_at)) {
                const { data: profile } = await supabase
                    .from("organization_billing_profiles")
                    .select("billing_email")
                    .eq("organization_id", cleanText(row.organization_id))
                    .maybeSingle();
                const recipient = cleanText((profile as UnknownRecord | null)?.billing_email) || cleanText(row.customer_email);
                if (recipient) {
                    const rendered = renderInvoiceAvailableEmail({
                        organizationName: cleanText((row.organizations as UnknownRecord | null)?.name),
                        invoiceNumber: cleanText(row.invoice_number),
                        amountDueUsd: asNumber(row.total_usd),
                        dueDate: cleanText(row.due_date) || null,
                        appBaseUrl,
                    });
                    await sendAuditedBillingEmail({
                        supabase,
                        organizationId: cleanText(row.organization_id),
                        billingPeriodId: cleanText(row.billing_period_id),
                        cycleDueAt: cleanText(row.due_date) || new Date().toISOString(),
                        eventCode: "invoice_available",
                        templateCode: "COB-14",
                        recipientEmail: recipient,
                        subject: rendered.subject,
                        html: rendered.html,
                        idempotencyKey: `invoice-available:${cleanText(row.id)}`,
                    });
                    await supabase
                        .from("tax_documents").update({ emailed_at: new Date().toISOString() }).eq("id", cleanText(row.id));
                    emailed += 1;
                }
            }
        } catch (docError) {
            errors.push(`${cleanText(row.id)}: ${errorMessage(docError)}`);
        }
    }

    const { count: remaining } = await supabase
        .from("tax_documents")
        .select("id", { count: "exact", head: true })
        .is("pdf_storage_path", null);

    return { ok: true, generated, emailed, skipped: errors.length, remaining: remaining ?? 0, errors };
};

// ============================================================================================
// COBROS ÚNICOS: SEGUNDA CUOTA DEL ONBOARDING (cobrada desde /admin) Y TARJETA DE LOS MIEMBROS
// (docs/payments-qa/SEGUNDA_CUOTA_Y_TARJETA_DE_MIEMBROS.md)
//
// Un cobro único (`organization_one_time_charges`) es el tercer origen de un `payment_intents`: reutiliza el
// comprobante, la revisión, la factura y el correo del cobro recurrente. El MONTO lo calcula siempre el servidor
// (foto del checkout o el período), nunca llega del navegador.
// ============================================================================================
type MemberContext = { organizationId: string; userId: string; email: string; viaAdminView?: boolean };

const CHARGES_TABLE = "organization_one_time_charges" as never;
const OPEN_INTENT_STATUSES = ["created", "awaiting_payment", "proof_uploaded", "pending_review", "requires_information", "rejected"];
const ONE_TIME_CHARGE_DUE_DAYS = 7;
const CARD_INTENT_TTL_MS = 60 * 60 * 1000;

const fetchCharge = async (supabase: SupabaseClient, chargeId: string, organizationId?: string): Promise<UnknownRecord | null> => {
    let query = supabase.from(CHARGES_TABLE).select("*").eq("id", chargeId);
    if (organizationId) query = query.eq("organization_id", organizationId);
    const { data, error } = await query.maybeSingle();
    if (error) throw new Error((error as { message: string }).message);
    return (data as unknown as UnknownRecord | null) ?? null;
};

const listChargesFor = async (supabase: SupabaseClient, organizationId: string): Promise<UnknownRecord[]> => {
    const { data, error } = await supabase
        .from(CHARGES_TABLE).select("*")
        .eq("organization_id", organizationId)
        .order("issued_at", { ascending: false });
    if (error) throw new Error((error as { message: string }).message);
    return ((data ?? []) as unknown as UnknownRecord[]);
};

const chargeWithState = (charge: UnknownRecord) => ({ ...charge, displayState: oneTimeChargeDisplayState({ status: charge.status, due_at: charge.due_at }) });

const openIntentForCharge = async (supabase: SupabaseClient, chargeId: string): Promise<UnknownRecord | null> => {
    const { data } = await supabase
        .from("payment_intents").select("*")
        .eq("one_time_charge_id" as never, chargeId)
        .in("status", OPEN_INTENT_STATUSES)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
    return (data as UnknownRecord | null) ?? null;
};

const isUniqueViolation = (error: { code?: string; message?: string } | null) =>
    Boolean(error && (error.code === "23505" || cleanText(error.message).includes("duplicate key")));

// Solo el propietario o un administrador del negocio paga; en «Entrar como administrador» entra Simplia.
const requireBillingManager = async (supabase: SupabaseClient, member: MemberContext) => {
    if (member.viaAdminView) return;
    const { data } = await supabase
        .from("organization_members").select("role")
        .eq("user_id", member.userId).eq("organization_id", member.organizationId).eq("status", "active")
        .maybeSingle();
    const role = cleanText((data as UnknownRecord | null)?.role);
    if (role !== "company_owner" && role !== "company_admin") {
        throw Object.assign(new Error("Solo el propietario o un administrador del negocio puede pagar."), { status: 403 });
    }
};

// ---- /admin: segunda cuota del onboarding --------------------------------------------------

const loadSourceCheckout = async (supabase: SupabaseClient, organizationId: string): Promise<UnknownRecord | null> => {
    const { data: subscription } = await supabase
        .from("organization_subscriptions").select("source_checkout_intent_id")
        .eq("organization_id", organizationId).maybeSingle();
    const sourceId = cleanText((subscription as UnknownRecord | null)?.source_checkout_intent_id);
    const columns = "id,status,onboarding_fee_snapshot,onboarding_fee_option_code,business_name";
    if (sourceId) {
        const { data } = await supabase.from("checkout_intents").select(columns).eq("id", sourceId).maybeSingle();
        if (data) return data as unknown as UnknownRecord;
    }
    const { data } = await supabase
        .from("checkout_intents").select(columns)
        .eq("organization_id", organizationId)
        .in("status", ["approved", "converted"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
    return (data as unknown as UnknownRecord | null) ?? null;
};

const buildSecondInstallmentOverview = async (supabase: SupabaseClient, organizationId: string) => {
    const [{ data: organization }, checkout, ivaRate, charges, billingContact] = await Promise.all([
        supabase.from("organizations").select("id,name").eq("id", organizationId).maybeSingle(),
        loadSourceCheckout(supabase, organizationId),
        resolveIvaRate(supabase),
        listChargesFor(supabase, organizationId),
        resolveBillingContact(supabase, organizationId),
    ]);
    if (!organization) throw new Error("El negocio no existe.");
    const quote = resolveSecondInstallment({
        checkoutStatus: checkout?.status,
        onboardingFeeSnapshot: checkout?.onboarding_fee_snapshot ?? null,
        ivaRate,
    });
    const chargeIds = charges.map((charge) => cleanText(charge.id));
    const [{ data: intents }, { data: deliveries }] = chargeIds.length
        ? await Promise.all([
            supabase.from("payment_intents")
                .select("*")
                .in("one_time_charge_id" as never, chargeIds).order("created_at", { ascending: false }),
            supabase.from("billing_notification_deliveries")
                .select("*")
                .in("one_time_charge_id" as never, chargeIds).order("scheduled_for", { ascending: false }),
        ])
        : [{ data: [] as UnknownRecord[] }, { data: [] as UnknownRecord[] }];
    const history: UnknownRecord[] = charges.map((charge) => ({
        ...chargeWithState(charge),
        payments: ((intents ?? []) as unknown as UnknownRecord[]).filter((row) => cleanText(row.one_time_charge_id) === cleanText(charge.id)),
        notifications: ((deliveries ?? []) as unknown as UnknownRecord[]).filter((row) => cleanText(row.one_time_charge_id) === cleanText(charge.id)),
    }));
    const liveCharge = history.find((charge) => cleanText(charge.status) !== "void") ?? null;
    return {
        organizationId,
        organizationName: cleanText((organization as UnknownRecord).name),
        applies: quote.applies,
        reason: quote.applies ? null : quote.reason,
        message: quote.applies ? null : secondInstallmentSkipMessage(quote.reason),
        quote: quote.applies
            ? { subtotalUsd: quote.subtotalUsd, taxUsd: quote.taxUsd, totalUsd: quote.totalUsd, plusIva: quote.plusIva, ivaRate: quote.ivaRate }
            : null,
        dueDays: ONE_TIME_CHARGE_DUE_DAYS,
        recipientEmail: billingContact.email || null,
        charge: liveCharge,
        history,
        canSend: quote.applies && !liveCharge,
    };
};

const getOnboardingSecondInstallment = async (supabase: SupabaseClient, body: UnknownRecord) => {
    const organizationId = cleanText(body.organizationId);
    if (!organizationId) throw new Error("organizationId es obligatorio.");
    return { ok: true, ...(await buildSecondInstallmentOverview(supabase, organizationId)) };
};

const sendOnboardingSecondInstallment = async (
    supabase: SupabaseClient,
    profile: { userId: string },
    req: Request,
    body: UnknownRecord,
) => {
    const organizationId = cleanText(body.organizationId);
    const stepUpChallengeId = cleanText(body.stepUpChallengeId);
    if (!organizationId) throw new Error("organizationId es obligatorio.");
    if (!stepUpChallengeId) throw new Error("Falta la reautenticación reforzada para esta acción.");
    await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, {
        actionType: "send_onboarding_second_installment",
        resourceType: "organization",
        resourceId: organizationId,
        payload: { organizationId },
    });

    const overview = await buildSecondInstallmentOverview(supabase, organizationId);
    if (overview.charge) {
        const status = cleanText(overview.charge.status);
        if (status === "paid") throw new Error("La segunda cuota de este negocio ya está pagada.");
        return { ok: true, alreadyIssued: true, created: false, charge: overview.charge, emailStatus: null };
    }
    if (!overview.applies || !overview.quote) throw new Error(overview.message || "Este negocio no tiene segunda cuota por cobrar.");
    const sourceCheckout = await loadSourceCheckout(supabase, organizationId);

    // El monto sale de la foto del checkout; el navegador nunca lo envía.
    const { data: issued, error: issueError } = await supabase.rpc(
        "issue_one_time_charge" as never,
        {
            p_organization_id: organizationId,
            p_installment_number: SECOND_INSTALLMENT_NUMBER,
            p_subtotal_usd: overview.quote.subtotalUsd,
            p_tax_usd: overview.quote.taxUsd,
            p_source_checkout_intent_id: cleanText(sourceCheckout?.id) || null,
            p_created_by: profile.userId,
            p_note: cleanText(body.note).slice(0, 500) || null,
            p_kind: ONBOARDING_INSTALLMENT_KIND,
        } as never,
    );
    if (issueError) throw new Error(issueError.message);
    const result = (issued ?? {}) as UnknownRecord;
    const charge = (result.charge ?? {}) as UnknownRecord;
    const chargeId = cleanText(charge.id);
    if (!chargeId) throw new Error("No se pudo emitir el cobro.");
    if (result.created !== true) {
        return { ok: true, alreadyIssued: true, created: false, charge: chargeWithState(charge), emailStatus: null };
    }

    // El correo es del cobro, no al revés: si falla, el cobro queda emitido y el aviso se reintenta.
    let emailStatus = "no_recipient";
    const billingContact = await resolveBillingContact(supabase, organizationId);
    if (billingContact.email) {
        try {
            const rendered = renderOneTimeChargeEmail({
                organizationName: billingContact.organizationName,
                totalUsd: charge.total_usd,
                dueAt: charge.due_at,
                appBaseUrl: resolveAppBaseUrl(),
            });
            const delivery = await sendAuditedBillingEmail({
                supabase,
                organizationId,
                oneTimeChargeId: chargeId,
                cycleDueAt: cleanText(charge.due_at),
                eventCode: "onetime_issued",
                templateCode: "COB-15",
                recipientEmail: billingContact.email,
                fallbackEmail: billingContact.ownerEmail,
                subject: rendered.subject,
                html: rendered.html,
                idempotencyKey: `billing/${organizationId}/onetime/${chargeId}/issued`,
                payload: { kind: "one_time_charge", one_time_charge_id: chargeId },
            });
            emailStatus = cleanText((delivery as UnknownRecord | null)?.status) || "queued";
        } catch (emailError) {
            emailStatus = "failed";
            console.error("payments-onboarding-api COB-15 warning:", errorMessage(emailError));
        }
    }

    await logAuditEvent(supabase, {
        actorUserId: profile.userId,
        action: "onboarding_installment.issued",
        resourceType: "one_time_charge",
        resourceId: chargeId,
        organizationId,
        newValue: { installmentNumber: SECOND_INSTALLMENT_NUMBER, totalUsd: charge.total_usd, dueAt: charge.due_at, emailStatus },
        riskLevel: "N2",
        ip: resolveClientIp(req),
    });
    await logOrgActionEvent(supabase, {
        organizationId,
        actorUserId: profile.userId,
        source: "payments-onboarding-api",
        action: "issue_onboarding_second_installment",
        resourceType: "one_time_charge",
        resourceId: chargeId,
        newValue: { installmentNumber: SECOND_INSTALLMENT_NUMBER, totalUsd: charge.total_usd, dueAt: charge.due_at },
        ip: resolveClientIp(req),
    });
    return { ok: true, alreadyIssued: false, created: true, charge: chargeWithState(charge), emailStatus, recipientEmail: billingContact.email || null };
};

const voidOneTimeCharge = async (
    supabase: SupabaseClient,
    profile: { userId: string },
    req: Request,
    body: UnknownRecord,
) => {
    const chargeId = cleanText(body.chargeId);
    const reason = cleanText(body.reason);
    const stepUpChallengeId = cleanText(body.stepUpChallengeId);
    if (!chargeId) throw new Error("chargeId es obligatorio.");
    if (reason.length < 4) throw new Error("Indica el motivo de la anulación (mínimo 4 caracteres).");
    if (!stepUpChallengeId) throw new Error("Falta la reautenticación reforzada para esta acción.");
    await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, {
        actionType: "void_one_time_charge",
        resourceType: "one_time_charge",
        resourceId: chargeId,
        payload: { reason },
    });
    const { data, error } = await supabase.rpc(
        "void_one_time_charge" as never,
        { p_charge_id: chargeId, p_reason: reason, p_voided_by: profile.userId } as never,
    );
    if (error) throw new Error(error.message);
    const result = (data ?? {}) as UnknownRecord;
    const organizationId = cleanText(result.organizationId);

    // Un negocio bloqueado por esta cuota se reactiva al momento (igual que al aprobar un pago).
    const { error: reconcileError } = await supabase.rpc("suspend_overdue_subscriptions");
    if (reconcileError) console.error("payments-onboarding-api void reconcile warning:", reconcileError.message);

    if (result.alreadyVoided !== true) {
        await logAuditEvent(supabase, {
            actorUserId: profile.userId,
            action: "onboarding_installment.voided",
            resourceType: "one_time_charge",
            resourceId: chargeId,
            organizationId: organizationId || null,
            newValue: { canceledIntents: result.canceledIntents ?? 0 },
            reason,
            riskLevel: "N2",
            ip: resolveClientIp(req),
        });
        await logOrgActionEvent(supabase, {
            organizationId: organizationId || null,
            actorUserId: profile.userId,
            source: "payments-onboarding-api",
            action: "void_one_time_charge",
            resourceType: "one_time_charge",
            resourceId: chargeId,
            newValue: { reason },
            ip: resolveClientIp(req),
        });
    }
    return { ok: true, chargeId, alreadyVoided: result.alreadyVoided === true, canceledIntents: result.canceledIntents ?? 0 };
};

// ---- Aprobación y revisión de un cobro único -----------------------------------------------

const approveOneTimeChargePayment = async (
    supabase: SupabaseClient,
    typedPayment: UnknownRecord,
    charge: UnknownRecord,
    opts: { reviewerUserId?: string | null; internalComment?: string; req?: Request; source?: string },
) => {
    const paymentIntentId = cleanText(typedPayment.id);
    const { data: approval, error: approvalError } = await supabase.rpc(
        "approve_one_time_charge_payment" as never,
        {
            p_payment_intent_id: paymentIntentId,
            p_reviewer_user_id: opts.reviewerUserId ?? null,
            p_internal_comment: opts.internalComment || null,
            p_source: opts.source || (isCardPaymentIntent(typedPayment) ? "payphone_member_card" : "one_time_manual"),
        } as never,
    );
    if (approvalError) throw new Error(approvalError.message);
    const result = (approval ?? {}) as UnknownRecord;
    if (await wasSettledByAnotherPayment(supabase, paymentIntentId, result)) {
        // Este intento no se aprobó: ni «pago confirmado» al negocio ni aviso de pago a Simplia. Decide quien llama.
        return { ok: true, paymentIntentId, status: "paid_by_another_payment" as const, paidByAnotherPayment: true };
    }
    const organizationId = cleanText(result.organizationId) || cleanText(charge.organization_id);
    const chargeId = cleanText(charge.id);
    const wasDunningSuspended = result.wasDunningSuspended === true;

    const { error: reconcileError } = await supabase.rpc("suspend_overdue_subscriptions");
    if (reconcileError) throw new Error(reconcileError.message);
    // «Servicio activo nuevamente» solo si de verdad se reactivó: con una mensualidad pendiente sigue suspendido.
    const confirmation = paymentConfirmationTemplate(
        wasDunningSuspended,
        wasDunningSuspended ? await subscriptionStatusAfterReconcile(supabase, organizationId) : null,
    );

    const billingContact = await resolveBillingContact(supabase, organizationId);
    const amount = result.totalAmountUsd ?? typedPayment.total_amount_usd ?? charge.total_usd;
    await sendBillingBestEffort({
        supabase,
        organizationId,
        oneTimeChargeId: chargeId,
        cycleDueAt: cleanText(charge.due_at),
        to: billingContact.email,
        fallbackEmail: billingContact.ownerEmail,
        templateCode: confirmation.templateCode,
        eventCode: confirmation.eventCode,
        stillSuspended: confirmation.stillSuspended,
        organizationName: billingContact.organizationName,
        amountUsd: amount,
        oneTimeCharge: true,
        idempotencyKey: `billing/payment/${paymentIntentId}/approved`,
    });
    if (result.alreadyApproved !== true) {
        await sendInternalPaymentAlert({
            supabase,
            req: opts.req,
            event: "payment_confirmed",
            origin: "one_time_charge",
            businessName: billingContact.organizationName,
            amountUsd: amount,
            provider: cleanText(typedPayment.provider),
            providerReference: cleanText(typedPayment.provider_reference),
            externalTransactionId: cleanText(typedPayment.external_transaction_id),
            paymentIntentId,
            oneTimeChargeId: chargeId,
            source: opts.source || "one_time_charge",
        });
    }
    return { ok: true, paymentIntentId, status: "approved" as const, paidByAnotherPayment: false };
};

// Rechazar o pedir información sobre un cobro único: el cobro vuelve a «pendiente» con una pausa de la mora
// (24 h al rechazar, 48 h al pedir información), igual que la ventana de corrección de una mensualidad.
const rejectOneTimeChargePayment = async (
    supabase: SupabaseClient,
    reviewerUserId: string,
    typedPayment: UnknownRecord,
    charge: UnknownRecord,
    status: "rejected" | "requires_information",
    comments: { visibleComment: string; internalComment: string },
) => {
    const paymentIntentId = cleanText(typedPayment.id);
    const chargeId = cleanText(charge.id);
    const organizationId = cleanText(charge.organization_id);
    await Promise.all([
        supabase.from("payment_intents").update({ status, rejected_at: new Date().toISOString() }).eq("id", paymentIntentId),
        supabase.from("payment_reviews").insert({
            payment_intent_id: paymentIntentId,
            checkout_intent_id: null,
            reviewed_by: reviewerUserId,
            review_status: status,
            internal_comment: comments.internalComment || null,
            visible_comment: comments.visibleComment || null,
        }),
    ]);
    await supabase.from("payment_proofs").update({ status: "rejected" }).eq("payment_intent_id", paymentIntentId);
    const pauseHours = status === "requires_information" ? 48 : 24;
    await supabase.from(CHARGES_TABLE).update({
        status: "pending",
        dunning_paused_until: new Date(Date.now() + pauseHours * 60 * 60 * 1000).toISOString(),
    } as never).eq("id", chargeId).eq("status", "in_review");

    const billingContact = await resolveBillingContact(supabase, organizationId);
    await sendBillingBestEffort({
        supabase,
        organizationId,
        oneTimeChargeId: chargeId,
        cycleDueAt: cleanText(charge.due_at),
        to: billingContact.email,
        fallbackEmail: billingContact.ownerEmail,
        templateCode: status === "requires_information" ? "COB-10" : "COB-11",
        eventCode: status === "requires_information" ? "proof_requires_information" : "proof_rejected",
        organizationName: billingContact.organizationName,
        amountUsd: charge.total_usd,
        visibleComment: comments.visibleComment,
        cardPayment: isCardPaymentIntent(typedPayment),
        idempotencyKey: `billing/payment/${paymentIntentId}/${status}`,
    });
    return { ok: true, registrationUrl: "", statusUrl: "", paymentIntentId, status };
};

// ---- El negocio: elegir qué paga (mensualidad o cuota) --------------------------------------

type MemberPaymentTargetRow = {
    kind: "billing_period" | "one_time_charge";
    id: string;
    row: UnknownRecord;
    subtotalUsd: number;
    taxUsd: number;
    totalUsd: number;
    payable: boolean;
    paid: boolean;
    label: string;
};

const loadMemberPaymentTarget = async (
    supabase: SupabaseClient,
    member: MemberContext,
    body: UnknownRecord,
): Promise<MemberPaymentTargetRow> => {
    const target = resolveMemberPaymentTarget(body);
    if (target.kind === "billing_period") {
        const { data: period } = await supabase
            .from("organization_billing_periods").select("*")
            .eq("id", target.id).eq("organization_id", member.organizationId).maybeSingle();
        if (!period) throw new Error("Período no encontrado.");
        const row = period as UnknownRecord;
        const total = asNumber(row.total_amount_usd);
        const { subtotalUsd, taxUsd } = sharedSplitIvaFromTotal(total, await resolveIvaRate(supabase));
        return {
            kind: "billing_period",
            id: target.id,
            row,
            subtotalUsd,
            taxUsd,
            totalUsd: total,
            payable: cleanText(row.payment_status) === "pending",
            paid: cleanText(row.payment_status) === "paid",
            label: `mensualidad ${cleanText(row.plan_code)}`,
        };
    }
    const charge = await fetchCharge(supabase, target.id, member.organizationId);
    if (!charge) throw new Error("Cobro no encontrado.");
    const status = cleanText(charge.status);
    return {
        kind: "one_time_charge",
        id: target.id,
        row: charge,
        subtotalUsd: asNumber(charge.subtotal_usd),
        taxUsd: asNumber(charge.tax_usd),
        totalUsd: asNumber(charge.total_usd),
        payable: status === "pending",
        paid: status === "paid",
        label: "segunda cuota del onboarding",
    };
};

const openIntentForTarget = async (supabase: SupabaseClient, target: MemberPaymentTargetRow) =>
    target.kind === "billing_period"
        ? await openRecurringIntentFor(supabase, target.id)
        : await openIntentForCharge(supabase, target.id);

const insertTargetIntent = async (
    supabase: SupabaseClient,
    member: MemberContext,
    target: MemberPaymentTargetRow,
    params: { provider: "manual_bank" | "payphone"; dueAt: string; metadata: UnknownRecord },
) => {
    const reference = paymentReference();
    const origin = target.kind === "billing_period" ? { billing_period_id: target.id } : { one_time_charge_id: target.id };
    const { data, error } = await supabase.from("payment_intents").insert({
        ...origin,
        organization_id: member.organizationId,
        provider: params.provider,
        status: "awaiting_payment",
        provider_reference: reference,
        currency: "USD",
        amount_subtotal_usd: target.subtotalUsd,
        tax_usd: target.taxUsd,
        total_amount_usd: target.totalUsd,
        due_at: params.dueAt,
        metadata: toJson(params.metadata),
    } as never).select("id, status").single();
    if (error) {
        if (isUniqueViolation(error)) throw new Error("Ya hay un pago abierto para este cobro. Actualiza la página e inténtalo de nuevo.");
        throw new Error(error.message);
    }
    return { id: cleanText((data as UnknownRecord).id), reference };
};

// ---- El negocio: pagar con tarjeta (Cajita de PayPhone) con sesión -------------------------

/** El número de transacción llega del navegador: nunca entra crudo en el HTML del aviso interno. */
const escapeEmailText = (value: unknown) => cleanText(value).slice(0, 120)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type CardAlertKind =
    | "verifying"
    | "amount_mismatch"
    | "double_payment"
    | "voided_charge"
    | "undetermined"
    | "competing_review"
    | "closed_checkout"
    | "declined_in_review"
    | "late_decline";

interface CardAlertCopy {
    subject: string;
    title: string;
    lead: string;
}

/** Avisos de una tarjeta con sesión (mensualidad o segunda cuota del onboarding). */
const MEMBER_CARD_ALERT_COPY: Partial<Record<CardAlertKind, CardAlertCopy>> = {
    // Codex, PR #171: un pago en revisión deja la cobranza de su cobro en pausa hasta decidirlo. Si PayPhone no lo
    // cobró, hay que rechazarlo; «no hacer nada» la dejaba congelada.
    verifying: {
        subject: "Pago con tarjeta en verificación",
        title: "Verifica este pago en tu panel de PayPhone",
        lead: "El negocio pagó con tarjeta, pero el servidor no pudo confirmarlo con PayPhone. El pago NO está aprobado y la cobranza de ese cobro está en pausa. Búscalo en tu panel de PayPhone: si se cobró, apruébalo en /admin → Pagos; si no se cobró, recházalo ahí, con un comentario para el negocio, o la cobranza seguirá en pausa.",
    },
    amount_mismatch: {
        subject: "Pago con tarjeta con monto distinto",
        title: "El monto que cobró PayPhone no coincide",
        lead: "PayPhone confirmó un pago por un monto distinto al calculado. No se aprobó automáticamente y la cobranza de ese cobro está en pausa. Lo más simple: devuélvelo en tu panel de PayPhone y recházalo en /admin → Pagos, para que el negocio pague el monto correcto.",
    },
    double_payment: {
        subject: "Posible pago doble",
        title: "Posible pago doble: devuelve la tarjeta",
        lead: "El negocio pagó con tarjeta algo que ya estaba pagado. No se aprobó una segunda vez. Si PayPhone lo cobró, devuélvelo en su panel; si en /admin → Pagos sigue «En revisión», recházalo para cerrarlo.",
    },
    voided_charge: {
        subject: "Pago con tarjeta de un cobro anulado",
        title: "Cobro anulado: devuelve la tarjeta",
        lead: "El negocio pagó con tarjeta un cobro que Simplia ya había anulado (tenía abierto el formulario de PayPhone). No se aprobó: devuélvelo en tu panel de PayPhone.",
    },
    competing_review: {
        subject: "Pago con tarjeta y comprobante a la vez",
        title: "Este cobro tiene dos pagos: revisa primero el comprobante",
        lead: "El negocio pagó con tarjeta un cobro que ya tenía un comprobante de transferencia en revisión. El pago con tarjeta NO está aprobado y la cobranza de ese cobro está en pausa. Revisa primero el comprobante: si lo apruebas, devuelve este pago con tarjeta en PayPhone; si lo rechazas, abre este pago desde «Otros pagos de este cobro» en la ventana del comprobante (o en /admin → Pagos, estado «Cancelado») y usa «Reabrir revisión» para revisarlo y aprobarlo.",
    },
    undetermined: {
        subject: "Pago con tarjeta sin respuesta de PayPhone",
        title: "Revisa esta transacción en tu panel de PayPhone",
        lead: "Ni el navegador del negocio ni el servidor recibieron respuesta de PayPhone: no sabemos si se cobró. El pago NO está aprobado. La app reintenta cuando el negocio vuelve a Facturación. Si PayPhone la cobró, búscala en /admin → Pagos (filtra por su estado) y usa «Reabrir revisión» para aprobarla.",
    },
};

/**
 * Avisos de una tarjeta del primer pago (checkout). Quien pagó todavía no tiene cuenta, así que el texto no habla de
 * cobranza ni de la pantalla del negocio: lo que espera la decisión de Simplia es la cuenta nueva o la activación del plan.
 */
const CHECKOUT_CARD_ALERT_COPY: Partial<Record<CardAlertKind, CardAlertCopy>> = {
    verifying: {
        subject: "Pago con tarjeta en verificación",
        title: "Verifica este pago en tu panel de PayPhone",
        lead: "Pagó con tarjeta el primer pago, pero el servidor no pudo confirmarlo con PayPhone. El pago NO está aprobado: la cuenta no se crea (o el plan no se activa) hasta que lo decidas. Búscalo en tu panel de PayPhone: si se cobró, apruébalo en /admin → Pagos; si no se cobró, recházalo ahí, con un comentario, para que pueda volver a pagar. Si es el fin de una prueba, la prueba queda en revisión y no se borra mientras lo decides.",
    },
    amount_mismatch: {
        subject: "Pago con tarjeta con monto distinto",
        title: "El monto que cobró PayPhone no coincide",
        lead: "PayPhone confirmó un pago del primer pago por un monto distinto al calculado. No se aprobó automáticamente. Lo más simple: devuélvelo en tu panel de PayPhone y recházalo en /admin → Pagos, para que pague el monto correcto.",
    },
    double_payment: {
        subject: "Posible pago doble",
        title: "Posible pago doble: devuelve la tarjeta",
        lead: "Pagó con tarjeta un primer pago que ya estaba pagado (con otra tarjeta, una transferencia o la prueba ya activada). No se aprobó una segunda vez. Si PayPhone lo cobró, devuélvelo en su panel; si en /admin → Pagos sigue «En revisión», recházalo para cerrarlo.",
    },
    closed_checkout: {
        subject: "Pago con tarjeta de un checkout cerrado",
        title: "PayPhone cobró un checkout cancelado o vencido",
        lead: "PayPhone confirmó un pago con tarjeta de un checkout que ya estaba cancelado o vencido (la ventana de pago seguía abierta). No se aprobó solo. Decide en /admin → Pagos: apruébalo si corresponde (crea la cuenta o activa el plan), o recházalo y devuélvelo en tu panel de PayPhone.",
    },
    undetermined: {
        subject: "Pago con tarjeta sin respuesta de PayPhone",
        title: "Revisa esta transacción en tu panel de PayPhone",
        lead: "Ni el navegador de quien pagó ni el servidor recibieron respuesta de PayPhone: no sabemos si se cobró. El pago NO está aprobado. La app reintenta cuando vuelve a la página de su pago. Si PayPhone la cobró, búscala en /admin → Pagos (filtra por su estado) y usa «Reabrir revisión» para aprobarla.",
    },
    declined_in_review: {
        subject: "Pago con tarjeta en verificación que PayPhone no cobró",
        title: "PayPhone dice que este pago no se cobró: recházalo",
        lead: "Este pago con tarjeta estaba en verificación y PayPhone acaba de confirmar que NO se cobró. Recházalo en /admin → Pagos, con un comentario, para que pueda volver a pagar: mientras siga en revisión, el checkout espera tu decisión.",
    },
    late_decline: {
        subject: "Aviso tardío de PayPhone sobre un pago aprobado",
        title: "PayPhone avisa que no se aprobó un pago que ya estaba aprobado",
        lead: "Llegó un aviso de PayPhone que dice que este pago no se aprobó, pero nuestro servidor ya lo había confirmado con PayPhone y está aprobado. No se cambió nada. Míralo en tu panel de PayPhone: si de verdad no se cobró, habla con el negocio antes de tocar su cuenta.",
    },
};

const cardAlert = async (params: {
    supabase: SupabaseClient;
    /** «member» (por omisión): tarjeta con sesión, mensualidad o segunda cuota. «checkout»: el primer pago. */
    origin?: "member" | "checkout";
    kind: CardAlertKind;
    businessName: string;
    label: string;
    amountUsd: unknown;
    paymentIntentId: string;
    providerReference: string;
    transactionId: string;
    expectedUsd: unknown;
    confirmedUsd?: unknown;
    /** El otro intento que tiene el cobro en revisión (solo `competing_review`). */
    competingIntentId?: string;
}) => {
    const checkoutOrigin = params.origin === "checkout";
    const copy = (checkoutOrigin ? CHECKOUT_CARD_ALERT_COPY : MEMBER_CARD_ALERT_COPY)[params.kind];
    if (!copy) {
        console.error(`cardAlert: no hay texto para «${params.kind}» (${params.origin ?? "member"}).`);
        return;
    }
    const recipients = await resolveAdminNotificationEmails(params.supabase);
    if (!recipients.length) return;
    const appBaseUrl = publicOrigin();
    await sendBestEffortEmail({
        templateId: checkoutOrigin ? "PAY-INITIAL-INTERNAL-REVIEW" : "PAY-RECURRING-INTERNAL-REVIEW",
        to: recipients,
        subject: `[SimpliaLeads][Pago con tarjeta][${copy.subject}] ${cleanText(params.businessName)} · $${asNumber(params.amountUsd).toFixed(2)}`,
        audience: "internal",
        senderRole: "billing",
        brandMode: "internal",
        eyebrow: "PAGOS · TARJETA",
        title: copy.title,
        paragraphsHtml: [
            `<strong>${escapeEmailText(params.businessName) || "Negocio sin nombre"}</strong>: ${copy.lead}`,
            `Pago de: <strong>${cleanText(params.label)}</strong>. Monto esperado: <strong>$${asNumber(params.expectedUsd).toFixed(2)}</strong>${params.confirmedUsd === undefined ? "" : `; PayPhone confirmó <strong>$${asNumber(params.confirmedUsd).toFixed(2)}</strong>`}.`,
            `Transacción de PayPhone: <strong>${escapeEmailText(params.transactionId) || "sin número"}</strong>. Referencia interna: <strong>${cleanText(params.providerReference)}</strong>. Payment intent: <strong>${cleanText(params.paymentIntentId)}</strong>.`,
            ...(params.competingIntentId
                ? [`Comprobante en revisión (el otro pago): <strong>${cleanText(params.competingIntentId)}</strong>.`]
                : []),
        ],
        ...(appBaseUrl ? { cta: { label: "Revisar en /admin", url: `${appBaseUrl}/admin` } } : {}),
    });
};

const prepareMemberPayphoneCajita = async (
    supabase: SupabaseClient,
    req: Request,
    member: MemberContext,
    body: UnknownRecord,
) => {
    await requireCollectionFeature(supabase, "payphone_box_member_enabled");
    await requireBillingManager(supabase, member);
    const { token: payphoneToken, storeId } = payphoneEnv();
    const target = await loadMemberPaymentTarget(supabase, member, body);
    if (!target.payable) throw new Error(target.paid ? "Este cobro ya está pagado." : "Este cobro ya no requiere pago.");

    const open = await openIntentForTarget(supabase, target);
    if (open && (CARD_START_BLOCKING_STATUSES as readonly string[]).includes(cleanText(open.status))) {
        throw new Error("Ya hay un pago en revisión para este cobro. Espera a que lo revisemos.");
    }
    // Una ventana de pago nueva reemplaza a las anteriores sin pagar; si una de ellas se pagó igual, el retorno
    // la rescata (decideMemberCardConfirmation).
    const originFilter = target.kind === "billing_period" ? "billing_period_id" : "one_time_charge_id";
    await supabase.from("payment_intents")
        .update({ status: "canceled" })
        .eq(originFilter as never, target.id)
        .in("status", [...UNPAID_CARD_INTENT_STATUSES]);

    const intent = await insertTargetIntent(supabase, member, target, {
        provider: "payphone",
        dueAt: new Date(Date.now() + CARD_INTENT_TTL_MS).toISOString(),
        metadata: { source: "payphone_member_cajita", target_kind: target.kind },
    });
    const billingContact = await resolveBillingContact(supabase, member.organizationId);
    const appBaseUrl = publicOrigin(req);
    return {
        ok: true,
        paymentIntentId: intent.id,
        cajita: {
            token: payphoneToken,
            clientTransactionId: intent.reference,
            ...payphoneAmounts(target.taxUsd, target.totalUsd, 0),
            storeId,
            currency: "USD",
            reference: `SimpliaLeads ${target.label}`.slice(0, 100),
            // Sin parámetros: PayPhone agrega los suyos (id, clientTransactionId) al volver.
            responseUrl: appBaseUrl ? `${appBaseUrl}/ajustes/facturacion` : "",
            email: billingContact.email || member.email,
        },
    };
};

// Un pago con tarjeta sin confirmar por el servidor frena la mora mientras Simplia lo verifica, igual que un
// comprobante en revisión: el cobro pasa a «en revisión» y a la mensualidad se le pone una pausa de cobranza.
const holdTargetForReview = async (
    supabase: SupabaseClient,
    member: MemberContext,
    params: { period: UnknownRecord | null; charge: UnknownRecord | null; paymentIntentId: string },
) => {
    if (params.charge) {
        await supabase.from(CHARGES_TABLE).update({ status: "in_review", dunning_paused_until: null } as never)
            .eq("id", cleanText(params.charge.id)).eq("status", "pending");
        return;
    }
    if (!params.period) return;
    const periodId = cleanText(params.period.id);
    const { data: existingHold } = await supabase
        .from("billing_dunning_holds").select("id")
        .eq("billing_period_id", periodId).eq("hold_type", "proof_pending").eq("status", "active")
        .maybeSingle();
    if (!existingHold) {
        await supabase.from("billing_dunning_holds").insert({
            organization_id: member.organizationId,
            billing_period_id: periodId,
            hold_type: "proof_pending",
            reason: "Pago con tarjeta pendiente de verificación.",
            created_by: member.userId,
            metadata: { payment_intent_id: params.paymentIntentId, source: "member_card" },
        });
    }
};

/**
 * Pasa a revisión un pago con tarjeta que PayPhone pudo haber cobrado y pausa la cobranza de ese cobro. Si otro
 * intento ocupa el cobro, aplica `cardReviewConflictPlan`: cancela los que no tienen nada pagado y reintenta; si el
 * otro tiene un comprobante en revisión, guarda la evidencia en este intento (que sigue cerrado) y pausa igual, para
 * que Simplia revise ese comprobante primero. Nunca deja una tarjeta cobrada sin evidencia ni sin pausa.
 * Solo escribe si el intento sigue en `expectedStatus`: si otro retorno de la misma tarjeta lo cambió mientras tanto
 * (por ejemplo, lo aprobó), no escribe nada y responde `concurrent` para que quien llama lo resuelva (Codex, PR #167).
 */
const recordCardPaymentForReview = async (
    supabase: SupabaseClient,
    member: MemberContext,
    params: {
        paymentIntentId: string;
        transactionId: string;
        reviewPatch: UnknownRecord;
        evidenceMetadata: UnknownRecord;
        period: UnknownRecord | null;
        charge: UnknownRecord | null;
        expectedStatus: string;
    },
): Promise<{ recorded: true } | { recorded: false; competingIntentId: string } | { recorded: false; concurrent: true }> => {
    const write = async (patch: UnknownRecord) => {
        const { data, error: writeError } = await supabase.from("payment_intents")
            .update({ external_transaction_id: params.transactionId, ...patch } as never)
            .eq("id", params.paymentIntentId)
            .eq("status", params.expectedStatus)
            .select("id");
        return { error: writeError, changed: (data ?? []).length > 0 };
    };
    const hold = () => holdTargetForReview(supabase, member, { period: params.period, charge: params.charge, paymentIntentId: params.paymentIntentId });

    let { error, changed } = await write(params.reviewPatch);
    if (error && isUniqueViolation(error)) {
        const originFilter = params.period ? "billing_period_id" : "one_time_charge_id";
        const targetId = cleanText((params.period ?? params.charge)?.id);
        const { data: competitors, error: competitorsError } = await supabase
            .from("payment_intents").select("id,status")
            .eq(originFilter as never, targetId)
            .neq("id", params.paymentIntentId)
            .in("status", OPEN_INTENT_STATUSES);
        if (competitorsError) throw new Error(competitorsError.message);
        const plan = cardReviewConflictPlan(
            ((competitors ?? []) as unknown as UnknownRecord[]).map((row) => ({ id: cleanText(row.id), status: cleanText(row.status) })),
        );
        if (plan.replace.length) {
            const { error: cancelError } = await supabase.from("payment_intents")
                .update({ status: "canceled" } as never)
                .in("id", plan.replace)
                .in("status", [...UNPAID_CARD_INTENT_STATUSES]);
            if (cancelError) throw new Error(cancelError.message);
        }
        if (plan.blocking) {
            const evidence = await write({
                metadata: toJson({ ...params.evidenceMetadata, competing_payment_intent_id: plan.blocking.id }),
            });
            if (evidence.error) throw new Error(evidence.error.message);
            if (!evidence.changed) return { recorded: false, concurrent: true };
            await hold();
            return { recorded: false, competingIntentId: plan.blocking.id };
        }
        ({ error, changed } = await write(params.reviewPatch));
    }
    // Si falla, el navegador conserva el retorno y lo reintenta (runMemberCajitaConfirm).
    if (error) throw new Error(error.message);
    if (!changed) return { recorded: false, concurrent: true };
    await hold();
    return { recorded: true };
};

/** Tarjeta cobrada que su cobro ya no acepta: con qué marca queda el intento y qué estado ve el negocio. */
const UNAPPLIED_CARD_CAPTURE = {
    double_payment: { flag: "possible_double_payment", paymentStatus: "already_paid" },
    voided_charge: { flag: "voided_target_payment", paymentStatus: "charge_voided" },
} as const;

const confirmMemberPayphoneCajita = async (
    supabase: SupabaseClient,
    req: Request,
    member: MemberContext,
    body: UnknownRecord,
) => {
    // Sin el interruptor `payphone_box_member_enabled`: frena los pagos nuevos (prepare), nunca el registro de una
    // Cajita que ya estaba abierta. El navegador ya confirmó con PayPhone y el webhook no registra pagos de miembros:
    // rechazar aquí dejaba la tarjeta cobrada sin rastro (Codex, PR #167).
    await requireBillingManager(supabase, member);
    const transactionId = cleanText(body.id ?? body.transactionId);
    const clientTxId = cleanText(body.clientTransactionId ?? body.clientTxId);
    if (!transactionId || !clientTxId) throw new Error("Faltan datos de la transacción (id/clientTransactionId).");

    const { data: payment, error } = await supabase
        .from("payment_intents").select("*")
        .eq("provider", "payphone").eq("provider_reference", clientTxId)
        .eq("organization_id", member.organizationId)
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (!payment) throw new Error("No existe un pago con tarjeta con esa referencia.");
    const typed = payment as UnknownRecord;
    const paymentIntentId = cleanText(typed.id);
    const periodId = cleanText(typed.billing_period_id);
    const chargeId = cleanText(typed.one_time_charge_id);
    if (!periodId && !chargeId) throw new Error("Este pago con tarjeta no corresponde a una mensualidad ni a una cuota.");

    let period: UnknownRecord | null = null;
    let charge: UnknownRecord | null = null;
    if (periodId) {
        const { data } = await supabase.from("organization_billing_periods").select("*").eq("id", periodId).maybeSingle();
        period = (data as UnknownRecord | null) ?? null;
    } else {
        charge = await fetchCharge(supabase, chargeId, member.organizationId);
    }
    if (!period && !charge) throw new Error("No se encontró el cobro de este pago.");
    const targetPaid = period ? cleanText(period.payment_status) === "paid" : cleanText(charge?.status) === "paid";
    const targetVoided = !period && cleanText(charge?.status) === "void";
    const targetLabel = period ? `mensualidad ${cleanText(period.plan_code)}` : "segunda cuota del onboarding";
    const businessName = (await resolveBillingContact(supabase, member.organizationId)).organizationName;

    const metadata = (typed.metadata as UnknownRecord | undefined) ?? {};
    const expectedCents = toCents(typed.total_amount_usd);
    let serverConfirm: UnknownRecord | null = null;
    let server: ServerCardCheck = { reachable: false };
    try {
        serverConfirm = await payphoneCajitaConfirm(transactionId, clientTxId);
        server = serverCardCheckFrom(serverConfirm, clientTxId);
    } catch (verifyError) {
        serverConfirm = { serverConfirmError: errorMessage(verifyError) };
    }
    const decision = decideMemberCardConfirmation({
        intentStatus: cleanText(typed.status) as CardIntentStatus,
        expectedCents,
        server,
        client: clientCardReportFrom({ statusCode: body.statusCode, transactionStatus: body.transactionStatus }),
        knownAmountMismatch: metadata.amount_mismatch === true,
        targetAlreadyPaid: targetPaid,
        knownDoublePayment: metadata.possible_double_payment === true,
        targetVoided,
        knownVoidedCapture: metadata.voided_target_payment === true,
    });

    const targetRef = { billingPeriodId: periodId || undefined, chargeId: chargeId || undefined };
    const evidence = {
        payphone_confirm_client: { statusCode: body.statusCode, transactionStatus: body.transactionStatus, authorizationCode: body.authorizationCode },
        payphone_confirm_server: serverConfirm,
        transaction_id: transactionId,
        confirmed_at: new Date().toISOString(),
    };
    /**
     * Toda escritura exige que el intento siga como se leyó. Dos retornos de la misma tarjeta pueden correr a la vez (una
     * recarga mientras el primero espera a PayPhone, que además puede rechazar el segundo Confirm): el que no pudo
     * verificar pisaba con «En verificación» la aprobación que el otro acababa de hacer (Codex, PR #167). Devuelve si
     * escribió; si no, `afterConcurrentChange` decide.
     */
    const readStatus = cleanText(typed.status);
    const writeIntent = async (patch: UnknownRecord) => {
        const { data, error: writeError } = await supabase.from("payment_intents").update({
            external_transaction_id: transactionId,
            ...patch,
        } as never).eq("id", paymentIntentId).eq("status", readStatus).select("id");
        if (writeError) throw new Error(writeError.message);
        return (data ?? []).length > 0;
    };
    /** Otro retorno de esta tarjeta cambió el intento: si lo aprobó, se respeta; si no, el navegador reintenta con lo nuevo. */
    const afterConcurrentChange = async () => {
        const { data, error: readError } = await supabase.from("payment_intents").select("status").eq("id", paymentIntentId).maybeSingle();
        if (readError) throw new Error(readError.message);
        if (cleanText((data as UnknownRecord | null)?.status) === "approved") return { ok: true, paymentStatus: "approved", ...targetRef };
        throw Object.assign(new Error("Este pago con tarjeta se está registrando en otra pestaña. Reintenta en unos segundos."), { status: 409 });
    };
    const alertBase = {
        supabase,
        businessName,
        label: targetLabel,
        amountUsd: typed.total_amount_usd,
        paymentIntentId,
        providerReference: clientTxId,
        transactionId,
        expectedUsd: typed.total_amount_usd,
    };

    // La tarjeta se cobró, pero su cobro ya no la acepta: ya estaba pagado o Simplia lo anuló. No se aprueba: queda
    // cerrada, con su evidencia y la marca, y Simplia la devuelve (avisada una sola vez).
    const recordUnappliedCapture = async (reason: keyof typeof UNAPPLIED_CARD_CAPTURE, notify: boolean, baseMetadata: UnknownRecord) => {
        const { flag, paymentStatus } = UNAPPLIED_CARD_CAPTURE[reason];
        const written = await writeIntent({
            ...(["created", "awaiting_payment"].includes(readStatus) ? { status: "canceled" } : {}),
            metadata: toJson({ ...baseMetadata, [flag]: true }),
        });
        if (!written) return await afterConcurrentChange();
        if (notify) await cardAlert({ ...alertBase, kind: reason, confirmedUsd: server.reachable ? server.amountCents / 100 : undefined });
        return { ok: true, paymentStatus, ...targetRef };
    };

    switch (decision.outcome) {
        case "already_approved":
            return { ok: true, paymentStatus: "approved", ...targetRef };
        case "approve": {
            const approveMetadata = { ...metadata, ...evidence, verified_by: "server" };
            const mergedMetadata = toJson(approveMetadata);
            if (!(await writeIntent({ metadata: mergedMetadata }))) return await afterConcurrentChange();
            const approvedIntent = { ...typed, external_transaction_id: transactionId, metadata: mergedMetadata };
            const approval = period
                ? await approveRecurringPayment(supabase, approvedIntent, period, {
                    reviewerUserId: null,
                    internalComment: `Pago con tarjeta verificado por el servidor. Tx ${transactionId}.`,
                    req,
                })
                : charge
                    ? await approveOneTimeChargePayment(supabase, approvedIntent, charge, {
                        reviewerUserId: null,
                        internalComment: `Pago con tarjeta verificado por el servidor. Tx ${transactionId}.`,
                        req,
                        source: "payphone_member_card",
                    })
                    : null;
            // `targetPaid` se leyó antes de preguntarle a PayPhone: otro pago (otra tarjeta o una transferencia
            // aprobada) pudo saldar el cobro mientras tanto. Entonces este intento no se aprobó (Codex, PR #167).
            if (approval?.paidByAnotherPayment) return await recordUnappliedCapture("double_payment", metadata.possible_double_payment !== true, approveMetadata);
            return { ok: true, paymentStatus: "approved", ...targetRef };
        }
        case "amount_mismatch":
        case "verifying": {
            const mismatch = decision.outcome === "amount_mismatch";
            const confirmedUsd = server.reachable ? server.amountCents / 100 : undefined;
            const reviewMetadata = mismatch
                ? { ...metadata, ...evidence, verified_by: "none", amount_mismatch: true, confirmed_amount_cents: server.reachable ? server.amountCents : null }
                : { ...metadata, ...evidence, verified_by: "browser", ...(decision.revive ? { revived_from: cleanText(typed.status) } : {}) };
            const review = await recordCardPaymentForReview(supabase, member, {
                paymentIntentId,
                transactionId,
                reviewPatch: { status: "pending_review", rejected_at: null, metadata: toJson(reviewMetadata) },
                evidenceMetadata: { ...reviewMetadata, unverified_card_payment: true },
                period,
                charge,
                expectedStatus: readStatus,
            });
            if ("concurrent" in review) return await afterConcurrentChange();
            const alertUsd = mismatch ? confirmedUsd : undefined;
            if (!review.recorded) {
                // Se avisa una vez por cada otro pago: los reintentos del navegador no repiten el correo.
                if (cleanText(metadata.competing_payment_intent_id) !== review.competingIntentId) {
                    await cardAlert({ ...alertBase, kind: "competing_review", competingIntentId: review.competingIntentId, confirmedUsd: alertUsd });
                }
            } else if (decision.notify) {
                await cardAlert({ ...alertBase, kind: mismatch ? "amount_mismatch" : "verifying", confirmedUsd: alertUsd });
            }
            return { ok: true, paymentStatus: "verifying", ...targetRef };
        }
        case "possible_double_payment":
            return await recordUnappliedCapture("double_payment", decision.notify, { ...metadata, ...evidence });
        case "voided_target":
            return await recordUnappliedCapture("voided_charge", decision.notify, { ...metadata, ...evidence });
        case "canceled": {
            const written = await writeIntent({
                status: "canceled",
                rejected_at: new Date().toISOString(),
                metadata: toJson({ ...metadata, ...evidence, verified_by: server.reachable ? "server" : "browser" }),
            });
            if (!written) return await afterConcurrentChange();
            return { ok: true, paymentStatus: "canceled", ...targetRef };
        }
        case "closed":
            return { ok: true, paymentStatus: "canceled", ...targetRef };
        case "undetermined": {
            // Nadie supo qué pasó: ni el navegador ni el servidor recibieron respuesta de PayPhone. Si el Confirm del
            // navegador llegó y solo se perdió la respuesta, la tarjeta ya se cobró: se guarda la evidencia (número de
            // transacción) y se avisa a Simplia una sola vez. El navegador conserva el retorno y reintenta.
            const firstTime = metadata.undetermined_return !== true;
            const written = await writeIntent({
                metadata: toJson({ ...metadata, ...evidence, undetermined_return: true }),
            });
            if (!written) return await afterConcurrentChange();
            if (firstTime) await cardAlert({ ...alertBase, kind: "undetermined" });
            return { ok: true, paymentStatus: "undetermined", ...targetRef };
        }
    }
};

// ---- El negocio: lista de cobros únicos -----------------------------------------------------

const listMyOneTimeCharges = async (supabase: SupabaseClient, organizationId: string) => {
    const charges = (await listChargesFor(supabase, organizationId)).filter((charge) => cleanText(charge.status) !== "void");
    const ids = charges.map((charge) => cleanText(charge.id));
    if (!ids.length) return [];
    const { data: intents } = await supabase
        .from("payment_intents")
        .select("*")
        .in("one_time_charge_id" as never, ids)
        .order("created_at", { ascending: false });
    return charges.map((charge) => {
        const payments = ((intents ?? []) as unknown as UnknownRecord[]).filter((row) => cleanText(row.one_time_charge_id) === cleanText(charge.id));
        const open = payments.find((row) => OPEN_INTENT_STATUSES.includes(cleanText(row.status))) ?? null;
        return {
            ...chargeWithState(charge),
            concept: SECOND_INSTALLMENT_CONCEPT,
            payment: open
                ? {
                    id: cleanText(open.id),
                    status: cleanText(open.status),
                    provider: cleanText(open.provider),
                    created_at: open.created_at,
                    updated_at: open.updated_at,
                    cardVerifying: cleanText(open.provider) === "payphone" && cleanText(open.status) === "pending_review",
                }
                : null,
        };
    });
};

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (req.method !== "POST") return jsonResponse({ ok: false, error: "Método no permitido." }, { status: 405 });

    try {
        const url = new URL(req.url);
        const body = await req.json().catch(() => ({})) as UnknownRecord;
        const queryAction = cleanText(url.searchParams.get("action"));
        const queryProvider = cleanText(url.searchParams.get("provider"));
        const inferredPayphoneWebhook = queryProvider === "payphone" || Boolean(
            cleanText(body.clientTransactionId || body.ClientTransactionId || body.transactionId || body.TransactionId),
        );
        const action = cleanText(body.action) || queryAction || (inferredPayphoneWebhook ? "NotificacionPago" : "");
        if (!action) return jsonResponse({ ok: false, error: "action es obligatorio." }, { status: 400 });
        if (!PUBLIC_ACTIONS.has(action) && !ADMIN_ACTIONS.has(action) && !MEMBER_ACTIONS.has(action) && !CRON_ACTIONS.has(action)) {
            return jsonResponse({ ok: false, error: `Acción desconocida: ${action}` }, { status: 400 });
        }

        const supabase = serviceClient();

        if (CRON_ACTIONS.has(action)) {
            // verify_jwt = false: solo una llave de servicio comprobada, nunca un JWT que solo diga "service_role".
            if (!(await verifyServiceCaller(req)).trusted) {
                return jsonResponse({ ok: false, error: "El cron requiere el bearer de servicio dedicado." }, { status: 401 });
            }
            if (action === "generate_pending_invoices") {
                try {
                    const result = await generatePendingInvoices(supabase, body);
                    await recordCronHeartbeat(supabase, "billing-generate-invoices", 1440, true, null, {
                        generated: result.generated,
                        emailed: result.emailed,
                        skipped: result.skipped,
                    });
                    return jsonResponse(result);
                } catch (invoiceError) {
                    const message = errorMessage(invoiceError);
                    await recordCronHeartbeat(supabase, "billing-generate-invoices", 1440, false, message).catch(() => { /* nunca tapar el error real */ });
                    throw invoiceError;
                }
            }
        }

        if (ADMIN_ACTIONS.has(action)) {
            const profile = await requirePlatformAdmin(supabase, req);
            requireCapabilityForAction(await resolveEffectiveCapabilities(supabase, profile.userId), action, PAYMENTS_ADMIN_ACTION_CAPABILITIES);
            if (action === "admin_list_payments") return jsonResponse(await listPayments(supabase, body));
            if (action === "admin_get_payment_detail") return jsonResponse(await getAdminPaymentDetail(supabase, body));
            // approve/reject un pago inicial pasan por maker/checker desde la
            // extensión de Fase D — un solo admin ya no puede aprobar dinero
            // unilateralmente (el problema que motivó todo este RBAC, ver
            // docs/admin/RBAC_INTERNO_SIMPLIALEADS.md §1). admin_request_information
            // se deja fuera a propósito: no mueve dinero ni decide nada, solo
            // pide más datos al cliente.
            if (action === "admin_approve_payment" || action === "admin_reject_payment") {
                const actionType = action === "admin_approve_payment" ? "approve_payment" : "reject_payment";
                const paymentIntentId = cleanText(body.paymentIntentId);
                const visibleComment = cleanText(body.visibleComment);
                const internalComment = cleanText(body.internalComment);
                const stepUpChallengeId = cleanText(body.stepUpChallengeId);
                const reason = cleanText(body.reason);
                if (!paymentIntentId) throw new Error("paymentIntentId es obligatorio.");
                if (actionType === "reject_payment" && !visibleComment) {
                    throw new Error("El comentario visible es obligatorio al rechazar.");
                }
                if (!stepUpChallengeId) throw new Error("Falta la reautenticación reforzada para esta acción.");
                if (reason.length < 4) throw new Error("Debes indicar el motivo de la solicitud (mínimo 4 caracteres).");

                const payload = { visibleComment, internalComment };
                await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, {
                    actionType,
                    resourceType: "payment_intent",
                    resourceId: paymentIntentId,
                    payload,
                });
                const request = await createApprovalRequest(supabase, profile.userId, {
                    actionType,
                    resourceType: "payment_intent",
                    resourceId: paymentIntentId,
                    payload,
                    riskLevel: "N2",
                    reason,
                    requestStepUpChallengeId: stepUpChallengeId,
                });
                await logAuditEvent(supabase, {
                    actorUserId: profile.userId,
                    action: actionType === "approve_payment" ? "payment.approve_requested" : "payment.reject_requested",
                    resourceType: "payment_intent",
                    resourceId: paymentIntentId,
                    newValue: payload,
                    reason,
                    riskLevel: "N2",
                    approvalRequestId: request.approvalRequestId,
                    ip: resolveClientIp(req),
                });
                return jsonResponse({ ok: true, pending: true, ...request });
            }
            if (action === "admin_request_information") return jsonResponse(await reviewPayment(supabase, profile.userId, req, body, "requires_information"));
            if (action === "admin_reopen_payment_review") return jsonResponse(await reopenPaymentReview(supabase, profile.userId, req, body));
            if (action === "admin_resend_payment_notification") return jsonResponse(await resendPaymentNotification(supabase, profile.userId, req, body));
            if (action === "admin_decide_approval_request") {
                const approvalRequestId = cleanText(body.approvalRequestId);
                const decision = cleanText(body.decision);
                const stepUpChallengeId = cleanText(body.stepUpChallengeId);
                if (!approvalRequestId) throw new Error("Falta la solicitud de aprobación.");
                if (decision !== "approved" && decision !== "rejected") throw new Error("Decisión inválida.");
                if (!stepUpChallengeId) throw new Error("Falta la reautenticación reforzada para esta acción.");
                await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, {
                    actionType: "decide_approval_request",
                    resourceType: "approval_request",
                    resourceId: approvalRequestId,
                    payload: { decision },
                });

                const result = await decideApprovalRequest(supabase, profile.userId, { approvalRequestId, decision }, req);
                const isBootstrap = Boolean((result as UnknownRecord).selfApprovedBootstrap);
                await logAuditEvent(supabase, {
                    actorUserId: profile.userId,
                    action: isBootstrap ? `approval_request.self_approved_bootstrap_${decision}` : `approval_request.${decision}`,
                    resourceType: "approval_request",
                    resourceId: approvalRequestId,
                    newValue: result,
                    riskLevel: isBootstrap ? "N3" : "N2",
                    approvalRequestId,
                    ip: resolveClientIp(req),
                });
                return jsonResponse({ ok: true, ...result });
            }
            if (action === "admin_convert_checkout_to_registration") return jsonResponse(await convertCheckoutToRegistration(supabase, body));
            if (action === "admin_mark_tax_document_issued") return jsonResponse(await markTaxDocumentIssued(supabase, profile.userId, body));
            if (action === "admin_get_invoice_pdf") return jsonResponse(await adminGetInvoicePdf(supabase, body));
            if (action === "admin_pause_billing_dunning") return jsonResponse(await adminPauseBillingDunning(supabase, profile.userId, body));
            if (action === "admin_resume_billing_dunning") return jsonResponse(await adminResumeBillingDunning(supabase, profile.userId, body));
            if (action === "admin_get_onboarding_second_installment") return jsonResponse(await getOnboardingSecondInstallment(supabase, body));
            if (action === "admin_send_onboarding_second_installment") return jsonResponse(await sendOnboardingSecondInstallment(supabase, profile, req, body));
            if (action === "admin_void_one_time_charge") return jsonResponse(await voidOneTimeCharge(supabase, profile, req, body));
            if (action === "admin_list_collection_cases") return jsonResponse(await adminListCollectionCases(supabase));
            if (action === "admin_update_collection_case") return jsonResponse(await adminUpdateCollectionCase(supabase, profile.userId, body));
            if (action === "reconcile_payphone_payment") {
                const clientTxId = cleanText(body.clientTransactionId ?? body.clientTxId);
                const transactionId = cleanText(body.transactionId ?? body.id);
                if (!clientTxId || !transactionId) throw new Error("clientTransactionId y transactionId son obligatorios.");
                return jsonResponse({ ok: true, ...(await reconcilePayphoneTransaction(supabase, req, { transactionId, clientTxId, source: "admin" })) });
            }
        }

        if (MEMBER_ACTIONS.has(action)) {
            const member = await requireOrganizationMember(supabase, req);
            if (action === "get_my_access_state") return jsonResponse(await getMyAccessState(req));
            if (action === "start_trial_conversion_checkout") {
                return jsonResponse(await startTrialConversionCheckout(supabase, req, member, body));
            }
            if (action === "list_my_billing_periods") return jsonResponse(await listMyBillingPeriods(supabase, member));
            // Instrumentadas con organization_action_log (auditoría de acciones
            // de negocio, docs/admin/AUDITORIA_ACCIONES_NEGOCIO.md) — el resto de
            // acciones de este bloque son lectura o quedan fuera de la fase 1.
            const memberAuditCtx = () => ({
                supabase,
                source: "payments-onboarding-api",
                action,
                organizationId: member.organizationId,
                actorUserId: member.userId,
                ip: resolveClientIp(req),
                userAgent: req.headers.get("user-agent"),
            });
            if (action === "start_recurring_payment") {
                return await auditedAction(memberAuditCtx(), async () => ({
                    resourceType: "payment_intent",
                    response: jsonResponse(await startRecurringPayment(supabase, member, body)),
                }));
            }
            if (action === "upload_recurring_proof") {
                return await auditedAction(memberAuditCtx(), async () => ({
                    resourceType: "payment_proof",
                    response: jsonResponse(await uploadRecurringProof(supabase, member, body)),
                }));
            }
            if (action === "submit_recurring_for_review") {
                return await auditedAction(memberAuditCtx(), async () => ({
                    resourceType: "payment_intent",
                    response: jsonResponse(await submitRecurringForReview(supabase, req, member, body)),
                }));
            }
            if (action === "prepare_recurring_payphone_payment") {
                return await auditedAction(memberAuditCtx(), async () => ({
                    resourceType: "payphone_payment",
                    response: jsonResponse(await prepareRecurringPayphonePayment(supabase, req, member, body)),
                }));
            }
            if (action === "confirm_recurring_payphone_payment") {
                return await auditedAction(memberAuditCtx(), async () => ({
                    resourceType: "payphone_payment",
                    response: jsonResponse(await confirmRecurringPayphonePayment(supabase, req, member, body)),
                }));
            }
            if (action === "prepare_member_payphone_cajita") {
                return await auditedAction(memberAuditCtx(), async () => ({
                    resourceType: "payphone_payment",
                    response: jsonResponse(await prepareMemberPayphoneCajita(supabase, req, member, body)),
                }));
            }
            if (action === "confirm_member_payphone_cajita") {
                return await auditedAction(memberAuditCtx(), async () => ({
                    resourceType: "payphone_payment",
                    response: jsonResponse(await confirmMemberPayphoneCajita(supabase, req, member, body)),
                }));
            }
            if (action === "submit_sql_objection") {
                return await auditedAction(memberAuditCtx(), async () => ({
                    resourceType: "qualified_sql_objection",
                    response: jsonResponse(await submitSqlObjection(supabase, req, member, body)),
                }));
            }
            if (action === "list_my_invoices") return jsonResponse(await listMyInvoices(supabase, member));
            if (action === "get_my_invoice") return jsonResponse(await getMyInvoice(supabase, member, body));
            if (action === "get_my_invoice_pdf") return jsonResponse(await getMyInvoicePdf(supabase, member, body));
        }

        if (action === "get_trial_offer") return jsonResponse(await getTrialOffer(supabase));
        if (action === "create_trial_registration") {
            return jsonResponse(await createTrialRegistration(supabase, req, body));
        }
        if (action === "get_checkout_catalog") return jsonResponse(await getCheckoutCatalog(supabase, cleanText(body.discountCode)));
        if (action === "create_checkout_intent") return jsonResponse(await createCheckoutIntent(supabase, body));
        if (action === "request_checkout_status_link") return jsonResponse(await requestCheckoutStatusLink(supabase, req, body));
        if (action === "accept_terms") return jsonResponse(await acceptTerms(supabase, req, body));
        if (action === "create_manual_bank_payment") return jsonResponse(await createManualBankPayment(supabase, body));
        if (action === "upload_payment_proof") return jsonResponse(await uploadPaymentProof(supabase, body));
        if (action === "submit_payment_for_review") return jsonResponse(await submitPaymentForReview(supabase, req, body));
        if (action === "get_checkout_status") return jsonResponse(await getCheckoutStatus(supabase, body));
        if (action === "prepare_payphone_payment" || action === "create_payphone_link") return jsonResponse(await preparePayphonePayment(supabase, req, body));
        if (action === "confirm_payphone_payment") return jsonResponse(await confirmPayphonePayment(supabase, req, body));
        if (action === "confirm_zero_total_checkout") return jsonResponse(await confirmZeroTotalCheckout(supabase, req, body));
        if (action === "prepare_payphone_cajita") return jsonResponse(await preparePayphoneCajita(supabase, req, body));
        if (action === "confirm_payphone_cajita") return jsonResponse(await confirmPayphoneCajita(supabase, req, body));
        if (action === "receive_payphone_webhook") return jsonResponse(await handlePayphoneNotification(supabase, req, body));
        if (action === "NotificacionPago") {
            await handlePayphoneNotification(supabase, req, body);
            return payphoneResponse({ Response: true, ErrorCode: "000" });
        }

        return jsonResponse({ ok: false, error: `Acción no manejada: ${action}` }, { status: 400 });
    } catch (error) {
        const status = Number((error as { status?: number })?.status || 500);
        return jsonResponse({ ok: false, error: errorMessage(error) }, { status });
    }
});
