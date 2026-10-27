// Deno mirror of src/domain/billing/invoice.ts. Both sides build the SAME
// view model from the SAME inputs so the customer-facing dialog (React) and
// the server-rendered/emailed PDF (this file, via pdf/invoicePdf.ts) can
// never disagree. Keep in sync — enforced by
// tests/features/invoiceModelParity.test.mjs.
import { resolveTaxTreatment, INVOICE_NON_EC_TAX_NOTE } from "./billing-math.ts";
import { taxIdLocalName } from "./tax-id.ts";

export type InvoiceStage = "receipt" | "invoice";

export const INVOICE_TITLES: Record<InvoiceStage, string> = {
    receipt: "Comprobante de cobro",
    invoice: "Factura",
};

export const INVOICE_AMOUNT_LABELS: Record<InvoiceStage, string> = {
    receipt: "Monto a pagar",
    invoice: "Total",
};

export const INVOICE_RECEIPT_LEGAL_NOTICE =
    "Este documento no constituye un comprobante de venta autorizado por el SRI.";

export { INVOICE_NON_EC_TAX_NOTE };

export function resolveInvoiceStage(doc: {
    sriDocumentNumber?: string | null;
    sriAuthorizationNumber?: string | null;
}): InvoiceStage {
    const hasSriNumber = Boolean(doc.sriDocumentNumber?.trim());
    const hasAuthorization = Boolean(doc.sriAuthorizationNumber?.trim());
    return hasSriNumber || hasAuthorization ? "invoice" : "receipt";
}

export interface InvoiceLineItem {
    description: string;
    quantity: number;
    unitPriceUsd: number;
    amountUsd: number;
    /** «discount»: línea negativa de un código de descuento (se pinta en verde). */
    kind?: "charge" | "discount";
}

export interface BillingPeriodLineInput {
    planName: string;
    basePriceUsd: number;
    extraLeads: number;
    extraLeadPriceUsd: number;
    extraLeadsAmountUsd: number;
    extraWhatsappMessages: number;
    extraWhatsappMessagePriceUsd: number;
    extraWhatsappAmountUsd: number;
    /**
     * Código de descuento aplicado (SIMPLIA100, PRODESEG4, FUNDADOR15…). Con
     * descuento, `basePriceUsd` es el precio de LISTA del plan y la línea del
     * descuento resta `amountUsd`: la factura muestra el precio real y el ahorro.
     */
    discount?: { code: string; amountUsd: number } | null;
}

const money = (value: number): number => Math.round(value * 100) / 100;
const TOTAL_TOLERANCE_USD = 0.005;

export function buildInvoiceLineItems(input: BillingPeriodLineInput, expectedTotalUsd: number): InvoiceLineItem[] {
    const items: InvoiceLineItem[] = [
        {
            description: `Plan ${input.planName}`,
            quantity: 1,
            unitPriceUsd: money(input.basePriceUsd),
            amountUsd: money(input.basePriceUsd),
        },
    ];

    if (input.extraLeads > 0) {
        items.push({
            description: `SQLs adicionales (${input.extraLeads})`,
            quantity: input.extraLeads,
            unitPriceUsd: money(input.extraLeadPriceUsd),
            amountUsd: money(input.extraLeadsAmountUsd),
        });
    }

    if (input.extraWhatsappMessages > 0) {
        items.push({
            description: `WhatsApp adicional (${input.extraWhatsappMessages})`,
            quantity: input.extraWhatsappMessages,
            unitPriceUsd: money(input.extraWhatsappMessagePriceUsd),
            amountUsd: money(input.extraWhatsappAmountUsd),
        });
    }

    if (input.discount && input.discount.amountUsd > 0) {
        items.push({
            description: `Descuento ${input.discount.code}`,
            quantity: 1,
            unitPriceUsd: -money(input.discount.amountUsd),
            amountUsd: -money(input.discount.amountUsd),
            kind: "discount",
        });
    }

    const sum = money(items.reduce((acc, item) => acc + item.amountUsd, 0));
    if (Math.abs(sum - money(expectedTotalUsd)) > TOTAL_TOLERANCE_USD) {
        throw new Error(
            `buildInvoiceLineItems: la suma de líneas (${sum}) no coincide con el total esperado (${money(expectedTotalUsd)}).`,
        );
    }

    return items;
}

export interface InvoiceSellerInfo {
    legalName: string;
    taxId: string;
    taxIdCountry: string;
    address?: string | null;
    email?: string | null;
    phone?: string | null;
}

export interface InvoiceCustomerInfo {
    legalName: string;
    taxId: string;
    taxIdCountry: string;
    address?: string | null;
    email?: string | null;
}

export interface InvoiceDocumentInput {
    invoiceNumber: string;
    issueDate: string | null;
    dueDate: string | null;
    periodStart: string | null;
    periodEnd: string | null;
    concept: string;
    planCode: string;
    currency: string;
    totalUsd: number;
    paymentStatus: "pending" | "paid" | "waived";
    sriDocumentNumber?: string | null;
    sriAuthorizationNumber?: string | null;
}

export interface InvoiceViewModel {
    stage: InvoiceStage;
    title: string;
    amountLabel: string;
    /** Label for the large headline amount block — "Monto pagado" once paymentStatus is no
     * longer "pending", so a settled document never shows a confusing "$0.00" as its most
     * prominent number. Distinct from amountLabel/amountDueUsd (the totals-ladder row, which
     * correctly keeps meaning "balance still owed" and stays 0 once paid). */
    headlineLabel: string;
    headlineAmountUsd: number;
    invoiceNumber: string;
    issueDate: string | null;
    dueDate: string | null;
    periodStart: string | null;
    periodEnd: string | null;
    concept: string;
    planCode: string;
    currency: string;
    seller: InvoiceSellerInfo;
    customer: InvoiceCustomerInfo & { taxIdLabel: string };
    lineItems: InvoiceLineItem[];
    subtotalUsd: number;
    taxUsd: number;
    ivaRatePercent: number | null;
    showsTaxLine: boolean;
    taxNote: string | null;
    totalUsd: number;
    amountDueUsd: number;
    sriDocumentNumber: string | null;
    sriAuthorizationNumber: string | null;
    receiptLegalNotice: string | null;
}

export function buildInvoiceViewModel(input: {
    document: InvoiceDocumentInput;
    seller: InvoiceSellerInfo;
    customer: InvoiceCustomerInfo;
    period: BillingPeriodLineInput;
    ivaRate?: number;
}): InvoiceViewModel {
    const stage = resolveInvoiceStage(input.document);
    const treatment = resolveTaxTreatment(input.customer.taxIdCountry, input.document.totalUsd, input.ivaRate);
    const lineItems = buildInvoiceLineItems(input.period, treatment.totalUsd);
    const isPending = input.document.paymentStatus === "pending";
    const amountDueUsd = isPending ? treatment.totalUsd : 0;
    const headlineLabel = isPending ? INVOICE_AMOUNT_LABELS[stage] : "Monto pagado";
    const headlineAmountUsd = isPending ? amountDueUsd : treatment.totalUsd;

    return {
        stage,
        title: INVOICE_TITLES[stage],
        amountLabel: INVOICE_AMOUNT_LABELS[stage],
        headlineLabel,
        headlineAmountUsd,
        invoiceNumber: input.document.invoiceNumber,
        issueDate: input.document.issueDate,
        dueDate: input.document.dueDate,
        periodStart: input.document.periodStart,
        periodEnd: input.document.periodEnd,
        concept: input.document.concept,
        planCode: input.document.planCode,
        currency: input.document.currency,
        seller: input.seller,
        customer: { ...input.customer, taxIdLabel: taxIdLocalName(input.customer.taxIdCountry) },
        lineItems,
        subtotalUsd: treatment.subtotalUsd,
        taxUsd: treatment.taxUsd,
        ivaRatePercent: treatment.ivaRatePercent,
        showsTaxLine: treatment.showsTaxLine,
        taxNote: treatment.taxNote,
        totalUsd: treatment.totalUsd,
        amountDueUsd,
        sriDocumentNumber: input.document.sriDocumentNumber?.trim() || null,
        sriAuthorizationNumber: input.document.sriAuthorizationNumber?.trim() || null,
        receiptLegalNotice: stage === "receipt" ? INVOICE_RECEIPT_LEGAL_NOTICE : null,
    };
}
