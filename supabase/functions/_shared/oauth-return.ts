import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;

/**
 * A dónde vuelve el navegador al terminar el consentimiento de Google o
 * Microsoft. Antes de 2026-10-26 siempre volvía al onboarding; desde que el
 * correo es opcional, lo normal es conectarlo DESPUÉS, desde
 * /integraciones?tab=correo. Un negocio que ya tiene Chatwoot (ya activado)
 * vuelve ahí; uno que sigue en su configuración inicial, al wizard.
 * Si la consulta falla se usa el wizard, que ya sabía mostrar el resultado.
 */
export const isOrganizationActivated = async (
    supabase: SupabaseClient,
    organizationId: string,
): Promise<boolean> => {
    try {
        const { data } = await supabase
            .from("organization_chatwoot_accounts")
            .select("organization_id")
            .eq("organization_id", organizationId)
            .limit(1)
            .maybeSingle();
        return Boolean(data);
    } catch {
        return false;
    }
};

export const oauthReturnUrl = (
    returnBaseUrl: string,
    options: { activated: boolean; breProjectId: string | null; param: "gcal" | "ms"; result: "connected" | "error" },
): string => {
    if (options.activated) return `${returnBaseUrl}/integraciones?tab=correo&${options.param}=${options.result}`;
    return options.breProjectId
        ? `${returnBaseUrl}/configuracion-inicial/${options.breProjectId}?${options.param}=${options.result}`
        : `${returnBaseUrl}/configuracion-inicial?${options.param}=${options.result}`;
};
