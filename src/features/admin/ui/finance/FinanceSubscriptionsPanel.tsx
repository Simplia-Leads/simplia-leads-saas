import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, Loader2, Users } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Bar, BarChart, CartesianGrid, Cell, Funnel, FunnelChart, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { KPICard } from "@/shared/ui/dashboard/KPICard";
import { SectionCard } from "@/shared/ui/dashboard/SectionCard";
import { getFinanceSubscriptionDistribution, getFinanceTrialFunnel } from "@/infrastructure/supabase/AdminPortalClient";
import { SUBSCRIPTION_STATUS_LABELS, TRIAL_STATUS_LABELS } from "@/features/admin/model/statusLabels";
import type { ActivationsSubTab, AdminSubscriptionStatus, CompaniesSubTab, OrgFilter, TrialFunnelStatus } from "@/features/admin/model/types";

const COLORS = ["#071D4F", "#1D4ED8", "#773AFB", "#8F64F4", "#A78BFA"];
const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
const percent = new Intl.NumberFormat("es-EC", { style: "percent", maximumFractionDigits: 1 });

const STATUS_COLOR: Record<AdminSubscriptionStatus, string> = {
    active: "#059669",
    past_due: "#f59e0b",
    suspended: "#f97316",
    canceled: "#ef4444",
};

/** "expired" queda fuera del embudo lineal a propósito — es una salida, igual que "converted"; un embudo no admite dos salidas terminales en la misma barra. */
const FUNNEL_ORDER: TrialFunnelStatus[] = ["onboarding", "activation_pending", "trial_active", "payment_due", "payment_review", "converted"];

interface FinanceSubscriptionsPanelProps {
    onNavigateToOrg: (subTab: CompaniesSubTab, org: OrgFilter, activationSubTab?: ActivationsSubTab) => void;
}

export const FinanceSubscriptionsPanel = ({ onNavigateToOrg }: FinanceSubscriptionsPanelProps) => {
    const distributionQuery = useQuery({ queryKey: ["admin", "finance", "subscription-distribution"], queryFn: () => getFinanceSubscriptionDistribution() });
    const funnelQuery = useQuery({ queryKey: ["admin", "finance", "trial-funnel"], queryFn: getFinanceTrialFunnel });

    const statusChartData = useMemo(() => {
        if (!distributionQuery.data) return [];
        return (Object.keys(distributionQuery.data.byStatus) as AdminSubscriptionStatus[])
            .map((status) => ({ name: SUBSCRIPTION_STATUS_LABELS[status], value: distributionQuery.data!.byStatus[status], status }))
            .filter((entry) => entry.value > 0);
    }, [distributionQuery.data]);

    const funnelChartData = useMemo(() => {
        if (!funnelQuery.data) return [];
        return FUNNEL_ORDER.map((status, index) => ({
            name: TRIAL_STATUS_LABELS[status],
            value: funnelQuery.data!.counts[status],
            fill: COLORS[index % COLORS.length],
        }));
    }, [funnelQuery.data]);

    const isLoading = distributionQuery.isLoading || funnelQuery.isLoading;
    const firstError = distributionQuery.error ?? funnelQuery.error;

    if (isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Cargando suscripciones...
            </div>
        );
    }

    if (firstError || !distributionQuery.data || !funnelQuery.data) {
        return (
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>No se pudieron cargar las suscripciones</AlertTitle>
                <AlertDescription>{firstError instanceof Error ? firstError.message : "Error desconocido."}</AlertDescription>
            </Alert>
        );
    }

    const distribution = distributionQuery.data;
    const funnel = funnelQuery.data;

    return (
        <div className="space-y-6">
            <SectionCard title="Suscripciones y clientes" subtitle="Salud de la base de negocios suscritos y conversión de prueba gratuita." icon={Users}>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                    {(Object.keys(distribution.byStatus) as AdminSubscriptionStatus[]).map((status) => (
                        <KPICard
                            key={status}
                            title={SUBSCRIPTION_STATUS_LABELS[status]}
                            value={String(distribution.byStatus[status])}
                            variant={status === "active" ? "success" : status === "canceled" ? "destructive" : "default"}
                        />
                    ))}
                    <KPICard title="Conversión de prueba" value={funnel.conversionRate === null ? "Sin datos" : percent.format(funnel.conversionRate)} />
                </div>
            </SectionCard>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <Card>
                    <CardContent className="pt-6">
                        <h4 className="mb-3 text-sm font-semibold text-[#071D4F]">Distribución por estado</h4>
                        {statusChartData.length === 0 ? (
                            <div className="flex h-[220px] items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
                                No hay suscripciones registradas todavía.
                            </div>
                        ) : (
                            <div className="h-[260px] w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                    <PieChart>
                                        <Tooltip formatter={(value: number) => `${value} organización(es)`} />
                                        <Legend />
                                        <Pie data={statusChartData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={90}>
                                            {statusChartData.map((entry) => (
                                                <Cell key={entry.status} fill={STATUS_COLOR[entry.status]} />
                                            ))}
                                        </Pie>
                                    </PieChart>
                                </ResponsiveContainer>
                            </div>
                        )}
                    </CardContent>
                </Card>

                <Card>
                    <CardContent className="pt-6">
                        <h4 className="mb-3 text-sm font-semibold text-[#071D4F]">MRR por plan</h4>
                        {distribution.byPlan.length === 0 ? (
                            <div className="flex h-[220px] items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
                                No hay organizaciones activas todavía.
                            </div>
                        ) : (
                            <div className="h-[260px] w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={distribution.byPlan} margin={{ top: 12, right: 16, left: 0, bottom: 8 }}>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.12} />
                                        <XAxis dataKey="planName" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                                        <YAxis tickFormatter={(value) => `$${value}`} axisLine={false} tickLine={false} />
                                        <Tooltip formatter={(value: number) => money.format(value)} />
                                        <Bar dataKey="mrrUsd" name="MRR" radius={[4, 4, 0, 0]}>
                                            {distribution.byPlan.map((entry, index) => (
                                                <Cell key={entry.planCode} fill={COLORS[index % COLORS.length]} />
                                            ))}
                                        </Bar>
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>

            <Card>
                <CardContent className="pt-6">
                    <h4 className="mb-3 text-sm font-semibold text-[#071D4F]">Embudo de prueba gratuita</h4>
                    <p className="mb-4 text-xs text-muted-foreground">
                        "Vencida" no forma parte del embudo — es una salida, igual que "Convertida". Vencidas: {funnel.counts.expired}.
                    </p>
                    {funnel.totalTrials === 0 ? (
                        <div className="flex h-[220px] items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
                            No hay pruebas gratuitas registradas todavía.
                        </div>
                    ) : (
                        <div className="h-[320px] w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <FunnelChart margin={{ top: 12, right: 140, bottom: 12, left: 12 }}>
                                    <Tooltip formatter={(value: number) => `${value} prueba(s)`} />
                                    <Funnel dataKey="value" data={funnelChartData} isAnimationActive />
                                </FunnelChart>
                            </ResponsiveContainer>
                        </div>
                    )}
                </CardContent>
            </Card>

            <Card>
                <CardContent className="pt-6">
                    <h4 className="mb-3 text-sm font-semibold text-[#071D4F]">Top organizaciones por MRR</h4>
                    {distribution.topByMrr.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No hay organizaciones activas todavía.</p>
                    ) : (
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Negocio</TableHead>
                                        <TableHead>Plan</TableHead>
                                        <TableHead>Ciclo</TableHead>
                                        <TableHead>MRR</TableHead>
                                        <TableHead className="text-right">Acciones</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {distribution.topByMrr.map((row) => (
                                        <TableRow key={row.organizationId}>
                                            <TableCell className="font-medium">{row.organizationName}</TableCell>
                                            <TableCell>{row.planCode}</TableCell>
                                            <TableCell>{row.billingCycle === "annual" ? "Anual" : "Mensual"}</TableCell>
                                            <TableCell>{money.format(row.mrrUsd)}</TableCell>
                                            <TableCell className="text-right">
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => onNavigateToOrg("subscriptions", { organizationId: row.organizationId, organizationName: row.organizationName })}
                                                >
                                                    Ver negocio
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    );
};

export default FinanceSubscriptionsPanel;
