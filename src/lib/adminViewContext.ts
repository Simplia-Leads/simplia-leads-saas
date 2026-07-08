// "Ver dashboard" para platform_admin (/admin → Suscripciones): mientras está
// activo, el cliente Supabase envía headers x-admin-view-* en las requests
// que los necesitan. La migración 20260707150000 hace que
// is_member_of_chatwoot_account() —el helper que usan TODAS las policies RLS
// de cw.*— restrinja al platform_admin a exactamente ese account_id en vez de
// su bypass habitual. chatwoot-proxy (la única Edge Function que resuelve la
// organización del propio perfil en vez de confiar en lo que manda el
// cliente) también honra x-admin-view-organization.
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
