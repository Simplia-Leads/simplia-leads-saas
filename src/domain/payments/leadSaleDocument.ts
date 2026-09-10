/**
 * Comprobante de cobro / factura que el NEGOCIO le entrega a SU cliente final
 * (SL-PMO-016 §15) — pure domain, no React/Supabase/browser APIs.
 *
 * Reutiliza el mismo MODELO que ya usa la facturación de planes de Simplia
 * (`src/domain/billing/invoice.ts`, `/ajustes/facturacion`): un solo registro
 * con DOS títulos posibles. Mientras nadie ha registrado un número fiscal
 * real, es un "Comprobante de cobro" (acuse de recibo, no válido como factura
 * ante el SRI); en cuanto se registra `sriDocumentNumber`/
 * `sriAuthorizationNumber`, el MISMO registro pasa a titularse "Factura".
 * Nunca hay dos documentos para un mismo cobro (§15.3).
 *
 * Deliberadamente NO importa nada de src/domain/billing/invoice.ts: aunque el
 * modelo es el mismo, la dirección del dinero es la opuesta (aquí el emisor
 * es el NEGOCIO, no Simplia) — mantenerlos desacoplados evita que un cambio
 * en la facturación de planes de Simplia altere sin querer lo que un negocio
 * le factura a sus propios clientes. Sí reutiliza el validador de
 * identificación fiscal país-agnóstico (`../billing/taxId`), que es
 * infraestructura genuinamente compartida y no específica de una dirección
 * de dinero — duplicarlo sería la misma clase de deriva que ese archivo ya
 * advierte evitar.
 *
 * Mirrored in Deno at supabase/functions/_shared/lead-sale-document-model.ts
 * — keep in sync (enforced by tests/features/leadSaleDocumentParity.test.mjs).
 *
 * Referencia de diseño: docs/business/SL-PMO-016_Cobros_en_el_Chat_Servicios_v1.0.md §15
 */

import { taxIdLocalName, type TaxIdCountry } from "../billing/taxId";

export type LeadSaleDocumentStage = "receipt" | "invoice";

export const LEAD_SALE_DOCUMENT_TITLES: Record<LeadSaleDocumentStage, string> = {
  receipt: "Comprobante de cobro",
  invoice: "Factura",
};

/** Texto idéntico al que ya usa /ajustes/facturacion (§15.11: "se reutiliza literal"). */
export const LEAD_SALE_RECEIPT_LEGAL_NOTICE =
  "Este documento no constituye un comprobante de venta autorizado por el SRI.";

export const LEAD_SALE_NON_EC_TAX_NOTE =
  "Exportación de servicios — operación no gravada con IVA en Ecuador.";

const DEFAULT_IVA_RATE = 0.15;

const money = (value: number): number => Math.round(value * 100) / 100;

/**
 * Deriva el número del documento a partir de la referencia corta del cobro
 * (`lead_payment_intents.short_reference`, ya única por índice) — evita una
 * segunda secuencia solo para esto. "COB-" + la referencia sin su prefijo
 * "P" propio (p. ej. `PZ3K` -> `COB-Z3K`).
 */
export function buildLeadSaleDocumentNumber(shortReference: string): string {
  const withoutPrefix = shortReference.startsWith("P") ? shortReference.slice(1) : shortReference;
  return `COB-${withoutPrefix}`;
}

/** §15.3: el mismo registro pasa de "Comprobante de cobro" a "Factura" al registrar el número SRI. */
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

/**
 * `tax_id_country = 'EC'` back-splits the IVA-included total; every other
 * country is treated as an export of services (no tax line) — same rule as
 * billing/invoice.ts's resolveTaxTreatment, duplicated in cents (not USD
 * floats) because the underlying amount here comes from
 * lead_payment_intents.amount_confirmed_cents.
 */
export function resolveLeadSaleTaxTreatment(
  country: TaxIdCountry | string | null | undefined,
  totalCents: number,
  ivaRate: number = DEFAULT_IVA_RATE,
): LeadSaleTaxTreatment {
  const normalizedCountry = (country ?? "").toString().trim().toUpperCase();

  if (normalizedCountry === "EC") {
    const subtotalCents = Math.round(totalCents / (1 + ivaRate));
    const taxCents = totalCents - subtotalCents; // resta, no multiplica: garantiza subtotal+tax===total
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

/**
 * A diferencia de la facturación de planes (varias líneas: base + extras),
 * un cobro de Cobros es UN concepto + UN monto (lead_payment_intents.concept
 * / amount_confirmed_cents) — se modela igual como arreglo por si SL-PMO-017
 * (productos, carrito multi-línea) lo necesita más adelante, sin cambiar la
 * forma del documento.
 */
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

/**
 * §15.8/§15.9. `countryAllowsConsumerFinalWithoutTaxId` viene de fuera (regla
 * por país, no una constante aquí — el umbral varía por país y no se
 * hardcodea). Devuelve null cuando el país exige identificación, el cliente
 * no la dio, y tampoco admite consumidor final: el documento NO puede
 * emitirse todavía, pero eso nunca bloquea la cita/servicio ya pagado — solo
 * bloquea ESTE documento hasta que el dato llegue.
 */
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
  /** El NEGOCIO, nunca Simplia (§15.12, RN-01). */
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

/**
 * Combina todo lo anterior en el view model que renderiza el PDF (Fase 3) y
 * el mensaje del bot en el chat. `customer` ya debe venir resuelto por
 * `resolveLeadSaleCustomerIdentity` — esta función no decide si el documento
 * puede emitirse, solo lo arma una vez que sí puede.
 */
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
