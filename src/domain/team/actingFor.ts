/**
 * A nombre de quién registra Simplia cuando entra a un negocio (decisión del dueño, 2026-12-27; reglas del TXT
 * «Acciones dentro del sistema»): **Simplia actúa como el administrador que elige**.
 *
 * - Solo se puede elegir a un administrador activo: Propietario, Administrador o Administrador de proyecto
 *   (`isLeadAdminRole`). Un asesor no: lo que Simplia hace es trabajo de administrador (importar, aprobar, enviar
 *   un lead a alguien) y nunca debe quedar a nombre de quien no podría hacerlo.
 * - Viene elegido el Propietario (en los 9 negocios es el único administrador), así nada frena a Simplia y nada
 *   queda a su propio nombre. Sin Propietario activo, el primer administrador.
 *
 * El servidor exige lo mismo: `x-acting-for-user` de alguien que no es administrador activo es un 403
 * (`_shared/lead-actor.ts` y `public.lead_acting_for_member()`).
 */
import { isLeadAdminRole } from '@/domain/auth/permissions';
import { orderResponsableCandidates, type ResponsableCandidate } from '@/domain/team/memberGroups';

const OWNER_ROLE = 'company_owner';

/** Los administradores activos, con el Propietario primero y el resto como cualquier desplegable de responsable. */
export const actingForCandidates = <T extends ResponsableCandidate>(members: T[]): T[] => {
    const admins = orderResponsableCandidates(members).filter((member) => isLeadAdminRole(member.role));
    return [
        ...admins.filter((member) => member.role === OWNER_ROLE),
        ...admins.filter((member) => member.role !== OWNER_ROLE),
    ];
};

/** El que viene elegido: el Propietario, o el primer administrador; nadie si el negocio no tiene ninguno activo. */
export const defaultActingFor = <T extends ResponsableCandidate>(members: T[]): T | null =>
    actingForCandidates(members)[0] ?? null;

/** ¿Sigue valiendo lo elegido? Solo si es un administrador activo de este negocio. */
export const isValidActingFor = <T extends ResponsableCandidate>(members: T[], userId: string | null | undefined): boolean =>
    Boolean(userId) && actingForCandidates(members).some((member) => member.userId === userId);
