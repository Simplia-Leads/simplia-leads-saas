/**
 * Customer-facing invoice / comprobante de cobro — pure domain, no React/
 * Supabase/browser APIs.
 *
 * ONE `tax_documents` row, TWO possible titles: while nobody has typed the
 * SRI's own factura number against it, it is a "Comprobante de cobro" (an
 * informational payment notice — NOT a valid Ecuadorian tax receipt). Once an
 * admin registers the SRI's `document_number`/`sri_authorization_number`
 * (Facturación SRI, /admin → Facturas), the SAME record becomes a "Factura"
 * and shows both numbers. `resolveInvoiceStage` is the single source of
 * truth for that flip — never infer it ad hoc.
 *
 * `buildInvoiceViewModel` is the ONE view model consumed by both the React
 * detail dialog (src/features/billing/ui/InvoiceDetailDialog.tsx) and the
 * server-side PDF renderer (supabase/functions/_shared/pdf/invoicePdf.ts, via
 * its Deno mirror supabase/functions/_shared/invoice-model.ts) — screen and
 * PDF can never disagree because they never compute their own numbers.
 *
 * Tax treatment: plan prices are ALWAYS IVA-included for Ecuadorian
 * customers; `total_amount_usd` never changes by country. For `tax_id_country
 * = 'EC'` the total is split into subtotal + 15% IVA (back-out, not
 * forward-calc — see `splitIvaFromTotal`). For every other country the
 * operation is treated as an export of services: no IVA line, subtotal ==
 * total. Either way `subtotal + tax` must stay within the same half-cent
 * tolerance as the DB CHECK `tax_documents_total_identity_check`
 * (20260719120000_billing_hardening.sql) — computing tax as `total -
 * subtotal` (not `subtotal * rate`) is what guarantees that.
 *
 * Mirrored in Deno at supabase/functions/_shared/invoice-model.ts — keep in
 * sync (enforced by tests/features/invoiceModelParity.test.mjs).
 */

import { taxIdLocalName, type TaxIdCountry } from "./taxId";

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

export const INVOICE_NON_EC_TAX_NOTE =
  "Exportación de servicios — operación no gravada con IVA en Ecuador.";

const DEFAULT_IVA_RATE = 0.15;

/** Round to cents — mirrors every other money() helper in this codebase. */
const money = (value: number): number => Math.round(value * 100) / 100;

/**
 * `doc` carries only the two fields that decide the flip, so callers don't
 * need to pass the whole tax_documents row through.
 */
export function resolveInvoiceStage(doc: {
  sriDocumentNumber?: string | null;
  sriAuthorizationNumber?: string | null;
}): InvoiceStage {
  const hasSriNumber = Boolean(doc.sriDocumentNumber?.trim());
  const hasAuthorization = Boolean(doc.sriAuthorizationNumber?.trim());
  return hasSriNumber || hasAuthorization ? "invoice" : "receipt";
}

export interface IvaSplit {
  subtotalUsd: number;
  taxUsd: number;
}

/**
 * Backs out subtotal + IVA from a total that already includes it.
 * `tax = total - subtotal` (not `subtotal * rate`) so `subtotal + tax` always
 * reconstructs `total` exactly — required by the DB's half-cent CHECK.
 */
export function splitIvaFromTotal(totalUsd: number, ivaRate: number = DEFAULT_IVA_RATE): IvaSplit {
  const subtotal = money(totalUsd / (1 + ivaRate));
  const tax = money(totalUsd - subtotal);
  return { subtotalUsd: subtotal, taxUsd: tax };
}

export interface TaxTreatment {
  subtotalUsd: number;
  taxUsd: number;
  totalUsd: number;
  showsTaxLine: boolean;
  ivaRatePercent: number | null;
  /** Spanish, user-facing — only set when `showsTaxLine` is false. */
  taxNote: string | null;
}

export function resolveTaxTreatment(
  country: TaxIdCountry | string | null | undefined,
  totalUsd: number,
  ivaRate: number = DEFAULT_IVA_RATE,
): TaxTreatment {
  const normalizedCountry = (country ?? "").toString().trim().toUpperCase();
  const total = money(totalUsd);

  if (normalizedCountry === "EC") {
    const { subtotalUsd, taxUsd } = splitIvaFromTotal(total, ivaRate);
    return {
      subtotalUsd,
      taxUsd,
      totalUsd: total,
      showsTaxLine: true,
      ivaRatePercent: Math.round(ivaRate * 100),
      taxNote: null,
    };
  }

  return {
    subtotalUsd: total,
    taxUsd: 0,
    totalUsd: total,
    showsTaxLine: false,
    ivaRatePercent: null,
    taxNote: INVOICE_NON_EC_TAX_NOTE,
  };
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
  /** Precomputed amount (organization_billing_periods.extras_amount_usd) — the DB is the source of truth, never re-derive via qty*price to avoid float drift. */
  extraLeadsAmountUsd: number;
  extraWhatsappMessages: number;
  extraWhatsappMessagePriceUsd: number;
  /** Precomputed amount (organization_billing_periods.whatsapp_extras_amount_usd). */
  extraWhatsappAmountUsd: number;
  /**
   * Código de descuento aplicado (SIMPLIA100, PRODESEG4, FUNDADOR15…). Con
   * descuento, `basePriceUsd` es el precio de LISTA del plan y la línea del
   * descuento resta `amountUsd`: la factura muestra el precio real y el ahorro.
   */
  discount?: { code: string; amountUsd: number } | null;
}

const TOTAL_TOLERANCE_USD = 0.005;

/**
 * Builds the line items shown on the document. Zero-quantity extras are
 * omitted (no "SQLs adicionales (0)" clutter). Throws if the line amounts
 * don't reconstruct `expectedTotalUsd` within the DB's half-cent tolerance —
 * an invoice whose lines don't add up must never be created or rendered.
 */
export function buildInvoiceLineItems(
  input: BillingPeriodLineInput,
  expectedTotalUsd: number,
): InvoiceLineItem[] {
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
  taxIdCountry: TaxIdCountry | string;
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
