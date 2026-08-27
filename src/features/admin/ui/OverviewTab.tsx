import { useQuery } from "@tanstack/react-query";
import { AlertCircle, Building2, CheckSquare, FlaskConical, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
    effectiveProviderStatus,
    PROVIDER_STATUS_LABELS,
    providerStatusClasses,
} from "@/features/provider-status/model/types";
import { getProviderStatusDashboard } from "@/infrastructure/supabase/ProviderStatusClient";
import { listSubscriptions, listTrials } from "@/infrastructure/supabase/AdminPortalClient";
import { listApprovalRequests } from "@/infrastructure/supabase/InternalAdminClient";

/**
 * "Resumen" (doc §4.1) — reutiliza consultas que YA existen en otras
 * pestañas (Suscripciones, Pruebas, Aprobaciones, estado de proveedores); no
 * introduce ninguna consulta ni tabla de métricas nueva. Visible para
 * cualquier platform_admin, sin capacidad adicional — es el aterrizaje del
 * portal, igual que "overview" lo es en el dashboard del cliente.
 */
export const OverviewTab = () => {
    const subscriptions = useQuery({ queryKey: ["admin", "subscriptions", "overview"], queryFn: listSubscriptions });
    const trials = useQuery({ queryKey: ["admin", "trials", "overview"], queryFn: listTrials });
    const approvals = useQuery({ queryKey: ["admin", "approval-requests", "pending", "overview"], queryFn: () => listApprovalRequests("pending") });
    const providerStatus = useQuery({ queryKey: ["admin", "provider-status", "overview"], queryFn: getProviderStatusDashboard });

    const isLoading = subscriptions.isLoading || trials.isLoading || approvals.isLoading || providerStatus.isLoading;
    const activeClients = (subscriptions.data ?? []).filter((row) => row.status === "active").length;
    const suspendedClients = (subscriptions.data ?? []).filter((row) => row.status === "suspended" || row.status === "past_due").length;
    const trialCount = (trials.data ?? []).length;
    const pendingApprovals = approvals.data?.requests.length ?? 0;
    const status = effectiveProviderStatus(providerStatus.data?.source);

    if (isLoading) {
        return (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Cargando resumen...
            </div>
        );
    }

    return (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Clientes activos</CardTitle>
                    <Building2 className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                    <p className="text-2xl font-bold">{activeClients}</p>
                    {suspendedClients > 0 && <p className="text-xs text-destructive">{suspendedClients} suspendidos o con pago vencido</p>}
                </CardContent>
            </Card>
            <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">En prueba</CardTitle>
                    <FlaskConical className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                    <p className="text-2xl font-bold">{trialCount}</p>
                </CardContent>
            </Card>
            <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Aprobaciones pendientes</CardTitle>
                    <CheckSquare className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                    <p className="text-2xl font-bold">{pendingApprovals}</p>
                </CardContent>
            </Card>
            <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Proveedores</CardTitle>
                    <AlertCircle className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                    <span className={`inline-block rounded-md border px-2 py-1 text-sm font-semibold ${providerStatusClasses(status)}`}>
                        {PROVIDER_STATUS_LABELS[status]}
                    </span>
                </CardContent>
            </Card>
        </div>
    );
};
