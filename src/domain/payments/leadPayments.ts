/**
 * Cobros en el Chat — Servicios (SL-PMO-016), Fase 2: dominio puro.
 *
 * El lead le paga al NEGOCIO dentro del chat — dirección OPUESTA a
 * src/domain/billing/ (negocio -> Simplia). No importar nada de billing/ aquí
 * ni al revés; son dos flujos de dinero distintos que solo comparten forma.
 *
 * Mirrored in Deno at supabase/functions/_shared/lead-payments-model.ts — keep
 * in sync (enforced by tests/features/leadPaymentsModelParity.test.mjs). El
 * bot de n8n consume la versión Deno indirectamente vía la función de borde de
 * la Fase 3; la app consume esta.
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

/** Estados en los que sigue existiendo un cobro "en vuelo" (SL-PMO-016 §6). */
export const OPEN_LEAD_PAYMENT_STATUSES: readonly LeadPaymentStatus[] = [
  "draft",
  "awaiting_method",
  "awaiting_payment",
  "proof_submitted",
  "under_review",
  "partially_paid",
];

/**
 * Máquina de estados (§6). Cada clave lista los estados a los que SÍ se puede
 * transicionar desde ella. Una transición no listada aquí nunca debe
 * ejecutarse — ni por el bot, ni por un admin, ni por un webhook.
 */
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

// ---------------------------------------------------------------------------
// Cálculo de monto (§5.4)
// ---------------------------------------------------------------------------

export interface AmountSettingsInput {
  amountMode: LeadPaymentAmountMode;
  fixedAmountCents: number | null;
  percentageBps: number | null;
  /** Precio del ítem de catálogo en la unidad de moneda (no centavos), si el modo es catalog_price. */
  catalogPriceUnits: number | null;
}

/**
 * Devuelve el monto esperado en centavos, o null si la configuración no
 * alcanza para calcularlo (p. ej. catalog_price sin ítem de catálogo
 * resuelto). Un null aquí significa "el bot no puede continuar sin
 * intervención humana", nunca "cobrar cero".
 */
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

// ---------------------------------------------------------------------------
// Verificación de comprobante (§5.7 / §8.3): auto-rechazo vs revisión humana
// ---------------------------------------------------------------------------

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

/**
 * Clasifica un comprobante ya procesado por el modelo de visión. La regla
 * (§5.7-bis, reconciliada con RN-02 — la IA nunca APRUEBA) es: los chequeos
 * DETERMINÍSTICOS e INEQUÍVOCOS (cuenta ajena, moneda equivocada, número de
 * comprobante repetido) se pueden auto-RECHAZAR sin violar RN-02, porque
 * rechazar no es aprobar. Todo lo AMBIGUO — monto parcial, monto de más,
 * comprobante ilegible con datos parciales — siempre va a revisión humana.
 * Nunca hay una rama "auto-aprobar".
 */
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

// ---------------------------------------------------------------------------
// Ventana de pago y expiración (§7.1 / §7.2)
// ---------------------------------------------------------------------------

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

/**
 * Espejo puro y testeable de lo que decide `claim_due_lead_payments` en SQL
 * (fuente de verdad real en producción). Existe para poder probar la lógica
 * de "qué recordatorio toca ahora" sin una base de datos — igual que
 * `computeServiceHoursLiveStatus()` espeja la lógica de horario de n8n.
 * `remindersSent` es 0-based (cuántos ya se enviaron); offsets es la lista
 * ordenada de minutos desde la creación en que debe salir cada recordatorio.
 */
export function nextDueReminderStepIndex(
  createdAt: Date,
  remindersSent: number,
  reminderOffsetsMin: readonly number[],
  now: Date = new Date(),
): number | null {
  for (let i = remindersSent; i < reminderOffsetsMin.length; i++) {
    const dueAt = createdAt.getTime() + reminderOffsetsMin[i] * 60 * 1000;
    if (now.getTime() >= dueAt) return i + 1; // step_key es 1-based ("reminder_1", ...)
    return null; // los offsets están ordenados: si este no venció, ninguno posterior tampoco
  }
  return null;
}

// ---------------------------------------------------------------------------
// Referencia corta (§11.5)
// ---------------------------------------------------------------------------

const SHORT_REFERENCE_PREFIX = "P";

/**
 * Referencia corta, ≤15 caracteres SIEMPRE (el `clientTransactionId` de la
 * API de links de PayPhone acepta máximo 15 — verificado, §11.5). Se deriva
 * de un valor de secuencia (`public.lead_payment_short_ref_seq`, creada en la
 * migración de Fase 1), codificado en base 36 — GARANTÍA real de unicidad
 * por ser monótonamente creciente, no una esperanza probabilística sobre un
 * recorte de UUID. Un bigint en base 36 cabe en 13 caracteres como máximo,
 * así que con el prefijo de 1 carácter nunca se acerca al límite de 15.
 */
export function generateShortReference(sequenceValue: number | bigint): string {
  return `${SHORT_REFERENCE_PREFIX}${sequenceValue.toString(36).toUpperCase()}`;
}

// ---------------------------------------------------------------------------
// Activar/desactivar (§13-bis: no-retroactividad, calcada de campañas)
// ---------------------------------------------------------------------------

/**
 * Un cobro solo debe atenderse si el módulo estaba activo cuando se creó —
 * misma regla que ya existe para Campañas (`enabled_at`), y por la misma
 * razón: activar Cobros no debe alcanzar retroactivamente conversaciones que
 * ya estaban en curso antes del switch.
 */
export function isLeadPaymentEligibleForSettings(
  intentCreatedAt: Date,
  settingsEnabledAt: Date | null,
): boolean {
  if (settingsEnabledAt === null) return true;
  return intentCreatedAt.getTime() >= settingsEnabledAt.getTime();
}
