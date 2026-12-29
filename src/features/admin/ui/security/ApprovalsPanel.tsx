import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Eye, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/context/useAuth";
import { hasInternalCapability } from "@/domain/auth/internalPermissions";
import {
    decideApprovalRequest as decideInternalStaffApprovalRequest,
    listApprovalRequests,
    type ApprovalRequestRow,
    type ApprovalStatus,
} from "@/infrastructure/supabase/InternalAdminClient";
import { adminDecideOrgApprovalRequest } from "@/infrastructure/supabase/AdminPortalClient";
import { paymentsOnboardingClient } from "@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient";
import { partnersClient } from "@/features/partners/infrastructure/PartnersClient";
import { PARTNER_REWARD_STATUS_LABELS } from "@/features/admin/model/statusLabels";
import { StepUpDialog } from "@/features/admin/ui/security/StepUpDialog";
import { ApprovalRequestDetailDialog } from "./ApprovalRequestDetailDialog";

const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

/**
 * Cada Edge Function es un runtime Deno aislado con su PROPIO registro de
 * ejecutores en memoria (_shared/approvals.ts) — decidir una solicitud debe
 * ir a la función donde el ejecutor de ese action_type está registrado, no
 * siempre a internal-admin-api. Ver docs/admin/RBAC_INTERNO_SIMPLIALEADS.md §14.
 *
 * Bug real encontrado 2026-09-15: `decide_partner_reward` (partners-api) caía
 * al default (`internal-admin-api`), que nunca registró ese ejecutor — el
 * botón "Aprobar" habría fallado con "No existe un ejecutor de aprobación
 * registrado" en cuanto alguien lo probara.
 */
const decideApprovalRequestByActionType = (
    actionType: string,
    approvalRequestId: string,
    decision: "approved" | "rejected",
    stepUpChallengeId: string,
) => {
    if (["delete_organization", "purge_contact", "create_plan", "update_plan", "create_discount", "update_discount", "update_billing_period_payment", "set_organization_discount"].includes(actionType)) {
        return adminDecideOrgApprovalRequest(approvalRequestId, decision, stepUpChallengeId);
    }
    if (actionType === "approve_payment" || actionType === "reject_payment") {
        return paymentsOnboardingClient.adminDecidePaymentApprovalRequest(approvalRequestId, decision, stepUpChallengeId);
    }
    if (actionType === "decide_partner_reward") {
        return partnersClient.adminDecidePartnerRewardApprovalRequest(approvalRequestId, decision, stepUpChallengeId);
    }
    return decideInternalStaffApprovalRequest(approvalRequestId, decision, stepUpChallengeId);
};

const QUERY_KEY = ["admin", "approval-requests"];

const STATUS_LABELS: Record<ApprovalStatus, string> = {
    pending: "Pendiente",
    approved: "Aprobada",
    rejected: "Rechazada",
    expired: "Vencida",
    canceled: "Cancelada",
    executed: "Ejecutada",
    failed: "Falló al ejecutar",
};

const STATUS_VARIANT: Record<ApprovalStatus, "default" | "secondary" | "destructive" | "outline"> = {
    pending: "secondary",
    approved: "default",
    rejected: "destructive",
    expired: "outline",
    canceled: "outline",
    executed: "default",
    failed: "destructive",
};

const ACTION_LABELS: Record<string, string> = {
    assign_internal_role: "Asignar rol interno",
    revoke_internal_role: "Revocar rol interno",
    delete_organization: "Eliminar negocio",
    purge_contact: "Borrar contacto por completo",
    create_plan: "Crear plan",
    update_plan: "Actualizar plan",
    create_discount: "Crear descuento",
    update_discount: "Actualizar descuento",
    set_organization_discount: "Código de descuento de un negocio",
    update_billing_period_payment: "Marcar pago de período",
    approve_payment: "Aprobar pago",
    reject_payment: "Rechazar pago",
    decide_partner_reward: "Decidir recompensa de partner",
};

/**
 * Resumen legible del payload congelado. El JSON crudo era lo que se veía en
 * las filas de "Eliminar negocio" (`{"confirmName":"Test 5 Leads SaaS"}`) —
 * quien aprueba necesita reconocer de un vistazo SOBRE QUÉ está decidiendo,
 * que es justo el punto del control de cuatro ojos.
 */
const describePayload = (request: ApprovalRequestRow) => {
    const payload = request.payload ?? {};
    const roleCode = payload.roleCode;
    if (typeof roleCode === "string") return `Rol: ${roleCode}`;
    const confirmName = payload.confirmName;
    if (typeof confirmName === "string") return `Negocio: ${confirmName}`;
    if (request.action_type === "purge_contact" && typeof payload.chatwootContactId === "number") {
        return `Contacto Chatwoot #${payload.chatwootContactId}`;
    }
    const name = payload.name;
    if (typeof name === "string") return `Nombre: ${name}`;
    if (request.action_type === "set_organization_discount") {
        return typeof payload.code === "string" && payload.code ? `Asignar código: ${payload.code}` : "Quitar el código del negocio";
    }
    const code = payload.code;
    if (typeof code === "string") return `Código: ${code}`;
    const rewardStatus = payload.rewardStatus;
    if (request.action_type === "decide_partner_reward" && typeof rewardStatus === "string") {
        const label = PARTNER_REWARD_STATUS_LABELS[rewardStatus as keyof typeof PARTNER_REWARD_STATUS_LABELS] ?? rewardStatus;
        const amount = typeof payload.rewardAmountUsd === "number" ? ` — ${money.format(payload.rewardAmountUsd)}` : "";
        return `${label}${amount}`;
    }
    return JSON.stringify(payload);
};

interface PendingDecision {
    approvalRequestId: string;
    actionType: string;
    decision: "approved" | "rejected";
}

/**
 * Bandeja de aprobaciones maker/checker (Fase C). Quien no tiene
 * approve_critical_action ve únicamente sus propias solicitudes (el backend
 * ya filtra así, esto es solo el estado inicial del selector).
 */
export const ApprovalsPanel = () => {
    const { user, internalRoles } = useAuth();
    const canDecide = hasInternalCapability(internalRoles, "approve_critical_action");
    const queryClient = useQueryClient();
    const [statusFilter, setStatusFilter] = useState<ApprovalStatus | "all">("pending");
    const [pendingDecision, setPendingDecision] = useState<PendingDecision | null>(null);
    const [detailRequest, setDetailRequest] = useState<ApprovalRequestRow | null>(null);

    const query = useQuery({
        queryKey: [...QUERY_KEY, statusFilter],
        queryFn: () => listApprovalRequests(statusFilter === "all" ? undefined : statusFilter),
    });
    const refresh = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });

    const decide = useMutation({
        mutationFn: ({ approvalRequestId, actionType, decision, stepUpChallengeId }: PendingDecision & { stepUpChallengeId: string }) =>
            decideApprovalRequestByActionType(actionType, approvalRequestId, decision, stepUpChallengeId),
        onSuccess: (_, variables) => {
            toast.success(variables.decision === "approved" ? "Solicitud aprobada y ejecutada." : "Solicitud rechazada.");
            void refresh();
        },
        // Refrescar TAMBIÉN al fallar, no sólo al acertar: decideApprovalRequest
        // marca la solicitud `approved` ANTES de ejecutar y la deja en `failed`
        // si el ejecutor revienta — o sea, el estado del servidor SÍ cambió
        // aunque la llamada nos devuelva error. Sin este refresh la fila seguía
        // pintándose "Pendiente" con los botones activos, y el segundo clic
        // devolvía "Esa solicitud ya no está pendiente (estado: failed)", que
        // parece un problema de permisos cuando en realidad es un fallo de
        // ejecución ya ocurrido. Pasó en producción el 2026-09-02 al aprobar
        // "Eliminar negocio" (ver docs/operacion/BORRADO_DE_NEGOCIO.md §7).
        onError: (error) => {
            toast.error(error instanceof Error ? error.message : "No se pudo decidir la solicitud.");
            void refresh();
        },
    });

    const requests = query.data?.requests ?? [];
    // Solo cierto mientras seas el ÚNICO aprobador posible en todo el
    // sistema — se recalcula en cada carga, deja de aplicar en cuanto exista
    // un segundo aprobador. Ver docs/admin/RBAC_INTERNO_SIMPLIALEADS.md §12.
    const soleApproverBootstrap = query.data?.soleApproverBootstrap ?? false;

    return (
        <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-4">
                <div>
                    <CardTitle className="text-lg">Aprobaciones</CardTitle>
                    <CardDescription>
                        Solicitudes de acciones críticas. Nadie puede aprobar su propia solicitud, aunque tenga el rol para hacerlo.
                    </CardDescription>
                </div>
                <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as ApprovalStatus | "all")}>
                    <SelectTrigger className="h-8 w-[180px]">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="pending">Pendientes</SelectItem>
                        <SelectItem value="approved">Aprobadas</SelectItem>
                        <SelectItem value="executed">Ejecutadas</SelectItem>
                        <SelectItem value="rejected">Rechazadas</SelectItem>
                        <SelectItem value="expired">Vencidas</SelectItem>
                        <SelectItem value="failed">Fallidas</SelectItem>
                        <SelectItem value="all">Todas</SelectItem>
                    </SelectContent>
                </Select>
            </CardHeader>
            <CardContent>
                {soleApproverBootstrap && (
                    <Alert className="mb-4">
                        <AlertTriangle className="h-4 w-4" />
                        <AlertDescription className="text-sm">
                            Eres el único aprobador activo en todo el sistema, así que excepcionalmente puedes decidir tus propias
                            solicitudes — queda registrado de forma permanente en la auditoría. En cuanto exista otra persona con
                            permiso de aprobación, esta excepción deja de aplicar y siempre hará falta alguien más.
                        </AlertDescription>
                    </Alert>
                )}
                {query.isLoading && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" /> Cargando...
                    </div>
                )}
                {query.isError && (
                    <p className="text-sm text-destructive">
                        {query.error instanceof Error ? query.error.message : "No se pudieron cargar las solicitudes."}
                    </p>
                )}
                {!query.isLoading && !query.isError && (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Acción</TableHead>
                                <TableHead>Motivo</TableHead>
                                <TableHead>Estado</TableHead>
                                <TableHead className="text-right">Decisión</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {requests.length === 0 && (
                                <TableRow>
                                    <TableCell colSpan={4} className="text-center text-sm text-muted-foreground">
                                        No hay solicitudes en este estado.
                                    </TableCell>
                                </TableRow>
                            )}
                            {requests.map((request) => {
                                const isOwnRequest = request.requested_by === user?.id;
                                const canDecideThis = canDecide && request.status === "pending" && (!isOwnRequest || soleApproverBootstrap);
                                return (
                                    <TableRow key={request.id}>
                                        <TableCell>
                                            <div className="flex items-start gap-1.5">
                                                <div>
                                                    <p className="font-medium">{ACTION_LABELS[request.action_type] ?? request.action_type}</p>
                                                    <p className="text-xs text-muted-foreground">{describePayload(request)}</p>
                                                </div>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    className="h-6 px-1.5 text-xs text-muted-foreground"
                                                    onClick={() => setDetailRequest(request)}
                                                >
                                                    <Eye className="mr-1 h-3 w-3" /> Ver detalle
                                                </Button>
                                            </div>
                                        </TableCell>
                                        <TableCell className="max-w-xs">
                                            <p className="text-sm">{request.reason}</p>
                                            {request.execution_error && (
                                                <p className="text-xs text-destructive">{request.execution_error}</p>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            <Badge variant={STATUS_VARIANT[request.status]} className="text-[10px]">
                                                {STATUS_LABELS[request.status]}
                                            </Badge>
                                            {request.self_approved_bootstrap && (
                                                <Badge variant="outline" className="ml-1 text-[10px]">Autoaprobada (único aprobador)</Badge>
                                            )}
                                            {isOwnRequest && request.status === "pending" && !soleApproverBootstrap && (
                                                <p className="mt-1 text-[10px] text-muted-foreground">Tu solicitud — otra persona debe decidirla.</p>
                                            )}
                                            {isOwnRequest && request.status === "pending" && soleApproverBootstrap && (
                                                <p className="mt-1 text-[10px] text-muted-foreground">Tu solicitud — puedes decidirla tú mismo (único aprobador).</p>
                                            )}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            {request.status === "pending" && (
                                                <div className="flex justify-end gap-1">
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        disabled={!canDecideThis}
                                                        onClick={() => setPendingDecision({ approvalRequestId: request.id, actionType: request.action_type, decision: "approved" })}
                                                    >
                                                        <Check className="mr-1 h-3.5 w-3.5" /> Aprobar
                                                    </Button>
                                                    <Button
                                                        size="sm"
                                                        variant="ghost"
                                                        className="text-destructive"
                                                        disabled={!canDecideThis}
                                                        onClick={() => setPendingDecision({ approvalRequestId: request.id, actionType: request.action_type, decision: "rejected" })}
                                                    >
                                                        <X className="mr-1 h-3.5 w-3.5" /> Rechazar
                                                    </Button>
                                                </div>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                )}
            </CardContent>
            {pendingDecision && (
                <StepUpDialog
                    open={Boolean(pendingDecision)}
                    onOpenChange={(open) => { if (!open) setPendingDecision(null); }}
                    title={pendingDecision.decision === "approved" ? "Confirmar aprobación" : "Confirmar rechazo"}
                    description="Ingresa tu código 2FA para registrar tu decisión."
                    target={{
                        actionType: "decide_approval_request",
                        resourceType: "approval_request",
                        resourceId: pendingDecision.approvalRequestId,
                        payload: { decision: pendingDecision.decision },
                    }}
                    onVerified={(challengeId) => {
                        decide.mutate({ ...pendingDecision, stepUpChallengeId: challengeId });
                        setPendingDecision(null);
                    }}
                />
            )}
            {detailRequest && (
                <ApprovalRequestDetailDialog
                    request={detailRequest}
                    open={Boolean(detailRequest)}
                    onOpenChange={(open) => { if (!open) setDetailRequest(null); }}
                />
            )}
        </Card>
    );
};
