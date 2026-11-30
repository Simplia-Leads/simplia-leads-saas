import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";
import type { WeeklySchedule } from "@/domain/assignment/weeklyShift";

/**
 * Cómo recibe leads un asesor (`organization_member_lead_settings`, 2026-11-30). Lo lee
 * `assign_lead_to_advisor`; la regla está en src/domain/assignment/leadRouting.ts.
 */
export interface MemberLeadSettings {
    /** 0.5 / 1 / 2 / 3: la mitad, normal, el doble, el triple. */
    weight: number;
    /** Ausente = no recibe ningún lead nuevo. */
    available: boolean;
    availabilityChangedAt: string | null;
    /** Null = sin horario cargado = siempre en turno. */
    schedule: WeeklySchedule | null;
}

export const DEFAULT_LEAD_SETTINGS: MemberLeadSettings = {
    weight: 1,
    available: true,
    availabilityChangedAt: null,
    schedule: null,
};

export interface OrganizationMember {
    user_id: string;
    role: string;
    status: string;
    created_at: string;
    email: string | null;
    displayName: string | null;
    /**
     * Productos que atiende, en exclusiva: solo recibe leads de esos. Vacío = generalista: recibe los leads sin
     * producto o de un producto que nadie cubre.
     */
    products: string[];
    /** Leads en seguimiento humano que tiene abiertos ahora mismo. */
    openLeads: number;
    leadSettings: MemberLeadSettings;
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
    /** Huso en que se leen los turnos: el de la agenda del negocio. */
    timezone: string;
}

interface ActionResponse {
    ok: boolean;
    error?: string;
}

const FUNCTION_NAME = "invite-organization-member";

export const listTeam = async (): Promise<
    Pick<ListTeamResponse, "members" | "pendingInvitations" | "assignableProducts" | "unassignedLeads" | "timezone">
> => {
    const result = await invokeAuthenticatedFunction<ListTeamResponse>(FUNCTION_NAME, { action: "list" });
    if (!result.ok) throw new Error(result.error || "No se pudo cargar el equipo.");
    return {
        // Una función desplegada antes que este cliente no manda `leadSettings`: los valores por defecto son
        // exactamente lo que hace el reparto sin fila.
        members: result.members.map((member) => ({ ...member, leadSettings: member.leadSettings ?? DEFAULT_LEAD_SETTINGS })),
        pendingInvitations: result.pendingInvitations,
        assignableProducts: result.assignableProducts ?? [],
        unassignedLeads: result.unassignedLeads ?? 0,
        timezone: result.timezone || "America/Guayaquil",
    };
};

/** Peso, disponibilidad y turno de un asesor. Solo el dueño o un administrador. */
export const setTeamMemberLeadSettings = async (
    userId: string,
    settings: Pick<MemberLeadSettings, "weight" | "available" | "schedule">,
): Promise<MemberLeadSettings> => {
    const result = await invokeAuthenticatedFunction<ActionResponse & { leadSettings?: MemberLeadSettings }>(FUNCTION_NAME, {
        action: "set_member_lead_settings", userId, ...settings,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo guardar cómo recibe leads.");
    return result.leadSettings ?? { ...DEFAULT_LEAD_SETTINGS, ...settings };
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
