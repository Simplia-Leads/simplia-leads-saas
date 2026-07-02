import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";

export interface OrganizationMember {
    user_id: string;
    role: string;
    status: string;
    created_at: string;
    email: string | null;
    displayName: string | null;
}

export interface PendingInvitation {
    id: string;
    email: string;
    role: string;
    status: string;
    created_at: string;
}

interface ListTeamResponse {
    ok: boolean;
    error?: string;
    members: OrganizationMember[];
    pendingInvitations: PendingInvitation[];
}

interface ActionResponse {
    ok: boolean;
    error?: string;
}

const FUNCTION_NAME = "invite-organization-member";

export const listTeam = async (): Promise<Pick<ListTeamResponse, "members" | "pendingInvitations">> => {
    const result = await invokeAuthenticatedFunction<ListTeamResponse>(FUNCTION_NAME, { action: "list" });
    if (!result.ok) throw new Error(result.error || "No se pudo cargar el equipo.");
    return { members: result.members, pendingInvitations: result.pendingInvitations };
};

export const inviteTeamMember = async (email: string, role: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<ActionResponse>(FUNCTION_NAME, { action: "invite", email, role });
    if (!result.ok) throw new Error(result.error || "No se pudo enviar la invitación.");
};

export const revokeInvitation = async (invitationId: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<ActionResponse>(FUNCTION_NAME, { action: "revoke_invitation", invitationId });
    if (!result.ok) throw new Error(result.error || "No se pudo revocar la invitación.");
};

export const removeTeamMember = async (userId: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<ActionResponse>(FUNCTION_NAME, { action: "remove_member", userId });
    if (!result.ok) throw new Error(result.error || "No se pudo eliminar al miembro.");
};
