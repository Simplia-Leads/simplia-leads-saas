import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";
import type { WeeklySchedule } from "@/domain/assignment/weeklyShift";
import type { TeamGroup } from "@/domain/team/memberGroups";

export type { TeamGroup };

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
    /** Grupo del miembro (2026-12-08). Un desactivado lo conserva: es a qué grupo perteneció. */
    groupId: string | null;
    groupName: string | null;
    /**
     * Productos que atiende, en exclusiva: solo recibe leads de esos. Vacío = generalista: recibe los leads sin
     * producto o de un producto que nadie cubre.
     */
    products: string[];
    /** Leads en seguimiento humano que tiene abiertos ahora mismo. */
    openLeads: number;
    leadSettings: MemberLeadSettings;
    /**
     * Si ya entró alguna vez (confirmó su correo o inició sesión). Un invitado figura como miembro activo desde el
     * momento en que se le invita, así que `false` = «aún no entra» y se le puede reenviar la invitación. Null = no se
     * pudo saber (o una función desplegada antes que este cliente).
     */
    accessConfirmed: boolean | null;
    /**
     * Un cambio de correo que pidió un administrador y espera que la persona lo confirme desde el correo nuevo
     * (2026-12-23). Solo el correo enmascarado. Null = ninguno.
     */
    pendingEmailChange: PendingEmailChange | null;
}

export interface PendingEmailChange {
    maskedEmail: string;
    expiresAt: string;
    /** El enlace venció: se puede reenviar (otras 48 horas) o cancelar. */
    expired: boolean;
}

export interface PendingInvitation {
    id: string;
    email: string;
    role: string;
    status: string;
    created_at: string;
    groupId: string | null;
    groupName: string | null;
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
    groups: TeamGroup[];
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
    Pick<ListTeamResponse, "members" | "pendingInvitations" | "groups" | "assignableProducts" | "unassignedLeads" | "timezone">
> => {
    const result = await invokeAuthenticatedFunction<ListTeamResponse>(FUNCTION_NAME, { action: "list" });
    if (!result.ok) throw new Error(result.error || "No se pudo cargar el equipo.");
    return {
        // Una función desplegada antes que este cliente no manda `leadSettings`: los valores por defecto son
        // exactamente lo que hace el reparto sin fila.
        members: result.members.map((member) => ({
            ...member,
            groupId: member.groupId ?? null,
            groupName: member.groupName ?? null,
            leadSettings: member.leadSettings ?? DEFAULT_LEAD_SETTINGS,
            accessConfirmed: typeof member.accessConfirmed === "boolean" ? member.accessConfirmed : null,
            pendingEmailChange: toPendingEmailChange(member.pendingEmailChange),
        })),
        pendingInvitations: result.pendingInvitations.map((invitation) => ({
            ...invitation,
            groupId: invitation.groupId ?? null,
            groupName: invitation.groupName ?? null,
        })),
        groups: result.groups ?? [],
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

/**
 * Lo que vuelve de invitar. `emailRetainedInStaging`: en el entorno de pruebas, la dirección no está en
 * `EMAIL_ALLOWED_RECIPIENTS` y el correo de invitación no le llegará (en producción, siempre false).
 */
export interface InvitationOutcome {
    emailRetainedInStaging: boolean;
}

/** Lo que vuelve de «Invitar». */
export interface InviteMemberOutcome extends InvitationOutcome {
    /**
     * El correo ya tenía cuenta y tuvo acceso a este negocio: se le devolvió con el grupo, el rol y el nombre de la
     * invitación (2026-12-28, incidente de Metrovalores).
     */
    reactivated: boolean;
    /** Salió un correo con el enlace. `false` si ya tenía contraseña o si el correo falló (`emailError`). */
    emailSent: boolean;
    emailError: string | null;
}

/** Invita a una persona a un grupo libre. Sin grupo, el servidor rechaza la invitación (2026-12-08). */
export const inviteTeamMember = async (
    email: string,
    role: string,
    displayName: string,
    groupId: string,
): Promise<InviteMemberOutcome> => {
    // Sin `redirectTo`, Supabase manda al invitado al Site URL (la raíz de la
    // app). Ahí `detectSessionInUrl` canjea el token, lo deja DENTRO con sesión
    // iniciada... y nunca le pide una contraseña. La siguiente vez que intente
    // entrar con correo y contraseña no puede, porque no tiene ninguna, y acaba
    // teniendo que usar "olvidé mi contraseña" para una cuenta que acaba de
    // estrenar. Mandarlo a /reset-password cierra el círculo.
    const redirectTo = typeof window !== "undefined"
        ? `${window.location.origin}/reset-password`
        : undefined;

    const result = await invokeAuthenticatedFunction<ActionResponse & {
        emailRetainedInStaging?: boolean;
        reactivated?: boolean;
        emailSent?: boolean;
        emailError?: string;
    }>(FUNCTION_NAME, {
        action: "invite", email, role, redirectTo, displayName, groupId,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo enviar la invitación.");
    return {
        emailRetainedInStaging: result.emailRetainedInStaging === true,
        reactivated: result.reactivated === true,
        emailSent: result.emailSent !== false,
        emailError: typeof result.emailError === "string" ? result.emailError : null,
    };
};

const invitationRedirect = () => (typeof window !== "undefined" ? `${window.location.origin}/reset-password` : undefined);

export const createTeamGroup = async (name: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<ActionResponse>(FUNCTION_NAME, { action: "create_group", name });
    if (!result.ok) throw new Error(result.error || "No se pudo crear el grupo.");
};

export const renameTeamGroup = async (groupId: string, name: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<ActionResponse>(FUNCTION_NAME, { action: "rename_group", groupId, name });
    if (!result.ok) throw new Error(result.error || "No se pudo renombrar el grupo.");
};

/** Solo un grupo que nunca tuvo a nadie: uno con historial se renombra. */
export const deleteTeamGroup = async (groupId: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<ActionResponse>(FUNCTION_NAME, { action: "delete_group", groupId });
    if (!result.ok) throw new Error(result.error || "No se pudo borrar el grupo.");
};

/** Pone en un grupo libre a alguien que no tiene (o lo mueve a otro libre). */
export const setTeamMemberGroup = async (userId: string, groupId: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<ActionResponse>(FUNCTION_NAME, { action: "set_member_group", userId, groupId });
    if (!result.ok) throw new Error(result.error || "No se pudo cambiar el grupo.");
};

/**
 * «Actualizar contacto»: invita a la persona nueva al grupo de `userId` con el mismo rol. Recibe sus «Leads por
 * atender» y cómo recibía leads; la anterior pierde el acceso y su historial sigue a su nombre. Devuelve cuántos
 * leads pasaron.
 */
export const replaceTeamMember = async (
    userId: string,
    email: string,
    displayName: string,
): Promise<InvitationOutcome & { transferredLeads: number }> => {
    const result = await invokeAuthenticatedFunction<
        ActionResponse & { transferredLeads?: number; emailRetainedInStaging?: boolean }
    >(FUNCTION_NAME, {
        action: "replace_member", userId, email, displayName, redirectTo: invitationRedirect(),
    });
    if (!result.ok) throw new Error(result.error || "No se pudo actualizar el contacto.");
    return {
        transferredLeads: result.transferredLeads ?? 0,
        emailRetainedInStaging: result.emailRetainedInStaging === true,
    };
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

/**
 * Vuelve a mandar la invitación a alguien del equipo que todavía no entra. El servidor la rechaza (409) si la persona
 * ya entró. `emailRetainedInStaging`: en pruebas, su dirección no está permitida y el correo no saldrá.
 */
export const resendTeamInvitation = async (userId: string): Promise<InvitationOutcome> => {
    const result = await invokeAuthenticatedFunction<ActionResponse & { emailRetainedInStaging?: boolean }>(FUNCTION_NAME, {
        action: "resend_invitation", userId, redirectTo: invitationRedirect(),
    });
    if (!result.ok) throw new Error(result.error || "No se pudo reenviar la invitación.");
    return { emailRetainedInStaging: result.emailRetainedInStaging === true };
};

export const revokeInvitation = async (invitationId: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<ActionResponse>(FUNCTION_NAME, { action: "revoke_invitation", invitationId });
    if (!result.ok) throw new Error(result.error || "No se pudo revocar la invitación.");
};

/**
 * Vuelve a dar acceso a alguien desactivado, en un grupo libre: el suyo si nadie lo ocupó, o el que se elija.
 * Sin esto, eliminar no tiene vuelta atrás.
 */
export const reactivateTeamMember = async (userId: string, groupId: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<ActionResponse>(FUNCTION_NAME, {
        action: "reactivate_member", userId, groupId,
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

const toPendingEmailChange = (value: unknown): PendingEmailChange | null => {
    if (!value || typeof value !== "object") return null;
    const change = value as Record<string, unknown>;
    if (typeof change.maskedEmail !== "string" || typeof change.expiresAt !== "string") return null;
    return { maskedEmail: change.maskedEmail, expiresAt: change.expiresAt, expired: change.expired === true };
};

/** Qué pasó al pedir el cambio de correo de alguien del equipo (2026-12-23). */
export type MemberEmailChangeOutcome =
    /** Ya había entrado: el correo cambia cuando abra el enlace que le llegó al correo nuevo. */
    | { mode: "link_sent"; maskedEmail: string; expiresAt: string | null; linkRetainedInStaging: boolean }
    /** Nunca había entrado: se corrigió el correo y se le invitó al nuevo. */
    | { mode: "reinvited"; maskedEmail: string; emailRetainedInStaging: boolean };

/**
 * Pide cambiar el correo de alguien del equipo. Si ya entró alguna vez, no cambia hasta que la persona confirme desde
 * el correo nuevo (decisión del dueño, 2026-12-22); si nunca entró, se corrige y se le reinvita.
 */
export const requestTeamMemberEmailChange = async (userId: string, email: string): Promise<MemberEmailChangeOutcome> => {
    const result = await invokeAuthenticatedFunction<ActionResponse & {
        mode?: string; maskedEmail?: string; expiresAt?: string; linkRetainedInStaging?: boolean; emailRetainedInStaging?: boolean;
    }>(FUNCTION_NAME, { action: "request_member_email_change", userId, email, redirectTo: invitationRedirect() });
    if (!result.ok) throw new Error(result.error || "No se pudo pedir el cambio de correo.");
    if (result.mode === "reinvited") {
        return {
            mode: "reinvited",
            maskedEmail: result.maskedEmail ?? "",
            emailRetainedInStaging: result.emailRetainedInStaging === true,
        };
    }
    return {
        mode: "link_sent",
        maskedEmail: result.maskedEmail ?? "",
        expiresAt: result.expiresAt ?? null,
        linkRetainedInStaging: result.linkRetainedInStaging === true,
    };
};

/** Vuelve a mandar el enlace del cambio de correo (el anterior deja de servir). */
export const resendTeamMemberEmailChange = async (userId: string): Promise<{ maskedEmail: string; linkRetainedInStaging: boolean }> => {
    const result = await invokeAuthenticatedFunction<ActionResponse & { maskedEmail?: string; linkRetainedInStaging?: boolean }>(
        FUNCTION_NAME, { action: "resend_member_email_change", userId },
    );
    if (!result.ok) throw new Error(result.error || "No se pudo reenviar el enlace.");
    return { maskedEmail: result.maskedEmail ?? "", linkRetainedInStaging: result.linkRetainedInStaging === true };
};

export const cancelTeamMemberEmailChange = async (userId: string): Promise<void> => {
    const result = await invokeAuthenticatedFunction<ActionResponse>(FUNCTION_NAME, { action: "cancel_member_email_change", userId });
    if (!result.ok) throw new Error(result.error || "No se pudo cancelar el cambio de correo.");
};

/** «Enviar correo para cambiar contraseña»: el correo de «¿Olvidaste tu contraseña?», a su correo registrado. */
export const sendTeamMemberPasswordReset = async (userId: string): Promise<{ maskedEmail: string; resetRetainedInStaging: boolean }> => {
    const result = await invokeAuthenticatedFunction<ActionResponse & { maskedEmail?: string; resetRetainedInStaging?: boolean }>(
        FUNCTION_NAME, { action: "send_member_password_reset", userId, redirectTo: invitationRedirect() },
    );
    if (!result.ok) throw new Error(result.error || "No se pudo enviar el correo.");
    return { maskedEmail: result.maskedEmail ?? "", resetRetainedInStaging: result.resetRetainedInStaging === true };
};
