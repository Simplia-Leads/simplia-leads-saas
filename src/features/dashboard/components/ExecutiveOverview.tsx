import { Users, Target, Calendar as CalendarIcon, CheckSquare, TrendingUp, Percent, DollarSign, Layers, Loader2, AlertTriangle } from "lucide-react";
import { useMemo, useState } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { KPICard } from "@/shared/ui/dashboard/KPICard";
import { useDashboardData } from "@/features/dashboard/hooks/useDashboardData";
import { useDashboardContext } from "@/context/useDashboardContext";
import type { DashboardMetricMode } from "@/domain/dashboard";

const ExecutiveOverview = () => {
    const { globalFilters, tagSettings } = useDashboardContext();
    const [metricMode, setMetricMode] = useState<DashboardMetricMode>('cumulative');
    const filters = useMemo(() => ({
        ...globalFilters,
        ...tagSettings,
        metricMode,
    }), [globalFilters, tagSettings, metricMode]);

    const { loading, error, data, refetch } = useDashboardData(filters);

    if (loading) {
        return (
            <div className="flex items-center justify-center h-96">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    if (error) {
        return (
            <div className="flex items-center justify-center h-96 text-red-500">
                Error: {error}
            </div>
        );
    }

    const { kpis, metadata } = data;

    // Citas sobre el TOTAL de leads, no sobre los calificados. Las etiquetas no son
    // excluyentes ni secuenciales: un lead puede llegar a cita_agendada sin haber
    // pasado nunca por interesado, y entonces citas/calificados supera el 100%
    // (visto en produccion: 2 citas / 1 calificado = 200%).
    // kpis.schedulingRate ya es citaAgendadaCount / totalLeads, la misma definicion
    // que usa conversionRate en HistoricalTrendLayer.
    const winRate = kpis.schedulingRate;

    const periodLabel = globalFilters.startDate && globalFilters.endDate
        ? `${format(globalFilters.startDate, "dd/MM/yy")} - ${format(globalFilters.endDate, "dd/MM/yy")}`
        : "Todo el historial";
    const synchronizationNeedsAttention = ['partial', 'error'].includes(metadata.sync.syncStatus)
        || metadata.sync.webhookStatus === 'stale';

    return (
        <div className="space-y-6">
            {/* dynamic context and filter bar */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-card p-4 rounded-2xl border border-border shadow-card">
                <div className="flex items-center gap-4">
                    <div className="p-2 bg-primary/10 rounded-lg">
                        <Layers className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                        <h3 className="text-lg font-bold">Resumen de Negocio</h3>
                        <p className="text-xs text-muted-foreground uppercase">{periodLabel}</p>
                    </div>
                </div>
                <div className="flex flex-col items-start gap-1 md:items-end">
                    <div className="inline-flex rounded-xl border border-border bg-muted/40 p-1" role="group" aria-label="Modo de métricas">
                        <button
                            type="button"
                            onClick={() => setMetricMode('cumulative')}
                            aria-pressed={metricMode === 'cumulative'}
                            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${metricMode === 'cumulative' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                        >
                            Hitos acumulados
                        </button>
                        <button
                            type="button"
                            onClick={() => setMetricMode('current_stage')}
                            aria-pressed={metricMode === 'current_stage'}
                            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${metricMode === 'current_stage' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                        >
                            Etapa actual
                        </button>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                        {metricMode === 'cumulative'
                            ? 'Cada lead cuenta en todos los hitos alcanzados.'
                            : 'Cada lead cuenta únicamente en su etapa vigente.'}
                        {metadata.freshnessSeconds !== null ? ` Actualizado hace ${metadata.freshnessSeconds}s.` : ''}
                    </p>
                </div>
            </div>

            {synchronizationNeedsAttention && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950" role="status">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <p>
                        La última evidencia de sincronización necesita atención. Los datos se mantienen visibles,
                        pero deben validarse antes de usarlos como cierre operativo.
                    </p>
                </div>
            )}

            {/* Matrix of Strategic KPIs */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                <KPICard
                    title="Total Leads"
                    value={kpis.totalLeads.toLocaleString()}
                    subtitle="Prospectos entrantes en periodo"
                    icon={Users}
                    variant="primary"
                />
                <KPICard
                    title="Leads calificados"
                    value={kpis.interestedLeads.toLocaleString()}
                    subtitle="Según los estados comerciales configurados"
                    icon={Target}
                    variant="primary"
                />
                <KPICard
                    title="Citas Agendadas"
                    value={kpis.scheduledAppointments.toLocaleString()}
                    subtitle="Leads marcados como cita"
                    icon={CalendarIcon}
                    variant="success"
                />
                <KPICard
                    title="Cierre / Ventas"
                    value={kpis.closedSales?.toLocaleString() || "0"}
                    subtitle="Leads marcados como venta"
                    icon={CheckSquare}
                    variant="success"
                />
            </div>

            {/* Efficiency and Revenue Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <KPICard
                    title="Conversión a cita"
                    value={`${winRate}%`}
                    subtitle="Eficiencia de conversión seleccionada"
                    icon={Percent}
                    variant="primary"
                />
                <KPICard
                    title="Ganancia Mensual"
                    value={new Intl.NumberFormat('es-US', { style: 'currency', currency: 'USD' }).format(kpis.monthlyProfit)}
                    subtitle="Basado en la fecha en que se registró el monto"
                    icon={DollarSign}
                    variant="success"
                />
                <KPICard
                    title="Ganancia Total"
                    value={new Intl.NumberFormat('es-US', { style: 'currency', currency: 'USD' }).format(kpis.totalProfit)}
                    subtitle="Suma de los montos registrados"
                    icon={TrendingUp}
                    variant="success"
                />
            </div>

        </div>
    );
};

export default ExecutiveOverview;
