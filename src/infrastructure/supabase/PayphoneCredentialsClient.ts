import { supabase } from "@/lib/supabase";

/**
 * Credenciales de PayPhone Links por negocio, para `/integraciones → Cobros`
 * (SL-PMO-016 §5.10). Van por `lead-payments-api` (acciones
 * `save_payphone_credentials`/`get_payphone_credentials_status`) porque
 * `set_organization_secret` solo lo puede ejecutar `service_role` — nunca
 * directo desde el navegador, a diferencia de la configuración simple de
 * `organization_payment_settings` (ver LeadPaymentSettingsClient.ts).
 *
 * Nunca se lee el valor guardado: solo si existe o no (`hasToken`/
 * `hasStoreId`), igual que Meta CAPI hace con `tokenLast4`.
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

export interface PayphoneCredentialsStatus {
  hasToken: boolean;
  hasStoreId: boolean;
}

export async function getPayphoneCredentialsStatus(organizationId: string): Promise<PayphoneCredentialsStatus> {
  const { data, error } = await supabase.functions.invoke("lead-payments-api", {
    body: { action: "get_payphone_credentials_status", organizationId },
  });
  if (error) throw new Error(await parseFunctionError(error));
  return data as PayphoneCredentialsStatus;
}

export async function savePayphoneCredentials(
  organizationId: string,
  credentials: { token?: string; storeId?: string },
): Promise<void> {
  const { error } = await supabase.functions.invoke("lead-payments-api", {
    body: {
      action: "save_payphone_credentials",
      organizationId,
      token: credentials.token?.trim() || undefined,
      storeId: credentials.storeId?.trim() || undefined,
    },
  });
  if (error) throw new Error(await parseFunctionError(error));
}
