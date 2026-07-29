import type { UserRole } from '@/context/authContextValue';

/**
 * Fuente única de las etiquetas de rol visibles al usuario.
 *
 * Antes existían tres mapas distintos e incompletos (Team.tsx, AccountSection.tsx y
 * un `role.replace(/_/g, ' ')` en el sidebar que mostraba el slug crudo en inglés).
 * Cualquier pantalla que muestre un rol debe usar `roleLabel()`; nunca el slug.
 */
const ROLE_LABELS: Record<UserRole, string> = {
    platform_admin: 'Administrador de plataforma',
    company_owner: 'Propietario',
    company_admin: 'Administrador',
    project_admin: 'Administrador de proyecto',
    marketing: 'Marketing',
    operator: 'Operador',
    viewer: 'Solo lectura',
};

/** Qué ve y qué puede hacer cada rol. Se muestra en el selector de invitación. */
const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
    platform_admin: 'Equipo de Simplia. Acceso al portal interno y a todos los negocios.',
    company_owner: 'Control total del negocio, incluida la facturación y el equipo.',
    company_admin: 'Gestiona el negocio completo: dashboard, ajustes, facturación y equipo.',
    project_admin: 'Configura el asistente y ve todo el dashboard, sin facturación ni equipo.',
    marketing: 'Embudo, tendencias, scoring y reportes. Enfocado en calidad de leads.',
    operator: 'Seguimiento, rendimiento humano y reportes. Enfocado en la gestión diaria.',
    viewer: 'Solo consulta: estrategia, embudo, operación, rendimiento y tendencias.',
};

const isKnownRole = (role: string): role is UserRole => role in ROLE_LABELS;

/** Etiqueta en español de un rol. Devuelve el valor recibido si no se reconoce. */
export function roleLabel(role: string | null | undefined): string {
    if (!role) return 'Sin rol';
    return isKnownRole(role) ? ROLE_LABELS[role] : role;
}

/** Descripción de lo que puede hacer un rol. Cadena vacía si no se reconoce. */
export function roleDescription(role: string | null | undefined): string {
    if (!role || !isKnownRole(role)) return '';
    return ROLE_DESCRIPTIONS[role];
}

/**
 * Roles que el administrador de un negocio puede asignar al invitar a alguien.
 *
 * Debe mantenerse alineado con `INVITABLE_ROLES` de
 * `supabase/functions/invite-organization-member/index.ts`: el backend rechaza
 * cualquier rol fuera de esa lista, y ofrecer aquí uno que el backend no acepte
 * produce un error 400 recién al enviar la invitación.
 */
export const INVITABLE_ROLES: UserRole[] = [
    'company_admin',
    'project_admin',
    'marketing',
    'operator',
    'viewer',
];
