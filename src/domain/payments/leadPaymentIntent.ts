/**
 * Cobros en el Chat — Servicios (SL-PMO-016). Vista de solo lectura de un
 * cobro para el dashboard del negocio (pestaña "Cobros" → Por revisar /
 * Esperando pago / Historial). Distinto de `paymentSettingsForm.ts`
 * (configuración) y de `leadPayments.ts` (máquina de estados pura, que este
 * módulo reutiliza para agrupar por sección — nunca duplica la lista de
 * estados).
 */
import type { LeadPaymentProvider, LeadPaymentStatus } from "./leadPayments";

export interface LeadPaymentProofSummary {
  id: string;
  status: "submitted" | "rejected";
  submittedAt: string;
  extractedAmountCents: number | null;
  extractedCurrency: string | null;
  extractedDocumentNumber: string | null;
  checkAmountMatches: boolean | null;
  checkAccountIsOurs: boolean | null;
  checkDocumentNumberUnused: boolean | null;
  checkCurrencyMatches: boolean | null;
}

export interface LeadPaymentIntentRow {
  id: string;
  organizationId: string;
  conversationId: string;
  contactId: string | null;
  provider: LeadPaymentProvider | null;
  status: LeadPaymentStatus;
  currency: string;
  amountExpectedCents: number;
  amountConfirmedCents: number | null;
  concept: string;
  shortReference: string;
  payUrl: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  proofs: LeadPaymentProofSummary[];
}

export type LeadPaymentReviewSection = "por_revisar" | "esperando_pago" | "historial";

/** Único punto de verdad para "en qué sección del dashboard cae este cobro" — nunca reinventar la lista de estados por sección en otro archivo. */
const SECTION_BY_STATUS: Record<LeadPaymentStatus, LeadPaymentReviewSection> = {
  draft: "esperando_pago",
  awaiting_method: "esperando_pago",
  awaiting_payment: "esperando_pago",
  proof_submitted: "por_revisar",
  under_review: "por_revisar",
  partially_paid: "esperando_pago",
  paid: "historial",
  rejected: "historial",
  expired: "historial",
  canceled: "historial",
  refunded: "historial",
};

export function resolveLeadPaymentReviewSection(status: LeadPaymentStatus): LeadPaymentReviewSection {
  return SECTION_BY_STATUS[status];
}

export function groupLeadPaymentIntentsBySection(
  intents: LeadPaymentIntentRow[],
): Record<LeadPaymentReviewSection, LeadPaymentIntentRow[]> {
  const groups: Record<LeadPaymentReviewSection, LeadPaymentIntentRow[]> = {
    por_revisar: [],
    esperando_pago: [],
    historial: [],
  };
  for (const intent of intents) {
    groups[resolveLeadPaymentReviewSection(intent.status)].push(intent);
  }
  return groups;
}

export type LeadPaymentReviewDecision = "paid" | "partially_paid" | "rejected";
