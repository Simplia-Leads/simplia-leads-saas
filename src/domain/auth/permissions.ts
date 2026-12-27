import type { UserRole } from '@/context/authContextValue';

/** Tab IDs as defined in DashboardLayout */
export type TabId = 'overview' | 'funnel' | 'operational' | 'followup' 
  | 'performance' | 'trends' | 'scoring' | 'chats' | 'reporting';

const ALL_TABS: TabId[] = [
  'overview', 'funnel', 'operational', 'followup', 
  'performance', 'trends', 'scoring', 'chats', 'reporting',
];

/**
 * El asesor tiene Conversaciones desde 2026-11-27.
 *
 * Antes solo veía Seguimiento, Rendimiento Humano y Reportes, así que no tenía dónde atender a un
 * lead con el historial delante. Ahora entra, cae por defecto en SUS leads y con el selector de
 * asesor puede ver los de otro —un equipo comercial se cubre entre sí— quedando registrado quién
 * hizo cada cosa (`organization_action_log`, vía `chatwoot-proxy`).
 *
 * Darle esta pestaña le habilita también responder, cambiar la etapa y el checkbox de seguimiento
 * manual, porque `canUseConversationPanel` se deriva de esta misma lista a propósito: así el permiso
 * no se puede desincronizar de la navegación. El candado de la prueba gratuita sigue intacto y es de
 * servidor (`chatwoot-proxy` → 403).
 */
const OPERATOR_TABS: TabId[] = ['followup', 'chats', 'performance', 'reporting'];
const MARKETING_TABS: TabId[] = ['funnel', 'trends', 'scoring', 'reporting'];

/** Returns the tabs visible for a given role */
export function getVisibleTabs(role: UserRole | null): TabId[] {
  if (!role) return [];
  if (role === 'operator') return OPERATOR_TABS;
  if (role === 'marketing') return MARKETING_TABS;
  if (role === 'viewer') return ['overview', 'funnel', 'operational', 'performance', 'trends'];
  return ALL_TABS;
}

/** Returns the default landing tab for a role */
export function getDefaultTab(role: UserRole | null): TabId {
  if (role === 'operator') return 'followup';
  if (role === 'marketing') return 'funnel';
  return 'overview';
}

/** Whether the role can access admin-level features (tag config, etc.) */
export function isAdmin(role: string | null): boolean {
  return role === 'platform_admin' || role === 'company_owner' || role === 'company_admin';
}

/**
 * «Administrador» de leads dentro del negocio (reglas del 2026-12-08): Propietario, Administrador y Administrador
 * de proyecto. Aprueban lo que pide un asesor, asignan desde el Listado y van primero en el selector de
 * responsable. Simplia (platform_admin) entra aparte, con «Entrar como administrador».
 */
export function isLeadAdminRole(role: string | null | undefined): boolean {
  return role === 'company_owner' || role === 'company_admin' || role === 'project_admin';
}

/**
 * Importar leads y registrar una venta manual: solo los administradores del negocio (Propietario, Administrador y
 * Administrador de proyecto) y Simplia mirando el negocio (decisión del dueño, 2026-12-26). Antes el asesor podía
 * pedirlo con aprobación; ya no: `lead-workflow-api` le responde 403. Marketing y el lector no atienden leads.
 */
export function canRegisterLeadWork(role: string | null | undefined, isAdminViewingAs = false): boolean {
  return isAdminViewingAs || isLeadAdminRole(role);
}

/**
 * El asesor ve los dos botones con candado y una ayuda que le dice que se lo pida a un administrador: que sepa que
 * existen, sin poder usarlos (decisión del dueño, 2026-12-26).
 */
export function showsLockedLeadWork(role: string | null | undefined, isAdminViewingAs = false): boolean {
  return !canRegisterLeadWork(role, isAdminViewingAs) && role === 'operator';
}

/**
 * Rutas del portal interno de Simplia (`/admin`, `/administracion`).
 *
 * Un `platform_admin` SIN «Entrar como administrador» no tiene negocio propio, así que fuera de
 * estas rutas la app del cliente se pintaría vacía: el menú se queda en Dashboard, Ayuda y Ajustes
 * (los 3 módulos sin `managerOnly`) y cada lectura por organización vuelve sin filas. Por eso se le
 * devuelve al portal desde cualquier otra ruta. Hasta el 2026-12-21 solo se le devolvía desde «/»,
 * y bastaba volver de PayPhone —o pulsar Atrás tras salir de la vista— para quedarse ahí colgado.
 */
export function isSimpliaPortalRoute(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/') || pathname.startsWith('/administracion');
}

/** Customer-side organization settings, billing and team management. */
export function canManageOrganization(role: string | null): boolean {
  return role === 'company_owner' || role === 'company_admin';
}

export function canConfigureReportContext(role: string | null): boolean {
  return role === 'platform_admin' || role === 'company_owner' || role === 'company_admin';
}

export function canConfigureMetaAds(role: string | null): boolean {
  return role === 'platform_admin' || role === 'company_owner' || role === 'company_admin';
}

// Mismos roles que Meta Ads: ambos formularios viven juntos en la pestaña Meta
// de /integraciones (SL-PMO-014). El backend ya admitía company_admin, así que
// esta era la mitad desalineada del par.
export function canConfigureMetaCapi(role: string | null): boolean {
  return role === 'platform_admin' || role === 'company_owner' || role === 'company_admin';
}

export function canAccessCriticalReportProfile(
  role: string | null,
  profileKey: string,
): boolean {
  if (role === 'platform_admin' || role === 'company_owner' || role === 'company_admin') return true;
  if (role === 'marketing') {
    return profileKey === 'daily_operations' || profileKey === 'marketing_quality';
  }
  return role === 'operator' && profileKey === 'daily_operations';
}

export function canScheduleReports(role: string | null): boolean {
  return role === 'platform_admin'
    || role === 'company_owner'
    || role === 'company_admin'
    || role === 'project_admin'
    || role === 'marketing'
    || role === 'operator';
}
