import { supabase } from "@/lib/supabase";
import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";
import {
  DEFAULT_LEAD_PAYMENT_SETTINGS,
  IMPLEMENTED_PAYMENT_METHODS,
  validateLeadPaymentSettingsForm,
  type BankAccountFormEntry,
  type ImplementedPaymentMethod,
  type LeadPaymentSettingsForm,
} from "@/domain/payments/paymentSettingsForm";

/**
 * Adaptador de `/integraciones → Cobros` (SL-PMO-016 §13-bis).
 *
 * Habla directamente con PostgREST, sin Edge Function — mismo patrón que
 * CampaignSettingsClient: `public.organization_payment_settings`
 * (migración 20260909120000) ya trae su propia RLS con el candado de plan
 * pagado dentro de la policy de escritura, así que un negocio en prueba
 * recibe el error ahí aunque llame desde la consola del navegador.
 *
 * Las credenciales de PayPhone (token/storeId) NO viven aquí — van por
 * PayphoneCredentialsClient.ts, porque set_organization_secret solo lo puede
 * llamar service_role (verificado contra la base viva).
 */

interface PaymentSettingsRow {
  organization_id: string;
  enabled: boolean;
  enabled_methods: string[] | null;
  default_currency: string;
  amount_mode: string;
  fixed_amount_cents: number | null;
  percentage_bps: number | null;
  bank_accounts: BankAccountFormEntry[] | null;
  payment_window_hours: number;
  reminder_offsets_min: number[] | null;
  review_sla_hours: number;
}

const SETTINGS_COLUMNS = [
  "organization_id",
  "enabled",
  "enabled_methods",
  "default_currency",
  "amount_mode",
  "fixed_amount_cents",
  "percentage_bps",
  "bank_accounts",
  "payment_window_hours",
  "reminder_offsets_min",
  "review_sla_hours",
].join(", ");

const toForm = (row: PaymentSettingsRow): LeadPaymentSettingsForm => ({
  enabled: row.enabled,
  // Un método que el frontend no implementa (kushki_link, datafast_link...)
  // solo puede venir de una fila creada por otra vía — se descarta en vez de
  // romper el formulario, igual que CampaignSettingsClient con eligibleStages.
  enabledMethods: (row.enabled_methods ?? []).filter(
    (method): method is ImplementedPaymentMethod =>
      (IMPLEMENTED_PAYMENT_METHODS as readonly string[]).includes(method),
  ),
  defaultCurrency: row.default_currency,
  amountMode: (row.amount_mode as LeadPaymentSettingsForm["amountMode"]) ?? "fixed",
  fixedAmountCents: row.fixed_amount_cents,
  percentageBps: row.percentage_bps,
  bankAccounts: row.bank_accounts ?? [],
  paymentWindowHours: row.payment_window_hours,
  reminderOffsetsMin: row.reminder_offsets_min ?? [60, 360],
  reviewSlaHours: row.review_sla_hours,
});

export async function fetchLeadPaymentSettings(organizationId: string): Promise<LeadPaymentSettingsForm> {
  const { data, error } = await supabase
    .from("organization_payment_settings")
    .select(SETTINGS_COLUMNS)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return { ...DEFAULT_LEAD_PAYMENT_SETTINGS };
  return toForm(data as unknown as PaymentSettingsRow);
}

export async function saveLeadPaymentSettings(
  organizationId: string,
  settings: LeadPaymentSettingsForm,
): Promise<LeadPaymentSettingsForm> {
  // Las mismas reglas están como CHECK en la tabla; validar aquí solo da un
  // mensaje entendible en vez de un error crudo de constraint.
  const errors = validateLeadPaymentSettingsForm(settings);
  const firstError = Object.values(errors)[0];
  if (firstError) throw new Error(firstError);

  const { data, error } = await supabase
    .from("organization_payment_settings")
    .upsert(
      {
        organization_id: organizationId,
        enabled: settings.enabled,
        enabled_methods: settings.enabledMethods,
        default_currency: settings.defaultCurrency.trim().toUpperCase(),
        amount_mode: settings.amountMode,
        fixed_amount_cents: settings.amountMode === "fixed" ? settings.fixedAmountCents : null,
        percentage_bps: settings.amountMode === "percentage" ? settings.percentageBps : null,
        bank_accounts: settings.bankAccounts,
        payment_window_hours: settings.paymentWindowHours,
        reminder_offsets_min: settings.reminderOffsetsMin,
        review_sla_hours: settings.reviewSlaHours,
      },
      { onConflict: "organization_id" },
    )
    .select(SETTINGS_COLUMNS)
    .single();

  if (error) {
    // 42501 = la policy rechazó la escritura. En la práctica solo pasa por el
    // candado de plan pagado.
    if (error.code === "42501") {
      throw new Error("Cobros se habilita en el plan completo.");
    }
    throw new Error(error.message);
  }
  return toForm(data as unknown as PaymentSettingsRow);
}

/**
 * Recompila el prompt del bot (onboarding-bre-api → `regenerate_bot_settings`)
 * para que el compilador vuelva a leer `organization_payment_settings` con
 * su valor actual. NO publica nada — deja un `candidate` de settings, igual
 * que cualquier guardado en Ajustes → Bot, así que el negocio debe ir ahí a
 * revisar el diff y presionar "Publicar" antes de que el bot en vivo cambie.
 *
 * Es determinístico (sin IA) salvo que el negocio ADEMÁS tenga sedes con
 * geoenriquecimiento pendiente desde Ajustes → Sedes — eso sí usa la propia
 * clave `openai_api_key_app` del negocio (SL-PMO-010), nunca la de Simplia.
 */
export async function regenerateBotPrompt(): Promise<{ changedBlocks: string[]; warnings: string[] }> {
  return invokeAuthenticatedFunction("onboarding-bre-api", { action: "regenerate_bot_settings" });
}
