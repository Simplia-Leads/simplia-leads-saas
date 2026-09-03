import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Loader2, Wallet } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { KPICard } from "@/shared/ui/dashboard/KPICard";
import { SectionCard } from "@/shared/ui/dashboard/SectionCard";
import { getFinanceReceivablesAging } from "@/infrastructure/supabase/AdminPortalClient";
import { BillingPeriodPaymentDialog } from "@/features/admin/ui/BillingPeriodPaymentDialog";
import type { ActivationsSubTab, AdminBillingPeriodRow, CompaniesSubTab, OrgFilter } from "@/features/admin/model/types";

const WARM_COLORS = ["#ef4444", "#f97316", "#f43f5e", "#f59e0b", "#dc2626"];
const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
const formatDate = (value: string) => new Date(value).toLocaleDateString("es-EC", { dateStyle: "medium" });

interface FinanceCollectionsPanelProps {
    onNavigateToOrg: (subTab: CompaniesSubTab, org: OrgFilter, activationSubTab?: ActivationsSubTab) => void;
}

export const FinanceCollectionsPanel = ({ onNavigateToOrg }: FinanceCollectionsPanelProps) => {
    const queryClient = useQueryClient();
    const queryKey = ["admin", "finance", "receivables-aging"];
    const query = useQuery({ queryKey, queryFn: getFinanceReceivablesAging });
    const [paymentRow, setPaymentRow] = useState<AdminBillingPeriodRow | null>(null);

    const chartData = useMemo(
        () => (query.data?.aging.buckets ?? []).map((bucket) => ({ name: bucket.label, value: bucket.totalUsd, count: bucket.count })),
        [query.data],
    );

    if (query.isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Cargando cartera vencida...
            </div>
        );
    }

    if (query.error || !query.data) {
        return (
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>No se pudo cargar la cartera vencida</AlertTitle>
                <AlertDescription>{query.error instanceof Error ? query.error.message : "Error desconocido."}</AlertDescription>
            </Alert>
        );
    }

    const { aging, pendingPeriods } = query.data;
    const maxDaysPastDue = aging.byOrganization.length > 0 ? Math.max(...aging.byOrganization.map((row) => row.maxDaysPastDue)) : null;

    return (
        <div className="space-y-6">
            <SectionCard title="Cobranza y cartera" subtitle="Períodos de facturación pendientes de pago, agrupados por antigüedad." icon={Wallet}>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <KPICard title="Total en mora" value={money.format(aging.totalOutstandingUsd)} variant={aging.totalOutstandingUsd > 0 ? "warning" : "default"} />
                    <KPICard title="Períodos pendientes" value={String(aging.totalOutstandingCount)} />
                    <KPICard title="Antigüedad máxima" value={maxDaysPastDue === null ? "—" : `${maxDaysPastDue} días`} />
                </div>
            </SectionCard>

            <Card>
                <CardContent className="pt-6">
                    {chartData.every((bucket) => bucket.value === 0) ? (
                        <div className="flex h-[200px] items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
                            No hay cartera vencida — todos los períodos están al día.
                        </div>
                    ) : (
                        <div className="h-[240px] w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={chartData} layout="vertical" margin={{ left: 24, right: 40, top: 8, bottom: 8 }}>
                                    <CartesianGrid strokeDasharray="3 3" horizontal vertical={false} strokeOpacity={0.12} />
                                    <XAxis type="number" tickFormatter={(value) => `$${value}`} />
                                    <YAxis dataKey="name" type="category" width={90} axisLine={false} tickLine={false} tick={{ fontSize: 12 }} />
                                    <Tooltip formatter={(value: number) => money.format(value)} />
                                    <Bar dataKey="value" radius={[0, 6, 6, 0]}>
                                        {chartData.map((entry, index) => (
                                            <Cell key={entry.name} fill={WARM_COLORS[index % WARM_COLORS.length]} />
                                        ))}
                                        <LabelList dataKey="value" position="right" formatter={(value: number) => money.format(value)} />
                                    </Bar>
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    )}
                </CardContent>
            </Card>

            <Card>
                <CardContent className="pt-6">
                    <h4 className="mb-3 text-sm font-semibold text-[#071D4F]">Top organizaciones en mora</h4>
                    {aging.byOrganization.length === 0 ? (
                        <p className="text-sm text-muted-foreground">Ninguna organización tiene cartera vencida.</p>
                    ) : (
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Negocio</TableHead>
                                        <TableHead>Monto pendiente</TableHead>
                                        <TableHead>Períodos</TableHead>
                                        <TableHead>Días de mora</TableHead>
                                        <TableHead className="text-right">Acciones</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {aging.byOrganization.slice(0, 10).map((row) => (
                                        <TableRow key={row.organizationId}>
                                            <TableCell className="font-medium">{row.organizationName}</TableCell>
                                            <TableCell>{money.format(row.totalOutstandingUsd)}</TableCell>
                                            <TableCell>{row.periodsCount}</TableCell>
                                            <TableCell>{row.maxDaysPastDue}</TableCell>
                                            <TableCell className="text-right">
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => onNavigateToOrg("invoices", { organizationId: row.organizationId, organizationName: row.organizationName })}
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

            <Card>
                <CardContent className="pt-6">
                    <h4 className="mb-3 text-sm font-semibold text-[#071D4F]">Períodos pendientes de pago</h4>
                    {pendingPeriods.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No hay períodos pendientes de pago.</p>
                    ) : (
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Negocio</TableHead>
                                        <TableHead>Período</TableHead>
                                        <TableHead>Monto</TableHead>
                                        <TableHead>Estado</TableHead>
                                        <TableHead className="text-right">Acciones</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {pendingPeriods.map((row) => (
                                        <TableRow key={row.id}>
                                            <TableCell className="font-medium">{row.organizationName}</TableCell>
                                            <TableCell>{formatDate(row.periodStart)} – {formatDate(row.periodEnd)}</TableCell>
                                            <TableCell>{money.format(row.totalAmountUsd)}</TableCell>
                                            <TableCell><Badge variant="secondary">Pendiente</Badge></TableCell>
                                            <TableCell className="text-right">
                                                <Button variant="outline" size="sm" onClick={() => setPaymentRow(row)}>
                                                    Marcar pago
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

            {paymentRow && (
                <BillingPeriodPaymentDialog
                    row={paymentRow}
                    open
                    onOpenChange={(open) => { if (!open) setPaymentRow(null); }}
                    onSaved={() => {
                        setPaymentRow(null);
                        void queryClient.invalidateQueries({ queryKey });
                    }}
                />
            )}
        </div>
    );
};

export default FinanceCollectionsPanel;
