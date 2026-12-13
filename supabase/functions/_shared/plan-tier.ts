// Tier de plan de una organización, resuelto contra la única fuente de verdad:
// public.organization_plan_tier(organization_id) → 'trial' | 'paid'.
//
// Vive aquí porque tres funciones lo necesitan y el gate de plan real siempre
// es el del backend (SL-PMO-011 §4): el candado de la UI solo evita que se
// intente, nunca impide que alguien llame la acción desde devtools.

import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";
import type { PlanTier } from "./channel-catalog.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;

export type { PlanTier };

const cleanText = (value: unknown): string => String(value ?? "").trim();

/**
 * Por defecto "paid": una organización sin fila de prueba y sin suscripción no
 * debe degradarse por accidente. Misma política que la función SQL, y misma
 * que aplica si la RPC falla — negar acceso por un error transitorio de red
 * sería peor que concederlo, porque el cobro ya está resuelto por otra vía.
 */
export const resolveOrgPlanTier = async (
    supabase: SupabaseClient,
    organizationId: string,
): Promise<PlanTier> => {
    const { data } = await supabase.rpc("organization_plan_tier", { p_organization_id: organizationId });
    return cleanText(data) === "trial" ? "trial" : "paid";
};

/**
 * Igual que resolveOrgPlanTier, pero lanza si la RPC falla. Para decisiones que
 * escriben, como activar un negocio: caer en "paid" por un error transitorio
 * activaría un negocio en prueba sin arrancar su reloj de prueba.
 *
 * Nunca decidas «está en prueba» con la sola existencia de su fila en
 * organization_trials: una fila `converted` es un negocio que ya paga.
 */
export const resolveOrgPlanTierOrThrow = async (
    supabase: SupabaseClient,
    organizationId: string,
): Promise<PlanTier> => {
    const { data, error } = await supabase.rpc("organization_plan_tier", { p_organization_id: organizationId });
    if (error) throw new Error(`No se pudo leer el plan del negocio: ${error.message}`);
    return cleanText(data) === "trial" ? "trial" : "paid";
};

/**
 * true si la organización está en prueba gratuita y por tanto no puede tocar
 * una función que sea de plan pagado.
 */
export const isTrialOrganization = async (
    supabase: SupabaseClient,
    organizationId: string,
): Promise<boolean> => (await resolveOrgPlanTier(supabase, organizationId)) === "trial";
