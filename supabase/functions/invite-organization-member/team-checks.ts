/**
 * Las comprobaciones antes de sumar a alguien al equipo: el grupo está libre y el correo no tiene ya una cuenta
 * (incidente de Metrovalores, 2026-12-28). Viven aparte para que `index.ts` no crezca (tope de tamaño de
 * `architectureBoundaries`).
 */
import { cleanText } from "./common.ts";
import type { SupabaseClient, UnknownRecord } from "./common.ts";

// Grupos del equipo (2026-12-08): misma regla que src/domain/team/memberGroups.ts.
export const GROUP_NAME_MAX_LENGTH = 80;

export const groupNameProblem = (name: string): string | null => {
    if (!name) return "Escribe el nombre del grupo.";
    if (name.length > GROUP_NAME_MAX_LENGTH) return `El nombre no puede pasar de ${GROUP_NAME_MAX_LENGTH} caracteres.`;
    return null;
};

export const isUniqueViolation = (error: { code?: string } | null | undefined) => error?.code === "23505";

export type GroupCheck = { ok: true; name: string } | { ok: false; status: number; error: string };

/**
 * El grupo es del negocio y está libre: sin persona activa y sin invitación pendiente (hoy cabe una sola persona por
 * grupo). `exceptUserId` es quien ya está en él (al reactivarlo o reemplazarlo); `exceptEmail`, a quien se vuelve a
 * invitar al mismo grupo.
 */
export const checkGroupIsFree = async (
    supabase: SupabaseClient,
    organizationId: string,
    groupId: string,
    options: { exceptUserId?: string; exceptEmail?: string } = {},
): Promise<GroupCheck> => {
    const { data: group, error } = await supabase
        .from("organization_member_groups")
        .select("id, name")
        .eq("organization_id", organizationId)
        .eq("id", groupId)
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (!group) return { ok: false, status: 404, error: "Ese grupo no existe en tu negocio." };
    const name = String((group as UnknownRecord).name);

    const { data: occupants, error: occupantsError } = await supabase
        .from("organization_members")
        .select("user_id")
        .eq("organization_id", organizationId)
        .eq("group_id", groupId)
        .eq("status", "active");
    if (occupantsError) throw new Error(occupantsError.message);
    if (((occupants as UnknownRecord[] | null) || []).some((row) => String(row.user_id) !== options.exceptUserId)) {
        return {
            ok: false,
            status: 409,
            error: `El grupo «${name}» ya tiene a una persona. Para cambiarla usa «Actualizar contacto», o elige otro grupo.`,
        };
    }

    const { data: pending, error: pendingError } = await supabase
        .from("organization_invitations")
        .select("email")
        .eq("organization_id", organizationId)
        .eq("group_id", groupId)
        .eq("status", "pending");
    if (pendingError) throw new Error(pendingError.message);
    const waiting = ((pending as UnknownRecord[] | null) || [])
        .map((row) => cleanText(row.email).toLowerCase())
        .find((email) => email !== (options.exceptEmail || ""));
    if (waiting) {
        return {
            ok: false,
            status: 409,
            error: `El grupo «${name}» ya espera a ${waiting}. Revoca esa invitación o elige otro grupo.`,
        };
    }
    return { ok: true, name };
};

/** Una cuenta de SimpliaLeads que ya existe con ese correo, y su membresía en este negocio (null si no tiene). */
export interface ExistingAccount {
    userId: string;
    membershipStatus: string | null;
    /** Ya creó su contraseña o entró alguna vez: no necesita otro enlace (misma regla que «Reenviar invitación»). */
    hasSignedIn: boolean;
}

/**
 * `inviteUserByEmail` solo da de alta cuentas NUEVAS: a una que ya existe le reenvía el correo y nada más, porque
 * `handle_new_user()` no vuelve a correr. Así quedó atascada una persona de Metrovalores (2026-12-28): membresía
 * desactivada, invitación pendiente para siempre y, al entrar, «Pago inicial pendiente». Por eso, antes de invitar o
 * de actualizar un contacto, se mira si el correo ya tiene cuenta.
 */
export const findExistingAccount = async (
    supabase: SupabaseClient,
    organizationId: string,
    email: string,
): Promise<ExistingAccount | null> => {
    const { data: profiles, error } = await supabase
        .from("user_profiles")
        .select("id")
        .eq("email", email)
        .limit(1);
    if (error) throw new Error(error.message);
    const userId = cleanText(((profiles as UnknownRecord[] | null) || [])[0]?.id);
    if (!userId) return null;

    const [{ data: member, error: memberError }, { data: authUser, error: authError }] = await Promise.all([
        supabase
            .from("organization_members")
            .select("status")
            .eq("organization_id", organizationId)
            .eq("user_id", userId)
            .maybeSingle(),
        supabase.auth.admin.getUserById(userId),
    ]);
    if (memberError) throw new Error(memberError.message);
    if (authError) throw new Error(authError.message);
    return {
        userId,
        membershipStatus: member ? cleanText((member as UnknownRecord).status) || null : null,
        hasSignedIn: Boolean(authUser?.user?.email_confirmed_at || authUser?.user?.last_sign_in_at),
    };
};

export const ACCOUNT_IN_ANOTHER_BUSINESS =
    "Ese correo ya tiene una cuenta de SimpliaLeads que no es de tu negocio. Usa otro correo para esta persona.";
