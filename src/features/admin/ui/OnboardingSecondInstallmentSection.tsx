import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Loader2, ReceiptText, Send } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StepUpDialog } from "@/features/admin/ui/security/StepUpDialog";
import { paymentsOnboardingClient } from "@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient";
import { chargeStateLabel, chargeStateTone } from "@/features/billing/model/oneTimeChargeState";
import { secondInstallmentEmailNotice } from "@/features/admin/model/secondInstallment";

const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
const formatDate = (value: string | null | undefined) =>
    value ? new Date(value).toLocaleDateString("es-EC", { day: "2-digit", month: "short", year: "numeric" }) : "";

type FrozenAction =
    | { kind: "send"; organizationId: string; note: string }
    | { kind: "void"; chargeId: string; reason: string };

interface OnboardingSecondInstallmentSectionProps {
    organizationId: string;
    organizationName: string;
}

/**
 * Segunda cuota del onboarding (entrega del MVP). Simplia decide cuándo cobrarla: «Enviar a cobrar» crea el cobro,
 * avisa al negocio por correo y le deja pagar desde Facturación. Enviar y anular piden código 2FA; el monto siempre
 * lo calcula el servidor con lo que el negocio contrató.
 */
export const OnboardingSecondInstallmentSection = ({ organizationId, organizationName }: OnboardingSecondInstallmentSectionProps) => {
    const queryClient = useQueryClient();
    const queryKey = ["admin", "onboarding-second-installment", organizationId];
    const overviewQuery = useQuery({
        queryKey,
        queryFn: () => paymentsOnboardingClient.adminGetOnboardingSecondInstallment(organizationId),
    });

    const [dialog, setDialog] = useState<"send" | "void" | null>(null);
    const [note, setNote] = useState("");
    const [voidReason, setVoidReason] = useState("");
    // Lo pedido, congelado al hacer clic: el step-up y el envío leen esto, nunca el formulario en vivo.
    const [frozen, setFrozen] = useState<FrozenAction | null>(null);

    const closeDialog = () => {
        setDialog(null);
        setNote("");
        setVoidReason("");
    };
    const refresh = () => {
        void queryClient.invalidateQueries({ queryKey });
        void queryClient.invalidateQueries({ queryKey: ["admin", "payments-review"] });
    };

    const sendMutation = useMutation({
        mutationFn: ({ request, stepUpChallengeId }: { request: Extract<FrozenAction, { kind: "send" }>; stepUpChallengeId: string }) =>
            paymentsOnboardingClient.adminSendOnboardingSecondInstallment({
                organizationId: request.organizationId,
                stepUpChallengeId,
                note: request.note,
            }),
        onSuccess: (result) => {
            const notice = secondInstallmentEmailNotice(result);
            if (notice.ok) toast.success(notice.text);
            else toast.warning(notice.text);
            setFrozen(null);
            closeDialog();
            refresh();
        },
        onError: (error) => {
            setFrozen(null);
            toast.error(error instanceof Error ? error.message : "No se pudo enviar a cobrar.");
        },
    });

    const voidMutation = useMutation({
        mutationFn: ({ request, stepUpChallengeId }: { request: Extract<FrozenAction, { kind: "void" }>; stepUpChallengeId: string }) =>
            paymentsOnboardingClient.adminVoidOneTimeCharge({
                chargeId: request.chargeId,
                reason: request.reason,
                stepUpChallengeId,
            }),
        onSuccess: () => {
            toast.success("Cobro anulado.");
            setFrozen(null);
            closeDialog();
            refresh();
        },
        onError: (error) => {
            setFrozen(null);
            toast.error(error instanceof Error ? error.message : "No se pudo anular el cobro.");
        },
    });

    const overview = overviewQuery.data;
    const charge = overview?.charge ?? null;
    const quote = overview?.quote ?? null;
    const busy = sendMutation.isPending || voidMutation.isPending;
    const canVoid = charge && charge.status !== "paid" && charge.status !== "void";
    const voidedBefore = (overview?.history ?? []).filter((entry) => entry.status === "void");

    return (
        <section className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
                <ReceiptText className="h-4 w-4" /> Segunda cuota de onboarding
            </h3>

            {overviewQuery.isLoading && <p className="text-xs text-muted-foreground">Cargando...</p>}
            {overviewQuery.error && (
                <p className="text-xs text-destructive">
                    {overviewQuery.error instanceof Error ? overviewQuery.error.message : "No se pudo cargar la segunda cuota."}
                </p>
            )}

            {overview && (
                <div className="space-y-2 text-sm">
                    {charge ? (
                        <div className="rounded-md border p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-medium">{money.format(Number(charge.total_usd))}</span>
                                <Badge variant={chargeStateTone(charge.displayState)}>{chargeStateLabel(charge.displayState)}</Badge>
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">
                                Enviada el {formatDate(charge.issued_at)} · vence el {formatDate(charge.due_at)}
                                {charge.paid_at ? ` · pagada el ${formatDate(charge.paid_at)}` : ""}
                            </p>
                            {charge.status === "in_review" && (
                                <p className="mt-1 text-xs text-amber-700">
                                    Hay un pago por revisar: apruébalo o recházalo en Activaciones → Pagos.
                                </p>
                            )}
                        </div>
                    ) : overview.applies && quote ? (
                        <p className="text-xs text-muted-foreground">
                            Pendiente de enviar: {money.format(quote.totalUsd)}
                            {quote.plusIva ? ` (${money.format(quote.subtotalUsd)} + IVA ${money.format(quote.taxUsd)})` : ""}. El negocio la ve en
                            Facturación apenas la envíes.
                        </p>
                    ) : (
                        <p className="text-xs text-muted-foreground">{overview.message ?? "Este negocio no tiene segunda cuota por cobrar."}</p>
                    )}

                    {voidedBefore.length > 0 && !charge && (
                        <p className="text-xs text-muted-foreground">
                            Se anuló un cobro anterior ({formatDate(voidedBefore[0].voided_at)}
                            {voidedBefore[0].void_reason ? `: ${voidedBefore[0].void_reason}` : ""}).
                        </p>
                    )}

                    <div className="flex flex-wrap gap-2">
                        {overview.canSend && (
                            <Button size="sm" variant="outline" disabled={busy} onClick={() => setDialog("send")}>
                                <Send className="mr-2 h-4 w-4" /> Enviar a cobrar
                            </Button>
                        )}
                        {canVoid && (
                            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setDialog("void")}>
                                <Ban className="mr-2 h-4 w-4" /> Anular cobro
                            </Button>
                        )}
                    </div>
                </div>
            )}

            <Dialog open={dialog === "send"} onOpenChange={(open) => (!open ? closeDialog() : undefined)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Enviar a cobrar la segunda cuota</DialogTitle>
                        <DialogDescription>
                            {organizationName} recibirá un correo y podrá pagar desde Facturación, con tarjeta o por transferencia.
                        </DialogDescription>
                    </DialogHeader>
                    {quote && (
                        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-md border p-3 text-sm">
                            <dt className="text-muted-foreground">Subtotal</dt>
                            <dd className="text-right font-medium">{money.format(quote.subtotalUsd)}</dd>
                            <dt className="text-muted-foreground">IVA ({Math.round(quote.ivaRate * 100)}%)</dt>
                            <dd className="text-right font-medium">{money.format(quote.taxUsd)}</dd>
                            <dt className="font-semibold">Total</dt>
                            <dd className="text-right font-semibold">{money.format(quote.totalUsd)}</dd>
                            <dt className="text-muted-foreground">Plazo para pagar</dt>
                            <dd className="text-right font-medium">{overview?.dueDays ?? 7} días</dd>
                            <dt className="text-muted-foreground">Se avisa a</dt>
                            <dd className="text-right font-medium">{overview?.recipientEmail ?? "No hay correo de facturación"}</dd>
                        </dl>
                    )}
                    {!overview?.recipientEmail && (
                        <p className="text-xs text-amber-700">
                            Este negocio no tiene correo de facturación: el cobro se crea igual y lo verá en Facturación, pero no recibirá el aviso.
                        </p>
                    )}
                    <div className="space-y-2">
                        <Label htmlFor={`second-installment-note-${organizationId}`}>Nota interna (opcional)</Label>
                        <Textarea
                            id={`second-installment-note-${organizationId}`}
                            value={note}
                            onChange={(event) => setNote(event.target.value)}
                            placeholder="Ej.: MVP entregado el día de hoy."
                            maxLength={500}
                        />
                    </div>
                    <DialogFooter>
                        <Button variant="outline" disabled={busy} onClick={closeDialog}>Cancelar</Button>
                        <Button disabled={busy || !quote} onClick={() => setFrozen({ kind: "send", organizationId, note: note.trim() })}>
                            {sendMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                            Enviar a cobrar
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={dialog === "void"} onOpenChange={(open) => (!open ? closeDialog() : undefined)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Anular cobro</DialogTitle>
                        <DialogDescription>
                            El cobro deja de aparecer en Facturación de {organizationName} y se cancelan sus pagos abiertos. Un cobro ya pagado no se puede anular.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-2">
                        <Label htmlFor={`void-charge-reason-${organizationId}`}>Motivo de la anulación</Label>
                        <Textarea
                            id={`void-charge-reason-${organizationId}`}
                            value={voidReason}
                            onChange={(event) => setVoidReason(event.target.value)}
                            placeholder="Mínimo 4 caracteres."
                        />
                    </div>
                    <DialogFooter>
                        <Button variant="outline" disabled={busy} onClick={closeDialog}>Cancelar</Button>
                        <Button
                            variant="destructive"
                            disabled={busy || voidReason.trim().length < 4 || !charge}
                            onClick={() => charge && setFrozen({ kind: "void", chargeId: charge.id, reason: voidReason.trim() })}
                        >
                            {voidMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Ban className="mr-2 h-4 w-4" />}
                            Anular cobro
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {frozen && !busy && (
                <StepUpDialog
                    open
                    onOpenChange={(open) => (!open ? setFrozen(null) : undefined)}
                    title={frozen.kind === "send" ? "Confirmar el cobro" : "Confirmar la anulación"}
                    description="Ingresa tu código 2FA para continuar."
                    target={
                        frozen.kind === "send"
                            ? {
                                actionType: "send_onboarding_second_installment",
                                resourceType: "organization",
                                resourceId: frozen.organizationId,
                                payload: { organizationId: frozen.organizationId },
                            }
                            : {
                                actionType: "void_one_time_charge",
                                resourceType: "one_time_charge",
                                resourceId: frozen.chargeId,
                                payload: { reason: frozen.reason },
                            }
                    }
                    onVerified={(challengeId) => {
                        if (frozen.kind === "send") sendMutation.mutate({ request: frozen, stepUpChallengeId: challengeId });
                        else voidMutation.mutate({ request: frozen, stepUpChallengeId: challengeId });
                    }}
                />
            )}
        </section>
    );
};

export default OnboardingSecondInstallmentSection;
