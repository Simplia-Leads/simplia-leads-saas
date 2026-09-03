import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, FileText, Loader2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { KPICard } from "@/shared/ui/dashboard/KPICard";
import { SectionCard } from "@/shared/ui/dashboard/SectionCard";
import { getFinanceTaxDocumentsStatus } from "@/infrastructure/supabase/AdminPortalClient";
import { TAX_DOCUMENT_STATUS_LABELS } from "@/features/admin/model/statusLabels";
import type { TaxDocumentStatus } from "@/features/admin/model/types";

const COLORS: Record<TaxDocumentStatus, string> = {
    pending_issue: "#f59e0b",
    issued: "#059669",
    sent: "#1D4ED8",
    failed: "#ef4444",
    voided: "#5F6F8C",
};
const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
const formatDate = (value: string) => new Date(value).toLocaleDateString("es-EC", { dateStyle: "medium" });

export const FinanceTaxDocumentsPanel = () => {
    const query = useQuery({ queryKey: ["admin", "finance", "tax-documents-status"], queryFn: getFinanceTaxDocumentsStatus });

    const chartData = useMemo(() => {
        if (!query.data) return [];
        return (Object.keys(query.data.counts) as TaxDocumentStatus[])
            .map((status) => ({ name: TAX_DOCUMENT_STATUS_LABELS[status], value: query.data!.counts[status], status }))
            .filter((entry) => entry.value > 0);
    }, [query.data]);

    if (query.isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Cargando documentos fiscales...
            </div>
        );
    }

    if (query.error || !query.data) {
        return (
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>No se pudieron cargar los documentos fiscales</AlertTitle>
                <AlertDescription>{query.error instanceof Error ? query.error.message : "Error desconocido."}</AlertDescription>
            </Alert>
        );
    }

    const tax = query.data;

    return (
        <div className="space-y-6">
            <SectionCard title="Documentos fiscales" subtitle="Estado de comprobantes de cobro / facturas emitidas manualmente en el SRI." icon={FileText}>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <KPICard
                        title="Pendientes de emitir"
                        value={String(tax.totalPendingIssueCount)}
                        subtitle={tax.totalPendingIssueCount > 0 ? money.format(tax.totalPendingIssueUsd) : "Todo al día"}
                        variant={tax.totalPendingIssueCount > 0 ? "destructive" : "default"}
                    />
                    <KPICard title="Más antiguo pendiente" value={tax.oldestPendingIssueAt ? formatDate(tax.oldestPendingIssueAt) : "—"} />
                    <KPICard title="Emitidos" value={String(tax.counts.issued)} />
                    <KPICard title="Enviados" value={String(tax.counts.sent)} />
                </div>
            </SectionCard>

            <Card>
                <CardContent className="pt-6">
                    {chartData.length === 0 ? (
                        <div className="flex h-[220px] items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
                            No hay documentos fiscales registrados todavía.
                        </div>
                    ) : (
                        <div className="h-[280px] w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <PieChart>
                                    <Tooltip formatter={(value: number) => `${value} documento(s)`} />
                                    <Legend />
                                    <Pie data={chartData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={90}>
                                        {chartData.map((entry) => (
                                            <Cell key={entry.status} fill={COLORS[entry.status]} />
                                        ))}
                                    </Pie>
                                </PieChart>
                            </ResponsiveContainer>
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    );
};

export default FinanceTaxDocumentsPanel;
