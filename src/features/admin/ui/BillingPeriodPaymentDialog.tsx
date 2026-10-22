import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { StepUpDialog } from "@/shared/ui/security/StepUpDialog";
import { adminUpdateBillingPeriodPayment } from "@/infrastructure/supabase/AdminPortalClient";
import type { AdminBillingPeriodRow, BillingPeriodPaymentStatus } from "@/features/admin/model/types";
import { BILLING_PERIOD_PAYMENT_STATUS_LABELS } from "@/features/admin/model/statusLabels";

const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
const formatDate = (value: string) => new Date(value).toLocaleDateString("es-EC", { dateStyle: "medium" });

interface BillingPeriodPaymentDialogProps {
    row: AdminBillingPeriodRow;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSaved: () => void;
}

/**
 * Marcador manual de pago para un período de facturación recurrente. No existe hoy ningún
 * cobro automático ni flujo de comprobante para estos períodos (decisión de producto) —
 * este diálogo solo registra estado + nota, a diferencia de PaymentReviewDialog (pago
 * inicial), que sí revisa comprobantes reales.
 */
export const BillingPeriodPaymentDialog = ({ row, open, onOpenChange, onSaved }: BillingPeriodPaymentDialogProps) => {
    const [paymentStatus, setPaymentStatus] = useState<BillingPeriodPaymentStatus>(row.paymentStatus);
    const [paymentNote, setPaymentNote] = useState(row.paymentNote ?? "");
    const [reason, setReason] = useState("");
    const [awaitingStepUp, setAwaitingStepUp] = useState(false);

    const hasChanges = paymentStatus !== row.paymentStatus || paymentNote.trim() !== (row.paymentNote ?? "").trim();

    // Marcar un período como pagado/exonerado sin cobro real de por medio es
    // exactamente el tipo de acción que este RBAC existe para controlar —
    // pasa por maker/checker (extensión de Fase D).
    const mutation = useMutation({
        mutationFn: (stepUpChallengeId: string) =>
            adminUpdateBillingPeriodPayment(row.id, {
                paymentStatus,
                paymentNote: paymentNote.trim() || undefined,
            }, stepUpChallengeId, reason.trim()),
        onSuccess: () => {
            toast.success("Solicitud de cambio de estado de pago enviada — pendiente de aprobación de otra persona.");
            onSaved();
            onOpenChange(false);
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo solicitar el cambio de estado de pago."),
    });

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) onOpenChange(next); }}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Registrar pago manual — {row.organizationName}</DialogTitle>
                    <DialogDescription>
                        Período {formatDate(row.periodStart)} – {formatDate(row.periodEnd)} · Total {money.format(row.totalAmountUsd)}.
                        Esta acción no cobra al cliente ni verifica una transferencia. Úsala únicamente después de confirmar
                        el pago por fuera de SimpliaLeads; solo actualiza el registro contable interno.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <div className="space-y-2">
                        <Label>Estado de pago</Label>
                        <Select
                            value={paymentStatus}
                            onValueChange={(value) => setPaymentStatus(value as BillingPeriodPaymentStatus)}
                            disabled={mutation.isPending}
                        >
                            <SelectTrigger>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {(Object.keys(BILLING_PERIOD_PAYMENT_STATUS_LABELS) as BillingPeriodPaymentStatus[]).map((status) => (
                                    <SelectItem key={status} value={status}>
                                        {BILLING_PERIOD_PAYMENT_STATUS_LABELS[status]}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="paymentNote">Nota</Label>
                        <Textarea
                            id="paymentNote"
                            value={paymentNote}
                            onChange={(event) => setPaymentNote(event.target.value)}
                            placeholder="Ej: transferencia recibida 12/07, ref. 123456"
                            disabled={mutation.isPending}
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="paymentReason">Motivo de la solicitud</Label>
                        <Textarea
                            id="paymentReason"
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            placeholder="Por qué (mínimo 4 caracteres) — otra persona debe aprobarlo"
                            disabled={mutation.isPending}
                        />
                    </div>
                </div>

                <DialogFooter>
                    <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>
                        Cancelar
                    </Button>
                    <AlertDialog>
                        <AlertDialogTrigger asChild>
                            <Button disabled={!hasChanges || reason.trim().length < 4 || mutation.isPending}>
                                {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                Solicitar registro
                            </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                            <AlertDialogHeader>
                                <AlertDialogTitle>Confirma el cambio de estado de pago</AlertDialogTitle>
                                <AlertDialogDescription>
                                    Vas a solicitar marcar el período {formatDate(row.periodStart)} – {formatDate(row.periodEnd)} de{" "}
                                    <strong>{row.organizationName}</strong> como{" "}
                                    <strong>{BILLING_PERIOD_PAYMENT_STATUS_LABELS[paymentStatus]}</strong>. Otra persona debe aprobarlo.
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel>Revisar de nuevo</AlertDialogCancel>
                                <AlertDialogAction disabled={mutation.isPending} onClick={() => setAwaitingStepUp(true)}>
                                    Confirmar solicitud
                                </AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                </DialogFooter>
            </DialogContent>
            {awaitingStepUp && (
                <StepUpDialog
                    open={awaitingStepUp}
                    onOpenChange={setAwaitingStepUp}
                    title="Confirmar solicitud de cambio de pago"
                    description="Ingresa tu código 2FA para solicitar este cambio."
                    target={{
                        actionType: "update_billing_period_payment",
                        resourceType: "organization_billing_period",
                        resourceId: row.id,
                        payload: { paymentStatus, paymentNote: paymentNote.trim() || null },
                    }}
                    onVerified={(challengeId) => mutation.mutate(challengeId)}
                />
            )}
        </Dialog>
    );
};

export default BillingPeriodPaymentDialog;
