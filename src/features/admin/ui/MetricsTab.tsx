import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ActivationsSubTab, CompaniesSubTab, OrgFilter } from "@/features/admin/model/types";
import { FinanceCollectionsPanel } from "./finance/FinanceCollectionsPanel";
import { FinanceOverviewPanel } from "./finance/FinanceOverviewPanel";
import { FinanceReportExportButton } from "./finance/FinanceReportExportButton";
import { FinanceRevenuePanel } from "./finance/FinanceRevenuePanel";
import { FinanceSubscriptionsPanel } from "./finance/FinanceSubscriptionsPanel";
import { FinanceTaxDocumentsPanel } from "./finance/FinanceTaxDocumentsPanel";
import { FinanceUsageDiscountsPanel } from "./finance/FinanceUsageDiscountsPanel";

interface MetricsTabProps {
    onNavigateToOrg: (subTab: CompaniesSubTab, org: OrgFilter, activationSubTab?: ActivationsSubTab) => void;
}

export const MetricsTab = ({ onNavigateToOrg }: MetricsTabProps) => (
    <Tabs defaultValue="overview">
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <TabsList className="h-auto flex-wrap justify-start">
                <TabsTrigger value="overview">Resumen</TabsTrigger>
                <TabsTrigger value="revenue">Ingresos</TabsTrigger>
                <TabsTrigger value="collections">Cobranza</TabsTrigger>
                <TabsTrigger value="subscriptions">Suscripciones</TabsTrigger>
                <TabsTrigger value="usage">Uso y descuentos</TabsTrigger>
                <TabsTrigger value="tax">Documentos fiscales</TabsTrigger>
            </TabsList>
            <FinanceReportExportButton />
        </div>
        <TabsContent value="overview"><FinanceOverviewPanel /></TabsContent>
        <TabsContent value="revenue"><FinanceRevenuePanel /></TabsContent>
        <TabsContent value="collections"><FinanceCollectionsPanel onNavigateToOrg={onNavigateToOrg} /></TabsContent>
        <TabsContent value="subscriptions"><FinanceSubscriptionsPanel onNavigateToOrg={onNavigateToOrg} /></TabsContent>
        <TabsContent value="usage"><FinanceUsageDiscountsPanel /></TabsContent>
        <TabsContent value="tax"><FinanceTaxDocumentsPanel /></TabsContent>
    </Tabs>
);

export default MetricsTab;
