// Fase D del RBAC interno (docs/admin/RBAC_INTERNO_SIMPLIALEADS.md): engancha
// las capacidades finas ya definidas en la Fase A a las Edge Functions
// EXISTENTES (organization-integrations-api, payments-onboarding-api,
// support-api, provider-status-api), que hasta ahora solo comprobaban
// "¿es platform_admin?" — todo o nada, igual para las 50+ acciones
// `admin_*` de esos cuatro archivos.
//
// Diseño deliberado: UN solo punto de comprobación por archivo (un mapa
// `acción → capacidades[]`, revisado una vez justo después del gate grueso
// existente), no 50+ inserciones dispersas dentro de cada rama `if (action
// === "admin_...")`. Es más seguro de auditar y de mantener, y dado que el
// único platform_admin real hoy tiene `platform_owner` (todas las
// capacidades), este cambio es invisible en el comportamiento actual —
// empieza a importar recién cuando exista un segundo rol interno más
// limitado.
//
// El gate GRUESO (¿esta persona es platform_admin?) NO se toca en ninguno
// de los cuatro archivos: sigue siendo la condición previa e indispensable.
// Esto solo AÑADE una restricción por encima, nunca quita ninguna.
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";
import {
    INTERNAL_ROLE_CODES,
    isInternalCapability,
    ROLE_CAPABILITIES,
    type InternalCapability,
    type InternalRoleCode,
} from "./internal-permissions.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;

const isInternalRoleCode = (value: string): value is InternalRoleCode => (INTERNAL_ROLE_CODES as string[]).includes(value);

/** Roles internos finos ACTIVOS de un usuario ya confirmado platform_admin. */
export async function resolveInternalRoleCodes(supabase: SupabaseClient, userId: string): Promise<InternalRoleCode[]> {
    const { data, error } = await supabase
        .from("internal_role_assignments")
        .select("role_code")
        .eq("user_id", userId)
        .is("revoked_at", null);
    if (error) throw new Error(error.message);
    return ((data ?? []) as { role_code: string }[]).map((row) => row.role_code).filter(isInternalRoleCode);
}

/**
 * Capacidades otorgadas por un break-glass ACTIVO (Fase F, §18) — nunca
 * incluye manage_internal_staff/approve_critical_action/view_audit_log, el
 * propio CHECK de `break_glass_grants` ya lo impide en el origen.
 */
async function resolveActiveBreakGlassCapabilities(supabase: SupabaseClient, userId: string): Promise<InternalCapability[]> {
    const { data, error } = await supabase
        .from("break_glass_grants")
        .select("capability")
        .eq("user_id", userId)
        .is("revoked_at", null)
        .gt("expires_at", new Date().toISOString());
    if (error) throw new Error(error.message);
    return ((data ?? []) as { capability: string }[]).map((row) => row.capability).filter(isInternalCapability);
}

/**
 * Capacidades EFECTIVAS de un usuario: las de sus roles internos activos,
 * más las de cualquier break-glass activo. Este es el conjunto que debe
 * usarse para CUALQUIER chequeo de autorización — `resolveInternalRoleCodes`
 * por sí solo ya no basta desde que existe break-glass.
 */
export async function resolveEffectiveCapabilities(supabase: SupabaseClient, userId: string): Promise<InternalCapability[]> {
    const [roleCodes, breakGlassCapabilities] = await Promise.all([
        resolveInternalRoleCodes(supabase, userId),
        resolveActiveBreakGlassCapabilities(supabase, userId),
    ]);
    const capabilities = new Set<InternalCapability>(breakGlassCapabilities);
    for (const role of roleCodes) {
        for (const capability of ROLE_CAPABILITIES[role]) capabilities.add(capability);
    }
    return Array.from(capabilities);
}

/**
 * Exige al menos UNA de las capacidades dadas (OR). Lanza un Error con
 * `.status = 403` — la convención ya establecida en este repo para errores
 * HTTP con código propio (ver `requirePlatformAdmin` en
 * payments-onboarding-api/index.ts:413). Los 4 catch-all de estas Edge
 * Functions leen esa propiedad antes de caer a su heurística por defecto.
 */
export function requireAnyInternalCapability(effectiveCapabilities: InternalCapability[], capabilities: InternalCapability[]): void {
    if (capabilities.length === 0) return;
    if (!capabilities.some((capability) => effectiveCapabilities.includes(capability))) {
        throw Object.assign(new Error("Tu rol interno no tiene permiso para esta acción."), { status: 403 });
    }
}

/**
 * Aplica un mapa acción→capacidades requeridas. Una acción ausente del mapa
 * no añade ninguna restricción (queda solo con el gate grueso existente) —
 * cada archivo que use esto debe enumerar TODAS sus acciones admin_* para
 * no dejar huecos por omisión.
 */
export function requireCapabilityForAction(
    effectiveCapabilities: InternalCapability[],
    action: string,
    actionCapabilities: Record<string, InternalCapability[]>,
): void {
    const required = actionCapabilities[action];
    if (!required) return;
    requireAnyInternalCapability(effectiveCapabilities, required);
}
