import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { AlertCircle, ExternalLink, KeyRound, LayoutDashboard, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchActivePlans } from "@/infrastructure/supabase/SubscriptionPlansClient";
import {
    listSubscriptions,
    adminUpdateSubscription,
    adminDeleteOrganization,
} from "@/infrastructure/supabase/AdminPortalClient";
import {
    computeExtraLeads,
    computeExtraWhatsappMessages,
    formatUsageLabel,
    formatWhatsappUsageLabel,
    type ActivationsSubTab,
    type AdminPortalTab,
    type AdminSubscriptionRow,
    type AdminSubscriptionStatus,
    type OrgFilter,
} from "@/features/admin/model/types";
import { SUBSCRIPTION_STATUS_LABELS } from "@/features/admin/model/statusLabels";

const formatDate = (value: string) =>
    new Date(value).toLocaleDateString("es-EC", { dateStyle: "medium" });

const statusVariant = (status: AdminSubscriptionStatus) => {
    if (status === "active") return "default" as const;
    if (status === "past_due") return "secondary" as const;
    return "destructive" as const;
};

const DeleteOrganizationDialog = ({
    row,
    open,
    onOpenChange,
    onDeleted,
}: {
    row: AdminSubscriptionRow;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onDeleted: () => void;
}) => {
    const [confirmName, setConfirmName] = useState("");

    const mutation = useMutation({
        mutationFn: () => adminDeleteOrganization(row.organizationId, confirmName.trim()),
        onSuccess: () => {
            toast.success(`Negocio "${row.organizationName}" eliminado por completo`);
            onOpenChange(false);
            onDeleted();
        },
        onError: (err) => toast.error(err instanceof Error ? err.message : "No se pudo eliminar el negocio."),
    });

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) { setConfirmName(""); onOpenChange(next); } }}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Eliminar {row.organizationName} definitivamente</DialogTitle>
                    <DialogDescription>
                        Esto borra TODO el negocio de la base de datos: usuarios, suscripción, perfil de facturación,
                        historial de cobros, conversaciones y métricas de Chatwoot, onboarding BRE, secretos y archivos.
                        <strong> No se puede deshacer.</strong>
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-2">
                    <Label htmlFor={`confirm-delete-${row.organizationId}`}>
                        Escribe el nombre exacto del negocio para confirmar: <strong>{row.organizationName}</strong>
                    </Label>
                    <Input
                        id={`confirm-delete-${row.organizationId}`}
                        value={confirmName}
                        onChange={(event) => setConfirmName(event.target.value)}
                        placeholder={row.organizationName}
                        disabled={mutation.isPending}
                    />
                </div>
                <DialogFooter>
                    <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>
                        Cancelar
                    </Button>
                    <Button
                        variant="destructive"
                        disabled={confirmName.trim() !== row.organizationName || mutation.isPending}
                        onClick={() => mutation.mutate()}
                    >
                        {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
                        Eliminar para siempre
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

interface SubscriptionsTabProps {
    orgFilter?: OrgFilter | null;
    onClearOrgFilter?: () => void;
    onNavigateToOrg?: (tab: AdminPortalTab, org: OrgFilter, subTab?: ActivationsSubTab) => void;
}

// orgFilter/onClearOrgFilter/onNavigateToOrg are wired up for real in Task 8; this shim only
// accepts (and currently ignores) them so AdminPortalPage.tsx (Task 7) compiles.
export const SubscriptionsTab = ({
    orgFilter = null,
    onClearOrgFilter = () => {},
    onNavigateToOrg = () => {},
}: SubscriptionsTabProps = {}) => {
    const queryClient = useQueryClient();
    const queryKey = ["admin", "subscriptions"];
    const query = useQuery({ queryKey, queryFn: listSubscriptions });
    const plansQuery = useQuery({ queryKey: ["admin", "plans"], queryFn: fetchActivePlans });
    const [deleteTarget, setDeleteTarget] = useState<AdminSubscriptionRow | null>(null);

    const updateMutation = useMutation({
        mutationFn: ({ organizationId, updates }: { organizationId: string; updates: { planCode?: string; status?: string } }) =>
            adminUpdateSubscription(organizationId, updates),
        onSuccess: () => {
            toast.success("Suscripción actualizada");
            void queryClient.invalidateQueries({ queryKey });
        },
        onError: (err) => toast.error(err instanceof Error ? err.message : "No se pudo actualizar la suscripción."),
    });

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

    const rows: AdminSubscriptionRow[] = query.data ?? [];
    const plans = plansQuery.data ?? [];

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

            {rows.length === 0 ? (
                <Card>
                    <CardContent className="py-10 text-center text-muted-foreground">
                        Aún no hay negocios suscritos.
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
                                    <TableHead>SQLs del período</TableHead>
                                    <TableHead>WhatsApp del período</TableHead>
                                    <TableHead>OpenAI</TableHead>
                                    <TableHead className="text-right">Acciones</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {rows.map((row) => {
                                    const extraLeads = computeExtraLeads(row);
                                    const extraWpp = computeExtraWhatsappMessages(row);
                                    return (
                                        <TableRow key={row.organizationId}>
                                            <TableCell className="font-medium">{row.organizationName}</TableCell>
                                            <TableCell>
                                                <Select
                                                    value={row.planCode}
                                                    disabled={updateMutation.isPending || plans.length === 0}
                                                    onValueChange={(planCode) => {
                                                        if (planCode !== row.planCode) {
                                                            updateMutation.mutate({ organizationId: row.organizationId, updates: { planCode } });
                                                        }
                                                    }}
                                                >
                                                    <SelectTrigger className="w-[130px]">
                                                        <SelectValue placeholder={row.planName || "Plan"} />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {plans.map((plan) => (
                                                            <SelectItem key={plan.code} value={plan.code}>{plan.name}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-2">
                                                    <Badge variant={statusVariant(row.status)}>
                                                        {SUBSCRIPTION_STATUS_LABELS[row.status] ?? row.status}
                                                    </Badge>
                                                    <Select
                                                        value={row.status}
                                                        disabled={updateMutation.isPending}
                                                        onValueChange={(status) => {
                                                            if (status !== row.status) {
                                                                updateMutation.mutate({ organizationId: row.organizationId, updates: { status } });
                                                            }
                                                        }}
                                                    >
                                                        <SelectTrigger className="w-[145px]">
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            {(Object.keys(SUBSCRIPTION_STATUS_LABELS) as AdminSubscriptionStatus[]).map((status) => (
                                                                <SelectItem key={status} value={status}>
                                                                    {SUBSCRIPTION_STATUS_LABELS[status]}
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                            </TableCell>
                                            <TableCell>{formatDate(row.nextRenewalAt)}</TableCell>
                                            <TableCell>
                                                <span className="font-medium">{formatUsageLabel(row)}</span>
                                                {extraLeads > 0 && (
                                                    <span className="ml-2 text-xs text-amber-600">
                                                        +{extraLeads} (${(extraLeads * row.extraLeadPriceUsd).toFixed(2)})
                                                    </span>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <span className="font-medium">{formatWhatsappUsageLabel(row)}</span>
                                                {extraWpp > 0 && (
                                                    <span className="ml-2 text-xs text-amber-600">
                                                        +{extraWpp.toLocaleString("es-EC")} (${(extraWpp * row.extraWhatsappMessagePriceUsd).toFixed(2)})
                                                    </span>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <Badge variant={row.openaiConfigured ? "default" : "destructive"} className="gap-1">
                                                    <KeyRound className="h-3 w-3" />
                                                    {row.openaiConfigured ? "Propia" : "Sin key"}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <div className="flex items-center justify-end gap-1">
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        disabled={!row.chatwootConfigured}
                                                        title={row.chatwootConfigured ? undefined : "Activa Chatwoot primero para poder ver el dashboard"}
                                                        asChild={row.chatwootConfigured}
                                                    >
                                                        {row.chatwootConfigured ? (
                                                            <Link
                                                                to={`/admin/organizations/${row.organizationId}/dashboard`}
                                                                state={{ organizationName: row.organizationName }}
                                                            >
                                                                <LayoutDashboard className="mr-1 h-4 w-4" />
                                                                Ver dashboard
                                                            </Link>
                                                        ) : (
                                                            <span className="flex items-center">
                                                                <LayoutDashboard className="mr-1 h-4 w-4" />
                                                                Ver dashboard
                                                            </span>
                                                        )}
                                                    </Button>
                                                    <Button variant="ghost" size="sm" disabled={!row.projectId} asChild={Boolean(row.projectId)}>
                                                        {row.projectId ? (
                                                            <Link to={`/onboarding-bre/${row.projectId}`}>
                                                                <ExternalLink className="mr-1 h-4 w-4" />
                                                                Ver onboarding
                                                            </Link>
                                                        ) : (
                                                            <span className="flex items-center">
                                                                <ExternalLink className="mr-1 h-4 w-4" />
                                                                Ver onboarding
                                                            </span>
                                                        )}
                                                    </Button>
                                                </div>
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    className="mt-1 text-destructive hover:text-destructive"
                                                    onClick={() => setDeleteTarget(row)}
                                                >
                                                    <Trash2 className="mr-1 h-4 w-4" />
                                                    Eliminar
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}

            {deleteTarget && (
                <DeleteOrganizationDialog
                    row={deleteTarget}
                    open={Boolean(deleteTarget)}
                    onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
                    onDeleted={() => void queryClient.invalidateQueries({ queryKey })}
                />
            )}
        </div>
    );
};
