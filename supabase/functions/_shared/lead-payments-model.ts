/**
 * Cobros en el Chat — Servicios (SL-PMO-016), Fase 2: dominio puro (espejo Deno).
 *
 * Espejo BYTE-A-BYTE de src/domain/payments/leadPayments.ts — mantener en
 * sincronía (paridad forzada por tests/features/leadPaymentsModelParity.test.mjs,
 * mismo patrón que invoiceModelParity.test.mjs). Deno no puede importar desde
 * src/, por eso la duplicación es deliberada, no descuido.
 *
 * El lead le paga al NEGOCIO dentro del chat — dirección OPUESTA a
 * _shared/invoice-model.ts (negocio -> Simplia).
 *
 * Referencia de diseño: docs/business/SL-PMO-016_Cobros_en_el_Chat_Servicios_v1.0.md
 */

export type LeadPaymentProvider =
  | "bank_transfer"
  | "payphone_link"
  | "kushki_link"
  | "datafast_link"
  | "deuna_link"
  | "manual_link";

export type LeadPaymentStatus =
  | "draft"
  | "awaiting_method"
  | "awaiting_payment"
  | "proof_submitted"
  | "under_review"
  | "paid"
  | "partially_paid"
  | "rejected"
  | "expired"
  | "canceled"
  | "refunded";

export type LeadPaymentAmountMode = "fixed" | "percentage" | "catalog_price";

export const OPEN_LEAD_PAYMENT_STATUSES: readonly LeadPaymentStatus[] = [
  "draft",
  "awaiting_method",
  "awaiting_payment",
  "proof_submitted",
  "under_review",
  "partially_paid",
];

const LEAD_PAYMENT_TRANSITIONS: Record<LeadPaymentStatus, readonly LeadPaymentStatus[]> = {
  draft: ["awaiting_method", "canceled"],
  awaiting_method: ["awaiting_payment", "canceled", "expired"],
  awaiting_payment: ["proof_submitted", "paid", "canceled", "expired"],
  proof_submitted: ["under_review"],
  under_review: ["paid", "partially_paid", "rejected", "awaiting_payment"],
  partially_paid: ["proof_submitted", "paid", "canceled", "expired"],
  paid: ["refunded"],
  rejected: ["awaiting_payment", "canceled"],
  expired: [],
  canceled: [],
  refunded: [],
};

export function canTransitionLeadPayment(
  from: LeadPaymentStatus,
  to: LeadPaymentStatus,
): boolean {
  return LEAD_PAYMENT_TRANSITIONS[from].includes(to);
}

export function isOpenLeadPaymentStatus(status: LeadPaymentStatus): boolean {
  return OPEN_LEAD_PAYMENT_STATUSES.includes(status);
}

export interface AmountSettingsInput {
  amountMode: LeadPaymentAmountMode;
  fixedAmountCents: number | null;
  percentageBps: number | null;
  catalogPriceUnits: number | null;
}

export function computeExpectedAmountCents(
  settings: AmountSettingsInput,
  fullPriceCents: number | null,
): number | null {
  switch (settings.amountMode) {
    case "fixed":
      return settings.fixedAmountCents && settings.fixedAmountCents > 0
        ? settings.fixedAmountCents
        : null;
    case "percentage": {
      if (!settings.percentageBps || !fullPriceCents || fullPriceCents <= 0) return null;
      return Math.round((fullPriceCents * settings.percentageBps) / 10000);
    }
    case "catalog_price": {
      if (settings.catalogPriceUnits === null || settings.catalogPriceUnits === undefined) return null;
      return Math.round(settings.catalogPriceUnits * 100);
    }
    default:
      return null;
  }
}

export interface ProofChecks {
  amountMatches: boolean | null;
  accountIsOurs: boolean | null;
  documentNumberUnused: boolean | null;
  currencyMatches: boolean | null;
}

export type ProofVerdict =
  | "auto_reject_wrong_account"
  | "auto_reject_wrong_currency"
  | "auto_reject_duplicate_document"
  | "auto_reject_illegible"
  | "needs_human_review";

export function classifyProofCheck(checks: ProofChecks): ProofVerdict {
  if (checks.accountIsOurs === false) return "auto_reject_wrong_account";
  if (checks.currencyMatches === false) return "auto_reject_wrong_currency";
  if (checks.documentNumberUnused === false) return "auto_reject_duplicate_document";
  if (
    checks.amountMatches === null &&
    checks.accountIsOurs === null &&
    checks.currencyMatches === null
  ) {
    return "auto_reject_illegible";
  }
  return "needs_human_review";
}

export function isPaymentWindowExpired(
  createdAt: Date,
  windowHours: number,
  now: Date = new Date(),
): boolean {
  const expiresAtMs = createdAt.getTime() + windowHours * 60 * 60 * 1000;
  return now.getTime() >= expiresAtMs;
}

export function computePaymentExpiresAt(createdAt: Date, windowHours: number): Date {
  return new Date(createdAt.getTime() + windowHours * 60 * 60 * 1000);
}

export function nextDueReminderStepIndex(
  createdAt: Date,
  remindersSent: number,
  reminderOffsetsMin: readonly number[],
  now: Date = new Date(),
): number | null {
  for (let i = remindersSent; i < reminderOffsetsMin.length; i++) {
    const dueAt = createdAt.getTime() + reminderOffsetsMin[i] * 60 * 1000;
    if (now.getTime() >= dueAt) return i + 1;
    return null;
  }
  return null;
}

const SHORT_REFERENCE_PREFIX = "PAG-";

export function generateShortReference(leadPaymentIntentId: string): string {
  const hex = leadPaymentIntentId.replace(/-/g, "").toUpperCase();
  return `${SHORT_REFERENCE_PREFIX}${hex.slice(0, 8)}`;
}

export function isLeadPaymentEligibleForSettings(
  intentCreatedAt: Date,
  settingsEnabledAt: Date | null,
): boolean {
  if (settingsEnabledAt === null) return true;
  return intentCreatedAt.getTime() >= settingsEnabledAt.getTime();
}
