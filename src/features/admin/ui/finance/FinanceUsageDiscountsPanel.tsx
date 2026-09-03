import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DateRange } from "react-day-picker";
import { AlertCircle, Gauge, Loader2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { KPICard } from "@/shared/ui/dashboard/KPICard";
import { SectionCard } from "@/shared/ui/dashboard/SectionCard";
import { AdminDateRangeFilter, toAdminDateParams } from "@/features/admin/ui/shared/AdminDateRangeFilter";
import { getFinanceUsageAndDiscounts } from "@/infrastructure/supabase/AdminPortalClient";
import { DISCOUNT_TYPE_LABELS } from "@/features/admin/model/statusLabels";

const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
const percent = new Intl.NumberFormat("es-EC", { style: "percent", maximumFractionDigits: 1 });

export const FinanceUsageDiscountsPanel = () => {
    const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
    const params = toAdminDateParams(dateRange);
    const query = useQuery({
        queryKey: ["admin", "finance", "usage-discounts", params.dateFrom ?? null, params.dateTo ?? null],
        queryFn: () => getFinanceUsageAndDiscounts(params),
    });

    if (query.isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Cargando uso facturable...
            </div>
        );
    }

    if (query.error || !query.data) {
        return (
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>No se pudo cargar el uso facturable</AlertTitle>
                <AlertDescription>{query.error instanceof Error ? query.error.message : "Error desconocido."}</AlertDescription>
            </Alert>
        );
    }

    const usage = query.data;
    const leadsChartData = [
        { name: "Incluido", value: usage.leads.totalIncluded },
        { name: "Usado", value: usage.leads.totalUsed },
        { name: "Extra", value: usage.leads.totalExtra },
    ];
    const whatsappChartData = [
        { name: "Incluido", value: usage.whatsapp.totalIncluded },
        { name: "Usado", value: usage.whatsapp.totalUsed },
        { name: "Extra", value: usage.whatsapp.totalExtra },
    ];

    return (
        <div className="space-y-6">
            <SectionCard
                title="Uso facturable y descuentos"
                subtitle="Consumo de leads calificados y mensajes WhatsApp frente a lo incluido en cada plan."
                icon={Gauge}
                action={<AdminDateRangeFilter value={dateRange} onChange={setDateRange} label="Rango de uso" />}
            >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <KPICard
                        title="Utilización de leads"
                        value={percent.format(usage.leads.utilizationPercent / 100)}
                        subtitle={`${usage.leads.totalUsed} de ${usage.leads.totalIncluded}`}
                    />
                    <KPICard
                        title="Utilización de WhatsApp"
                        value={percent.format(usage.whatsapp.utilizationPercent / 100)}
                        subtitle={`${usage.whatsapp.totalUsed} de ${usage.whatsapp.totalIncluded}`}
                    />
                    <KPICard title="Ingreso por extras" value={money.format(usage.leads.totalExtraRevenueUsd + usage.whatsapp.totalExtraRevenueUsd)} subtitle="Leads + WhatsApp" />
                    <KPICard title="Descontado en checkouts iniciales" value={money.format(usage.totalInitialDiscountUsd)} subtitle={`${usage.organizationsWithDiscountCount} organización(es)`} />
                </div>
            </SectionCard>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <Card>
                    <CardContent className="pt-6">
                        <h4 className="mb-3 text-sm font-semibold text-[#071D4F]">Leads calificados</h4>
                        <div className="h-[220px] w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={leadsChartData} margin={{ top: 12, right: 16, left: 0, bottom: 8 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.12} />
                                    <XAxis dataKey="name" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
                                    <YAxis allowDecimals={false} axisLine={false} tickLine={false} />
                                    <Tooltip />
                                    <Bar dataKey="value" fill="#071D4F" radius={[4, 4, 0, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    </CardContent>
                </Card>
                <Card>
                    <CardContent className="pt-6">
                        <h4 className="mb-3 text-sm font-semibold text-[#071D4F]">Mensajes WhatsApp</h4>
                        <div className="h-[220px] w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={whatsappChartData} margin={{ top: 12, right: 16, left: 0, bottom: 8 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.12} />
                                    <XAxis dataKey="name" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
                                    <YAxis allowDecimals={false} axisLine={false} tickLine={false} />
                                    <Tooltip />
                                    <Bar dataKey="value" fill="#773AFB" radius={[4, 4, 0, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    </CardContent>
                </Card>
            </div>

            <Card>
                <CardContent className="pt-6">
                    <h4 className="mb-3 text-sm font-semibold text-[#071D4F]">Catálogo de descuentos</h4>
                    <p className="mb-4 text-xs text-muted-foreground">
                        Solo cubre el descuento aplicado al pago inicial/checkout — hoy no existe descuento recurrente
                        por período de facturación.
                    </p>
                    {usage.catalog.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No hay descuentos configurados.</p>
                    ) : (
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Código</TableHead>
                                        <TableHead>Nombre</TableHead>
                                        <TableHead>Tipo</TableHead>
                                        <TableHead>Redimidos</TableHead>
                                        <TableHead>Utilización</TableHead>
                                        <TableHead>Activo</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {usage.catalog.map((row) => (
                                        <TableRow key={row.id}>
                                            <TableCell className="font-medium">{row.code ?? "—"}</TableCell>
                                            <TableCell>{row.label}</TableCell>
                                            <TableCell>{DISCOUNT_TYPE_LABELS[row.discountType]}</TableCell>
                                            <TableCell>{row.redeemedCount}{row.maxRedemptions !== null ? ` de ${row.maxRedemptions}` : ""}</TableCell>
                                            <TableCell>{row.utilizationPercent === null ? "Sin tope" : percent.format(row.utilizationPercent / 100)}</TableCell>
                                            <TableCell><Badge variant={row.isActive ? "default" : "secondary"}>{row.isActive ? "Sí" : "No"}</Badge></TableCell>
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

export default FinanceUsageDiscountsPanel;
