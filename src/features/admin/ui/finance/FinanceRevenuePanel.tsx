import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DateRange } from "react-day-picker";
import { AlertCircle, DollarSign, Loader2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import {
    Area,
    AreaChart,
    Bar,
    BarChart,
    CartesianGrid,
    Legend,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";
import { KPICard } from "@/shared/ui/dashboard/KPICard";
import { SectionCard } from "@/shared/ui/dashboard/SectionCard";
import { AdminDateRangeFilter, toAdminDateParams } from "@/features/admin/ui/shared/AdminDateRangeFilter";
import { getFinanceMrrSnapshot, getFinanceRevenueTrend } from "@/infrastructure/supabase/AdminPortalClient";

const CHART_COLORS = { base: "#071D4F", leads: "#1D4ED8", whatsapp: "#773AFB" };
const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
const formatShortDate = (value: string) => new Date(value).toLocaleDateString("es-EC", { day: "2-digit", month: "short" });

export const FinanceRevenuePanel = () => {
    const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
    const params = toAdminDateParams(dateRange);

    const mrrQuery = useQuery({ queryKey: ["admin", "finance", "mrr-snapshot"], queryFn: getFinanceMrrSnapshot });
    const trendQuery = useQuery({
        queryKey: ["admin", "finance", "revenue-trend", params.dateFrom ?? null, params.dateTo ?? null],
        queryFn: () => getFinanceRevenueTrend(params),
    });

    const chartData = useMemo(
        () => (trendQuery.data ?? []).map((point) => ({ ...point, label: formatShortDate(point.weekStart) })),
        [trendQuery.data],
    );

    const totals = useMemo(() => {
        const points = trendQuery.data ?? [];
        return {
            totalBilledUsd: points.reduce((sum, point) => sum + point.totalBilledUsd, 0),
            totalCollectedUsd: points.reduce((sum, point) => sum + point.totalCollectedUsd, 0),
        };
    }, [trendQuery.data]);

    return (
        <div className="space-y-6">
            <SectionCard
                title="Ingresos"
                subtitle="MRR/ARR actuales y tendencia de ingresos facturados por ciclo real de cierre."
                icon={DollarSign}
                action={<AdminDateRangeFilter value={dateRange} onChange={setDateRange} label="Rango de ingresos" />}
            >
                {mrrQuery.isLoading ? (
                    <div className="flex items-center justify-center gap-2 py-8 text-muted-foreground">
                        <Loader2 className="h-5 w-5 animate-spin" /> Cargando MRR/ARR...
                    </div>
                ) : mrrQuery.error || !mrrQuery.data ? (
                    <Alert variant="destructive">
                        <AlertCircle className="h-4 w-4" />
                        <AlertTitle>No se pudo cargar el MRR/ARR</AlertTitle>
                        <AlertDescription>{mrrQuery.error instanceof Error ? mrrQuery.error.message : "Error desconocido."}</AlertDescription>
                    </Alert>
                ) : (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <KPICard title="MRR" value={money.format(mrrQuery.data.mrrUsd)} variant="primary" />
                        <KPICard title="ARR" value={money.format(mrrQuery.data.arrUsd)} />
                        <KPICard title="Facturado en el rango" value={money.format(totals.totalBilledUsd)} subtitle="Incluye extras de uso" />
                        <KPICard title="Cobrado en el rango" value={money.format(totals.totalCollectedUsd)} subtitle="Marcado como pagado" />
                    </div>
                )}
            </SectionCard>

            <Card>
                <CardContent className="pt-6">
                    {trendQuery.isLoading ? (
                        <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
                            <Loader2 className="h-5 w-5 animate-spin" /> Cargando tendencia de ingresos...
                        </div>
                    ) : trendQuery.error ? (
                        <Alert variant="destructive">
                            <AlertCircle className="h-4 w-4" />
                            <AlertTitle>No se pudo cargar la tendencia de ingresos</AlertTitle>
                            <AlertDescription>{trendQuery.error instanceof Error ? trendQuery.error.message : "Error desconocido."}</AlertDescription>
                        </Alert>
                    ) : chartData.length === 0 ? (
                        <div className="flex h-[280px] items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
                            Todavía no hay períodos de facturación cerrados en este rango.
                        </div>
                    ) : (
                        <>
                            <p className="mb-4 text-xs text-muted-foreground">
                                Cada punto agrupa por la semana real en que cerraron los ciclos de facturación (cada negocio
                                cierra en su propio aniversario) — no es un mes calendario.
                            </p>
                            <div className="h-[320px] w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                    <AreaChart data={chartData} margin={{ top: 12, right: 16, left: 0, bottom: 8 }}>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.12} />
                                        <XAxis dataKey="label" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                                        <YAxis tickFormatter={(value) => `$${value}`} axisLine={false} tickLine={false} />
                                        <Tooltip formatter={(value: number) => money.format(value)} />
                                        <Legend />
                                        <Area type="monotone" dataKey="baseAmountUsd" name="Base" stackId="1" stroke={CHART_COLORS.base} fill={CHART_COLORS.base} fillOpacity={0.75} />
                                        <Area type="monotone" dataKey="extraLeadsAmountUsd" name="Extras leads" stackId="1" stroke={CHART_COLORS.leads} fill={CHART_COLORS.leads} fillOpacity={0.75} />
                                        <Area type="monotone" dataKey="extraWhatsappAmountUsd" name="Extras WhatsApp" stackId="1" stroke={CHART_COLORS.whatsapp} fill={CHART_COLORS.whatsapp} fillOpacity={0.75} />
                                    </AreaChart>
                                </ResponsiveContainer>
                            </div>
                            <div className="mt-6 h-[240px] w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={chartData} margin={{ top: 12, right: 16, left: 0, bottom: 8 }}>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.12} />
                                        <XAxis dataKey="label" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                                        <YAxis tickFormatter={(value) => `$${value}`} axisLine={false} tickLine={false} />
                                        <Tooltip formatter={(value: number) => money.format(value)} />
                                        <Legend />
                                        <Bar dataKey="totalBilledUsd" name="Facturado" fill={CHART_COLORS.base} radius={[4, 4, 0, 0]} />
                                        <Bar dataKey="totalCollectedUsd" name="Cobrado" fill={CHART_COLORS.whatsapp} radius={[4, 4, 0, 0]} />
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        </>
                    )}
                </CardContent>
            </Card>
        </div>
    );
};

export default FinanceRevenuePanel;
