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

    const hasChanges = paymentStatus !== row.paymentStatus || paymentNote.trim() !== (row.paymentNote ?? "").trim();

    const mutation = useMutation({
        mutationFn: () =>
            adminUpdateBillingPeriodPayment(row.id, {
                paymentStatus,
                paymentNote: paymentNote.trim() || undefined,
            }),
        onSuccess: () => {
            toast.success("Estado de pago actualizado");
            onSaved();
            onOpenChange(false);
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo actualizar el estado de pago."),
    });

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) onOpenChange(next); }}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Marcar pago — {row.organizationName}</DialogTitle>
                    <DialogDescription>
                        Período {formatDate(row.periodStart)} – {formatDate(row.periodEnd)} · Total {money.format(row.totalAmountUsd)}.
                        Este es un marcador manual: hoy no hay cobro automático de períodos recurrentes.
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
                </div>

                <DialogFooter>
                    <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>
                        Cancelar
                    </Button>
                    <AlertDialog>
                        <AlertDialogTrigger asChild>
                            <Button disabled={!hasChanges || mutation.isPending}>
                                {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                Guardar
                            </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                            <AlertDialogHeader>
                                <AlertDialogTitle>Confirma el cambio de estado de pago</AlertDialogTitle>
                                <AlertDialogDescription>
                                    Vas a marcar el período {formatDate(row.periodStart)} – {formatDate(row.periodEnd)} de{" "}
                                    <strong>{row.organizationName}</strong> como{" "}
                                    <strong>{BILLING_PERIOD_PAYMENT_STATUS_LABELS[paymentStatus]}</strong>.
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel>Revisar de nuevo</AlertDialogCancel>
                                <AlertDialogAction disabled={mutation.isPending} onClick={() => mutation.mutate()}>
                                    Confirmar cambio
                                </AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export default BillingPeriodPaymentDialog;
