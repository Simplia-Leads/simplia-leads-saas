import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Navigate } from "react-router-dom";
import { Activity, LogOut, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/context/useAuth";
import { hasInternalCapability } from "@/domain/auth/internalPermissions";
import type {
    ActivationsSubTab,
    AdminPortalTab,
    CompaniesSubTab,
    FinanceSubTab,
    OrgFilter,
} from "@/features/admin/model/types";
import { MfaGate } from "./security/MfaGate";
import { SecurityTab } from "./security/SecurityTab";
import {
    effectiveProviderStatus,
    PROVIDER_STATUS_LABELS,
    providerStatusClasses,
} from "@/features/provider-status/model/types";
import { getProviderStatusDashboard } from "@/infrastructure/supabase/ProviderStatusClient";
import { ActivationsTab } from "./ActivationsTab";
import { InvoicesTab } from "./InvoicesTab";
import { OperationsTab, PROVIDER_STATUS_QUERY_KEY } from "./operations/OperationsTab";
import { OverviewTab } from "./OverviewTab";
import { PlansTab } from "./PlansTab";
import { SubscriptionsTab } from "./SubscriptionsTab";
import { TrialsTab } from "./TrialsTab";
import { SupportTab } from "./support/SupportTab";
import { MetricsTab } from "./MetricsTab";
import { WhatsappPricesPanel } from "./finance/WhatsappPricesPanel";
import { MarketingTab } from "./marketing/MarketingTab";
import { PartnersTab } from "./partners/PartnersTab";
import { LegalDocumentsPanel } from "./legal/LegalDocumentsPanel";
import { BrandWordmark, PageHeader } from "@/shared/ui/brand";

const ADMIN_TAB_META: Record<AdminPortalTab, { title: string; description: string }> = {
    overview: {
        title: "Resumen",
        description: "Vista general de clientes, aprobaciones pendientes y estado de proveedores.",
    },
    companies: {
        title: "Empresas",
        description: "Suscripciones, activaciones y facturación inicial de cada negocio.",
    },
    finance: {
        title: "Finanzas",
        description: "Configura planes, consulta las métricas financieras y mantén las tarifas de WhatsApp que ven los negocios.",
    },
    support: {
        title: "Soporte",
        description: "Gestiona solicitudes, contenido y canales de atención al cliente.",
    },
    operations: {
        title: "Operación",
        description: "Supervisa proveedores, incidentes y avisos operativos de SimpliaLeads.",
    },
    marketing: {
        title: "Marketing",
        description: "Contactos, segmentos, plantillas y campañas de correo de Simplia hacia sus propios prospectos y clientes.",
    },
    partners: {
        title: "Partners",
        description: "Programa de referidos: registros de partners, vínculo con negocios y decisión de recompensas.",
    },
    legal: {
        title: "Legal",
        description: "Los textos legales que aceptan los clientes: edítalos, revisa cómo se ven y publica una versión nueva con tu código de doble autenticación.",
    },
    security: {
        title: "Seguridad",
        description: "Usuarios internos, roles y auditoría del portal /admin.",
    },
};

export const AdminPortalPage = () => {
    const { role, user, signOut, internalRoles } = useAuth();
    // Capa de UI, defensa en profundidad — el gate real vive en el backend
    // de cada Edge Function (Fase D, docs/admin/RBAC_INTERNO_SIMPLIALEADS.md).
    // "Resumen" y "Seguridad" no requieren capacidad: son el aterrizaje de
    // cualquier platform_admin y su propia gestión de 2FA/sesiones.
    const canSeeCompanies = hasInternalCapability(internalRoles, "manage_clients")
        || hasInternalCapability(internalRoles, "edit_clients_commercial")
        || hasInternalCapability(internalRoles, "view_analytics");
    const canSeeFinance = hasInternalCapability(internalRoles, "manage_finance")
        || hasInternalCapability(internalRoles, "manage_plans")
        || hasInternalCapability(internalRoles, "manage_discounts")
        || hasInternalCapability(internalRoles, "view_analytics");
    const canSeeSupport = hasInternalCapability(internalRoles, "manage_support")
        || hasInternalCapability(internalRoles, "agent_support");
    const canSeeOperations = hasInternalCapability(internalRoles, "manage_operations")
        || hasInternalCapability(internalRoles, "view_analytics");
    const canSeeMarketing = hasInternalCapability(internalRoles, "manage_marketing")
        || hasInternalCapability(internalRoles, "operate_marketing")
        || hasInternalCapability(internalRoles, "approve_marketing_campaign")
        || hasInternalCapability(internalRoles, "view_analytics");
    const canSeePartners = hasInternalCapability(internalRoles, "manage_partners");
    const canSeeLegal = hasInternalCapability(internalRoles, "manage_legal_documents");
    const [activeTab, setActiveTab] = useState<AdminPortalTab>("overview");
    const [companiesSubTab, setCompaniesSubTab] = useState<CompaniesSubTab>("subscriptions");
    const [financeSubTab, setFinanceSubTab] = useState<FinanceSubTab>("plans");
    const [activationsSubTab, setActivationsSubTab] = useState<ActivationsSubTab>("payments");
    const [orgFilter, setOrgFilter] = useState<OrgFilter | null>(null);
    const providerStatusQuery = useQuery({
        queryKey: PROVIDER_STATUS_QUERY_KEY,
        queryFn: getProviderStatusDashboard,
        enabled: role === "platform_admin",
        refetchInterval: 60_000,
    });
    const providerStatus = effectiveProviderStatus(providerStatusQuery.data?.source);
    const activeMeta = ADMIN_TAB_META[activeTab];

    const navigateToOrg = (subTab: CompaniesSubTab, org: OrgFilter, activationSubTab?: ActivationsSubTab) => {
        setOrgFilter(org);
        setActiveTab("companies");
        setCompaniesSubTab(subTab);
        if (activationSubTab) setActivationsSubTab(activationSubTab);
    };

    if (role !== "platform_admin") {
        return <Navigate to="/" replace />;
    }

    return (
        <MfaGate>
        <div className="min-h-screen bg-background">
            <header className="sticky top-0 z-30 border-b border-border bg-card/95 shadow-sm backdrop-blur">
                <div className="mx-auto flex w-full max-w-[1600px] items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-10">
                    <div className="flex min-w-0 items-center gap-4">
                        <BrandWordmark compact className="hidden sm:inline-flex" />
                        <div className="rounded-lg bg-primary/10 p-2">
                            <ShieldCheck className="h-6 w-6 text-primary" />
                        </div>
                        <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-[#071D4F] sm:text-base">Portal interno</p>
                            <p className="hidden truncate text-xs text-muted-foreground md:block">Operación comercial, financiera y de soporte</p>
                        </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className={providerStatusClasses(providerStatus)}
                            disabled={!canSeeOperations}
                            onClick={() => { if (canSeeOperations) setActiveTab("operations"); }}
                        >
                            <Activity className="mr-2 h-4 w-4" />
                            {PROVIDER_STATUS_LABELS[providerStatus]}
                        </Button>
                        <span className="hidden text-sm text-muted-foreground sm:inline">{user?.email}</span>
                        <Button variant="outline" size="sm" onClick={() => void signOut()} aria-label="Cerrar sesión">
                            <LogOut className="mr-2 h-4 w-4" />
                            <span className="hidden sm:inline">Salir</span>
                        </Button>
                    </div>
                </div>
            </header>

            <main className="mx-auto w-full max-w-[1600px] space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
                <PageHeader
                    eyebrow="Administración Simplia"
                    title={activeMeta.title}
                    description={activeMeta.description}
                />
                <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as AdminPortalTab)}>
                    <div className="-mx-1 overflow-x-auto px-1 pb-2">
                    <TabsList className="mb-4 inline-flex h-auto min-w-max justify-start rounded-xl border border-border bg-card p-1 shadow-sm">
                        <TabsTrigger value="overview">Resumen</TabsTrigger>
                        {canSeeCompanies && <TabsTrigger value="companies">Empresas</TabsTrigger>}
                        {canSeeFinance && <TabsTrigger value="finance">Finanzas</TabsTrigger>}
                        {canSeeSupport && <TabsTrigger value="support">Soporte</TabsTrigger>}
                        {canSeeOperations && <TabsTrigger value="operations">Operación</TabsTrigger>}
                        {canSeeMarketing && <TabsTrigger value="marketing">Marketing</TabsTrigger>}
                        {canSeePartners && <TabsTrigger value="partners">Partners</TabsTrigger>}
                        {canSeeLegal && <TabsTrigger value="legal">Legal</TabsTrigger>}
                        <TabsTrigger value="security">Seguridad</TabsTrigger>
                    </TabsList>
                    </div>
                    <TabsContent value="overview">
                        <OverviewTab />
                    </TabsContent>
                    {canSeeCompanies && (
                    <TabsContent value="companies">
                        <Tabs value={companiesSubTab} onValueChange={(value) => setCompaniesSubTab(value as CompaniesSubTab)}>
                            <TabsList className="mb-5 h-auto flex-wrap justify-start">
                                <TabsTrigger value="subscriptions">Suscripciones</TabsTrigger>
                                <TabsTrigger value="activations">Activaciones</TabsTrigger>
                                <TabsTrigger value="invoices">Facturas</TabsTrigger>
                            </TabsList>
                            <TabsContent value="subscriptions">
                                <Tabs defaultValue="clients">
                                    <TabsList className="mb-5">
                                        <TabsTrigger value="clients">Clientes</TabsTrigger>
                                        <TabsTrigger value="trials">Pruebas</TabsTrigger>
                                    </TabsList>
                                    <TabsContent value="clients">
                                        <SubscriptionsTab
                                            orgFilter={orgFilter}
                                            onClearOrgFilter={() => setOrgFilter(null)}
                                            onNavigateToOrg={navigateToOrg}
                                        />
                                    </TabsContent>
                                    <TabsContent value="trials"><TrialsTab /></TabsContent>
                                </Tabs>
                            </TabsContent>
                            <TabsContent value="activations">
                                <ActivationsTab
                                    orgFilter={orgFilter}
                                    onClearOrgFilter={() => setOrgFilter(null)}
                                    subTab={activationsSubTab}
                                    onSubTabChange={setActivationsSubTab}
                                />
                            </TabsContent>
                            <TabsContent value="invoices">
                                <InvoicesTab orgFilter={orgFilter} onClearOrgFilter={() => setOrgFilter(null)} />
                            </TabsContent>
                        </Tabs>
                    </TabsContent>
                    )}
                    {canSeeFinance && (
                    <TabsContent value="finance">
                        <Tabs value={financeSubTab} onValueChange={(value) => setFinanceSubTab(value as FinanceSubTab)}>
                            <TabsList className="mb-5">
                                <TabsTrigger value="plans">Planes</TabsTrigger>
                                <TabsTrigger value="metrics">Métricas</TabsTrigger>
                                <TabsTrigger value="whatsapp_prices">Tarifas de WhatsApp</TabsTrigger>
                            </TabsList>
                            <TabsContent value="plans"><PlansTab /></TabsContent>
                            <TabsContent value="metrics"><MetricsTab onNavigateToOrg={navigateToOrg} /></TabsContent>
                            <TabsContent value="whatsapp_prices"><WhatsappPricesPanel /></TabsContent>
                        </Tabs>
                    </TabsContent>
                    )}
                    {canSeeSupport && (
                    <TabsContent value="support">
                        <SupportTab />
                    </TabsContent>
                    )}
                    {canSeeOperations && (
                    <TabsContent value="operations">
                        <OperationsTab />
                    </TabsContent>
                    )}
                    {canSeeMarketing && (
                    <TabsContent value="marketing">
                        <MarketingTab />
                    </TabsContent>
                    )}
                    {canSeePartners && (
                    <TabsContent value="partners">
                        <PartnersTab />
                    </TabsContent>
                    )}
                    {canSeeLegal && (
                    <TabsContent value="legal">
                        <LegalDocumentsPanel />
                    </TabsContent>
                    )}
                    <TabsContent value="security">
                        <SecurityTab />
                    </TabsContent>
                </Tabs>
            </main>
        </div>
        </MfaGate>
    );
};

export default AdminPortalPage;
