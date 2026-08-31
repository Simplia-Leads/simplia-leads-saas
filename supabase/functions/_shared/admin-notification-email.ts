// Misma configuración que ya leen (cada uno con su propia copia)
// organization-integrations-api::request_activation y
// payments-onboarding-api::sendInternalPaymentAlert — billing_settings.
// admin_notification_email, forma { email, emails: string[] }, con
// soporte@simpliaconsulting.com como último fallback. No se tocan esas dos
// copias existentes (ya funcionan); esta es la versión compartida para
// código nuevo, empezando por operational-reminders-sweep.
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, unknown>;

const cleanText = (value: unknown): string => String(value ?? "").trim();

export async function resolveAdminNotificationEmails(supabase: SupabaseClient): Promise<string[]> {
    const { data } = await supabase
        .from("billing_settings")
        .select("value")
        .eq("key", "admin_notification_email")
        .maybeSingle();
    const setting = ((data as UnknownRecord | null)?.value as UnknownRecord | undefined) ?? {};
    const configured = [
        cleanText(setting.email),
        ...(Array.isArray(setting.emails) ? (setting.emails as unknown[]).map(cleanText) : []),
    ]
        .map((email) => email.toLowerCase())
        .filter(Boolean);
    const unique = Array.from(new Set(configured));
    return unique.length ? unique : ["soporte@simpliaconsulting.com"];
}
