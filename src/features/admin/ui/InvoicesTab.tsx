import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertCircle, Eye, Loader2, RefreshCw, Search, Wallet, X } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { listBillingPeriods } from "@/infrastructure/supabase/AdminPortalClient";
import {
    paymentsOnboardingClient,
    type BillingCollectionCase,
} from "@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient";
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
const CASE_STAGE_LABELS: Record<BillingCollectionCase["stage"], string> = {
    escalation_d15: "Seguimiento D+15",
    cancellation_review_d30: "Revisión D+30",
    recipient_missing: "Destinatario faltante",
    delivery_failed: "Entrega fallida",
};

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
    organizationId: row.checkout_intent_id ?? row.id,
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
    const collectionCasesQueryKey = ["admin", "invoices", "collection-cases"];

    const paymentsQuery = useQuery({
        queryKey: paymentsQueryKey,
        queryFn: () => paymentsOnboardingClient.adminListPayments(),
    });
    const billingPeriodsQuery = useQuery({ queryKey: billingPeriodsQueryKey, queryFn: listBillingPeriods });
    const collectionCasesQuery = useQuery({
        queryKey: collectionCasesQueryKey,
        queryFn: () => paymentsOnboardingClient.adminListCollectionCases(),
    });

    const [selectedPayment, setSelectedPayment] = useState<AdminPaymentListItem | null>(null);
    const [selectedBillingPeriod, setSelectedBillingPeriod] = useState<AdminBillingPeriodRow | null>(null);
    const [selectedCase, setSelectedCase] = useState<BillingCollectionCase | null>(null);
    const [caseNote, setCaseNote] = useState("");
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
    const initialPayments = useMemo(() => payments.filter((row) => row.origin === "initial"), [payments]);
    const billingPeriods = useMemo(() => billingPeriodsQuery.data ?? [], [billingPeriodsQuery.data]);
    const paymentsById = useMemo(() => new Map(payments.map((row) => [row.id, row])), [payments]);
    const recurringPaymentByPeriod = useMemo(
        () => payments
            .filter((row) => row.origin === "recurring" && row.billing_period_id)
            .reduce((map, row) => {
                const periodId = row.billing_period_id as string;
                if (!map.has(periodId)) map.set(periodId, row);
                return map;
            }, new Map<string, AdminPaymentListItem>()),
        [payments],
    );
    const billingPeriodsById = useMemo(() => new Map(billingPeriods.map((row) => [row.id, row])), [billingPeriods]);
    const activeCases = useMemo(
        () => (collectionCasesQuery.data ?? []).filter((item) => ["open", "in_progress"].includes(item.status)),
        [collectionCasesQuery.data],
    );
    const updateCaseMutation = useMutation({
        mutationFn: (input: {
            caseId: string;
            status?: "open" | "in_progress" | "resolved" | "dismissed";
            note?: string;
            assignToSelf?: boolean;
        }) => paymentsOnboardingClient.adminUpdateCollectionCase(input),
        onSuccess: () => {
            toast.success("Caso de cobranza actualizado.");
            setSelectedCase(null);
            setCaseNote("");
            void queryClient.invalidateQueries({ queryKey: collectionCasesQueryKey });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo actualizar el caso."),
    });

    const rows: InvoiceRow[] = useMemo(() => {
        const merged = [
            ...initialPayments.map(mapPaymentToInvoiceRow),
            ...billingPeriods.map(mapBillingPeriodToInvoiceRow),
        ];
        return merged.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    }, [initialPayments, billingPeriods]);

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
        void collectionCasesQuery.refetch();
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
                    Historial unificado de pagos iniciales y períodos recurrentes. Los comprobantes recurrentes se revisan
                    sobre la misma fila del período, sin duplicarla como pago inicial.
                </p>
                <Button variant="outline" size="sm" disabled={isFetching} onClick={refetchAll}>
                    <RefreshCw className="mr-2 h-4 w-4" />
                    Actualizar
                </Button>
            </div>

            {activeCases.length > 0 && (
                <Alert>
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>{activeCases.length} {activeCases.length === 1 ? "caso requiere" : "casos requieren"} seguimiento</AlertTitle>
                    <AlertDescription>
                        <div className="mt-3 space-y-2">
                            {activeCases.slice(0, 5).map((item) => {
                                const organization = Array.isArray(item.organizations) ? item.organizations[0] : item.organizations;
                                const period = Array.isArray(item.organization_billing_periods)
                                    ? item.organization_billing_periods[0]
                                    : item.organization_billing_periods;
                                return (
                                    <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background p-3">
                                        <div>
                                            <p className="font-medium">{organization?.name ?? "Negocio sin nombre"} · {CASE_STAGE_LABELS[item.stage]}</p>
                                            <p className="text-xs text-muted-foreground">
                                                {period ? `${formatDate(period.period_end)} · ${money.format(Number(period.total_amount_usd))}` : "Sin período"}
                                                {item.assigned_to ? " · Asignado" : " · Sin asignar"}
                                            </p>
                                        </div>
                                        <Button size="sm" variant="outline" onClick={() => { setSelectedCase(item); setCaseNote(""); }}>
                                            Gestionar
                                        </Button>
                                    </div>
                                );
                            })}
                        </div>
                    </AlertDescription>
                </Alert>
            )}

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
                                                recurringPaymentByPeriod.get(row.id)?.status === "pending_review"
                                                    ? <Badge variant="secondary">Comprobante en revisión</Badge>
                                                    : (
                                                        <Badge variant={billingPeriodStatusVariant(row.paymentStatus as BillingPeriodPaymentStatus)}>
                                                            {BILLING_PERIOD_PAYMENT_STATUS_LABELS[row.paymentStatus as BillingPeriodPaymentStatus] ?? row.rawStatus}
                                                        </Badge>
                                                    )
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
                                                        const recurringPayment = recurringPaymentByPeriod.get(row.id);
                                                        if (recurringPayment) {
                                                            setSelectedPayment(recurringPayment);
                                                            return;
                                                        }
                                                        const source = billingPeriodsById.get(row.id);
                                                        if (source) setSelectedBillingPeriod(source);
                                                    }}
                                                >
                                                    {recurringPaymentByPeriod.has(row.id)
                                                        ? <><Eye className="mr-2 h-4 w-4" /> Revisar comprobante</>
                                                        : <><Wallet className="mr-2 h-4 w-4" /> Marcar pago</>}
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
                    onSaved={() => {
                        void queryClient.invalidateQueries({ queryKey: paymentsQueryKey });
                        void queryClient.invalidateQueries({ queryKey: billingPeriodsQueryKey });
                        void queryClient.invalidateQueries({ queryKey: ["admin", "payments-review-detail"] });
                    }}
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

            <Dialog open={Boolean(selectedCase)} onOpenChange={(open) => { if (!open) { setSelectedCase(null); setCaseNote(""); } }}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Gestionar caso de cobranza</DialogTitle>
                        <DialogDescription>
                            {selectedCase ? CASE_STAGE_LABELS[selectedCase.stage] : ""}. Toda resolución o descarte exige una nota auditable.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-2">
                        <Label htmlFor="collection-case-note">Nota interna</Label>
                        <Textarea
                            id="collection-case-note"
                            value={caseNote}
                            onChange={(event) => setCaseNote(event.target.value)}
                            placeholder="Acción realizada, contacto o criterio de resolución…"
                        />
                        {selectedCase?.billing_collection_case_notes?.slice(0, 3).map((note) => (
                            <p key={note.id} className="rounded bg-muted p-2 text-xs text-muted-foreground">
                                {formatDate(note.created_at)} · {note.note}
                            </p>
                        ))}
                    </div>
                    <DialogFooter className="flex-wrap">
                        <Button
                            variant="outline"
                            disabled={!selectedCase || updateCaseMutation.isPending}
                            onClick={() => selectedCase && updateCaseMutation.mutate({
                                caseId: selectedCase.id,
                                status: "in_progress",
                                note: caseNote.trim() || undefined,
                                assignToSelf: true,
                            })}
                        >
                            Tomar caso
                        </Button>
                        <Button
                            variant="outline"
                            disabled={!selectedCase || caseNote.trim().length < 3 || updateCaseMutation.isPending}
                            onClick={() => selectedCase && updateCaseMutation.mutate({
                                caseId: selectedCase.id,
                                status: "dismissed",
                                note: caseNote.trim(),
                            })}
                        >
                            Descartar
                        </Button>
                        <Button
                            disabled={!selectedCase || caseNote.trim().length < 3 || updateCaseMutation.isPending}
                            onClick={() => selectedCase && updateCaseMutation.mutate({
                                caseId: selectedCase.id,
                                status: "resolved",
                                note: caseNote.trim(),
                            })}
                        >
                            Resolver
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
};

export default InvoicesTab;
