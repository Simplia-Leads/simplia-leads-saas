import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Eye, FileText, Loader2, XCircle } from "lucide-react";
import { toast } from "sonner";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { paymentsOnboardingClient } from "@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient";
import type { AdminPaymentDetail, AdminPaymentListItem, PaymentIntentStatus } from "@/features/payments-onboarding/model/types";
import { PAYMENT_INTENT_STATUS_LABELS, paymentIntentStatusVariant } from "@/features/admin/model/statusLabels";

const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

const valueText = (row: Record<string, unknown> | undefined, key: string) => String(row?.[key] ?? "");
const valueNumber = (row: Record<string, unknown> | undefined, key: string) => Number(row?.[key] ?? 0);

interface PaymentReviewDialogProps {
    payment: AdminPaymentListItem;
    detail: AdminPaymentDetail | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /**
     * Llamado tras aprobar/rechazar/pedir información con éxito. Cada caller (cola de
     * revisión en PaymentsReviewTab.tsx, módulo Facturas en InvoicesTab.tsx) invalida su
     * propia query key aquí en vez de que este componente compartido asuma una fija.
     */
    onSaved: () => void;
}

/**
 * Revisión de un pago inicial (comprobante bancario + T&C + facturación SRI). Extraído de
 * PaymentsReviewTab.tsx para que InvoicesTab.tsx (módulo Facturas) lo reutilice sin
 * duplicar ~150 líneas de JSX — ambos tabs muestran la misma cola de revisión, solo con
 * distinto filtrado alrededor.
 */
export const PaymentReviewDialog = ({ payment, detail, open, onOpenChange, onSaved }: PaymentReviewDialogProps) => {
    const [visibleComment, setVisibleComment] = useState("");
    const [internalComment, setInternalComment] = useState("");
    const checkout = detail?.payment.checkout_intents as Record<string, unknown> | undefined;
    // Un pago ya aprobado es un estado terminal: reaprobarlo duplicaría el documento SRI y
    // reenviaría el correo de acceso con un nuevo enlace de registro a un cliente que ya se
    // registró. "rejected"/"requires_information" NO son terminales: el cliente puede volver a
    // subir comprobante y ese reintento crea un payment_intent nuevo (ver
    // createManualBankPayment en payments-onboarding-api), así que ese flujo de re-revisión
    // legítimo nunca reutiliza un intent ya aprobado.
    const isTerminal = detail ? valueText(detail.payment, "status") === "approved" : false;

    const mutation = useMutation({
        mutationFn: async (action: "approve" | "reject" | "info") => {
            if (action === "approve") return paymentsOnboardingClient.adminApprovePayment(payment.id, internalComment);
            if (action === "reject") return paymentsOnboardingClient.adminRejectPayment(payment.id, visibleComment, internalComment);
            return paymentsOnboardingClient.adminRequestInformation(payment.id, visibleComment, internalComment);
        },
        onSuccess: () => {
            toast.success("Pago actualizado");
            setVisibleComment("");
            setInternalComment("");
            onOpenChange(false);
            onSaved();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo actualizar el pago."),
    });

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) onOpenChange(next); }}>
            <DialogContent className="max-w-3xl">
                <DialogHeader>
                    <DialogTitle>Revisión de pago inicial</DialogTitle>
                    <DialogDescription>
                        Valida el comprobante contra banco real antes de aprobar. La carga de comprobante no equivale a pago recibido.
                    </DialogDescription>
                </DialogHeader>

                {!detail ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-muted-foreground">
                        <Loader2 className="h-5 w-5 animate-spin" /> Cargando detalle...
                    </div>
                ) : (
                    <div className="space-y-5">
                        <div className="grid gap-3 rounded-lg border bg-muted/30 p-4 text-sm sm:grid-cols-2">
                            <div><span className="text-muted-foreground">Negocio</span><p className="font-semibold">{valueText(checkout, "business_name")}</p></div>
                            <div><span className="text-muted-foreground">RUC</span><p className="font-semibold">{valueText(checkout, "ruc")}</p></div>
                            <div><span className="text-muted-foreground">Razón social</span><p className="font-semibold">{valueText(checkout, "razon_social")}</p></div>
                            <div><span className="text-muted-foreground">Correo</span><p className="font-semibold">{valueText(checkout, "admin_email")}</p></div>
                            <div><span className="text-muted-foreground">Plan</span><p className="font-semibold">{valueText(checkout, "plan_name_snapshot")} · {valueText(checkout, "billing_cycle")}</p></div>
                            <div><span className="text-muted-foreground">Total</span><p className="font-semibold">{money.format(valueNumber(detail.payment, "total_amount_usd"))}</p></div>
                            <div><span className="text-muted-foreground">Referencia</span><p className="font-semibold">{valueText(detail.payment, "provider_reference")}</p></div>
                            <div><span className="text-muted-foreground">Estado</span><p><Badge variant={paymentIntentStatusVariant(valueText(detail.payment, "status") as PaymentIntentStatus)}>{PAYMENT_INTENT_STATUS_LABELS[valueText(detail.payment, "status") as PaymentIntentStatus] ?? valueText(detail.payment, "status")}</Badge></p></div>
                        </div>

                        <div>
                            <h3 className="mb-2 font-semibold">Comprobantes</h3>
                            {detail.proofs.length === 0 ? (
                                <p className="text-sm text-muted-foreground">No hay comprobantes.</p>
                            ) : (
                                <div className="space-y-2">
                                    {detail.proofs.map((proof) => (
                                        <div key={String(proof.id)} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
                                            <div>
                                                <p className="flex items-center gap-2 font-medium"><FileText className="h-4 w-4" /> {valueText(proof, "original_file_name")}</p>
                                                <p className="text-muted-foreground">
                                                    Monto declarado: {valueNumber(proof, "amount_declared_usd") ? money.format(valueNumber(proof, "amount_declared_usd")) : "—"} · Banco: {valueText(proof, "source_bank") || "—"} · Ref: {valueText(proof, "transfer_reference") || "—"}
                                                </p>
                                            </div>
                                            {proof.signedUrl && (
                                                <Button size="sm" variant="outline" asChild>
                                                    <a href={proof.signedUrl} target="_blank" rel="noreferrer">
                                                        <Eye className="mr-2 h-4 w-4" /> Ver archivo
                                                    </a>
                                                </Button>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div>
                            <h3 className="mb-2 font-semibold">T&C aceptados</h3>
                            {detail.terms.length === 0 ? (
                                <p className="text-sm text-muted-foreground">No hay aceptación registrada.</p>
                            ) : (
                                <div className="space-y-2">
                                    {detail.terms.map((term) => {
                                        const document = term.terms_documents as Record<string, unknown> | undefined;
                                        return (
                                            <div key={String(term.id)} className="rounded-lg border p-3 text-sm">
                                                <p className="font-medium">{valueText(document, "title")}</p>
                                                <p className="text-muted-foreground">
                                                    Versión {valueText(document, "version")} · aceptado {valueText(term, "accepted_at")}
                                                </p>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {detail.taxDocuments.length > 0 && (
                            <div>
                                <h3 className="mb-2 font-semibold">Facturación SRI</h3>
                                <div className="space-y-2">
                                    {detail.taxDocuments.map((document) => (
                                        <div key={String(document.id)} className="rounded-lg border p-3 text-sm">
                                            <p className="font-medium">{valueText(document, "concept")}</p>
                                            <p className="text-muted-foreground">
                                                Estado {valueText(document, "status")} · Total {money.format(valueNumber(document, "total_usd"))}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-2">
                                <Label htmlFor="visibleComment">Comentario visible para el cliente</Label>
                                <Textarea
                                    id="visibleComment"
                                    value={visibleComment}
                                    onChange={(event) => setVisibleComment(event.target.value)}
                                    placeholder="Obligatorio si rechazas o pides información."
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="internalComment">Comentario interno</Label>
                                <Textarea
                                    id="internalComment"
                                    value={internalComment}
                                    onChange={(event) => setInternalComment(event.target.value)}
                                    placeholder="Notas de conciliación, banco, responsable, etc."
                                />
                            </div>
                        </div>
                    </div>
                )}

                <DialogFooter className="gap-2 sm:flex-col sm:items-end">
                    {isTerminal && (
                        <p className="text-sm text-muted-foreground">
                            Este pago ya fue aprobado. No se puede volver a revisar.
                        </p>
                    )}
                    <div className="flex w-full flex-wrap items-center justify-between gap-2">
                        <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>
                            Cerrar
                        </Button>
                        <div className="flex flex-wrap justify-end gap-2">
                            <Button variant="outline" disabled={!detail || isTerminal || mutation.isPending} onClick={() => mutation.mutate("info")}>
                                <AlertCircle className="mr-2 h-4 w-4" /> Pedir info
                            </Button>
                            <Button variant="destructive" disabled={!detail || isTerminal || mutation.isPending} onClick={() => mutation.mutate("reject")}>
                                <XCircle className="mr-2 h-4 w-4" /> Rechazar
                            </Button>
                            <Button disabled={!detail || isTerminal || mutation.isPending} onClick={() => mutation.mutate("approve")}>
                                <CheckCircle2 className="mr-2 h-4 w-4" /> Aprobar
                            </Button>
                        </div>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export default PaymentReviewDialog;
