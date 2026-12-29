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
// un singleton fuera del árbol de componentes; se limpia explícitamente al
// salir de la vista o cerrar sesión (ver AuthContext).
import { setChatwootAccountId, setChatwootBaseUrl } from './chatwootRuntimeConfig';

export interface AdminViewTarget {
    organizationId: string;
    organizationName: string;
    chatwootAccountId: number;
    chatwootBaseUrl: string | null;
}

// Sobrevive a una carga nueva de la MISMA pestaña, a propósito (2026-12-21): PayPhone, Google y
// Microsoft se llevan el navegador fuera de la app y lo devuelven con la página recargada. Mientras
// esto vivía solo en memoria, al volver ya no había negocio: la confirmación del pago salía sin los
// encabezados `x-admin-view-*` y la app del cliente se pintaba sin negocio (menú de 3 módulos).
// sessionStorage, no localStorage: muere con la pestaña igual que la sesión (src/lib/supabase.ts), y
// una pestaña abierta desde un enlace la hereda igual que hereda la sesión.
// Armar la vista sigue exigiendo verificación extra y queda auditado: recargar continúa la vista ya
// armada, no arma una nueva. El miembro «a nombre de» NO se restaura (el servidor responde 409 si
// hace falta y nadie está elegido).
const STORAGE_KEY = 'sl-admin-view';

/** Lo guardado puede venir a medias o de una versión anterior: sin negocio o sin cuenta no vale. */
export const parseAdminViewTarget = (raw: string | null): AdminViewTarget | null => {
    if (!raw) return null;
    let value: Partial<AdminViewTarget>;
    try {
        value = JSON.parse(raw) as Partial<AdminViewTarget>;
    } catch {
        return null;
    }
    const organizationId = typeof value?.organizationId === 'string' ? value.organizationId : '';
    const chatwootAccountId = Number(value?.chatwootAccountId);
    if (!organizationId || !Number.isInteger(chatwootAccountId)) return null;
    return {
        organizationId,
        organizationName: typeof value.organizationName === 'string' ? value.organizationName : '',
        chatwootAccountId,
        chatwootBaseUrl: typeof value.chatwootBaseUrl === 'string' ? value.chatwootBaseUrl : null,
    };
};

const readStoredTarget = (): AdminViewTarget | null => {
    try {
        return parseAdminViewTarget(window.sessionStorage.getItem(STORAGE_KEY));
    } catch {
        return null; // sessionStorage no disponible, o fuera del navegador
    }
};

const writeStoredTarget = (target: AdminViewTarget | null) => {
    try {
        if (target) window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(target));
        else window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
        /* sessionStorage no disponible: la vista durará lo que dure esta carga */
    }
};

let currentTarget: AdminViewTarget | null = readStoredTarget();
// La cuenta y la URL de Chatwoot también viven en memoria (chatwootRuntimeConfig), así que al
// restaurar la vista hay que devolverlas: sin ellas `requireChatwootAccountId()` lanza y las
// lecturas por cuenta caerían en account_id=0.
if (currentTarget) {
    setChatwootAccountId(currentTarget.chatwootAccountId);
    setChatwootBaseUrl(currentTarget.chatwootBaseUrl);
}

const listeners = new Set<(target: AdminViewTarget | null) => void>();

export const setAdminViewTarget = (target: AdminViewTarget | null) => {
    // El miembro «a nombre de» es de UN negocio: al cambiar de negocio (o salir de la vista) se olvida.
    if (target?.organizationId !== currentTarget?.organizationId) setActingForMember(null);
    currentTarget = target;
    writeStoredTarget(target);
    listeners.forEach((listener) => listener(target));
};

// --- «Mis cambios quedan a nombre de…» (fase 2 del rediseño, 2026-12-01; solo administradores, 2026-12-27) ----
//
// Simplia no es miembro del negocio que mira: actúa como el administrador que elige (`src/domain/team/actingFor.ts`).
// Lo que haga sobre un lead, una aprobación o la configuración inicial se registra a nombre de ese administrador: el
// servidor guarda a los dos (actor real + `on_behalf_of_user_id`) y las métricas cuentan al miembro. Vive en memoria:
// nunca se persiste, y al cargar viene elegido el Propietario (`ActingForMemberSelect`).
//
// Vale para UN negocio (`organizationId`): el de «Entrar como administrador» o, sin esa vista, el del proyecto que
// Simplia abrió con «Ver onboarding» (`setOnboardingAdminScope`). Fuera de ese negocio no se manda.

export interface ActingForMember {
    userId: string;
    name: string;
    /** El negocio del que es administrador: el encabezado solo sale mientras se mira ese negocio. */
    organizationId: string;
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
/** El negocio del proyecto que Simplia abrió con «Ver onboarding» sin «Entrar como administrador». */
let onboardingScopeOrganizationId: string | null = null;
const actingForListeners = new Set<(member: ActingForMember | null) => void>();

/** El negocio sobre el que Simplia está registrando: el de la vista, o el del onboarding abierto. */
export const getActingForScopeOrganizationId = (): string | null =>
    currentTarget?.organizationId ?? onboardingScopeOrganizationId;

export const getActingForMember = (): ActingForMember | null => {
    const scope = getActingForScopeOrganizationId();
    return scope && actingFor?.organizationId === scope ? actingFor : null;
};

const notifyActingFor = () => {
    const member = getActingForMember();
    actingForListeners.forEach((listener) => listener(member));
};

export const setActingForMember = (member: ActingForMember | null) => {
    actingFor = member;
    notifyActingFor();
};

/**
 * «Ver onboarding» desde el portal no arma la vista de un negocio, pero lo que Simplia guarde ahí también queda a
 * nombre de un administrador (auditoría del onboarding, 2026-12-27). La barra del onboarding fija el negocio del
 * proyecto al montarse y lo suelta al salir.
 */
export const setOnboardingAdminScope = (organizationId: string | null) => {
    if (onboardingScopeOrganizationId === organizationId) return;
    onboardingScopeOrganizationId = organizationId;
    notifyActingFor();
};

export const subscribeActingForMember = (listener: (member: ActingForMember | null) => void) => {
    actingForListeners.add(listener);
    return () => actingForListeners.delete(listener);
};

export const getActingForHeaders = (url: string): Record<string, string> => {
    const member = getActingForMember();
    return member && shouldAttachActingForHeader(url) ? { [ACTING_FOR_HEADER]: member.userId } : {};
};

export const getAdminViewTarget = (): AdminViewTarget | null => currentTarget;

/**
 * «Volver al portal»: suelta el negocio que se estaba viendo (y su cuenta de Chatwoot) antes de ir a /admin. Lo usan
 * la banda de la app (`AdminViewBanner`) y la barra del onboarding (`OnboardingAdminBar`).
 */
export const exitAdminView = () => {
    setAdminViewTarget(null);
    setChatwootAccountId(null);
    setChatwootBaseUrl(null);
};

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
