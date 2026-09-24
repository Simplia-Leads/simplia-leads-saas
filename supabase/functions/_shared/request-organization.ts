/**
 * Resuelve el NEGOCIO de una petición del dashboard a partir de la sesión,
 * nunca a partir del `accountId` de Chatwoot que manda el cliente.
 *
 * Incidente 2026-09-24 (docs/operacion/INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md):
 * dos Chatwoot self-hosted numeran sus cuentas desde 1, así que un
 * `account_id` NO identifica a un negocio. Cualquier camino que lo trate como
 * clave mezcla los datos de dos negocios.
 *
 * Regla: negocio = `user_profiles.current_organization_id` del que llama, o —
 * solo para platform_admin en "Entrar como administrador" — el header
 * `x-admin-view-organization`. Mismo patrón que chatwoot-proxy.
 */
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;

export type RequestOrganization = {
    userId: string;
    role: string | null;
    isPlatformAdmin: boolean;
    organizationId: string | null;
    /** Cuenta de Chatwoot de ESE negocio (null si todavía no está activado). */
    chatwootAccountId: number | null;
};

const cleanText = (value: unknown) => String(value ?? "").trim();

export const resolveRequestOrganization = async (
    supabase: SupabaseClient,
    req: Request,
): Promise<RequestOrganization | null> => {
    const jwt = cleanText(req.headers.get("Authorization")).replace(/^Bearer\s+/i, "");
    if (!jwt) return null;

    const { data: userData, error: userError } = await supabase.auth.getUser(jwt);
    if (userError || !userData.user) return null;

    const { data: profile, error: profileError } = await supabase
        .from("user_profiles")
        .select("role, current_organization_id")
        .eq("id", userData.user.id)
        .maybeSingle();
    if (profileError) return null;

    const role = cleanText(profile?.role) || null;
    const isPlatformAdmin = role === "platform_admin";
    const adminViewOrganizationId = cleanText(req.headers.get("x-admin-view-organization"));
    const organizationId = isPlatformAdmin
        ? adminViewOrganizationId || null
        : cleanText(profile?.current_organization_id) || null;

    let chatwootAccountId: number | null = null;
    if (organizationId) {
        const { data: mapping } = await supabase
            .from("organization_chatwoot_accounts")
            .select("chatwoot_account_id")
            .eq("organization_id", organizationId)
            .maybeSingle();
        const numeric = Number(mapping?.chatwoot_account_id);
        chatwootAccountId = Number.isFinite(numeric) && numeric > 0 ? Math.trunc(numeric) : null;
    }

    return { userId: userData.user.id, role, isPlatformAdmin, organizationId, chatwootAccountId };
};

/**
 * Miembro activo del negocio resuelto y con acceso operativo. platform_admin
 * pasa siempre (solo llega aquí con un negocio si mandó el header de view-as).
 */
export const hasOperationalOrganizationAccess = async (
    supabase: SupabaseClient,
    context: RequestOrganization,
): Promise<boolean> => {
    if (!context.organizationId) return false;
    if (context.isPlatformAdmin) return true;
    const [{ count: memberships }, { data: operationalAccess }] = await Promise.all([
        supabase
            .from("organization_members")
            .select("organization_id", { count: "exact", head: true })
            .eq("organization_id", context.organizationId)
            .eq("user_id", context.userId)
            .eq("status", "active"),
        supabase.rpc("organization_has_operational_access", { p_organization_id: context.organizationId }),
    ]);
    return (memberships ?? 0) === 1 && operationalAccess === true;
};

/**
 * El cliente todavía manda `accountId` (compatibilidad). Si lo manda y NO
 * coincide con la cuenta del negocio resuelto, es un frontend desfasado o una
 * petición manipulada: se rechaza en vez de operar sobre otra cuenta.
 */
export const accountIdMatchesOrganization = (
    requestedAccountId: unknown,
    context: RequestOrganization,
): boolean => {
    const numeric = Number(requestedAccountId);
    if (!Number.isFinite(numeric) || numeric <= 0) return true;
    return context.chatwootAccountId === Math.trunc(numeric);
};
