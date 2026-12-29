import {
    LIMITED_ACTIVITY_CATEGORIES,
    ORGANIZATION_ACTION_CATEGORIES,
} from '@/domain/audit/organizationActionCategories';
import { isLeadAdminRole } from '@/domain/auth/permissions';

/**
 * Los módulos de cada sección de Ajustes (2026-12-28): la única fuente de qué pestañas tiene cada sección, sus
 * nombres, quién las ve y cuál abre primero. La pantalla los pinta con `SectionModules` y guarda el elegido en
 * `?modulo=` (`useModuleParam`); un valor desconocido abre el primero. Doc: docs/ajustes/README.md.
 */
export interface SettingsModule {
    id: string;
    label: string;
}

export const ACCOUNT_MODULES: readonly SettingsModule[] = [
    { id: 'perfil', label: 'Perfil' },
    { id: 'negocio', label: 'Negocio' },
    { id: 'contrasena', label: 'Contraseña' },
    { id: 'correo', label: 'Correo de acceso' },
];

/** «Negocio» solo para quien puede cambiar el nombre del negocio (dueño, administrador o Simplia). */
export const accountModules = ({ canManageBusiness }: { canManageBusiness: boolean }): SettingsModule[] =>
    ACCOUNT_MODULES.filter((module) => module.id !== 'negocio' || canManageBusiness);

export const NOTIFICATION_MODULES: readonly SettingsModule[] = [
    { id: 'avisos', label: 'Avisos del asistente' },
    { id: 'recordatorio', label: 'Recordatorio al asesor' },
    { id: 'aviso-asesor', label: 'Aviso al enviar un lead' },
    { id: 'reportes', label: 'Reportes por correo' },
];

export const BILLING_MODULES: readonly SettingsModule[] = [
    { id: 'plan', label: 'Plan y consumo' },
    { id: 'pagos', label: 'Pagos' },
    { id: 'facturas', label: 'Facturas' },
    { id: 'datos', label: 'Datos de facturación' },
];

export const TEAM_MODULES: readonly SettingsModule[] = [
    { id: 'miembros', label: 'Miembros' },
    { id: 'invitar', label: 'Invitar' },
    { id: 'grupos', label: 'Grupos' },
];

export const ACTIVITY_ALL_MODULE: SettingsModule = { id: 'todo', label: 'Todo' };

/**
 * Quién ve el registro completo: lo mismo que la RLS de `organization_action_log` (migración 20261201120000):
 * Propietario, Administrador, Administrador de proyecto y Simplia. Los demás reciben solo lo de leads y lo suyo.
 */
export const hasFullActivityAccess = (role: string | null | undefined, isAdminViewingAs: boolean): boolean =>
    isAdminViewingAs || role === 'platform_admin' || isLeadAdminRole(role);

/** El texto bajo los módulos de Actividad: qué entra en el tema elegido. */
export const activityModuleDescription = (moduleId: string): string =>
    ORGANIZATION_ACTION_CATEGORIES.find((category) => category.id === moduleId)?.description
    ?? 'Todas las acciones de tu negocio, de la más reciente a la más antigua.';

/**
 * «Todo» y un módulo por tema. Quien no administra el negocio solo ve Leads y Equipo: la RLS de
 * `organization_action_log` ya le entrega solo eso, y los demás temas le saldrían vacíos.
 */
export const activityModules = ({ fullAccess }: { fullAccess: boolean }): SettingsModule[] => [
    ACTIVITY_ALL_MODULE,
    ...ORGANIZATION_ACTION_CATEGORIES
        .filter((category) => fullAccess || LIMITED_ACTIVITY_CATEGORIES.includes(category.id))
        .map((category) => ({ id: category.id, label: category.label })),
];

/**
 * true si la página se abrió al volver de PayPhone: el Botón de Pago trae `payphone_return=1`, y la Cajita de un
 * cobro, `id` + `clientTransactionId`. Se lee una sola vez al abrir, porque la página limpia la dirección enseguida.
 */
export const isPaymentReturnSearch = (search: string): boolean => {
    const params = new URLSearchParams(search);
    if (params.get('payphone_return') === '1') return true;
    return Boolean(params.get('id') && (params.get('clientTransactionId') || params.get('clientTxId')));
};

/** Cobros únicos abiertos (por pagar o en revisión): los anulados y los pagados ya no piden nada. */
export const openChargesCount = (charges: readonly { status: string }[]): number =>
    charges.filter((charge) => charge.status === 'pending' || charge.status === 'in_review').length;

/**
 * El número junto a «Pagos»: lo que el negocio tiene por pagar hoy (mensualidades pendientes y cobros únicos sin
 * pagar). Lo que está en revisión no cuenta: ya no le toca hacer nada.
 */
export const payableItemsCount = ({ periods, charges }: {
    periods: readonly { payment_status: string }[];
    charges: readonly { status: string }[];
}): number =>
    periods.filter((period) => period.payment_status === 'pending').length
    + charges.filter((charge) => charge.status === 'pending').length;

/** Facturación abre en «Pagos» si hay algo que pagar o se vuelve de pagar; si no, en «Plan y consumo». */
export const billingPreferredModule = ({ outstandingTotal, openCharges, subscriptionStatus, returningFromPayment }: {
    outstandingTotal: number;
    openCharges: number;
    subscriptionStatus: string | null | undefined;
    returningFromPayment: boolean;
}): 'pagos' | 'plan' =>
    returningFromPayment
    || outstandingTotal > 0
    || openCharges > 0
    || subscriptionStatus === 'past_due'
    || subscriptionStatus === 'suspended'
        ? 'pagos'
        : 'plan';

export const moduleIds = (modules: readonly SettingsModule[]): string[] => modules.map((module) => module.id);
