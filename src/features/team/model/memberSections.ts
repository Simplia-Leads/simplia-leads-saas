// Ajustes → Equipo, «Miembros activos» ordenado por rol (pedido del dueño, 2026-12-23): primero quien manda en el
// negocio y al final quien solo consulta, cada grupo de roles en su sección. También los textos de ayuda de cada
// acción de la fila y la etiqueta de disponibilidad del reparto, para que la pantalla solo los pinte.

export interface TeamRoleSection {
    key: string;
    title: string;
    description: string;
    roles: readonly string[];
}

export const TEAM_ROLE_SECTIONS: readonly TeamRoleSection[] = [
    {
        key: "admins",
        title: "Propietario y administradores",
        description: "Ven y gestionan el negocio completo, incluida la facturación y el equipo.",
        roles: ["company_owner", "company_admin"],
    },
    {
        key: "project_admins",
        title: "Administradores de proyecto",
        description: "Configuran el asistente y ven todo el dashboard, sin facturación ni equipo.",
        roles: ["project_admin"],
    },
    {
        key: "marketing",
        title: "Marketing",
        description: "Embudo, tendencias, calidad de leads y reportes.",
        roles: ["marketing"],
    },
    {
        key: "operators",
        title: "Operadores",
        description: "Los asesores que atienden los leads: ven su bandeja, Seguimiento y su rendimiento.",
        roles: ["operator"],
    },
    {
        key: "viewers",
        title: "Solo lectura",
        description: "Consultan el dashboard sin cambiar nada.",
        roles: ["viewer"],
    },
];

const OTHERS_SECTION: TeamRoleSection = {
    key: "others",
    title: "Otros",
    description: "Personas con un rol que no es del equipo del negocio.",
    roles: [],
};

export interface SectionableMember {
    role: string;
    groupName?: string | null;
    displayName?: string | null;
    email?: string | null;
}

const ROLE_ORDER = TEAM_ROLE_SECTIONS.flatMap((section) => section.roles);

const compareText = (a: string, b: string) => a.localeCompare(b, "es", { numeric: true, sensitivity: "base" });

/** Dentro de una sección: el propietario antes que los administradores; después por grupo («Operador 2» antes que «Operador 10») y por nombre. */
const compareMembers = (a: SectionableMember, b: SectionableMember) => {
    const byRole = ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role);
    if (byRole !== 0) return byRole;
    const byGroup = compareText(a.groupName ?? "￿", b.groupName ?? "￿");
    if (byGroup !== 0) return byGroup;
    return compareText(a.displayName || a.email || "", b.displayName || b.email || "");
};

/** Las secciones con al menos una persona, en el orden de `TEAM_ROLE_SECTIONS`; un rol desconocido va al final, en «Otros». */
export const sectionMembersByRole = <T extends SectionableMember>(members: readonly T[]): { section: TeamRoleSection; members: T[] }[] => {
    const known = new Set(ROLE_ORDER);
    const sections = [...TEAM_ROLE_SECTIONS, OTHERS_SECTION].map((section) => ({
        section,
        members: members
            .filter((member) => (section === OTHERS_SECTION ? !known.has(member.role) : section.roles.includes(member.role)))
            .sort(compareMembers),
    }));
    return sections.filter((entry) => entry.members.length > 0);
};

export type AvailabilityTone = "available" | "unavailable";

export interface AvailabilityBadge {
    label: string;
    tone: AvailabilityTone;
    help: string;
}

/** «Reparto»: verde si recibe leads nuevos, rojo si no. */
export const availabilityBadge = (available: boolean): AvailabilityBadge => available
    ? {
        label: "Disponible",
        tone: "available",
        help: "Recibe leads nuevos según sus productos, su turno y su peso.",
    }
    : {
        label: "No disponible",
        tone: "unavailable",
        help: "No recibe ningún lead nuevo (vacaciones, enfermedad). Lo cambias en «Reparto»; el asesor puede volver a prenderse desde Conversaciones.",
    };

export type TeamMemberAction =
    | "resend_invitation"
    | "edit_identity"
    | "password_reset"
    | "products"
    | "lead_settings"
    | "replace_member"
    | "remove_member";

/** Qué hace cada botón de la fila y qué pasa al usarlo: se muestra al pasar el mouse. */
export const TEAM_MEMBER_ACTION_HELP: Record<TeamMemberAction, { label: string; help: string }> = {
    resend_invitation: {
        label: "Reenviar invitación",
        help: "Le enviamos otra vez el correo para entrar. El enlace anterior deja de servir y el nuevo vence al poco tiempo: pídele que lo abra apenas le llegue.",
    },
    edit_identity: {
        label: "Editar nombre y correo",
        help: "Corrige el nombre o el correo de esta misma persona. El nombre cambia al guardar; el correo, cuando la persona lo confirma desde el correo nuevo. Lo que hizo antes conserva el nombre de ese momento.",
    },
    password_reset: {
        label: "Enviar correo para cambiar contraseña",
        help: "Le llega un correo con un enlace para crear una contraseña nueva. La actual sigue sirviendo hasta que la cambie.",
    },
    products: {
        label: "Productos",
        help: "Elige qué productos atiende. Con productos recibe solo los leads de esos; sin ninguno es generalista y recibe los leads sin producto.",
    },
    lead_settings: {
        label: "Reparto",
        help: "Si está disponible, cuántos leads recibe frente a los demás y su turno semanal. Si lo apagas, eliges a quién pasan sus leads por atender.",
    },
    replace_member: {
        label: "Actualizar contacto",
        help: "Otra persona toma su lugar en este grupo: ella pierde el acceso (lo que hizo queda a su nombre) y la nueva recibe sus leads por atender y su reparto.",
    },
    remove_member: {
        label: "Eliminar",
        help: "Le quita el acceso al negocio y deja de recibir leads. Antes eliges qué pasa con sus leads abiertos. Puedes devolverle el acceso desde «Sin acceso».",
    },
};
