// "Ver dashboard" para platform_admin (/admin → Suscripciones): mientras está
// activo, el cliente Supabase envía headers x-admin-view-* en las requests
// que los necesitan. Lo que acota los datos es x-admin-view-organization:
// can_access_organization_data() —la RLS de todas las tablas cw.*_v2 y de las
// demás tablas por negocio— restringe al platform_admin a exactamente ese
// negocio, y las Edge Functions de ADMIN_VIEW_EDGE_FUNCTIONS resuelven el
// negocio con ese mismo header. x-admin-view-account solo lo leía
// is_member_of_chatwoot_account(), la RLS de las tablas cw.* legacy, que
// desde 2026-09-24 ya no son accesibles para ningún cliente (incidente de
// colisión de account_id): se sigue enviando pero ya no decide nada.
//
// Vive en un módulo aparte (no en React state) porque el cliente Supabase es
// un singleton fuera del árbol de componentes; se limpia solo al recargar la
// pestaña (nunca se persiste) y explícitamente al salir de la vista o cerrar
// sesión (ver AuthContext).
export interface AdminViewTarget {
    organizationId: string;
    organizationName: string;
    chatwootAccountId: number;
}

let currentTarget: AdminViewTarget | null = null;
const listeners = new Set<(target: AdminViewTarget | null) => void>();

export const setAdminViewTarget = (target: AdminViewTarget | null) => {
    // El miembro «a nombre de» es de UN negocio: al cambiar de negocio (o salir de la vista) se olvida.
    if (target?.organizationId !== currentTarget?.organizationId) setActingForMember(null);
    currentTarget = target;
    listeners.forEach((listener) => listener(target));
};

// --- «Registrar mis cambios sobre leads a nombre de…» (fase 2 del rediseño, 2026-12-01) -------------------
//
// Simplia no es miembro del negocio que mira. Lo importante que haga sobre un lead (responder, cambiar la etapa,
// una cita, una venta, los datos) se registra a nombre del miembro que elija aquí: el servidor guarda a los dos
// (actor real + `on_behalf_of_user_id`) y las métricas cuentan al miembro. Sin elegirlo, el servidor responde
// 409. Vive en memoria, igual que el objetivo de la vista: nunca se persiste.

export interface ActingForMember {
    userId: string;
    name: string;
}

export const ACTING_FOR_HEADER = 'x-acting-for-user';

/**
 * Los únicos destinos que reciben el encabezado. Cada Edge Function de la lista DEBE tenerlo en su
 * `Access-Control-Allow-Headers`, o el preflight lo rechaza y toda llamada desde view-as falla:
 * `tests/features/actingForHeaderScope.test.mjs` lo comprueba. La REST de Supabase devuelve cualquier encabezado.
 */
export const ACTING_FOR_EDGE_FUNCTIONS = ['chatwoot-proxy', 'onboarding-bre-api', 'lead-workflow-api'] as const;
// Cada RPC de esta lista lee el encabezado con `public.lead_acting_for_member()` (lo comprueba
// actingForHeaderScope.test.mjs). PostgREST admite cualquier encabezado en su CORS.
export const ACTING_FOR_RPCS = ['save_manual_sale_v2', 'send_lead_to_history', 'assign_lead_to_member'] as const;

const ACTING_FOR_URL_PATTERNS = [
    new RegExp(`/functions/v1/(${ACTING_FOR_EDGE_FUNCTIONS.join('|')})(/|$|\\?)`),
    new RegExp(`/rest/v1/rpc/(${ACTING_FOR_RPCS.join('|')})(/|$|\\?)`),
];

export const shouldAttachActingForHeader = (url: string): boolean =>
    ACTING_FOR_URL_PATTERNS.some((pattern) => pattern.test(url));

let actingFor: ActingForMember | null = null;
const actingForListeners = new Set<(member: ActingForMember | null) => void>();

export const setActingForMember = (member: ActingForMember | null) => {
    actingFor = member;
    actingForListeners.forEach((listener) => listener(member));
};

export const getActingForMember = (): ActingForMember | null => (currentTarget ? actingFor : null);

export const subscribeActingForMember = (listener: (member: ActingForMember | null) => void) => {
    actingForListeners.add(listener);
    return () => actingForListeners.delete(listener);
};

export const getActingForHeaders = (url: string): Record<string, string> => {
    const member = getActingForMember();
    return member && shouldAttachActingForHeader(url) ? { [ACTING_FOR_HEADER]: member.userId } : {};
};

export const getAdminViewTarget = (): AdminViewTarget | null => currentTarget;

export const getAdminViewHeaders = (): Record<string, string> =>
    currentTarget
        ? {
            'x-admin-view-account': String(currentTarget.chatwootAccountId),
            'x-admin-view-organization': currentTarget.organizationId,
        }
        : {};

export const subscribeAdminViewTarget = (listener: (target: AdminViewTarget | null) => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};
