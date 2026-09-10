/**
 * Reglas puras del formulario de configuración de Cobros
 * (`/integraciones → Cobros`, SL-PMO-016 §13-bis). Espejo exacto de los CHECK
 * de `public.organization_payment_settings` (migración
 * 20260909120000_lead_payments_services_phase1.sql) — la validación que manda
 * es la de la base de datos; esto existe para que la UI explique el problema
 * antes de mandar la petición, no para sustituirla. Si cambia un CHECK, esto
 * tiene que cambiar con él.
 *
 * Sin React, sin Supabase, sin APIs del navegador.
 */

import type { LeadPaymentAmountMode } from "./leadPayments";

export type { LeadPaymentAmountMode };

/**
 * De los seis proveedores que el diseño contempla (§5.10), hoy solo
 * `bank_transfer` y `payphone_link` están implementados en `lead-payments-api`
 * (Fase 3) — los demás (`kushki_link`, `datafast_link`, `deuna_link`,
 * `manual_link`) existen en el CHECK de la base de datos para no tener que
 * migrar de nuevo cuando se implementen, pero el formulario todavía no los
 * ofrece como opción real.
 */
export const IMPLEMENTED_PAYMENT_METHODS = ["bank_transfer", "payphone_link"] as const;
export type ImplementedPaymentMethod = (typeof IMPLEMENTED_PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<ImplementedPaymentMethod, string> = {
  bank_transfer: "Transferencia bancaria (con revisión de comprobante)",
  payphone_link: "Link de pago PayPhone",
};

export interface BankAccountFormEntry {
  bankName: string;
  accountType: string;
  accountNumber: string;
  holderName: string;
  holderTaxId: string;
  currency: string;
}

export const EMPTY_BANK_ACCOUNT: BankAccountFormEntry = {
  bankName: "",
  accountType: "ahorros",
  accountNumber: "",
  holderName: "",
  holderTaxId: "",
  currency: "USD",
};

export interface LeadPaymentSettingsForm {
  enabled: boolean;
  enabledMethods: ImplementedPaymentMethod[];
  defaultCurrency: string;
  amountMode: LeadPaymentAmountMode;
  fixedAmountCents: number | null;
  percentageBps: number | null;
  bankAccounts: BankAccountFormEntry[];
  paymentWindowHours: number;
  reminderOffsetsMin: number[];
  reviewSlaHours: number;
}

export const DEFAULT_LEAD_PAYMENT_SETTINGS: LeadPaymentSettingsForm = {
  enabled: false,
  enabledMethods: [],
  defaultCurrency: "USD",
  amountMode: "fixed",
  fixedAmountCents: null,
  percentageBps: null,
  bankAccounts: [],
  paymentWindowHours: 24,
  reminderOffsetsMin: [60, 360],
  reviewSlaHours: 24,
};

export interface LeadPaymentSettingsValidationErrors {
  enabledMethods?: string;
  defaultCurrency?: string;
  fixedAmountCents?: string;
  percentageBps?: string;
  bankAccounts?: string;
  paymentWindowHours?: string;
  reviewSlaHours?: string;
}

/**
 * Espeja los CHECK reales: default_currency char_length=3,
 * payment_window_hours 1-72, percentage_bps 100-10000 (1%-100%),
 * review_sla_hours 4-72, y la exigencia de negocio de que activar Cobros con
 * un método de transferencia requiere al menos una cuenta configurada (si no,
 * el bot no tendría qué mostrarle al lead — ver select_bank_transfer en
 * lead-payments-api, que rechaza sin cuenta con 409).
 */
export function validateLeadPaymentSettingsForm(form: LeadPaymentSettingsForm): LeadPaymentSettingsValidationErrors {
  const errors: LeadPaymentSettingsValidationErrors = {};

  if (form.enabled && form.enabledMethods.length === 0) {
    errors.enabledMethods = "Activa al menos un método de pago.";
  }

  if (form.defaultCurrency.trim().length !== 3) {
    errors.defaultCurrency = "La moneda es un código de 3 letras (USD, EUR, COP...).";
  }

  if (form.amountMode === "fixed" && (!form.fixedAmountCents || form.fixedAmountCents <= 0)) {
    errors.fixedAmountCents = "Ingresa un monto fijo mayor a cero.";
  }

  if (form.amountMode === "percentage") {
    if (!form.percentageBps || form.percentageBps < 100 || form.percentageBps > 10000) {
      errors.percentageBps = "El porcentaje debe estar entre 1% y 100%.";
    }
  }

  if (form.enabledMethods.includes("bank_transfer") && form.bankAccounts.length === 0) {
    errors.bankAccounts = "Agrega al menos una cuenta bancaria para ofrecer transferencia.";
  }

  if (form.paymentWindowHours < 1 || form.paymentWindowHours > 72) {
    errors.paymentWindowHours = "La ventana de pago debe estar entre 1 y 72 horas.";
  }

  if (form.reviewSlaHours < 4 || form.reviewSlaHours > 72) {
    errors.reviewSlaHours = "El plazo de revisión debe estar entre 4 y 72 horas.";
  }

  return errors;
}

export function isLeadPaymentSettingsFormValid(form: LeadPaymentSettingsForm): boolean {
  return Object.keys(validateLeadPaymentSettingsForm(form)).length === 0;
}

/** Centavos -> texto de input ("$5.00" -> value 500 -> "5.00"), y de vuelta. */
export function centsToAmountInput(cents: number | null): string {
  if (cents === null || cents === undefined) return "";
  return (cents / 100).toFixed(2);
}

export function amountInputToCents(value: string): number | null {
  const parsed = Number.parseFloat(value.replace(",", "."));
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.round(parsed * 100);
}

/** 3000 (bps) <-> "30" (texto del input, en porcentaje entero). */
export function bpsToPercentInput(bps: number | null): string {
  if (bps === null || bps === undefined) return "";
  return (bps / 100).toString();
}

export function percentInputToBps(value: string): number | null {
  const parsed = Number.parseFloat(value.replace(",", "."));
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.round(parsed * 100);
}
