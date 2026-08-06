import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Loader2, RefreshCw, Search, X } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchActivePlans } from "@/infrastructure/supabase/SubscriptionPlansClient";
import { listSubscriptions } from "@/infrastructure/supabase/AdminPortalClient";
import {
    formatUsageLabel,
    formatWhatsappUsageLabel,
    type ActivationsSubTab,
    type CompaniesSubTab,
    type AdminSubscriptionRow,
    type AdminSubscriptionStatus,
    type OrgFilter,
} from "@/features/admin/model/types";
import { SUBSCRIPTION_STATUS_LABELS, subscriptionStatusVariant } from "@/features/admin/model/statusLabels";
import { SubscriptionDetailSheet } from "./SubscriptionDetailSheet";

const formatDate = (value: string) =>
    new Date(value).toLocaleDateString("es-EC", { dateStyle: "medium" });

const ALL_STATUSES = "all";
const ALL_PLANS = "all";

interface SubscriptionsTabProps {
    orgFilter?: OrgFilter | null;
    onClearOrgFilter?: () => void;
    onNavigateToOrg?: (subTab: CompaniesSubTab, org: OrgFilter, activationSubTab?: ActivationsSubTab) => void;
}

export const SubscriptionsTab = ({
    orgFilter = null,
    onClearOrgFilter = () => {},
    onNavigateToOrg = () => {},
}: SubscriptionsTabProps = {}) => {
    const queryClient = useQueryClient();
    const queryKey = ["admin", "subscriptions"];
    const query = useQuery({ queryKey, queryFn: listSubscriptions });
    const plansQuery = useQuery({ queryKey: ["admin", "plans"], queryFn: fetchActivePlans });
    const [detailTarget, setDetailTarget] = useState<AdminSubscriptionRow | null>(null);
    const [searchText, setSearchText] = useState("");
    const [statusFilter, setStatusFilter] = useState<string>(ALL_STATUSES);
    const [planFilter, setPlanFilter] = useState<string>(ALL_PLANS);

    useEffect(() => {
        if (orgFilter) {
            setSearchText(orgFilter.organizationName);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orgFilter?.organizationId]);

    const rows: AdminSubscriptionRow[] = useMemo(() => query.data ?? [], [query.data]);
    const plans = plansQuery.data ?? [];

    const filteredRows = useMemo(() => {
        const needle = searchText.trim().toLowerCase();
        return rows.filter((row) => {
            if (needle) {
                const haystack = `${row.organizationName} ${row.adminEmail} ${row.taxId}`.toLowerCase();
                if (!haystack.includes(needle)) return false;
            }
            if (statusFilter !== ALL_STATUSES && row.status !== statusFilter) return false;
            if (planFilter !== ALL_PLANS && row.planCode !== planFilter) return false;
            return true;
        });
    }, [rows, searchText, statusFilter, planFilter]);

    if (query.isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Cargando suscripciones...
            </div>
        );
    }

    if (query.error) {
        return (
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>No se pudieron cargar las suscripciones</AlertTitle>
                <AlertDescription>{query.error instanceof Error ? query.error.message : String(query.error)}</AlertDescription>
            </Alert>
        );
    }

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                    Plan, estado y consumo del período vigente (SQLs y mensajes de WhatsApp) de cada negocio.
                    Los excedentes se liquidan automáticamente al cierre de cada período (fecha de renovación).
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
                        placeholder="Buscar por nombre, correo o identificación fiscal..."
                        value={searchText}
                        onChange={(event) => setSearchText(event.target.value)}
                    />
                </div>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="w-full sm:w-[180px]">
                        <SelectValue placeholder="Estado" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL_STATUSES}>Todos los estados</SelectItem>
                        {(Object.keys(SUBSCRIPTION_STATUS_LABELS) as AdminSubscriptionStatus[]).map((status) => (
                            <SelectItem key={status} value={status}>
                                {SUBSCRIPTION_STATUS_LABELS[status]}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <Select value={planFilter} onValueChange={setPlanFilter}>
                    <SelectTrigger className="w-full sm:w-[180px]">
                        <SelectValue placeholder="Plan" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL_PLANS}>Todos los planes</SelectItem>
                        {plans.map((plan) => (
                            <SelectItem key={plan.code} value={plan.code}>{plan.name}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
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
                        {rows.length === 0 ? "Aún no hay negocios suscritos." : "Ningún negocio coincide con la búsqueda o los filtros."}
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
                                    <TableHead>Estado</TableHead>
                                    <TableHead>Renovación</TableHead>
                                    <TableHead>Uso</TableHead>
                                    <TableHead className="text-right">Acciones</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredRows.map((row) => (
                                    <TableRow key={row.organizationId}>
                                        <TableCell className="font-medium">{row.organizationName}</TableCell>
                                        <TableCell>{row.planName}</TableCell>
                                        <TableCell>
                                            <Badge variant={subscriptionStatusVariant(row.status)}>
                                                {SUBSCRIPTION_STATUS_LABELS[row.status] ?? row.status}
                                            </Badge>
                                        </TableCell>
                                        <TableCell>{formatDate(row.nextRenewalAt)}</TableCell>
                                        <TableCell className="text-sm">
                                            {formatUsageLabel(row)} SQLs · {formatWhatsappUsageLabel(row)} WhatsApp
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <Button variant="outline" size="sm" onClick={() => setDetailTarget(row)}>
                                                Ver detalle
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}

            {detailTarget && (
                <SubscriptionDetailSheet
                    key={detailTarget.organizationId}
                    row={detailTarget}
                    plans={plans}
                    open={Boolean(detailTarget)}
                    onOpenChange={(open) => { if (!open) setDetailTarget(null); }}
                    onNavigateToOrg={onNavigateToOrg}
                    onChanged={() => void queryClient.invalidateQueries({ queryKey })}
                />
            )}
        </div>
    );
};
