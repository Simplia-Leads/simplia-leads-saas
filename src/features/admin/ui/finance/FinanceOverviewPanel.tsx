import { useQuery } from "@tanstack/react-query";
import { AlertCircle, BarChart3, Clock, FileWarning, Loader2, PiggyBank, TrendingUp, Users } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { KPICard } from "@/shared/ui/dashboard/KPICard";
import { SectionCard } from "@/shared/ui/dashboard/SectionCard";
import {
    getFinanceMrrSnapshot,
    getFinanceReceivablesAging,
    getFinanceTaxDocumentsStatus,
    getFinanceTrialFunnel,
} from "@/infrastructure/supabase/AdminPortalClient";

const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
const percent = new Intl.NumberFormat("es-EC", { style: "percent", maximumFractionDigits: 1 });

/** Foto del momento actual — a diferencia de Ingresos/Cobranza, no se filtra por rango de fechas. */
export const FinanceOverviewPanel = () => {
    const mrrQuery = useQuery({ queryKey: ["admin", "finance", "mrr-snapshot"], queryFn: getFinanceMrrSnapshot });
    const agingQuery = useQuery({ queryKey: ["admin", "finance", "receivables-aging"], queryFn: getFinanceReceivablesAging });
    const funnelQuery = useQuery({ queryKey: ["admin", "finance", "trial-funnel"], queryFn: getFinanceTrialFunnel });
    const taxQuery = useQuery({ queryKey: ["admin", "finance", "tax-documents-status"], queryFn: getFinanceTaxDocumentsStatus });

    const isLoading = mrrQuery.isLoading || agingQuery.isLoading || funnelQuery.isLoading || taxQuery.isLoading;
    const firstError = mrrQuery.error ?? agingQuery.error ?? funnelQuery.error ?? taxQuery.error;

    if (isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Cargando resumen financiero...
            </div>
        );
    }

    if (firstError || !mrrQuery.data || !agingQuery.data || !funnelQuery.data || !taxQuery.data) {
        return (
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>No se pudo cargar el resumen financiero</AlertTitle>
                <AlertDescription>{firstError instanceof Error ? firstError.message : "Error desconocido."}</AlertDescription>
            </Alert>
        );
    }

    const mrr = mrrQuery.data;
    const aging = agingQuery.data.aging;
    const funnel = funnelQuery.data;
    const tax = taxQuery.data;

    return (
        <SectionCard title="Resumen ejecutivo" subtitle="Foto del estado financiero del SaaS al día de hoy." icon={BarChart3}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <KPICard
                    title="MRR"
                    value={money.format(mrr.mrrUsd)}
                    subtitle={`${mrr.activeOrganizationsCount} organización(es) activa(s)`}
                    icon={TrendingUp}
                    variant="primary"
                />
                <KPICard title="ARR" value={money.format(mrr.arrUsd)} subtitle="MRR × 12" icon={TrendingUp} />
                <KPICard
                    title="Ingreso promedio por cuenta"
                    value={money.format(mrr.averageRevenuePerAccountUsd)}
                    subtitle="MRR / organizaciones activas"
                    icon={Users}
                />
                <KPICard
                    title="Monto en mora"
                    value={money.format(aging.totalOutstandingUsd)}
                    subtitle={`${aging.totalOutstandingCount} período(s) pendiente(s)`}
                    icon={Clock}
                    variant={aging.totalOutstandingUsd > 0 ? "warning" : "default"}
                />
                <KPICard
                    title="Conversión de prueba gratuita"
                    value={funnel.conversionRate === null ? "Sin datos" : percent.format(funnel.conversionRate)}
                    subtitle="Convertidas / (convertidas + vencidas)"
                    icon={PiggyBank}
                />
                <KPICard
                    title="Documentos fiscales pendientes"
                    value={String(tax.totalPendingIssueCount)}
                    subtitle={tax.totalPendingIssueCount > 0 ? money.format(tax.totalPendingIssueUsd) : "Todo al día"}
                    icon={FileWarning}
                    variant={tax.totalPendingIssueCount > 0 ? "destructive" : "default"}
                />
            </div>
        </SectionCard>
    );
};

export default FinanceOverviewPanel;
