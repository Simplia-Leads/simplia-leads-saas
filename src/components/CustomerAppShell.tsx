import type { ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bot, CircleHelp, Clock3, LayoutDashboard, LogOut, Megaphone, Plug, Settings, ShieldAlert, UserRoundX } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupContent,
    SidebarGroupLabel,
    SidebarHeader,
    SidebarInset,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarProvider,
    SidebarRail,
    SidebarTrigger,
} from '@/components/ui/sidebar';
import { useAuth } from '@/context/useAuth';
import { canManageOrganization } from '@/domain/auth/permissions';
import { hasInternalCapability } from '@/domain/auth/internalPermissions';
import { roleLabel } from '@/domain/auth/roleLabels';
import { CustomerServiceNoticeBanner } from '@/features/provider-status/ui/CustomerServiceNoticeBanner';
import { UsageAlertsBanner } from '@/features/billing/ui/UsageAlertsBanner';
import { PendingPaymentBanner } from '@/features/billing/ui/PendingPaymentBanner';
import { SchedulingModeBanner } from '@/features/integrations/ui/SchedulingModeBanner';
import { AssistantIncidentBanner } from '@/features/followup/components/AssistantIncidentBanner';
import { ActingForMemberSelect } from '@/components/ActingForMemberSelect';
import { getAdminViewTarget, setAdminViewTarget } from '@/lib/adminViewContext';
import { setChatwootAccountId, setChatwootBaseUrl } from '@/lib/chatwootRuntimeConfig';
import { BrandMonogram, BrandWordmark } from '@/shared/ui/brand';
import {
    getCustomerNavItems,
    isCustomerNavItemActive,
    type CustomerNavItemId,
} from '@/features/navigation/model/customerNavigation';

const PAGE_TITLES: Record<string, string> = {
    '/': 'Dashboard',
    '/ayuda': 'Centro de Ayuda',
    '/ajustes': 'Ajustes',
    '/ajustes/cuenta': 'Ajustes · Cuenta',
    '/ajustes/notificaciones': 'Ajustes · Notificaciones',
    '/ajustes/elegir-plan': 'Ajustes · Elegir plan',
    '/ajustes/facturacion': 'Ajustes · Facturación',
    '/ajustes/equipo': 'Ajustes · Equipo',
    '/asistente-de-ventas': 'Asistente de Ventas',
    '/integraciones': 'Integraciones',
    '/campanas': 'Campañas',
    '/administracion/contactos': 'Borrado de contactos',
};

const NAV_ICONS: Record<CustomerNavItemId, typeof LayoutDashboard> = {
    dashboard: LayoutDashboard,
    help: CircleHelp,
    settings: Settings,
    'sales-assistant': Bot,
    integrations: Plug,
    campaigns: Megaphone,
};

export const CustomerAppShell = ({ children }: { children: ReactNode }) => {
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const { role, user, signOut, accessState, isAdminViewingAs, internalRoles } = useAuth();
    // Un platform_admin viendo un negocio ("Ver dashboard") debe ver el sidebar
    // completo tal cual lo vería ese negocio, sin importar que platform_admin no
    // sea company_owner/company_admin.
    const canManage = canManageOrganization(role) || isAdminViewingAs;
    const trialActive = accessState?.status === 'trial_active';
    const viewedOrganizationName = getAdminViewTarget()?.organizationName ?? 'este negocio';
    const pageTitle = PAGE_TITLES[pathname] ?? 'SimpliaLeads';
    const canPurgeContacts = isAdminViewingAs && (
        hasInternalCapability(internalRoles, 'manage_operations')
        || hasInternalCapability(internalRoles, 'manage_clients')
    );

    const handleExitAdminView = () => {
        setAdminViewTarget(null);
        setChatwootAccountId(null);
        setChatwootBaseUrl(null);
        // `replace`: salir de la vista no deja la página del negocio en el historial, así que Atrás
        // no devuelve a una ruta del cliente que ya no tiene negocio detrás.
        navigate('/admin', { replace: true });
    };
    const navItems = getCustomerNavItems(canManage).map((item) => ({
        ...item,
        icon: NAV_ICONS[item.id],
    }));

    const handleLogout = async () => {
        await signOut();
        window.location.href = '/login';
    };

    return (
        <SidebarProvider defaultOpen>
            <Sidebar collapsible="icon" variant="sidebar">
                <SidebarHeader className="border-b border-sidebar-border p-3">
                    <Link to="/" className="flex min-h-12 items-center gap-3 overflow-hidden px-1">
                        <BrandMonogram className="h-9 w-9 shrink-0" />
                        <div className="min-w-0 group-data-[collapsible=icon]:hidden">
                            <BrandWordmark compact />
                            <p className="mt-1 truncate text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Control comercial</p>
                        </div>
                    </Link>
                </SidebarHeader>

                <SidebarContent>
                    <SidebarGroup>
                        <SidebarGroupContent>
                            <SidebarMenu>
                                {navItems.map((item) => (
                                    <SidebarMenuItem key={item.href}>
                                        <SidebarMenuButton
                                            asChild
                                            isActive={isCustomerNavItemActive(pathname, item.href)}
                                            tooltip={item.label}
                                            size="lg"
                                        >
                                            <Link to={item.href}>
                                                <item.icon />
                                                <span>{item.label}</span>
                                            </Link>
                                        </SidebarMenuButton>
                                    </SidebarMenuItem>
                                ))}
                            </SidebarMenu>
                        </SidebarGroupContent>
                    </SidebarGroup>
                    {canPurgeContacts && (
                        <SidebarGroup className="border-t border-sidebar-border pt-3">
                            <SidebarGroupLabel>Herramientas de Simplia</SidebarGroupLabel>
                            <SidebarGroupContent>
                                <SidebarMenu>
                                    <SidebarMenuItem>
                                        <SidebarMenuButton
                                            asChild
                                            isActive={pathname === '/administracion/contactos'}
                                            tooltip="Borrado de contactos"
                                            size="lg"
                                        >
                                            <Link to="/administracion/contactos">
                                                <UserRoundX />
                                                <span>Borrado de contactos</span>
                                            </Link>
                                        </SidebarMenuButton>
                                    </SidebarMenuItem>
                                </SidebarMenu>
                            </SidebarGroupContent>
                        </SidebarGroup>
                    )}
                </SidebarContent>

                <SidebarFooter className="border-t p-3">
                    <div className="mb-2 min-w-0 px-2 group-data-[collapsible=icon]:hidden">
                        <p className="truncate text-xs font-medium">{user?.email}</p>
                        <p className="truncate text-[11px] text-muted-foreground">{roleLabel(role)}</p>
                    </div>
                    <SidebarMenu>
                        <SidebarMenuItem>
                            <SidebarMenuButton onClick={() => void handleLogout()} tooltip="Cerrar sesión">
                                <LogOut />
                                <span>Salir</span>
                            </SidebarMenuButton>
                        </SidebarMenuItem>
                    </SidebarMenu>
                </SidebarFooter>
                <SidebarRail />
            </Sidebar>

            <SidebarInset className="min-w-0 bg-background">
                <header className="sticky top-0 z-40 flex h-16 items-center gap-3 border-b border-border bg-white/90 px-4 backdrop-blur-xl sm:px-6">
                    <SidebarTrigger className="shrink-0" />
                    <div className="h-5 w-px bg-border" />
                    <h1 className="truncate text-base font-bold text-[#071D4F]">{pageTitle}</h1>
                </header>
                {isAdminViewingAs && (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-amber-50 px-4 py-2 text-sm text-amber-900 sm:px-6">
                        <span className="flex items-center gap-2 font-medium">
                            <ShieldAlert className="h-4 w-4 shrink-0" />
                            Viendo la app de <strong>{viewedOrganizationName}</strong> como administrador de Simplia
                        </span>
                        {/* Lo que Simplia haga sobre un lead cuenta para un miembro del negocio (2026-12-01). */}
                        <ActingForMemberSelect />
                        <Button size="sm" variant="outline" onClick={handleExitAdminView}>
                            Volver al portal
                        </Button>
                    </div>
                )}
                {trialActive && accessState?.trialEndsAt && (
                    <div className="flex flex-col gap-3 border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                        <p className="flex items-center gap-2">
                            <Clock3 className="h-4 w-4 shrink-0 text-amber-700" />
                            <span>
                                {accessState.paymentUnderReview
                                    ? <>Pago en revisión; tu información está protegida. La prueba sigue activa hasta <strong>{new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(accessState.trialEndsAt))}</strong>.</>
                                    : <>Prueba gratuita activa hasta <strong>{new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(accessState.trialEndsAt))}</strong>.</>}
                            </span>
                        </p>
                        <Button asChild size="sm" className="shrink-0">
                            <Link to="/ajustes/elegir-plan">
                                {accessState.paymentUnderReview ? 'Ver estado del pago' : 'Elegir plan y activar'}
                            </Link>
                        </Button>
                    </div>
                )}
                <CustomerServiceNoticeBanner />
                <PendingPaymentBanner />
                <UsageAlertsBanner />
                <SchedulingModeBanner />
                <AssistantIncidentBanner />
                <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 xl:px-10">
                    {children}
                </main>
            </SidebarInset>
        </SidebarProvider>
    );
};

export default CustomerAppShell;
