import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";

export interface OrganizationMember {
    user_id: string;
    role: string;
    status: string;
    created_at: string;
    email: string | null;
    displayName: string | null;
    /** Productos que atiende. Vacío = no recibe leads del reparto automático. */
    products: string[];
    /** Leads en seguimiento humano que tiene abiertos ahora mismo. */
    openLeads: number;
}

export interface PendingInvitation {
    id: string;
    email: string;
    role: string;
    status: string;
    created_at: string;
}

/**
 * Producto al que se puede adscribir un asesor.
 *
 * Lo deriva el servidor con el mismo módulo que usa el reparto, para que el
 * admin no pueda asignar un producto que luego el reparto no reconozca.
 */
export interface AssignableProductOption {
    value: string;
    category: string | null;
}

interface ListTeamResponse {
    ok: boolean;
    error?: string;
    members: OrganizationMember[];
    pendingInvitations: PendingInvitation[];
    assignableProducts: AssignableProductOption[];
    /** Leads en la cola que no cubre ningún asesor. Solo lo ve el admin. */
    unassignedLeads: number;
}

interface ActionResponse {
    ok: boolean;
    error?: string;
}

const FUNCTION_NAME = "invite-organization-member";

export const listTeam = async (): Promise<
    Pick<ListTeamResponse, "members" | "pendingInvitations" | "assignableProducts" | "unassignedLeads">
> => {
    const result = await invokeAuthenticatedFunction<ListTeamResponse>(FUNCTION_NAME, { action: "list" });
    if (!result.ok) throw new Error(result.error || "No se pudo cargar el equipo.");
    return {
        members: result.members,
        pendingInvitations: result.pendingInvitations,
        assignableProducts: result.assignableProducts ?? [],
        unassignedLeads: result.unassignedLeads ?? 0,
    };
};

export const inviteTeamMember = async (email: string, role: string, displayName?: string): Promise<void> => {
    // Sin `redirectTo`, Supabase manda al invitado al Site URL (la raíz de la
    // app). Ahí `detectSessionInUrl` canjea el token, lo deja DENTRO con sesión
    // iniciada... y nunca le pide una contraseña. La siguiente vez que intente
    // entrar con correo y contraseña no puede, porque no tiene ninguna, y acaba
    // teniendo que usar "olvidé mi contraseña" para una cuenta que acaba de
    // estrenar. Mandarlo a /reset-password cierra el círculo.
    const redirectTo = typeof window !== "undefined"
        ? `${window.location.origin}/reset-password`
        : undefined;

    const result = await invokeAuthenticatedFunction<ActionResponse>(FUNCTION_NAME, {
        action: "invite", email, role, redirectTo, displayName,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo enviar la invitación.");
};

/**
 * Pone o corrige el nombre de alguien del equipo.
 *
 * Pasa por la Edge Function porque `user_profiles` tiene RLS de «solo yo»: desde el navegador nadie
 * puede escribir el nombre de otra persona. Es lo que hace que el selector de asesor diga «Lukas» y
 * no su correo.
 */
export const updateTeamMemberDisplayName = async (userId: string, displayName: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<ActionResponse>(FUNCTION_NAME, {
        action: "set_member_display_name", userId, displayName,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo guardar el nombre.");
};

export const revokeInvitation = async (invitationId: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<ActionResponse>(FUNCTION_NAME, { action: "revoke_invitation", invitationId });
    if (!result.ok) throw new Error(result.error || "No se pudo revocar la invitación.");
};

/** Vuelve a dar acceso a alguien desactivado. Sin esto, eliminar no tiene vuelta atrás. */
export const reactivateTeamMember = async (userId: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<ActionResponse>(FUNCTION_NAME, {
        action: "reactivate_member", userId,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo reactivar al miembro.");
};

export const updateTeamMemberRole = async (userId: string, role: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<ActionResponse>(FUNCTION_NAME, {
        action: "update_member_role", userId, role,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo cambiar el rol.");
};

/** Reemplaza la lista completa de productos del asesor (no es un diff parcial). */
export const setTeamMemberProducts = async (userId: string, products: string[]): Promise<void> => {
    const result = await invokeAuthenticatedFunction<ActionResponse>(FUNCTION_NAME, {
        action: "set_member_products", userId, products,
    });
    if (!result.ok) throw new Error(result.error || "No se pudieron guardar los productos.");
};

/**
 * Elimina un miembro traspasando sus leads abiertos.
 *
 * `transferTo` vacío devuelve los leads al reparto automático, que ya excluye al
 * eliminado porque su membresía queda desactivada antes del traspaso.
 */
export const removeTeamMember = async (userId: string, transferTo?: string | null): Promise<number> => {
    const result = await invokeAuthenticatedFunction<ActionResponse & { transferredLeads?: number }>(
        FUNCTION_NAME,
        { action: "remove_member", userId, transferTo: transferTo || "" },
    );
    if (!result.ok) throw new Error(result.error || "No se pudo eliminar al miembro.");
    return result.transferredLeads ?? 0;
};
