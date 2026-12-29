export type CustomerNavItemId =
    | 'dashboard'
    | 'approvals'
    | 'help'
    | 'settings'
    | 'sales-assistant'
    | 'integrations'
    | 'campaigns';

export interface CustomerNavItem {
    id: CustomerNavItemId;
    href: string;
    label: string;
    managerOnly: boolean;
    /** Solo administradores de leads (Propietario, Administrador, Administrador de proyecto) y Simplia en view-as. */
    leadAdminOnly?: boolean;
}

export const CUSTOMER_NAV_ITEMS: readonly CustomerNavItem[] = [
    { id: 'dashboard', href: '/', label: 'Dashboard', managerOnly: false },
    // Aprobaciones (2026-12-15): lo que los asesores piden y decide un administrador. Va justo después del Dashboard.
    { id: 'approvals', href: '/aprobaciones', label: 'Aprobaciones', managerOnly: false, leadAdminOnly: true },
    { id: 'help', href: '/ayuda', label: 'Ayuda', managerOnly: false },
    { id: 'settings', href: '/ajustes', label: 'Ajustes', managerOnly: false },
    { id: 'sales-assistant', href: '/asistente-de-ventas', label: 'Asistente de Ventas', managerOnly: true },
    { id: 'integrations', href: '/integraciones', label: 'Integraciones', managerOnly: true },
    { id: 'campaigns', href: '/campanas', label: 'Campañas', managerOnly: true },
] as const;

/**
 * `canManage`: Propietario y Administrador (Asistente de Ventas, Integraciones, Campañas).
 * `canApprove`: administradores de leads, que además incluyen al Administrador de proyecto (módulo Aprobaciones).
 */
export const getCustomerNavItems = (canManage: boolean, canApprove = false): CustomerNavItem[] =>
    CUSTOMER_NAV_ITEMS.filter((item) =>
        (!item.managerOnly || canManage) && (!item.leadAdminOnly || canApprove));

export const isCustomerNavItemActive = (pathname: string, href: string): boolean => {
    if (href === '/') return pathname === '/';
    if (href === '/ajustes') return pathname === href || pathname.startsWith(`${href}/`);
    return pathname === href || pathname.startsWith(`${href}/`);
};
