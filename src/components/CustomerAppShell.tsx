import type { ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CircleHelp, Clock3, CreditCard, LayoutDashboard, LogOut, Megaphone, Plug, ReceiptText, Settings, ShieldAlert, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupContent,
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
import { roleLabel } from '@/domain/auth/roleLabels';
import { CustomerServiceNoticeBanner } from '@/features/provider-status/ui/CustomerServiceNoticeBanner';
import { UsageAlertsBanner } from '@/features/billing/ui/UsageAlertsBanner';
import { getAdminViewTarget, setAdminViewTarget } from '@/lib/adminViewContext';
import { setChatwootAccountId, setChatwootBaseUrl } from '@/lib/chatwootRuntimeConfig';

const PAGE_TITLES: Record<string, string> = {
    '/': 'Dashboard',
    '/ayuda': 'Centro de Ayuda',
    '/facturacion': 'Facturación',
    '/team': 'Equipo',
    '/ajustes': 'Ajustes',
    '/integraciones': 'Integraciones',
    '/activar-plan': 'Activar plan',
};

export const CustomerAppShell = ({ children }: { children: ReactNode }) => {
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const { role, user, signOut, accessState, isAdminViewingAs } = useAuth();
    // Un platform_admin viendo un negocio ("Ver dashboard") debe ver el sidebar
    // completo tal cual lo vería ese negocio, sin importar que platform_admin no
    // sea company_owner/company_admin.
    const canManage = canManageOrganization(role) || isAdminViewingAs;
    const trialActive = accessState?.status === 'trial_active';
    const viewedOrganizationName = getAdminViewTarget()?.organizationName ?? 'este negocio';
    const pageTitle = PAGE_TITLES[pathname] ?? 'SimpliaLeads';

    const handleExitAdminView = () => {
        setAdminViewTarget(null);
        setChatwootAccountId(null);
        setChatwootBaseUrl(null);
        navigate('/admin');
    };
    const navItems = [
        { href: '/', label: 'Dashboard', icon: LayoutDashboard, visible: true },
        { href: '/ayuda', label: 'Ayuda', icon: CircleHelp, visible: true },
        { href: '/activar-plan', label: 'Elegir plan', icon: CreditCard, visible: trialActive && canManage },
        { href: '/facturacion', label: 'Facturación', icon: ReceiptText, visible: canManage && !trialActive },
        { href: '/team', label: 'Equipo', icon: Users, visible: canManage && !trialActive },
        { href: '/ajustes', label: 'Ajustes', icon: Settings, visible: true },
        // Habilitado desde docs/business/SL-PMO-011: Telegram siempre (tope de 1
        // en trial), Sitio web solo en plan pagado — el gate real vive dentro de
        // IntegrationsPage, no aquí. Visible también en trial (a diferencia de
        // Facturación/Equipo) porque conectar Telegram es justamente lo que un
        // trial puede hacer.
        { href: '/integraciones', label: 'Integraciones', icon: Plug, visible: canManage },
    ].filter((item) => item.visible);

    // Módulos futuros (spec en docs/outbound): visible solo para admins,
    // deshabilitado hasta que exista su implementación.
    const comingSoonItems = [
        {
            label: 'Campañas',
            icon: Megaphone,
            tooltip: 'Campañas salientes por Email y WhatsApp — Próximamente',
            visible: canManage,
        },
    ].filter((item) => item.visible);

    const handleLogout = async () => {
        await signOut();
        window.location.href = '/login';
    };

    return (
        <SidebarProvider defaultOpen>
            <Sidebar collapsible="icon" variant="sidebar">
                <SidebarHeader className="border-b p-3">
                    <Link to="/" className="flex min-h-12 items-center gap-3 overflow-hidden px-1">
                        <img src="/logo_simplia.png" alt="Simplia" className="h-8 w-auto shrink-0 object-contain" />
                        <div className="min-w-0 group-data-[collapsible=icon]:hidden">
                            <p className="truncate text-sm font-semibold text-[#152252]">SimpliaLeads</p>
                            <p className="truncate text-[10px] uppercase text-muted-foreground">Control comercial</p>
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
                                            isActive={pathname === item.href}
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
                                {comingSoonItems.map((item) => (
                                    <SidebarMenuItem key={item.label}>
                                        <SidebarMenuButton disabled tooltip={item.tooltip} size="lg">
                                            <item.icon />
                                            <span>{item.label}</span>
                                            <Badge variant="secondary" className="ml-auto text-[10px] group-data-[collapsible=icon]:hidden">
                                                Próximamente
                                            </Badge>
                                        </SidebarMenuButton>
                                    </SidebarMenuItem>
                                ))}
                            </SidebarMenu>
                        </SidebarGroupContent>
                    </SidebarGroup>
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

            <SidebarInset className="min-w-0 bg-slate-50/50">
                <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur">
                    <SidebarTrigger className="shrink-0" />
                    <div className="h-5 w-px bg-border" />
                    <h1 className="truncate text-base font-semibold text-[#152252]">{pageTitle}</h1>
                </header>
                {isAdminViewingAs && (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-amber-50 px-4 py-2 text-sm text-amber-900 sm:px-6">
                        <span className="flex items-center gap-2 font-medium">
                            <ShieldAlert className="h-4 w-4 shrink-0" />
                            Viendo la app de <strong>{viewedOrganizationName}</strong> como administrador de Simplia
                        </span>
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
                        <Button asChild size="sm" className="shrink-0 bg-[#152252] text-white hover:bg-[#152252]/90">
                            <Link to="/activar-plan">
                                {accessState.paymentUnderReview ? 'Ver estado del pago' : 'Elegir plan y activar'}
                            </Link>
                        </Button>
                    </div>
                )}
                <CustomerServiceNoticeBanner />
                <UsageAlertsBanner />
                <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
                    {children}
                </main>
            </SidebarInset>
        </SidebarProvider>
    );
};

export default CustomerAppShell;
