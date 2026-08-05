export type CustomerNavItemId =
    | 'dashboard'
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
}

export const CUSTOMER_NAV_ITEMS: readonly CustomerNavItem[] = [
    { id: 'dashboard', href: '/', label: 'Dashboard', managerOnly: false },
    { id: 'help', href: '/ayuda', label: 'Ayuda', managerOnly: false },
    { id: 'settings', href: '/ajustes', label: 'Ajustes', managerOnly: false },
    { id: 'sales-assistant', href: '/asistente-de-ventas', label: 'Asistente de Ventas', managerOnly: true },
    { id: 'integrations', href: '/integraciones', label: 'Integraciones', managerOnly: true },
    { id: 'campaigns', href: '/campanas', label: 'Campañas', managerOnly: true },
] as const;

export const getCustomerNavItems = (canManage: boolean): CustomerNavItem[] =>
    CUSTOMER_NAV_ITEMS.filter((item) => !item.managerOnly || canManage);

export const isCustomerNavItemActive = (pathname: string, href: string): boolean => {
    if (href === '/') return pathname === '/';
    if (href === '/ajustes') return pathname === href || pathname.startsWith(`${href}/`);
    return pathname === href || pathname.startsWith(`${href}/`);
};
