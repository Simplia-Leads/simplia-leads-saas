/* eslint-disable @typescript-eslint/no-explicit-any */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";

const serve = Deno.serve;

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-view-account, x-admin-view-organization",
};

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, any>;

const ADMIN_ROLES = ["company_owner", "company_admin"];
// `as const` + InvitableRole: el guard de más abajo pasa a estrechar el tipo,
// así el rol que llega a la base ya no es un string cualquiera.
const INVITABLE_ROLES = ["company_admin", "project_admin", "marketing", "operator", "viewer"] as const;
type InvitableRole = (typeof INVITABLE_ROLES)[number];
const isInvitableRole = (value: string): value is InvitableRole =>
    (INVITABLE_ROLES as readonly string[]).includes(value);

const cleanText = (value: unknown) => String(value ?? "").trim();

const errorMessage = (error: unknown) => {
    if (error instanceof Error) return error.message;
    if (typeof error === "string") return error;
    try {
        return JSON.stringify(error);
    } catch {
        return String(error);
    }
};

const jsonResponse = (payload: Record<string, unknown>, init?: ResponseInit) =>
    new Response(JSON.stringify(payload), {
        ...init,
        headers: { ...corsHeaders, "Content-Type": "application/json", ...(init?.headers || {}) },
    });

interface AuthProfile {
    userId: string;
    organizationId: string | null;
    role: string | null;
    isPlatformAdmin: boolean;
}

// "Ver dashboard" (/admin → Suscripciones): platform_admin no tiene
// organización propia, así que cuando manda x-admin-view-organization (solo
// esa vista lo hace) se le resuelve la organización objetivo para poder
// listar/invitar equipo de ese negocio.
const getAuthProfile = async (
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

const requireOrgAdmin = (profile: AuthProfile | null): profile is AuthProfile & { organizationId: string } => {
    if (!profile || !profile.organizationId) return false;
    if (profile.isPlatformAdmin) return true;
    return ADMIN_ROLES.includes(profile.role || "");
};

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");

        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const body = await req.json().catch(() => ({} as UnknownRecord));
        const adminViewOrganizationId = cleanText(req.headers.get("x-admin-view-organization")) || null;
        const profile = await getAuthProfile(supabase, req.headers.get("Authorization"), adminViewOrganizationId);
        if (!requireOrgAdmin(profile)) {
            return jsonResponse({ ok: false, error: "Solo el administrador del negocio puede invitar usuarios." }, { status: 403 });
        }

        const action = cleanText(body.action || "invite") || "invite";
        if (!profile.isPlatformAdmin) {
            const { data: subscription, error: subscriptionError } = await supabase
                .from("organization_subscriptions")
                .select("status")
                .eq("organization_id", profile.organizationId)
                .maybeSingle();
            if (subscriptionError) throw new Error(subscriptionError.message);
            if (!subscription || !["active", "past_due"].includes(cleanText((subscription as UnknownRecord).status))) {
                return jsonResponse({
                    ok: false,
                    error: "La gestión de Equipo se habilita después de activar un plan pagado.",
                }, { status: 403 });
            }
        }

        if (action === "list") {
            const { data: members, error: membersError } = await supabase
                .from("organization_members")
                .select("user_id, role, status, created_at")
                .eq("organization_id", profile.organizationId);
            if (membersError) throw new Error(membersError.message);

            const { data: invitations, error: invitationsError } = await supabase
                .from("organization_invitations")
                .select("id, email, role, status, created_at")
                .eq("organization_id", profile.organizationId)
                .eq("status", "pending");
            if (invitationsError) throw new Error(invitationsError.message);

            const userIds = (members as UnknownRecord[] | null)?.map((m) => m.user_id) || [];
            const { data: memberProfiles } = userIds.length
                ? await supabase.from("user_profiles").select("id, email, display_name").in("id", userIds)
                : { data: [] as UnknownRecord[] };

            const profilesById = new Map((memberProfiles as UnknownRecord[] | null || []).map((p) => [p.id, p]));
            const enrichedMembers = (members as UnknownRecord[] | null || []).map((m) => ({
                ...m,
                email: profilesById.get(m.user_id)?.email ?? null,
                displayName: profilesById.get(m.user_id)?.display_name ?? null,
            }));

            return jsonResponse({ ok: true, members: enrichedMembers, pendingInvitations: invitations });
        }

        if (action === "invite") {
            const email = cleanText(body.email).toLowerCase();
            const role = cleanText(body.role) || "operator";

            if (!email || !email.includes("@")) {
                return jsonResponse({ ok: false, error: "Ingresa un correo válido." }, { status: 400 });
            }
            if (!isInvitableRole(role)) {
                return jsonResponse({ ok: false, error: `Rol inválido: ${role}` }, { status: 400 });
            }

            const { data: orgData } = await supabase
                .from("organizations")
                .select("name")
                .eq("id", profile.organizationId)
                .maybeSingle();
            const businessName = (orgData as UnknownRecord | null)?.name ?? "tu negocio";

            const { error: inviteError } = await supabase.auth.admin.inviteUserByEmail(email, {
                data: {
                    invited_organization_id: profile.organizationId,
                    invited_role: role,
                    invited_by: profile.userId,
                    business_name: businessName,
                },
                redirectTo: cleanText(body.redirectTo) || undefined,
            });
            if (inviteError) throw new Error(inviteError.message);

            const { error: recordError } = await supabase
                .from("organization_invitations")
                .upsert(
                    {
                        organization_id: profile.organizationId,
                        email,
                        role,
                        status: "pending",
                        invited_by: profile.userId,
                    },
                    { onConflict: "organization_id,email,status" },
                );
            if (recordError) throw new Error(recordError.message);

            return jsonResponse({ ok: true });
        }

        if (action === "revoke_invitation") {
            const invitationId = cleanText(body.invitationId);
            if (!invitationId) return jsonResponse({ ok: false, error: "invitationId es obligatorio." }, { status: 400 });

            const { error } = await supabase
                .from("organization_invitations")
                .update({ status: "revoked" })
                .eq("id", invitationId)
                .eq("organization_id", profile.organizationId);
            if (error) throw new Error(error.message);

            return jsonResponse({ ok: true });
        }

        if (action === "remove_member") {
            const userId = cleanText(body.userId);
            if (!userId) return jsonResponse({ ok: false, error: "userId es obligatorio." }, { status: 400 });
            if (userId === profile.userId) {
                return jsonResponse({ ok: false, error: "No puedes eliminarte a ti mismo." }, { status: 400 });
            }

            const { error } = await supabase
                .from("organization_members")
                .update({ status: "disabled" })
                .eq("organization_id", profile.organizationId)
                .eq("user_id", userId);
            if (error) throw new Error(error.message);

            return jsonResponse({ ok: true });
        }

        return jsonResponse({ ok: false, error: `Acción desconocida: ${action}` }, { status: 400 });
    } catch (error) {
        return jsonResponse({ ok: false, error: errorMessage(error) }, { status: 500 });
    }
});
