/**
 * Comprobante de cobro / factura que el NEGOCIO le entrega a SU cliente final
 * (SL-PMO-016 §15) — espejo Deno de src/domain/payments/leadSaleDocument.ts.
 *
 * Mantener en sincronía (paridad forzada por
 * tests/features/leadSaleDocumentParity.test.mjs, mismo patrón que
 * invoiceModelParity.test.mjs). Deno no puede importar desde src/, por eso la
 * duplicación es deliberada, no descuido.
 *
 * Referencia de diseño: docs/business/SL-PMO-016_Cobros_en_el_Chat_Servicios_v1.0.md §15
 */

import { taxIdLocalName, type TaxIdCountry } from "./tax-id.ts";

export type LeadSaleDocumentStage = "receipt" | "invoice";

export const LEAD_SALE_DOCUMENT_TITLES: Record<LeadSaleDocumentStage, string> = {
  receipt: "Comprobante de cobro",
  invoice: "Factura",
};

export const LEAD_SALE_RECEIPT_LEGAL_NOTICE =
  "Este documento no constituye un comprobante de venta autorizado por el SRI.";

export const LEAD_SALE_NON_EC_TAX_NOTE =
  "Exportación de servicios — operación no gravada con IVA en Ecuador.";

const DEFAULT_IVA_RATE = 0.15;

const money = (value: number): number => Math.round(value * 100) / 100;

export function buildLeadSaleDocumentNumber(shortReference: string): string {
  const withoutPrefix = shortReference.startsWith("P") ? shortReference.slice(1) : shortReference;
  return `COB-${withoutPrefix}`;
}

export function resolveLeadSaleDocumentStage(doc: {
  sriDocumentNumber?: string | null;
  sriAuthorizationNumber?: string | null;
}): LeadSaleDocumentStage {
  const hasSriNumber = Boolean(doc.sriDocumentNumber?.trim());
  const hasAuthorization = Boolean(doc.sriAuthorizationNumber?.trim());
  return hasSriNumber || hasAuthorization ? "invoice" : "receipt";
}

export interface LeadSaleTaxTreatment {
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  showsTaxLine: boolean;
  ivaRatePercent: number | null;
  taxNote: string | null;
}

export function resolveLeadSaleTaxTreatment(
  country: TaxIdCountry | string | null | undefined,
  totalCents: number,
  ivaRate: number = DEFAULT_IVA_RATE,
): LeadSaleTaxTreatment {
  const normalizedCountry = (country ?? "").toString().trim().toUpperCase();

  if (normalizedCountry === "EC") {
    const subtotalCents = Math.round(totalCents / (1 + ivaRate));
    const taxCents = totalCents - subtotalCents;
    return {
      subtotalCents,
      taxCents,
      totalCents,
      showsTaxLine: true,
      ivaRatePercent: Math.round(ivaRate * 100),
      taxNote: null,
    };
  }

  return {
    subtotalCents: totalCents,
    taxCents: 0,
    totalCents,
    showsTaxLine: false,
    ivaRatePercent: null,
    taxNote: LEAD_SALE_NON_EC_TAX_NOTE,
  };
}

export interface LeadSaleLineItem {
  description: string;
  amountCents: number;
}

export function buildLeadSaleLineItems(concept: string, amountCents: number): LeadSaleLineItem[] {
  return [{ description: concept, amountCents: money(amountCents) }];
}

export interface LeadSaleCustomerIdentity {
  legalName: string;
  taxId: string | null;
  taxIdCountry: TaxIdCountry | string;
  taxIdLabel: string;
  isConsumerFinal: boolean;
}

export function resolveLeadSaleCustomerIdentity(input: {
  legalName: string;
  providedTaxId: string | null;
  taxIdCountry: TaxIdCountry | string;
  countryAllowsConsumerFinalWithoutTaxId: boolean;
}): LeadSaleCustomerIdentity | null {
  const trimmedTaxId = input.providedTaxId?.trim() || null;
  if (!trimmedTaxId && !input.countryAllowsConsumerFinalWithoutTaxId) {
    return null;
  }
  return {
    legalName: input.legalName,
    taxId: trimmedTaxId,
    taxIdCountry: input.taxIdCountry,
    taxIdLabel: taxIdLocalName(input.taxIdCountry),
    isConsumerFinal: trimmedTaxId === null,
  };
}

export interface LeadSaleSellerInfo {
  legalName: string;
  taxId: string | null;
  taxIdCountry: TaxIdCountry | string;
  address?: string | null;
  email?: string | null;
  phone?: string | null;
}

export interface LeadSaleDocumentInput {
  documentNumber: string;
  issuedAt: string | null;
  concept: string;
  currency: string;
  totalCents: number;
  sriDocumentNumber?: string | null;
  sriAuthorizationNumber?: string | null;
}

export interface LeadSaleDocumentViewModel {
  stage: LeadSaleDocumentStage;
  title: string;
  documentNumber: string;
  issuedAt: string | null;
  concept: string;
  currency: string;
  seller: LeadSaleSellerInfo;
  customer: LeadSaleCustomerIdentity;
  lineItems: LeadSaleLineItem[];
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  ivaRatePercent: number | null;
  showsTaxLine: boolean;
  taxNote: string | null;
  sriDocumentNumber: string | null;
  sriAuthorizationNumber: string | null;
  receiptLegalNotice: string | null;
}

export function buildLeadSaleDocumentViewModel(input: {
  document: LeadSaleDocumentInput;
  seller: LeadSaleSellerInfo;
  customer: LeadSaleCustomerIdentity;
  ivaRate?: number;
}): LeadSaleDocumentViewModel {
  const stage = resolveLeadSaleDocumentStage(input.document);
  const treatment = resolveLeadSaleTaxTreatment(
    input.customer.taxIdCountry,
    input.document.totalCents,
    input.ivaRate,
  );
  const lineItems = buildLeadSaleLineItems(input.document.concept, treatment.totalCents);

  return {
    stage,
    title: LEAD_SALE_DOCUMENT_TITLES[stage],
    documentNumber: input.document.documentNumber,
    issuedAt: input.document.issuedAt,
    concept: input.document.concept,
    currency: input.document.currency,
    seller: input.seller,
    customer: input.customer,
    lineItems,
    subtotalCents: treatment.subtotalCents,
    taxCents: treatment.taxCents,
    totalCents: treatment.totalCents,
    ivaRatePercent: treatment.ivaRatePercent,
    showsTaxLine: treatment.showsTaxLine,
    taxNote: treatment.taxNote,
    sriDocumentNumber: input.document.sriDocumentNumber?.trim() || null,
    sriAuthorizationNumber: input.document.sriAuthorizationNumber?.trim() || null,
    receiptLegalNotice: stage === "receipt" ? LEAD_SALE_RECEIPT_LEGAL_NOTICE : null,
  };
}
