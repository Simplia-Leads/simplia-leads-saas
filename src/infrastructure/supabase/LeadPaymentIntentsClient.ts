import { supabase } from "@/lib/supabase";
import type {
  LeadPaymentIntentRow,
  LeadPaymentProofSummary,
  LeadPaymentReviewDecision,
} from "@/domain/payments/leadPaymentIntent";
import type { LeadPaymentProvider, LeadPaymentStatus } from "@/domain/payments/leadPayments";

/**
 * Lectura de cobros para el dashboard (`/integraciones → Cobros`, pestañas
 * Por revisar / Esperando pago / Historial). Lectura DIRECTA por PostgREST
 * (`lead_payment_intents`/`lead_payment_proofs` ya traen RLS
 * `is_organization_member(...) OR check_is_platform_admin()` desde la Fase 1
 * — mismo patrón que `LeadPaymentSettingsClient.ts`). Solo la DECISIÓN
 * (`admin_decide_review`) y la URL firmada del comprobante pasan por
 * `lead-payments-api`, porque esas sí necesitan `service_role`.
 */

const errorMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  const record = error && typeof error === "object" ? (error as { message?: unknown }) : {};
  return String(record.message || "No se pudo comunicar con Cobros.");
};

const parseFunctionError = async (error: unknown): Promise<string> => {
  const context = error && typeof error === "object" ? (error as { context?: Response }).context : null;
  if (context) {
    try {
      const payload = (await context.clone().json()) as { error?: unknown };
      return String(payload.error || errorMessage(error));
    } catch {
      return errorMessage(error);
    }
  }
  return errorMessage(error);
};

interface ProofRow {
  id: string;
  status: string;
  submitted_at: string;
  extracted_amount_cents: number | null;
  extracted_currency: string | null;
  extracted_document_number: string | null;
  check_amount_matches: boolean | null;
  check_account_is_ours: boolean | null;
  check_document_number_unused: boolean | null;
  check_currency_matches: boolean | null;
}

interface IntentRow {
  id: string;
  organization_id: string;
  conversation_id: string;
  contact_id: string | null;
  provider: string | null;
  status: string;
  currency: string;
  amount_expected_cents: number;
  amount_confirmed_cents: number | null;
  concept: string;
  short_reference: string;
  pay_url: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
  lead_payment_proofs: ProofRow[] | null;
}

const INTENT_COLUMNS = `
  id, organization_id, conversation_id, contact_id, provider, status, currency,
  amount_expected_cents, amount_confirmed_cents, concept, short_reference, pay_url,
  reviewed_by, reviewed_at, review_note, expires_at, created_at, updated_at,
  lead_payment_proofs (
    id, status, submitted_at, extracted_amount_cents, extracted_currency,
    extracted_document_number, check_amount_matches, check_account_is_ours,
    check_document_number_unused, check_currency_matches
  )
`;

const toProof = (row: ProofRow): LeadPaymentProofSummary => ({
  id: row.id,
  status: row.status === "rejected" ? "rejected" : "submitted",
  submittedAt: row.submitted_at,
  extractedAmountCents: row.extracted_amount_cents,
  extractedCurrency: row.extracted_currency,
  extractedDocumentNumber: row.extracted_document_number,
  checkAmountMatches: row.check_amount_matches,
  checkAccountIsOurs: row.check_account_is_ours,
  checkDocumentNumberUnused: row.check_document_number_unused,
  checkCurrencyMatches: row.check_currency_matches,
});

const toIntent = (row: IntentRow): LeadPaymentIntentRow => ({
  id: row.id,
  organizationId: row.organization_id,
  conversationId: row.conversation_id,
  contactId: row.contact_id,
  provider: (row.provider as LeadPaymentProvider | null) ?? null,
  status: row.status as LeadPaymentStatus,
  currency: row.currency,
  amountExpectedCents: row.amount_expected_cents,
  amountConfirmedCents: row.amount_confirmed_cents,
  concept: row.concept,
  shortReference: row.short_reference,
  payUrl: row.pay_url,
  reviewedBy: row.reviewed_by,
  reviewedAt: row.reviewed_at,
  reviewNote: row.review_note,
  expiresAt: row.expires_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  proofs: (row.lead_payment_proofs ?? []).map(toProof).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
});

/** Últimos 200 cobros del negocio — suficiente para las tres secciones sin paginar todavía. */
export async function fetchLeadPaymentIntents(organizationId: string): Promise<LeadPaymentIntentRow[]> {
  const { data, error } = await supabase
    .from("lead_payment_intents")
    .select(INTENT_COLUMNS)
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as IntentRow[]).map(toIntent);
}

export async function decideLeadPaymentReview(params: {
  leadPaymentIntentId: string;
  decision: LeadPaymentReviewDecision;
  note?: string;
  amountConfirmedCents?: number;
}): Promise<void> {
  const { error } = await supabase.functions.invoke("lead-payments-api", {
    body: {
      action: "admin_decide_review",
      leadPaymentIntentId: params.leadPaymentIntentId,
      decision: params.decision,
      note: params.note?.trim() || undefined,
      amountConfirmedCents: params.amountConfirmedCents,
    },
  });
  if (error) throw new Error(await parseFunctionError(error));
}

export async function getLeadPaymentProofSignedUrl(proofId: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke("lead-payments-api", {
    body: { action: "get_proof_signed_url", proofId },
  });
  if (error) throw new Error(await parseFunctionError(error));
  return (data as { signedUrl: string }).signedUrl;
}
