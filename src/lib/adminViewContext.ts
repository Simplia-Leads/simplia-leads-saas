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
    currentTarget = target;
    listeners.forEach((listener) => listener(target));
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
