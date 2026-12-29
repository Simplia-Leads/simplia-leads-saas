/**
 * Grupos del equipo (P0 del 2026-12-08, docs/operacion/PERFILES_DE_ASESOR_EN_LA_APP.md §1 bis).
 *
 * Cada miembro pertenece a un grupo («Operador 1»). Hoy cabe una sola persona activa por grupo: cuando alguien se
 * va, el negocio «actualiza el contacto» del grupo y la persona nueva recibe sus «Leads por atender», mientras el
 * historial sigue a nombre de quien lo hizo. Lo que aquí se decide lo repite el servidor (invite-organization-member
 * y la migración 20261208120000): el nombre válido, qué grupo está libre y cómo se muestra a cada persona.
 */
import { isLeadAdminRole } from '@/domain/auth/permissions';

export const GROUP_NAME_MAX_LENGTH = 80;

export interface TeamGroup {
    id: string;
    name: string;
    /** Persona activa del grupo, si hay. */
    memberUserId: string | null;
    memberName: string | null;
    memberEmail: string | null;
    /** Correo de una invitación pendiente a este grupo, si hay. */
    pendingInvitationEmail: string | null;
    /** Tiene o tuvo miembros (aunque estén desactivados): no se puede borrar, solo renombrar. */
    hasHistory: boolean;
}

/** Libre = sin persona activa y sin invitación pendiente. Solo a un grupo libre se invita. */
export const isGroupFree = (group: Pick<TeamGroup, 'memberUserId' | 'pendingInvitationEmail'>): boolean =>
    !group.memberUserId && !group.pendingInvitationEmail;

export const freeGroups = <T extends Pick<TeamGroup, 'memberUserId' | 'pendingInvitationEmail'>>(groups: T[]): T[] =>
    groups.filter(isGroupFree);

const foldName = (value: string) => value.trim().toLocaleLowerCase('es');

/**
 * Error del nombre de un grupo, o `null` si sirve. `currentId` es el grupo que se renombra: su propio nombre no
 * cuenta como repetido.
 */
export const groupNameError = (
    name: string,
    groups: Array<Pick<TeamGroup, 'id' | 'name'>>,
    currentId?: string | null,
): string | null => {
    const trimmed = name.trim();
    if (!trimmed) return 'Escribe el nombre del grupo.';
    if (trimmed.length > GROUP_NAME_MAX_LENGTH) return `El nombre no puede pasar de ${GROUP_NAME_MAX_LENGTH} caracteres.`;
    const repeated = groups.some((group) => group.id !== currentId && foldName(group.name) === foldName(trimmed));
    return repeated ? 'Ya hay un grupo con ese nombre.' : null;
};

export interface MemberLabelInput {
    groupName?: string | null;
    displayName?: string | null;
    email?: string | null;
}

/**
 * Cómo se nombra a un miembro en la app: por su GRUPO («Operador 1»), nunca por la persona (decisión del dueño,
 * 2026-12-23: «que esté todo con el nombre del grupo, más no con el nombre de la persona»). El grupo no cambia cuando
 * otra persona ocupa el lugar («Actualizar contacto»), así que lo de antes y lo de ahora se leen igual. Sin grupo,
 * su nombre o su correo. Las únicas excepciones: Ajustes → Equipo (persona y correo, para saber quién es quién) y
 * Ajustes → Actividad («Operador 1 · persona», `memberOptionLabel`).
 */
export const memberGroupLabel = ({ groupName, displayName, email }: MemberLabelInput): string | null =>
    (groupName ?? '').trim() || (displayName ?? '').trim() || (email ?? '').trim() || null;

/**
 * Cómo se muestra a alguien de una lista del servidor, que trae su id y un nombre: el grupo; sin grupo, el nombre que
 * trajo la lista (en lo fechado, el de su momento); y si no trajo ninguno, el de hoy. `member` falta si ya no está en
 * el equipo: entonces vale lo que dijo el servidor.
 */
export const memberLabelFor = (member: MemberLabelInput | null | undefined, fallback?: string | null): string | null =>
    (member?.groupName ?? '').trim() || (fallback ?? '').trim() || (member ? memberGroupLabel(member) : null);

/** «Operador 1 · Lukas · lukas@negocio.com»: el grupo con la persona (Actividad, y quien necesita saber quién es). */
export const memberOptionLabel = ({ groupName, displayName, email }: MemberLabelInput): string => {
    const parts = [groupName, displayName, email]
        .map((part) => (part ?? '').trim())
        .filter(Boolean);
    // Sin nombre, el correo aparece una sola vez.
    return [...new Set(parts)].join(' · ') || 'Miembro sin nombre';
};

export interface ResponsableCandidate extends MemberLabelInput {
    userId: string;
    role: string;
    status?: string | null;
}

const naturalCompare = (a: string, b: string) =>
    a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' });

/**
 * Las personas que pueden ser responsables de un lead: solo las activas, primero los administradores
 * (Propietario, Administrador, Administrador de proyecto) y después el resto, cada bloque por grupo («Operador 2»
 * antes que «Operador 10») y luego por nombre.
 */
export const orderResponsableCandidates = <T extends ResponsableCandidate>(members: T[]): T[] =>
    members
        .filter((member) => !member.status || member.status === 'active')
        .sort((a, b) => {
            const adminA = isLeadAdminRole(a.role) ? 0 : 1;
            const adminB = isLeadAdminRole(b.role) ? 0 : 1;
            if (adminA !== adminB) return adminA - adminB;
            const byGroup = naturalCompare(a.groupName ?? '￿', b.groupName ?? '￿');
            if (byGroup !== 0) return byGroup;
            return naturalCompare(a.displayName || a.email || '', b.displayName || b.email || '');
        });
