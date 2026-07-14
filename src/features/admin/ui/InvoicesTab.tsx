import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Eye, Loader2, RefreshCw, Search, Wallet, X } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listBillingPeriods } from "@/infrastructure/supabase/AdminPortalClient";
import { paymentsOnboardingClient } from "@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient";
import type { AdminPaymentListItem, PaymentIntentStatus } from "@/features/payments-onboarding/model/types";
import type { AdminBillingPeriodRow, BillingPeriodPaymentStatus, InvoiceRow, OrgFilter } from "@/features/admin/model/types";
import {
    BILLING_PERIOD_PAYMENT_STATUS_LABELS,
    PAYMENT_INTENT_STATUS_LABELS,
    paymentIntentStatusVariant,
} from "@/features/admin/model/statusLabels";
import { PaymentReviewDialog } from "./PaymentReviewDialog";
import { BillingPeriodPaymentDialog } from "./BillingPeriodPaymentDialog";

const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
const formatDate = (value: string) => new Date(value).toLocaleDateString("es-EC", { dateStyle: "medium" });

const ALL_TYPES = "all";
const ALL_STATUSES = "all";

const KIND_LABELS: Record<InvoiceRow["kind"], string> = {
    initial_payment: "Pago inicial",
    billing_period: "Período recurrente",
};

const billingPeriodStatusVariant = (status: BillingPeriodPaymentStatus): "default" | "secondary" | "outline" => {
    if (status === "paid") return "default";
    if (status === "waived") return "outline";
    return "secondary";
};

/**
 * `payment_intents` no tiene `organization_id` propio: el negocio recién existe como
 * `organization` real después de que Simplia aprueba el pago y crea su cuenta Chatwoot.
 * Usamos `checkout_intent_id` como agrupador visual de fallback — no es un `organization_id`
 * real, así que no debe usarse para cruzar con otras tablas. El filtro por negocio en esta
 * pantalla busca por `organizationName`, no por este id, así que esta limitación no afecta
 * al filtrado.
 */
const mapPaymentToInvoiceRow = (row: AdminPaymentListItem): InvoiceRow => ({
    kind: "initial_payment",
    id: row.id,
    organizationId: row.checkout_intent_id,
    organizationName: row.checkout_intents?.business_name ?? "Sin nombre",
    date: row.created_at,
    amountUsd: Number(row.total_amount_usd ?? 0),
    paymentStatus: null,
    rawStatus: row.status,
});

const mapBillingPeriodToInvoiceRow = (row: AdminBillingPeriodRow): InvoiceRow => ({
    kind: "billing_period",
    id: row.id,
    organizationId: row.organizationId,
    organizationName: row.organizationName,
    date: row.periodStart,
    amountUsd: row.totalAmountUsd,
    paymentStatus: row.paymentStatus,
    rawStatus: row.paymentStatus,
});

interface InvoicesTabProps {
    orgFilter: OrgFilter | null;
    onClearOrgFilter: () => void;
}

export const InvoicesTab = ({ orgFilter, onClearOrgFilter }: InvoicesTabProps) => {
    const queryClient = useQueryClient();
    const paymentsQueryKey = ["admin", "invoices", "initial-payments"];
    const billingPeriodsQueryKey = ["admin", "invoices", "billing-periods"];

    const paymentsQuery = useQuery({
        queryKey: paymentsQueryKey,
        queryFn: () => paymentsOnboardingClient.adminListPayments(),
    });
    const billingPeriodsQuery = useQuery({ queryKey: billingPeriodsQueryKey, queryFn: listBillingPeriods });

    const [selectedPayment, setSelectedPayment] = useState<AdminPaymentListItem | null>(null);
    const [selectedBillingPeriod, setSelectedBillingPeriod] = useState<AdminBillingPeriodRow | null>(null);
    const [searchText, setSearchText] = useState("");
    const [typeFilter, setTypeFilter] = useState<string>(ALL_TYPES);
    const [statusFilter, setStatusFilter] = useState<string>(ALL_STATUSES);
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");

    useEffect(() => {
        if (orgFilter) {
            setSearchText(orgFilter.organizationName);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orgFilter?.organizationId]);

    const detailQuery = useQuery({
        queryKey: ["admin", "payments-review-detail", selectedPayment?.id],
        queryFn: () => paymentsOnboardingClient.adminGetPaymentDetail(selectedPayment?.id ?? ""),
        enabled: Boolean(selectedPayment?.id),
    });

    const payments = useMemo(() => paymentsQuery.data ?? [], [paymentsQuery.data]);
    const billingPeriods = useMemo(() => billingPeriodsQuery.data ?? [], [billingPeriodsQuery.data]);
    const paymentsById = useMemo(() => new Map(payments.map((row) => [row.id, row])), [payments]);
    const billingPeriodsById = useMemo(() => new Map(billingPeriods.map((row) => [row.id, row])), [billingPeriods]);

    const rows: InvoiceRow[] = useMemo(() => {
        const merged = [
            ...payments.map(mapPaymentToInvoiceRow),
            ...billingPeriods.map(mapBillingPeriodToInvoiceRow),
        ];
        return merged.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    }, [payments, billingPeriods]);

    const filteredRows = useMemo(() => {
        const needle = searchText.trim().toLowerCase();
        const fromTime = dateFrom ? new Date(dateFrom).getTime() : null;
        const toTime = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;
        return rows.filter((row) => {
            if (needle && !row.organizationName.toLowerCase().includes(needle)) return false;
            if (typeFilter !== ALL_TYPES && row.kind !== typeFilter) return false;
            if (statusFilter !== ALL_STATUSES && (row.kind !== "billing_period" || row.paymentStatus !== statusFilter)) return false;
            const rowTime = new Date(row.date).getTime();
            if (fromTime !== null && rowTime < fromTime) return false;
            if (toTime !== null && rowTime > toTime) return false;
            return true;
        });
    }, [rows, searchText, typeFilter, statusFilter, dateFrom, dateTo]);

    const isLoading = paymentsQuery.isLoading || billingPeriodsQuery.isLoading;
    const isFetching = paymentsQuery.isFetching || billingPeriodsQuery.isFetching;
    const loadError = paymentsQuery.error ?? billingPeriodsQuery.error;

    const refetchAll = () => {
        void paymentsQuery.refetch();
        void billingPeriodsQuery.refetch();
    };

    if (isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Cargando facturas...
            </div>
        );
    }

    if (loadError) {
        return (
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>No se pudieron cargar las facturas</AlertTitle>
                <AlertDescription>{loadError instanceof Error ? loadError.message : String(loadError)}</AlertDescription>
            </Alert>
        );
    }

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                    Historial unificado de pagos iniciales y períodos de facturación recurrente. Los períodos recurrentes
                    solo tienen un marcador manual de pago — no hay cobro automático todavía.
                </p>
                <Button variant="outline" size="sm" disabled={isFetching} onClick={refetchAll}>
                    <RefreshCw className="mr-2 h-4 w-4" />
                    Actualizar
                </Button>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <div className="relative w-full sm:w-72">
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                        className="h-10 pl-9"
                        placeholder="Buscar por negocio..."
                        value={searchText}
                        onChange={(event) => setSearchText(event.target.value)}
                    />
                </div>
                <Select value={typeFilter} onValueChange={setTypeFilter}>
                    <SelectTrigger className="w-full sm:w-[180px]">
                        <SelectValue placeholder="Tipo" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL_TYPES}>Todos los tipos</SelectItem>
                        <SelectItem value="initial_payment">{KIND_LABELS.initial_payment}</SelectItem>
                        <SelectItem value="billing_period">{KIND_LABELS.billing_period}</SelectItem>
                    </SelectContent>
                </Select>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="w-full sm:w-[180px]">
                        <SelectValue placeholder="Estado de pago" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL_STATUSES}>Todos los estados</SelectItem>
                        {(Object.keys(BILLING_PERIOD_PAYMENT_STATUS_LABELS) as BillingPeriodPaymentStatus[]).map((status) => (
                            <SelectItem key={status} value={status}>
                                {BILLING_PERIOD_PAYMENT_STATUS_LABELS[status]}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <div className="flex items-center gap-2">
                    <Label htmlFor="invoices-date-from" className="text-xs text-muted-foreground">Desde</Label>
                    <Input
                        id="invoices-date-from"
                        type="date"
                        className="h-10 w-[150px]"
                        value={dateFrom}
                        onChange={(event) => setDateFrom(event.target.value)}
                    />
                </div>
                <div className="flex items-center gap-2">
                    <Label htmlFor="invoices-date-to" className="text-xs text-muted-foreground">Hasta</Label>
                    <Input
                        id="invoices-date-to"
                        type="date"
                        className="h-10 w-[150px]"
                        value={dateTo}
                        onChange={(event) => setDateTo(event.target.value)}
                    />
                </div>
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
                        {rows.length === 0
                            ? "Todavía no hay facturas registradas. Los períodos recurrentes aparecen aquí después de que el proceso de cierre de período los genera."
                            : "Ninguna factura coincide con la búsqueda o los filtros."}
                    </CardContent>
                </Card>
            ) : (
                <Card>
                    <CardContent className="pt-6 overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Negocio</TableHead>
                                    <TableHead>Tipo</TableHead>
                                    <TableHead>Fecha</TableHead>
                                    <TableHead>Monto</TableHead>
                                    <TableHead>Estado</TableHead>
                                    <TableHead className="text-right">Acciones</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredRows.map((row) => (
                                    <TableRow key={`${row.kind}-${row.id}`}>
                                        <TableCell className="font-medium">{row.organizationName}</TableCell>
                                        <TableCell>
                                            <Badge variant="outline">{KIND_LABELS[row.kind]}</Badge>
                                        </TableCell>
                                        <TableCell>{formatDate(row.date)}</TableCell>
                                        <TableCell>{money.format(row.amountUsd)}</TableCell>
                                        <TableCell>
                                            {row.kind === "initial_payment" ? (
                                                <Badge variant={paymentIntentStatusVariant(row.rawStatus as PaymentIntentStatus)}>
                                                    {PAYMENT_INTENT_STATUS_LABELS[row.rawStatus as PaymentIntentStatus] ?? row.rawStatus}
                                                </Badge>
                                            ) : (
                                                <Badge variant={billingPeriodStatusVariant(row.paymentStatus as BillingPeriodPaymentStatus)}>
                                                    {BILLING_PERIOD_PAYMENT_STATUS_LABELS[row.paymentStatus as BillingPeriodPaymentStatus] ?? row.rawStatus}
                                                </Badge>
                                            )}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            {row.kind === "initial_payment" ? (
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => {
                                                        const source = paymentsById.get(row.id);
                                                        if (source) setSelectedPayment(source);
                                                    }}
                                                >
                                                    <Eye className="mr-2 h-4 w-4" /> Ver detalle
                                                </Button>
                                            ) : (
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => {
                                                        const source = billingPeriodsById.get(row.id);
                                                        if (source) setSelectedBillingPeriod(source);
                                                    }}
                                                >
                                                    <Wallet className="mr-2 h-4 w-4" /> Marcar pago
                                                </Button>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}

            {selectedPayment && (
                <PaymentReviewDialog
                    payment={selectedPayment}
                    detail={detailQuery.data ?? null}
                    open={Boolean(selectedPayment)}
                    onOpenChange={(open) => { if (!open) setSelectedPayment(null); }}
                    onSaved={() => void queryClient.invalidateQueries({ queryKey: paymentsQueryKey })}
                />
            )}

            {selectedBillingPeriod && (
                <BillingPeriodPaymentDialog
                    row={selectedBillingPeriod}
                    open={Boolean(selectedBillingPeriod)}
                    onOpenChange={(open) => { if (!open) setSelectedBillingPeriod(null); }}
                    onSaved={() => void queryClient.invalidateQueries({ queryKey: billingPeriodsQueryKey })}
                />
            )}
        </div>
    );
};

export default InvoicesTab;
