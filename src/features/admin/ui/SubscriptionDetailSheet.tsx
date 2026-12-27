import { useState } from "react";
import { Link } from "react-router-dom";
import { taxIdLocalName } from "@/domain/billing/taxId";
import { onboardingProjectPath } from "@/shared/navigation/routes";
import { useMutation } from "@tanstack/react-query";
import { ExternalLink, LayoutDashboard, Loader2, ReceiptText, ShieldAlert, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { Separator } from "@/components/ui/separator";
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { StepUpDialog } from "@/features/admin/ui/security/StepUpDialog";
import { OrganizationConnectionsSection } from "@/features/admin/ui/OrganizationConnectionsSection";
import { OrganizationDiscountSection } from "@/features/admin/ui/OrganizationDiscountSection";
import { OnboardingSecondInstallmentSection } from "@/features/admin/ui/OnboardingSecondInstallmentSection";
import type { SubscriptionPlan } from "@/infrastructure/supabase/SubscriptionPlansClient";
import { adminDeleteOrganization, adminUpdateSubscription } from "@/infrastructure/supabase/AdminPortalClient";
import {
    computeExtraLeads,
    computeExtraWhatsappMessages,
    formatUsageLabel,
    formatWhatsappUsageLabel,
    type ActivationsSubTab,
    type CompaniesSubTab,
    type AdminSubscriptionRow,
    type AdminSubscriptionStatus,
    type OrgFilter,
} from "@/domain/admin/types";
import { SUBSCRIPTION_STATUS_LABELS, subscriptionStatusVariant } from "@/features/admin/model/statusLabels";

const formatDate = (value: string) =>
    new Date(value).toLocaleDateString("es-EC", { dateStyle: "medium" });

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
    const [reason, setReason] = useState("");
    const [awaitingStepUp, setAwaitingStepUp] = useState(false);

    const mutation = useMutation({
        mutationFn: (stepUpChallengeId: string) => adminDeleteOrganization(row.organizationId, confirmName.trim(), stepUpChallengeId, reason.trim()),
        onSuccess: () => {
            toast.success(`Solicitud de eliminación de "${row.organizationName}" enviada — pendiente de aprobación de otra persona.`);
            onOpenChange(false);
            onDeleted();
        },
        onError: (err) => toast.error(err instanceof Error ? err.message : "No se pudo solicitar la eliminación del negocio."),
    });

    const canSubmit = confirmName.trim() === row.organizationName && reason.trim().length >= 4;

    return (
        <>
            <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) { setConfirmName(""); setReason(""); onOpenChange(next); } }}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Eliminar {row.organizationName} definitivamente</DialogTitle>
                        <DialogDescription>
                            Esto borra TODO el negocio de la base de datos: usuarios, suscripción, perfil de facturación,
                            historial de cobros, conversaciones y métricas de Chatwoot, configuración inicial, secretos y archivos.
                            <strong> No se puede deshacer.</strong> Requiere que otra persona con permiso de aprobación confirme la solicitud.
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
                    <div className="space-y-2">
                        <Label htmlFor={`delete-reason-${row.organizationId}`}>Motivo de la solicitud</Label>
                        <Textarea
                            id={`delete-reason-${row.organizationId}`}
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            placeholder="Por qué se elimina este negocio (mínimo 4 caracteres)"
                            disabled={mutation.isPending}
                        />
                    </div>
                    <DialogFooter>
                        <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>
                            Cancelar
                        </Button>
                        <Button
                            variant="destructive"
                            disabled={!canSubmit || mutation.isPending}
                            onClick={() => setAwaitingStepUp(true)}
                        >
                            {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
                            Solicitar eliminación
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            {awaitingStepUp && (
                <StepUpDialog
                    open={awaitingStepUp}
                    onOpenChange={setAwaitingStepUp}
                    title="Confirmar solicitud de eliminación"
                    description="Ingresa tu código 2FA para solicitar la eliminación de este negocio."
                    target={{
                        actionType: "delete_organization",
                        resourceType: "organization",
                        resourceId: row.organizationId,
                        payload: { confirmName: confirmName.trim() },
                    }}
                    onVerified={(challengeId) => mutation.mutate(challengeId)}
                />
            )}
        </>
    );
};

interface SubscriptionDetailSheetProps {
    row: AdminSubscriptionRow;
    plans: SubscriptionPlan[];
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onNavigateToOrg: (subTab: CompaniesSubTab, org: OrgFilter, activationSubTab?: ActivationsSubTab) => void;
    onChanged: () => void;
}

export const SubscriptionDetailSheet = ({
    row,
    plans,
    open,
    onOpenChange,
    onNavigateToOrg,
    onChanged,
}: SubscriptionDetailSheetProps) => {
    const [pendingPlanCode, setPendingPlanCode] = useState(row.planCode);
    const [pendingStatus, setPendingStatus] = useState<AdminSubscriptionStatus>(row.status);
    const [deleteOpen, setDeleteOpen] = useState(false);

    const extraLeads = computeExtraLeads(row);
    const extraWpp = computeExtraWhatsappMessages(row);
    const orgFilterForRow: OrgFilter = { organizationId: row.organizationId, organizationName: row.organizationName };

    const hasPendingChanges = pendingPlanCode !== row.planCode || pendingStatus !== row.status;
    const pendingPlanName = plans.find((plan) => plan.code === pendingPlanCode)?.name ?? pendingPlanCode;

    const updateMutation = useMutation({
        mutationFn: () =>
            adminUpdateSubscription(row.organizationId, {
                planCode: pendingPlanCode !== row.planCode ? pendingPlanCode : undefined,
                status: pendingStatus !== row.status ? pendingStatus : undefined,
            }),
        onSuccess: () => {
            toast.success("Suscripción actualizada");
            onChanged();
            onOpenChange(false);
        },
        onError: (err) => toast.error(err instanceof Error ? err.message : "No se pudo actualizar la suscripción."),
    });

    return (
        <>
            <Sheet open={open} onOpenChange={onOpenChange}>
                <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
                    <SheetHeader>
                        <SheetTitle>{row.organizationName}</SheetTitle>
                        <SheetDescription>
                            {row.adminEmail || "Sin correo de administrador"} · {taxIdLocalName(row.taxIdCountry)} {row.taxId || "—"}
                        </SheetDescription>
                    </SheetHeader>

                    <div className="mt-6 space-y-6">
                        <section className="space-y-3">
                            <h3 className="flex items-center gap-2 text-sm font-semibold">
                                <ShieldAlert className="h-4 w-4" /> Plan y estado
                            </h3>
                            <div className="space-y-2">
                                <Label>Plan</Label>
                                <Select value={pendingPlanCode} onValueChange={setPendingPlanCode} disabled={updateMutation.isPending || plans.length === 0}>
                                    <SelectTrigger>
                                        <SelectValue placeholder={row.planName || "Plan"} />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {plans.map((plan) => (
                                            <SelectItem key={plan.code} value={plan.code}>{plan.name}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label>Estado</Label>
                                <Select
                                    value={pendingStatus}
                                    onValueChange={(value) => setPendingStatus(value as AdminSubscriptionStatus)}
                                    disabled={updateMutation.isPending}
                                >
                                    <SelectTrigger>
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
                            <AlertDialog>
                                <AlertDialogTrigger asChild>
                                    <Button disabled={!hasPendingChanges || updateMutation.isPending} className="w-full">
                                        {updateMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                        Guardar cambios
                                    </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                    <AlertDialogHeader>
                                        <AlertDialogTitle>Confirma el cambio de suscripción</AlertDialogTitle>
                                        <AlertDialogDescription>
                                            Vas a actualizar la suscripción de <strong>{row.organizationName}</strong>:
                                            {pendingPlanCode !== row.planCode && (
                                                <>
                                                    {" "}Plan <strong>{row.planName}</strong> → <strong>{pendingPlanName}</strong>.
                                                </>
                                            )}
                                            {pendingStatus !== row.status && (
                                                <>
                                                    {" "}Estado <strong>{SUBSCRIPTION_STATUS_LABELS[row.status]}</strong> →{" "}
                                                    <strong>{SUBSCRIPTION_STATUS_LABELS[pendingStatus]}</strong>.
                                                </>
                                            )}
                                        </AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <AlertDialogFooter>
                                        <AlertDialogCancel>Revisar de nuevo</AlertDialogCancel>
                                        <AlertDialogAction disabled={updateMutation.isPending} onClick={() => updateMutation.mutate()}>
                                            Confirmar cambios
                                        </AlertDialogAction>
                                    </AlertDialogFooter>
                                </AlertDialogContent>
                            </AlertDialog>
                        </section>

                        <Separator />

                        <section className="space-y-3">
                            <h3 className="flex items-center gap-2 text-sm font-semibold">
                                <Wallet className="h-4 w-4" /> Renovación y uso
                            </h3>
                            <div className="grid grid-cols-2 gap-3 text-sm">
                                <div>
                                    <p className="text-muted-foreground">Estado actual</p>
                                    <Badge variant={subscriptionStatusVariant(row.status)}>
                                        {SUBSCRIPTION_STATUS_LABELS[row.status] ?? row.status}
                                    </Badge>
                                </div>
                                <div>
                                    <p className="text-muted-foreground">Próxima renovación</p>
                                    <p className="font-medium">{formatDate(row.nextRenewalAt)}</p>
                                </div>
                                <div>
                                    <p className="text-muted-foreground">SQLs del período</p>
                                    <p className="font-medium">
                                        {formatUsageLabel(row)}
                                        {extraLeads > 0 && (
                                            <span className="ml-2 text-xs text-amber-600">
                                                +{extraLeads} (${(extraLeads * row.extraLeadPriceUsd).toFixed(2)})
                                            </span>
                                        )}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-muted-foreground">WhatsApp del período</p>
                                    <p className="font-medium">
                                        {formatWhatsappUsageLabel(row)}
                                        {extraWpp > 0 && (
                                            <span className="ml-2 text-xs text-amber-600">
                                                +{extraWpp.toLocaleString("es-EC")} (${(extraWpp * row.extraWhatsappMessagePriceUsd).toFixed(2)})
                                            </span>
                                        )}
                                    </p>
                                </div>
                            </div>
                        </section>

                        <Separator />

                        <OrganizationDiscountSection
                            organizationId={row.organizationId}
                            organizationName={row.organizationName}
                        />
                        <Separator />

                        <OnboardingSecondInstallmentSection
                            organizationId={row.organizationId}
                            organizationName={row.organizationName}
                        />
                        <Separator />

                        <section className="space-y-2">
                            <h3 className="flex items-center gap-2 text-sm font-semibold">
                                <ReceiptText className="h-4 w-4" /> Enlaces
                            </h3>
                            <div className="grid gap-2">
                                <Button
                                    variant="outline"
                                    className="justify-start"
                                    onClick={() => onNavigateToOrg("invoices", orgFilterForRow)}
                                >
                                    <ReceiptText className="mr-2 h-4 w-4" />
                                    Ver facturas de este negocio
                                </Button>
                                <Button
                                    variant="outline"
                                    className="justify-start"
                                    onClick={() => onNavigateToOrg("activations", orgFilterForRow, "payments")}
                                >
                                    <ExternalLink className="mr-2 h-4 w-4" />
                                    Ver revisión de pago
                                </Button>
                                <Button
                                    variant="outline"
                                    className="justify-start"
                                    onClick={() => onNavigateToOrg("activations", orgFilterForRow, "chatwoot")}
                                >
                                    <ExternalLink className="mr-2 h-4 w-4" />
                                    Ver activación Chatwoot
                                </Button>
                                <Button
                                    variant="outline"
                                    className="justify-start"
                                    disabled={!row.chatwootConfigured}
                                    title={row.chatwootConfigured ? undefined : "Activa Chatwoot primero para poder entrar como administrador"}
                                    asChild={row.chatwootConfigured}
                                >
                                    {row.chatwootConfigured ? (
                                        <Link
                                            to={`/admin/organizations/${row.organizationId}/dashboard`}
                                            state={{ organizationName: row.organizationName }}
                                        >
                                            <LayoutDashboard className="mr-2 h-4 w-4" />
                                            Entrar como administrador
                                        </Link>
                                    ) : (
                                        <span className="flex items-center">
                                            <LayoutDashboard className="mr-2 h-4 w-4" />
                                            Entrar como administrador
                                        </span>
                                    )}
                                </Button>
                                <Button
                                    variant="outline"
                                    className="justify-start"
                                    disabled={!row.projectId}
                                    asChild={Boolean(row.projectId)}
                                >
                                    {row.projectId ? (
                                        <Link to={onboardingProjectPath(row.projectId)}>
                                            <ExternalLink className="mr-2 h-4 w-4" />
                                            Ver onboarding
                                        </Link>
                                    ) : (
                                        <span className="flex items-center">
                                            <ExternalLink className="mr-2 h-4 w-4" />
                                            Ver onboarding
                                        </span>
                                    )}
                                </Button>
                            </div>
                        </section>

                        <Separator />

                        <OrganizationConnectionsSection
                            organizationId={row.organizationId}
                            organizationName={row.organizationName}
                            onChanged={onChanged}
                        />

                        <Separator />

                        <section className="space-y-2">
                            <h3 className="text-sm font-semibold text-destructive">Eliminar negocio</h3>
                            <p className="text-xs text-muted-foreground">
                                Borra el negocio por completo. Esta acción no se puede deshacer.
                            </p>
                            <Button
                                variant="ghost"
                                className="text-destructive hover:text-destructive"
                                onClick={() => setDeleteOpen(true)}
                            >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Eliminar negocio
                            </Button>
                        </section>
                    </div>
                </SheetContent>
            </Sheet>

            <DeleteOrganizationDialog
                row={row}
                open={deleteOpen}
                onOpenChange={setDeleteOpen}
                onDeleted={() => {
                    onChanged();
                    onOpenChange(false);
                }}
            />
        </>
    );
};
