/**
 * Subscription pricing rules — pure domain, no React/Supabase.
 *
 * Mirrors the period-close arithmetic implemented in Postgres by
 * `public.close_due_billing_periods()` (migrations 20260706124000 +
 * 20260707120000): a billing period charges the plan's base price plus one
 * extra-SQL fee for every qualified lead beyond the plan's quota, plus one
 * extra-message fee for every outgoing WhatsApp message beyond the plan's
 * bundle. Plan prices already include IVA (15%) per the SimpliaLeads
 * "Opción B" pricing model; OpenAI/IA usage is paid by each client with
 * their own key and never appears here.
 */

export interface PlanPricingTerms {
  basePriceUsd: number;
  includedLeads: number;
  extraLeadPriceUsd: number;
  includedWhatsappMessages: number;
  extraWhatsappMessagePriceUsd: number;
}

export interface PeriodUsage {
  qualifiedLeads: number;
  whatsappMessages: number;
}

export interface PeriodCharges {
  qualifiedLeads: number;
  includedLeads: number;
  extraLeads: number;
  leadExtrasAmountUsd: number;
  whatsappMessages: number;
  includedWhatsappMessages: number;
  extraWhatsappMessages: number;
  whatsappExtrasAmountUsd: number;
  totalUsd: number;
}

const roundUsd = (value: number): number => Math.round(value * 100) / 100;

const clampCount = (value: number): number => Math.max(0, Math.floor(value));

export function computePeriodCharges(terms: PlanPricingTerms, usage: PeriodUsage): PeriodCharges {
  const qualifiedLeads = clampCount(usage.qualifiedLeads);
  const whatsappMessages = clampCount(usage.whatsappMessages);

  const extraLeads = Math.max(0, qualifiedLeads - terms.includedLeads);
  const leadExtrasAmountUsd = roundUsd(extraLeads * terms.extraLeadPriceUsd);

  const extraWhatsappMessages = Math.max(0, whatsappMessages - terms.includedWhatsappMessages);
  const whatsappExtrasAmountUsd = roundUsd(extraWhatsappMessages * terms.extraWhatsappMessagePriceUsd);

  return {
    qualifiedLeads,
    includedLeads: terms.includedLeads,
    extraLeads,
    leadExtrasAmountUsd,
    whatsappMessages,
    includedWhatsappMessages: terms.includedWhatsappMessages,
    extraWhatsappMessages,
    whatsappExtrasAmountUsd,
    totalUsd: roundUsd(terms.basePriceUsd + leadExtrasAmountUsd + whatsappExtrasAmountUsd),
  };
}
