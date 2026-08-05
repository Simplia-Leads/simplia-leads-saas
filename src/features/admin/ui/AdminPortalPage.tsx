import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Navigate } from "react-router-dom";
import { Activity, LogOut, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/context/useAuth";
import type {
    ActivationsSubTab,
    AdminPortalTab,
    CompaniesSubTab,
    FinanceSubTab,
    OrgFilter,
} from "@/features/admin/model/types";
import {
    effectiveProviderStatus,
    PROVIDER_STATUS_LABELS,
    providerStatusClasses,
} from "@/features/provider-status/model/types";
import { getProviderStatusDashboard } from "@/infrastructure/supabase/ProviderStatusClient";
import { ActivationsTab } from "./ActivationsTab";
import { InvoicesTab } from "./InvoicesTab";
import { OperationsTab, PROVIDER_STATUS_QUERY_KEY } from "./operations/OperationsTab";
import { PlansTab } from "./PlansTab";
import { SubscriptionsTab } from "./SubscriptionsTab";
import { TrialsTab } from "./TrialsTab";
import { SupportTab } from "./support/SupportTab";
import { MetricsTab } from "./MetricsTab";

export const AdminPortalPage = () => {
    const { role, user, signOut } = useAuth();
    const [activeTab, setActiveTab] = useState<AdminPortalTab>("companies");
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
        <div className="min-h-screen bg-background">
            <header className="border-b bg-card">
                <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
                    <div className="flex items-center gap-3">
                        <div className="rounded-lg bg-primary/10 p-2">
                            <ShieldCheck className="h-6 w-6 text-primary" />
                        </div>
                        <div>
                            <h1 className="text-lg font-bold">Portal interno de Simplia</h1>
                            <p className="text-sm text-muted-foreground">Operación comercial, facturación y soporte de todos los negocios</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className={providerStatusClasses(providerStatus)}
                            onClick={() => setActiveTab("operations")}
                        >
                            <Activity className="mr-2 h-4 w-4" />
                            {PROVIDER_STATUS_LABELS[providerStatus]}
                        </Button>
                        <span className="hidden text-sm text-muted-foreground sm:inline">{user?.email}</span>
                        <Button variant="outline" size="sm" onClick={() => void signOut()}>
                            <LogOut className="mr-2 h-4 w-4" />
                            Salir
                        </Button>
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-6xl px-6 py-8">
                <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as AdminPortalTab)}>
                    <TabsList className="mb-6 h-auto flex-wrap justify-start">
                        <TabsTrigger value="companies">Empresas</TabsTrigger>
                        <TabsTrigger value="finance">Finanzas</TabsTrigger>
                        <TabsTrigger value="support">Soporte</TabsTrigger>
                        <TabsTrigger value="operations">Operación</TabsTrigger>
                    </TabsList>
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
                    <TabsContent value="finance">
                        <Tabs value={financeSubTab} onValueChange={(value) => setFinanceSubTab(value as FinanceSubTab)}>
                            <TabsList className="mb-5">
                                <TabsTrigger value="plans">Planes</TabsTrigger>
                                <TabsTrigger value="metrics">Métricas</TabsTrigger>
                            </TabsList>
                            <TabsContent value="plans"><PlansTab /></TabsContent>
                            <TabsContent value="metrics"><MetricsTab /></TabsContent>
                        </Tabs>
                    </TabsContent>
                    <TabsContent value="support">
                        <SupportTab />
                    </TabsContent>
                    <TabsContent value="operations">
                        <OperationsTab />
                    </TabsContent>
                </Tabs>
            </main>
        </div>
    );
};

export default AdminPortalPage;
