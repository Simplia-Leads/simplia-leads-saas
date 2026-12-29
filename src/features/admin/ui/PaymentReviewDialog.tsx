import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Download, Eye, FileText, Loader2, XCircle } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StepUpDialog } from "@/features/admin/ui/security/StepUpDialog";
import { paymentsOnboardingClient } from "@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient";
import type { AdminPaymentDetail, AdminPaymentListItem, PaymentIntentStatus } from "@/features/payments-onboarding/model/types";
import { PAYMENT_INTENT_STATUS_LABELS, paymentIntentStatusVariant } from "@/features/admin/model/statusLabels";
import { taxIdLocalName } from "@/domain/billing/taxId";
import {
    CARD_NO_INFORMATION_REQUEST,
    canRequestPaymentInformation,
    cardPaymentReviewNotes,
    isCardOutsideReview,
    relatedPaymentNote,
} from "@/features/admin/model/cardPaymentReview";
import { PAYMENT_ORIGIN_LABELS, PAYMENT_PROVIDER_LABELS } from "@/features/admin/model/statusLabels";

const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

const valueText = (row: Record<string, unknown> | undefined, key: string) => String(row?.[key] ?? "");
const valueNumber = (row: Record<string, unknown> | undefined, key: string) => Number(row?.[key] ?? 0);

const TAX_STATUS_LABELS: Record<string, string> = {
    pending_issue: "Pendiente de emitir",
    issued: "Emitida",
    sent: "Enviada",
    failed: "Error de emisión",
    voided: "Anulada",
};

/**
 * Registro manual de la factura electrónica SRI emitida (MVP de facturación): el contador/Simplia
 * emite la factura por su sistema/SRI y aquí registra su trazabilidad (número, clave de acceso,
 * autorización, fecha), marcando el documento como `issued`. `onSaved` refresca la lista del caller;
 * el estado emitido se refleja de inmediato con lo que se acaba de ingresar (sin esperar refetch).
 */
const TaxDocumentRow = ({ document, onSaved }: { document: Record<string, unknown>; onSaved: () => void }) => {
    const id = String(document.id);
    const [localStatus, setLocalStatus] = useState(valueText(document, "status"));
    const [editing, setEditing] = useState(false);
    const [documentNumber, setDocumentNumber] = useState(valueText(document, "document_number"));
    const [issueDate, setIssueDate] = useState(valueText(document, "issue_date") || new Date().toISOString().slice(0, 10));
    const isIssued = localStatus === "issued";

    // Resuelta al montar (el diálogo padre ya está abierto), no dentro del click handler —
    // `window.open(await …)` rompe la cadena de gesto del usuario y el navegador bloquea el
    // popup en silencio (mismo gotcha ya documentado para InvoiceDetailDialog.tsx y los adjuntos
    // de soporte). El botón se activa recién cuando la URL firmada ya está en mano.
    const pdfQuery = useQuery({
        queryKey: ["admin-invoice-pdf", id],
        queryFn: () => paymentsOnboardingClient.adminGetInvoicePdf(id),
        staleTime: 5 * 60_000,
    });

    // Alcance manual actual: sólo se registra número de factura + fecha. La clave de acceso y el
    // N° de autorización del SRI (campos deshabilitados en el formulario) se llenarán cuando se
    // integre la emisión electrónica automática (Dátil/Contífico) — ver SL-PMO-002 §16.
    const mutation = useMutation({
        mutationFn: () => paymentsOnboardingClient.adminMarkTaxDocumentIssued({
            taxDocumentId: id,
            documentNumber: documentNumber.trim(),
            issueDate: issueDate || undefined,
        }),
        onSuccess: () => {
            toast.success("Factura registrada como emitida");
            setLocalStatus("issued");
            setEditing(false);
            onSaved();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo registrar la factura."),
    });

    return (
        <div className="rounded-lg border p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <p className="font-medium">{valueText(document, "concept")}</p>
                    <p className="text-muted-foreground">
                        {TAX_STATUS_LABELS[localStatus] ?? localStatus} · Total {money.format(valueNumber(document, "total_usd"))}
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button asChild size="sm" variant="outline" disabled={!pdfQuery.data}>
                        {pdfQuery.data ? (
                            <a href={pdfQuery.data.url} download={pdfQuery.data.fileName} target="_blank" rel="noopener noreferrer">
                                <Download className="mr-2 h-4 w-4" /> Ver PDF
                            </a>
                        ) : (
                            <span>
                                {pdfQuery.isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                                Ver PDF
                            </span>
                        )}
                    </Button>
                    {!isIssued && !editing && (
                        <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                            <FileText className="mr-2 h-4 w-4" /> Marcar factura emitida
                        </Button>
                    )}
                </div>
            </div>

            {isIssued && !editing && (
                <dl className="mt-3 grid gap-x-4 gap-y-1 sm:grid-cols-2">
                    <div><dt className="text-muted-foreground">N° factura</dt><dd className="font-medium">{documentNumber || "—"}</dd></div>
                    <div><dt className="text-muted-foreground">Fecha</dt><dd>{issueDate || "—"}</dd></div>
                </dl>
            )}

            {editing && (
                <div className="mt-3 space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1">
                            <Label htmlFor={`num-${id}`}>N° de factura *</Label>
                            <Input id={`num-${id}`} value={documentNumber} onChange={(event) => setDocumentNumber(event.target.value)} placeholder="001-001-000000123" />
                        </div>
                        <div className="space-y-1">
                            <Label htmlFor={`date-${id}`}>Fecha de emisión</Label>
                            <Input id={`date-${id}`} type="date" value={issueDate} onChange={(event) => setIssueDate(event.target.value)} />
                        </div>
                        <div className="space-y-1 sm:col-span-2">
                            <Label htmlFor={`key-${id}`} className="text-muted-foreground">Clave de acceso SRI <span className="font-normal">— disponible al integrar la emisión electrónica</span></Label>
                            <Input id={`key-${id}`} value="" disabled placeholder="Se llenará automáticamente cuando se integre el SRI" />
                        </div>
                        <div className="space-y-1 sm:col-span-2">
                            <Label htmlFor={`auth-${id}`} className="text-muted-foreground">N° de autorización SRI <span className="font-normal">— disponible al integrar la emisión electrónica</span></Label>
                            <Input id={`auth-${id}`} value="" disabled placeholder="Se llenará automáticamente cuando se integre el SRI" />
                        </div>
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => setEditing(false)}>Cancelar</Button>
                        <Button size="sm" disabled={mutation.isPending || !documentNumber.trim()} onClick={() => mutation.mutate()}>
                            {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                            Guardar emisión
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
};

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
    /**
     * Abre otro pago del mismo cobro (mensualidad o segunda cuota). Sin esto, Simplia no llegaba a la tarjeta que
     * quedó apartada mientras decidía el comprobante que la apartó (Codex, PR #167).
     */
    onOpenPayment?: (paymentIntentId: string) => void;
}

/**
 * Revisión de un pago inicial (comprobante bancario + T&C + facturación SRI). Extraído de
 * PaymentsReviewTab.tsx para que InvoicesTab.tsx (módulo Facturas) lo reutilice sin
 * duplicar ~150 líneas de JSX — ambos tabs muestran la misma cola de revisión, solo con
 * distinto filtrado alrededor.
 */
export const PaymentReviewDialog = ({ payment, detail, open, onOpenChange, onSaved, onOpenPayment }: PaymentReviewDialogProps) => {
    const [visibleComment, setVisibleComment] = useState("");
    const [internalComment, setInternalComment] = useState("");
    const [reason, setReason] = useState("");
    const [pendingDecision, setPendingDecision] = useState<"approve" | "reject" | null>(null);
    const [holdReason, setHoldReason] = useState("");
    const [holdDays, setHoldDays] = useState("3");
    const checkout = detail?.payment.checkout_intents as Record<string, unknown> | undefined;
    const billingContext = detail?.billingContext;
    const isCharge = billingContext?.origin === "one_time_charge" || payment.origin === "one_time_charge";
    // Mensualidad y segunda cuota comparten el contexto del negocio (organización + datos fiscales), no el del checkout.
    const isRecurring = billingContext?.origin === "recurring" || payment.origin === "recurring";
    const usesOrganizationContext = isRecurring || isCharge;
    const charge = billingContext?.charge as Record<string, unknown> | undefined;
    const cardNotes = cardPaymentReviewNotes(detail?.payment);
    const organization = billingContext?.organization as Record<string, unknown> | undefined;
    const billingProfile = billingContext?.billingProfile as Record<string, unknown> | undefined;
    const period = billingContext?.period as Record<string, unknown> | undefined;
    const activeHold = billingContext?.holds?.find((hold) => valueText(hold, "status") === "active");
    const manualHold = billingContext?.holds?.find(
        (hold) => valueText(hold, "status") === "active" && valueText(hold, "hold_type") === "manual_admin",
    );
    const paymentStatus = detail ? valueText(detail.payment, "status") : "";
    // Solo un intent que volvió explícitamente a pending_review es accionable. Los
    // rechazados/requires_information permanecen como auditoría; una corrección del
    // cliente crea o actualiza el intent y debe pasar de nuevo por pending_review.
    const isReviewable = paymentStatus === "pending_review";
    // Una tarjeta que PayPhone pudo cobrar y quedó fuera de la revisión, con su número de transacción: el cobro ya
    // tenía otro pago en revisión (recordCardPaymentForReview) o nadie recibió la respuesta de PayPhone
    // (`undetermined`). Se reabre después de mirarla en el panel de PayPhone; la transacción es su comprobante.
    const isSetAsideCard = isCardOutsideReview(detail?.payment);
    const relatedPayments = detail?.relatedPayments ?? [];
    const canReopenReview = ["requires_information", "rejected"].includes(paymentStatus) || isSetAsideCard;
    // Una tarjeta se aprueba o se rechaza: el negocio no tendría cómo responder a «Pedir info» (Codex, PR #169).
    const canRequestInfo = canRequestPaymentInformation(detail?.payment);

    // Aprobar/rechazar mueven dinero real (o cierran definitivamente un
    // intento de pago) y pasan por maker/checker — un solo admin ya no
    // decide unilateralmente (extensión de Fase D). "Pedir información" NO
    // decide nada, se queda directo.
    const mutation = useMutation({
        mutationFn: async (input: { action: "approve" | "reject" | "info"; stepUpChallengeId?: string }) => {
            if (input.action === "approve") {
                // El reto MFA queda atado también al comentario visible. Aunque al aprobar
                // ese comentario no se envía al cliente, debe viajar sin cambios para que
                // el backend compare exactamente el mismo payload que se reautenticó.
                return paymentsOnboardingClient.adminApprovePayment(
                    payment.id,
                    visibleComment.trim(),
                    internalComment.trim(),
                    input.stepUpChallengeId as string,
                    reason.trim(),
                );
            }
            if (input.action === "reject") {
                return paymentsOnboardingClient.adminRejectPayment(payment.id, visibleComment, internalComment, input.stepUpChallengeId as string, reason.trim());
            }
            return paymentsOnboardingClient.adminRequestInformation(payment.id, visibleComment, internalComment);
        },
        onSuccess: (_, input) => {
            toast.success(input.action === "info"
                ? "Se pidió información al cliente"
                : "Solicitud enviada. Continúa en Seguridad → Aprobaciones; debe decidirla una persona autorizada.");
            setVisibleComment("");
            setInternalComment("");
            setReason("");
            onOpenChange(false);
            onSaved();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo actualizar el pago."),
    });

    const holdMutation = useMutation({
        mutationFn: async (action: "pause" | "resume") => {
            const billingPeriodId = valueText(period, "id");
            if (!billingPeriodId) throw new Error("No se pudo resolver el período recurrente.");
            if (action === "pause") {
                return paymentsOnboardingClient.adminPauseBillingDunning({
                    billingPeriodId,
                    reason: holdReason.trim(),
                    durationDays: Number(holdDays),
                });
            }
            return paymentsOnboardingClient.adminResumeBillingDunning(
                billingPeriodId,
                holdReason.trim() || "Reanudación manual desde revisión de pago.",
            );
        },
        onSuccess: () => {
            toast.success(manualHold ? "Cobranza reanudada" : "Cobranza pausada");
            setHoldReason("");
            onSaved();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo actualizar la pausa."),
    });

    const reopenMutation = useMutation({
        mutationFn: () => paymentsOnboardingClient.adminReopenPaymentReview(payment.id, reason.trim()),
        onSuccess: () => {
            toast.success("La revisión volvió a estar pendiente; ya puedes solicitar la aprobación.");
            setReason("");
            onOpenChange(false);
            onSaved();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo reabrir la revisión."),
    });

    const resendMutation = useMutation({
        mutationFn: () => paymentsOnboardingClient.adminResendPaymentNotification(payment.id),
        onSuccess: ({ deliveryStatus }) => toast.success(
            ["sent", "delivered"].includes(deliveryStatus)
                ? "Correo enviado al cliente."
                : "El correo quedó procesándose.",
        ),
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo reenviar el correo."),
    });

    return (
        <Dialog open={open} onOpenChange={(next) => {
            if (!mutation.isPending && !reopenMutation.isPending && !resendMutation.isPending) onOpenChange(next);
        }}>
            <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{isCharge ? "Revisión de la segunda cuota de onboarding" : isRecurring ? "Revisión de pago recurrente" : "Revisión de pago inicial"}</DialogTitle>
                    <DialogDescription>
                        Valida el comprobante contra el banco real antes de aprobar. La carga del archivo no equivale a pago recibido.
                    </DialogDescription>
                </DialogHeader>

                {!detail ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-muted-foreground">
                        <Loader2 className="h-5 w-5 animate-spin" /> Cargando detalle...
                    </div>
                ) : (
                    <div className="space-y-5">
                        <div className="grid gap-3 rounded-lg border bg-muted/30 p-4 text-sm sm:grid-cols-2">
                            <div><span className="text-muted-foreground">Negocio</span><p className="font-semibold">{usesOrganizationContext ? valueText(organization, "name") : valueText(checkout, "business_name")}</p></div>
                            <div><span className="text-muted-foreground">{taxIdLocalName(usesOrganizationContext ? valueText(billingProfile, "tax_id_country") : valueText(checkout, "tax_id_country"))}</span><p className="font-semibold">{usesOrganizationContext ? valueText(billingProfile, "tax_id") : valueText(checkout, "tax_id")}</p></div>
                            <div><span className="text-muted-foreground">Razón social</span><p className="font-semibold">{usesOrganizationContext ? valueText(billingProfile, "razon_social") : valueText(checkout, "razon_social")}</p></div>
                            <div><span className="text-muted-foreground">Dirección fiscal</span><p className="font-semibold">{(usesOrganizationContext ? valueText(billingProfile, "direccion") : valueText(checkout, "direccion")) || "—"}</p></div>
                            <div><span className="text-muted-foreground">Correo facturación</span><p className="font-semibold">{(usesOrganizationContext ? valueText(billingProfile, "billing_email") : valueText(checkout, "billing_email") || valueText(checkout, "admin_email")) || "—"}</p></div>
                            <div><span className="text-muted-foreground">Origen</span><p className="font-semibold">{PAYMENT_ORIGIN_LABELS[isCharge ? "one_time_charge" : isRecurring ? "recurring" : "initial"]}</p></div>
                            {isCharge ? (
                                <div><span className="text-muted-foreground">Vence</span><p className="font-semibold">{valueText(charge, "due_at").slice(0, 10) || "—"}</p></div>
                            ) : (
                                <>
                                    <div><span className="text-muted-foreground">{usesOrganizationContext ? "Período" : "Plan"}</span><p className="font-semibold">{usesOrganizationContext ? `${valueText(period, "period_start")} – ${valueText(period, "period_end")}` : `${valueText(checkout, "plan_name_snapshot")} · ${valueText(checkout, "billing_cycle")}`}</p></div>
                                    <div><span className="text-muted-foreground">Plan</span><p className="font-semibold">{usesOrganizationContext ? valueText(period, "plan_code") : valueText(checkout, "plan_name_snapshot")}</p></div>
                                </>
                            )}
                            <div><span className="text-muted-foreground">Referencia</span><p className="font-semibold">{valueText(detail.payment, "provider_reference")}</p></div>
                            <div><span className="text-muted-foreground">Subtotal</span><p className="font-semibold">{money.format(valueNumber(detail.payment, "amount_subtotal_usd"))}</p></div>
                            <div><span className="text-muted-foreground">IVA</span><p className="font-semibold">{money.format(valueNumber(detail.payment, "tax_usd"))}</p></div>
                            <div><span className="text-muted-foreground">Total</span><p className="font-semibold">{money.format(valueNumber(detail.payment, "total_amount_usd"))}</p></div>
                            <div><span className="text-muted-foreground">Estado</span><p><Badge variant={paymentIntentStatusVariant(valueText(detail.payment, "status") as PaymentIntentStatus)}>{PAYMENT_INTENT_STATUS_LABELS[valueText(detail.payment, "status") as PaymentIntentStatus] ?? valueText(detail.payment, "status")}</Badge></p></div>
                        </div>

                        {(cardNotes.transactionId || cardNotes.warnings.length > 0) && (
                            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                                {cardNotes.transactionId && (
                                    <p>Pago con tarjeta. Número de transacción PayPhone: <strong>{cardNotes.transactionId}</strong></p>
                                )}
                                {cardNotes.warnings.map((warning) => <p key={warning} className="font-medium">{warning}</p>)}
                            </div>
                        )}

                        {relatedPayments.length > 0 && (
                            <div>
                                <h3 className="mb-2 font-semibold">Otros pagos de este cobro</h3>
                                <div className="space-y-2">
                                    {relatedPayments.map((related) => {
                                        const note = relatedPaymentNote(related);
                                        return (
                                            <div key={related.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
                                                <div className="space-y-1">
                                                    <p className="font-medium">
                                                        {PAYMENT_PROVIDER_LABELS[related.provider] ?? related.provider} · {money.format(Number(related.total_amount_usd ?? 0))} · {(related.created_at ?? "").slice(0, 10) || "—"}
                                                    </p>
                                                    <Badge variant={paymentIntentStatusVariant(related.status as PaymentIntentStatus)}>{PAYMENT_INTENT_STATUS_LABELS[related.status as PaymentIntentStatus] ?? related.status}</Badge>
                                                    {related.external_transaction_id && (
                                                        <p className="text-xs text-muted-foreground">Transacción PayPhone: {related.external_transaction_id}</p>
                                                    )}
                                                    {note && <p className="text-xs font-medium text-amber-800">{note}</p>}
                                                </div>
                                                {onOpenPayment && (
                                                    <Button type="button" size="sm" variant="outline" onClick={() => onOpenPayment(related.id)}>
                                                        <Eye className="mr-2 h-4 w-4" /> Abrir
                                                    </Button>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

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

                        {!usesOrganizationContext && <div>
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
                        </div>}

                        {isRecurring && (
                            <div className="space-y-3 rounded-lg border p-4">
                                <div>
                                    <h3 className="font-semibold">Cobranza y entregabilidad</h3>
                                    <p className="text-xs text-muted-foreground">
                                        Historial auditable del período. Una pausa detiene avisos y suspensión, pero no marca el pago como recibido.
                                    </p>
                                </div>
                                <div className="grid gap-2 text-sm sm:grid-cols-2">
                                    <div>
                                        <span className="text-muted-foreground">Pausa activa</span>
                                        <p className="font-medium">{activeHold ? `${valueText(activeHold, "hold_type")} · ${valueText(activeHold, "reason")}` : "No"}</p>
                                    </div>
                                    <div>
                                        <span className="text-muted-foreground">Eventos de correo</span>
                                        <p className="font-medium">{billingContext?.deliveries?.length ?? 0}</p>
                                    </div>
                                </div>
                                {(billingContext?.deliveries?.length ?? 0) > 0 && (
                                    <div className="space-y-1">
                                        {billingContext?.deliveries?.slice(0, 6).map((delivery) => (
                                            <div key={valueText(delivery, "id")} className="flex items-center justify-between rounded bg-muted/40 px-3 py-2 text-xs">
                                                <span>{valueText(delivery, "template_code")} · {valueText(delivery, "event_code")}</span>
                                                <Badge variant="outline">{valueText(delivery, "status")}</Badge>
                                            </div>
                                        ))}
                                    </div>
                                )}
                                <div className="grid gap-3 sm:grid-cols-[1fr_100px_auto]">
                                    <Input
                                        value={holdReason}
                                        onChange={(event) => setHoldReason(event.target.value)}
                                        placeholder={manualHold ? "Motivo para reanudar" : "Motivo obligatorio de la pausa"}
                                    />
                                    {!manualHold && (
                                        <Input
                                            type="number"
                                            min={1}
                                            max={30}
                                            value={holdDays}
                                            onChange={(event) => setHoldDays(event.target.value)}
                                            aria-label="Días de pausa"
                                        />
                                    )}
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={holdMutation.isPending || !holdReason.trim()}
                                        onClick={() => holdMutation.mutate(manualHold ? "resume" : "pause")}
                                    >
                                        {holdMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                        {manualHold ? "Reanudar" : "Pausar"}
                                    </Button>
                                </div>
                            </div>
                        )}

                        {detail.taxDocuments.length > 0 && (
                            <div>
                                <h3 className="mb-2 font-semibold">Facturación SRI</h3>
                                <p className="mb-2 text-xs text-muted-foreground">
                                    Emite la factura en tu sistema/SRI y registra aquí su <strong>número y fecha</strong> para dejar la trazabilidad pago ↔ factura. La clave de acceso y autorización se llenarán automáticamente cuando se integre la emisión electrónica.
                                </p>
                                <div className="space-y-2">
                                    {detail.taxDocuments.map((document) => (
                                        <TaxDocumentRow key={String(document.id)} document={document} onSaved={onSaved} />
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-2">
                                <Label htmlFor="visibleComment">Comentario para el cliente (rechazo o información)</Label>
                                <Textarea
                                    id="visibleComment"
                                    value={visibleComment}
                                    onChange={(event) => setVisibleComment(event.target.value)}
                                    placeholder="No se envía al aprobar. Es obligatorio si rechazas o pides información."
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
                        <div className="space-y-2">
                            <Label htmlFor="approvalReason">Motivo administrativo</Label>
                            <Textarea
                                id="approvalReason"
                                value={reason}
                                onChange={(event) => setReason(event.target.value)}
                                placeholder="Por qué apruebas, rechazas o reabres la revisión (mínimo 4 caracteres)"
                            />
                        </div>
                    </div>
                )}

                <DialogFooter className="gap-2 sm:flex-col sm:items-end">
                    {detail && !isReviewable && (
                        <div className="w-full rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                            {isSetAsideCard
                                ? "Este pago con tarjeta no quedó en revisión: el cobro ya tenía otro pago en revisión o nadie recibió la respuesta de PayPhone. Mira la transacción en el panel de PayPhone. Si se cobró (y el otro pago, si lo hay, se rechazó), reabre la revisión; esto no aprueba el pago. Si el cobro ya se pagó por otra vía, devuelve esta tarjeta en PayPhone."
                                : canReopenReview
                                ? "La revisión quedó detenida por la solicitud de corrección. Si el comprobante existente es suficiente, reabre la revisión; esto no aprueba el pago."
                                : "Este intento no está pendiente de revisión; se conserva como historial y no admite nuevas acciones."}
                        </div>
                    )}
                    {detail && isReviewable && !canRequestInfo && (
                        <p className="w-full text-sm text-muted-foreground">{CARD_NO_INFORMATION_REQUEST}</p>
                    )}
                    <div className="flex w-full flex-wrap items-center justify-between gap-2">
                        <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>
                            Cerrar
                        </Button>
                        <div className="flex flex-wrap justify-end gap-2">
                            {detail && usesOrganizationContext && canReopenReview && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    disabled={resendMutation.isPending}
                                    onClick={() => resendMutation.mutate()}
                                >
                                    {resendMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                    Reenviar correo
                                </Button>
                            )}
                            {detail && canReopenReview && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    disabled={reopenMutation.isPending || reason.trim().length < 4}
                                    onClick={() => reopenMutation.mutate()}
                                >
                                    {reopenMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                    Reabrir revisión
                                </Button>
                            )}
                            <Button variant="outline" disabled={!detail || !isReviewable || !canRequestInfo || mutation.isPending || !visibleComment.trim()} onClick={() => mutation.mutate({ action: "info" })}>
                                <AlertCircle className="mr-2 h-4 w-4" /> Pedir info
                            </Button>
                            <Button
                                variant="destructive"
                                disabled={!detail || !isReviewable || mutation.isPending || !visibleComment.trim() || reason.trim().length < 4}
                                onClick={() => setPendingDecision("reject")}
                            >
                                <XCircle className="mr-2 h-4 w-4" /> Solicitar rechazo
                            </Button>
                            <Button
                                disabled={!detail || !isReviewable || mutation.isPending || reason.trim().length < 4}
                                onClick={() => setPendingDecision("approve")}
                            >
                                <CheckCircle2 className="mr-2 h-4 w-4" /> Solicitar aprobación
                            </Button>
                        </div>
                    </div>
                </DialogFooter>
            </DialogContent>
            {pendingDecision && (
                <StepUpDialog
                    open={Boolean(pendingDecision)}
                    onOpenChange={(next) => { if (!next) setPendingDecision(null); }}
                    title={pendingDecision === "approve" ? "Confirmar solicitud de aprobación" : "Confirmar solicitud de rechazo"}
                    description="El código 2FA crea una solicitud protegida. El pago cambia de estado cuando se decide en Seguridad → Aprobaciones."
                    target={{
                        actionType: pendingDecision === "approve" ? "approve_payment" : "reject_payment",
                        resourceType: "payment_intent",
                        resourceId: payment.id,
                        payload: { visibleComment: visibleComment.trim(), internalComment: internalComment.trim() },
                    }}
                    onVerified={(challengeId) => {
                        mutation.mutate({ action: pendingDecision, stepUpChallengeId: challengeId });
                        setPendingDecision(null);
                    }}
                />
            )}
        </Dialog>
    );
};

export default PaymentReviewDialog;
