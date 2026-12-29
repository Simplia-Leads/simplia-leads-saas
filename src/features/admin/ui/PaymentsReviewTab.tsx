import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DateRange } from "react-day-picker";
import { AlertCircle, Eye, Loader2, RefreshCw, Search, X } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { paymentsOnboardingClient } from "@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient";
import type { AdminPaymentListItem, PaymentIntentStatus } from "@/features/payments-onboarding/model/types";
import type { OrgFilter } from "@/features/admin/model/types";
import { PAYMENT_INTENT_STATUS_LABELS, PAYMENT_ORIGIN_LABELS, PAYMENT_PROVIDER_LABELS, paymentIntentStatusVariant } from "@/features/admin/model/statusLabels";
import { PaymentReviewDialog } from "./PaymentReviewDialog";
import { AdminDateRangeFilter } from "./shared/AdminDateRangeFilter";

const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

const ALL_STATUSES = "all";

const paymentBusinessName = (row: AdminPaymentListItem) => row.checkout_intents?.business_name ?? row.organization?.name ?? "";

interface PaymentsReviewTabProps {
    orgFilter: OrgFilter | null;
    onClearOrgFilter: () => void;
}

export const PaymentsReviewTab = ({ orgFilter, onClearOrgFilter }: PaymentsReviewTabProps) => {
    const queryClient = useQueryClient();
    const [selected, setSelected] = useState<AdminPaymentListItem | null>(null);
    const [searchText, setSearchText] = useState("");
    const [statusFilter, setStatusFilter] = useState<string[]>([]);
    const [dateRange, setDateRange] = useState<DateRange | undefined>();

    useEffect(() => {
        if (orgFilter) {
            setSearchText(orgFilter.organizationName);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orgFilter?.organizationId]);

    const query = useQuery({
        queryKey: ["admin", "payments-review", statusFilter],
        // Las mensualidades también: con el filtro de estado, Simplia llega a cualquier intento de un cobro (una
        // tarjeta apartada o sin respuesta de PayPhone), no solo al que muestra Facturas (Codex, PR #167).
        queryFn: () => paymentsOnboardingClient.adminListPayments(
            statusFilter.length ? statusFilter as PaymentIntentStatus[] : undefined,
            ["initial", "one_time_charge", "recurring"],
        ),
    });
    const detailQuery = useQuery({
        queryKey: ["admin", "payments-review-detail", selected?.id],
        queryFn: () => paymentsOnboardingClient.adminGetPaymentDetail(selected?.id ?? ""),
        enabled: Boolean(selected?.id),
    });

    const rows = useMemo(() => query.data ?? [], [query.data]);

    const filteredRows = useMemo(() => {
        const needle = searchText.trim().toLowerCase();
        const fromTime = dateRange?.from ? dateRange.from.getTime() : null;
        const toTime = dateRange?.to ? new Date(new Date(dateRange.to).setHours(23, 59, 59, 999)).getTime() : null;
        return rows.filter((row) => paymentBusinessName(row).toLowerCase().includes(needle))
            .filter((row) => {
                const rowTime = new Date(row.created_at).getTime();
                if (fromTime !== null && rowTime < fromTime) return false;
                if (toTime !== null && rowTime > toTime) return false;
                return true;
            });
    }, [rows, searchText, dateRange]);

    if (query.isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Cargando pagos...
            </div>
        );
    }

    if (query.error) {
        return (
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>No se pudieron cargar los pagos</AlertTitle>
                <AlertDescription>{query.error instanceof Error ? query.error.message : String(query.error)}</AlertDescription>
            </Alert>
        );
    }

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                    Cola de comprobantes y pagos: el inicial, la segunda cuota del onboarding y las mensualidades. Aprobar un pago inicial habilita el registro real del cliente.
                </p>
                <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>
                    <RefreshCw className="mr-2 h-4 w-4" />
                    Actualizar
                </Button>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative w-full sm:w-72">
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                        className="h-10 pl-9"
                        placeholder="Buscar por negocio..."
                        value={searchText}
                        onChange={(event) => setSearchText(event.target.value)}
                    />
                </div>
                <Select
                    value={statusFilter[0] ?? ALL_STATUSES}
                    onValueChange={(value) => setStatusFilter(value === ALL_STATUSES ? [] : [value])}
                >
                    <SelectTrigger className="w-full sm:w-[200px]">
                        <SelectValue placeholder="Estado" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL_STATUSES}>Todos los estados</SelectItem>
                        {(Object.keys(PAYMENT_INTENT_STATUS_LABELS) as PaymentIntentStatus[]).map((status) => (
                            <SelectItem key={status} value={status}>
                                {PAYMENT_INTENT_STATUS_LABELS[status]}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <AdminDateRangeFilter value={dateRange} onChange={setDateRange} />
            </div>

            {orgFilter && (
                <Badge variant="secondary" className="gap-1 pr-1">
                    Filtrado por: {orgFilter.organizationName}
                    <button
                        type="button"
                        onClick={onClearOrgFilter}
                        className="ml-1 rounded-sm p-0.5 hover:bg-muted-foreground/20"
                        aria-label="Quitar filtro"
                    >
                        <X className="h-3 w-3" />
                    </button>
                </Badge>
            )}

            {filteredRows.length === 0 ? (
                <Card>
                    <CardContent className="py-10 text-center text-muted-foreground">
                        {rows.length === 0 ? "No hay pagos pendientes de revisión." : "Ningún pago coincide con la búsqueda o los filtros."}
                    </CardContent>
                </Card>
            ) : (
                <Card>
                    <CardContent className="pt-6 overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Negocio</TableHead>
                                    <TableHead>Plan</TableHead>
                                    <TableHead>Método de pago</TableHead>
                                    <TableHead>Referencia</TableHead>
                                    <TableHead>Total</TableHead>
                                    <TableHead>Estado</TableHead>
                                    <TableHead className="text-right">Acción</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredRows.map((row) => (
                                    <TableRow key={row.id}>
                                        <TableCell>
                                            <p className="font-medium">{paymentBusinessName(row) || "Sin nombre"}</p>
                                            <p className="text-xs text-muted-foreground">{row.checkout_intents?.admin_email ?? row.billing_profile?.billing_email}</p>
                                        </TableCell>
                                        <TableCell>
                                            {row.origin === "one_time_charge"
                                                ? PAYMENT_ORIGIN_LABELS.one_time_charge
                                                : row.origin === "recurring"
                                                    ? `${PAYMENT_ORIGIN_LABELS.recurring} · ${(row.organization_billing_periods?.period_start ?? "").slice(0, 10) || "—"} – ${(row.organization_billing_periods?.period_end ?? "").slice(0, 10) || "—"}`
                                                    : `${row.checkout_intents?.plan_name_snapshot ?? "—"} · ${row.checkout_intents?.billing_cycle ?? "monthly"}`}
                                        </TableCell>
                                        <TableCell>{PAYMENT_PROVIDER_LABELS[row.provider] ?? row.provider}</TableCell>
                                        <TableCell className="font-mono text-xs">{row.provider_reference}</TableCell>
                                        <TableCell>{money.format(Number(row.total_amount_usd ?? 0))}</TableCell>
                                        <TableCell>
                                            <Badge variant={paymentIntentStatusVariant(row.status)}>{PAYMENT_INTENT_STATUS_LABELS[row.status] ?? row.status}</Badge>
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <Button size="sm" variant="outline" onClick={() => setSelected(row)}>
                                                <Eye className="mr-2 h-4 w-4" /> Revisar
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}

            {selected && (
                <PaymentReviewDialog
                    key={selected.id}
                    payment={selected}
                    detail={detailQuery.data ?? null}
                    open={Boolean(selected)}
                    onOpenChange={(open) => { if (!open) setSelected(null); }}
                    onSaved={() => {
                        void queryClient.invalidateQueries({ queryKey: ["admin", "payments-review"] });
                        void queryClient.invalidateQueries({ queryKey: ["admin", "payments-review-detail"] });
                    }}
                    // Otro pago del mismo cobro: comparte origen, así que basta cambiar el id.
                    onOpenPayment={(paymentIntentId) => setSelected((current) => current ? { ...current, id: paymentIntentId } : current)}
                />
            )}
        </div>
    );
};
