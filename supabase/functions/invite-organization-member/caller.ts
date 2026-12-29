/**
 * Quién llama y si administra el negocio (o es Simplia entrando como administrador). Vive aparte para que
 * `index.ts` no crezca (tope de tamaño de `architectureBoundaries`).
 */
import { cleanText } from "./common.ts";
import type { SupabaseClient, UnknownRecord } from "./common.ts";

export const ADMIN_ROLES = ["company_owner", "company_admin"];

export interface AuthProfile {
    userId: string;
    organizationId: string | null;
    role: string | null;
    isPlatformAdmin: boolean;
}

// "Ver dashboard" (/admin → Suscripciones): platform_admin no tiene
// organización propia, así que cuando manda x-admin-view-organization (solo
// esa vista lo hace) se le resuelve la organización objetivo para poder
// listar/invitar equipo de ese negocio.
export const getAuthProfile = async (
    supabase: SupabaseClient,
    authHeader: string | null,
    adminViewOrganizationId: string | null,
): Promise<AuthProfile | null> => {
    const jwt = cleanText(authHeader).replace(/^Bearer\s+/i, "");
    if (!jwt) return null;

    const { data: userData, error: userError } = await supabase.auth.getUser(jwt);
    if (userError || !userData.user) return null;

    const { data: profile, error: profileError } = await supabase
        .from("user_profiles")
        .select("role, current_organization_id")
        .eq("id", userData.user.id)
        .maybeSingle();
    if (profileError) return null;

    const profileRole = cleanText((profile as UnknownRecord | null)?.role) || null;
    const isPlatformAdmin = profileRole === "platform_admin";
    const organizationId = (isPlatformAdmin && adminViewOrganizationId)
        ? adminViewOrganizationId
        : cleanText((profile as UnknownRecord | null)?.current_organization_id) || null;

    let membershipRole: string | null = null;
    if (organizationId && !(isPlatformAdmin && adminViewOrganizationId)) {
        const { data: membership } = await supabase
            .from("organization_members")
            .select("role")
            .eq("organization_id", organizationId)
            .eq("user_id", userData.user.id)
            .maybeSingle();
        membershipRole = cleanText((membership as UnknownRecord | null)?.role) || null;
    }

    return {
        userId: userData.user.id,
        organizationId,
        role: membershipRole || profileRole,
        isPlatformAdmin,
    };
};

export const requireOrgAdmin = (profile: AuthProfile | null): profile is AuthProfile & { organizationId: string } => {
    if (!profile || !profile.organizationId) return false;
    if (profile.isPlatformAdmin) return true;
    return ADMIN_ROLES.includes(profile.role || "");
};
