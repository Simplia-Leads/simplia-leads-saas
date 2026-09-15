import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Clock, ExternalLink, Loader2, Paperclip, XCircle } from "lucide-react";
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
import { StepUpDialog } from "@/shared/ui/security/StepUpDialog";
import { partnersClient } from "@/features/partners/infrastructure/PartnersClient";
import type { PartnerReferral, PartnerRewardDecision } from "@/features/partners/model/types";
import { PARTNER_REWARD_STATUS_LABELS, partnerRewardStatusVariant } from "@/features/admin/model/statusLabels";

interface PartnerReferralDialogProps {
    referral: PartnerReferral;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSaved: () => void;
}

/** Payload EXACTO que se hashea para el step-up y se envía al aprobar — se
 * congela una sola vez, al pulsar un botón de decisión, y ni el step-up ni
 * el envío final lo vuelven a calcular. Necesario porque los campos (Monto/
 * Nota) siguen editables mientras el diálogo de 2FA está abierto (igual que
 * en PaymentReviewDialog.tsx): si cada lado recalculaba el payload por su
 * cuenta a partir del estado "vivo", cualquier pulsación de tecla entre
 * abrir el 2FA y terminarlo producía un hash distinto y el backend rechazaba
 * la solicitud con "los datos de la acción cambiaron" — bug real, visto en
 * producción 2026-09-15. */
interface FrozenRewardDecision {
    rewardStatus: PartnerRewardDecision;
    rewardAmountUsd: number | null;
    decisionNote: string | null;
    rewardProofPath: string | null;
}

/**
 * Decisión de recompensa de un referido (va a pagarse / ya se pagó /
 * rechazado) — mueve dinero real hacia un tercero externo, así que pasa por
 * maker/checker (step-up + un SEGUNDO admin debe aprobar desde /admin →
 * Seguridad → Aprobaciones), mismo patrón que PaymentReviewDialog.tsx.
 */
export const PartnerReferralDialog = ({ referral, open, onOpenChange, onSaved }: PartnerReferralDialogProps) => {
    const [rewardAmountText, setRewardAmountText] = useState(referral.rewardAmountUsd?.toString() ?? "");
    const [decisionNote, setDecisionNote] = useState(referral.decisionNote ?? "");
    const [reason, setReason] = useState("");
    const [pendingRequest, setPendingRequest] = useState<FrozenRewardDecision | null>(null);
    const [proofFile, setProofFile] = useState<File | null>(null);
    const [rewardProofPath, setRewardProofPath] = useState<string | null>(referral.rewardProofPath);

    const rewardAmountUsd = rewardAmountText.trim() === "" ? null : Number(rewardAmountText);
    const canDecide = reason.trim().length >= 4 && (rewardAmountText.trim() === "" || Number.isFinite(rewardAmountUsd));

    const mutation = useMutation({
        mutationFn: async (input: { stepUpChallengeId: string }) => {
            if (!pendingRequest) throw new Error("Falta la decisión a confirmar.");
            return partnersClient.adminRequestPartnerRewardDecision({
                referralId: referral.id,
                rewardStatus: pendingRequest.rewardStatus,
                rewardAmountUsd: pendingRequest.rewardAmountUsd,
                decisionNote: pendingRequest.decisionNote ?? "",
                rewardProofPath: pendingRequest.rewardProofPath,
                stepUpChallengeId: input.stepUpChallengeId,
                reason: reason.trim(),
            });
        },
        onSuccess: () => {
            toast.success("Solicitud enviada — pendiente de aprobación de otra persona.");
            setReason("");
            onOpenChange(false);
            onSaved();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo enviar la decisión."),
    });

    const uploadProofMutation = useMutation({
        mutationFn: (file: File) => partnersClient.adminUploadPartnerRewardProof(referral.id, file),
        onSuccess: (storagePath) => {
            setRewardProofPath(storagePath);
            setPendingRequest({
                rewardStatus: "paid",
                rewardAmountUsd,
                decisionNote: decisionNote.trim() || null,
                rewardProofPath: storagePath,
            });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo subir el comprobante."),
    });

    const viewProofMutation = useMutation({
        mutationFn: () => partnersClient.adminGetPartnerRewardProofUrl(referral.id),
        onSuccess: (url) => window.open(url, "_blank", "noopener,noreferrer"),
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo abrir el comprobante."),
    });

    const requestDecision = (rewardStatus: PartnerRewardDecision) => {
        setPendingRequest({
            rewardStatus,
            rewardAmountUsd,
            decisionNote: decisionNote.trim() || null,
            rewardProofPath: null,
        });
    };

    const handleMarkPaidClick = () => {
        if (!proofFile && !rewardProofPath) {
            toast.error("Sube el comprobante de la transferencia antes de marcar pagado.");
            return;
        }
        if (proofFile) {
            uploadProofMutation.mutate(proofFile);
        } else {
            setPendingRequest({
                rewardStatus: "paid",
                rewardAmountUsd,
                decisionNote: decisionNote.trim() || null,
                rewardProofPath,
            });
        }
    };

    const fieldsDisabled = mutation.isPending || Boolean(pendingRequest);

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) onOpenChange(next); }}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle>Decisión de recompensa</DialogTitle>
                    <DialogDescription>
                        {referral.organizationName ?? "(negocio)"} — referido por {referral.partnerCompany} ({referral.partnerContactName})
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <div className="flex items-center gap-2 text-sm">
                        <span className="text-muted-foreground">Estado actual:</span>
                        <Badge variant={partnerRewardStatusVariant(referral.rewardStatus)}>
                            {PARTNER_REWARD_STATUS_LABELS[referral.rewardStatus]}
                        </Badge>
                    </div>

                    {/* Snapshot completo capturado al vincular — "toda la info que se
                        recogió" del partner, pedida explícitamente por el usuario, para
                        no tener que volver a leer el proyecto externo. */}
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-md border bg-muted/40 p-3 text-sm">
                        <p className="col-span-2 font-medium text-muted-foreground">Información del partner (al momento de vincular)</p>
                        <p><span className="text-muted-foreground">Ciudad:</span> {referral.partnerCity || "—"}</p>
                        <p><span className="text-muted-foreground">WhatsApp:</span> {referral.partnerWhatsapp || "—"}</p>
                        <p><span className="text-muted-foreground">Tipo de partner:</span> {referral.partnerType || "—"}</p>
                        <p><span className="text-muted-foreground">Clientes activos:</span> {referral.partnerActiveClients || "—"}</p>
                        <p className="col-span-2"><span className="text-muted-foreground">Encaje declarado:</span> {referral.partnerFit || "—"}</p>
                        <p className="col-span-2"><span className="text-muted-foreground">Sitio/perfil:</span> {referral.partnerWebProfile || "—"}</p>
                        <p className="col-span-2"><span className="text-muted-foreground">Negocio que dice haber referido:</span> {referral.partnerPotentialClient || "—"}</p>
                        <p><span className="text-muted-foreground">Se registró desde:</span> {referral.partnerSourcePage || "—"}</p>
                        <p><span className="text-muted-foreground">Fecha de registro:</span> {referral.partnerSignupCreatedAt ? new Intl.DateTimeFormat("es-EC", { dateStyle: "medium" }).format(new Date(referral.partnerSignupCreatedAt)) : "—"}</p>
                    </div>

                    {(referral.partnerPayoutBank || referral.partnerPayoutAccountNumber || referral.partnerPayoutPaymentLink) && (
                        <div className="rounded-md border bg-muted/40 p-3 text-sm">
                            <p className="font-medium text-muted-foreground">Datos de cobro del partner</p>
                            {referral.partnerPayoutBank && <p>Banco: {referral.partnerPayoutBank}</p>}
                            {referral.partnerPayoutAccountNumber && <p>Cuenta: {referral.partnerPayoutAccountNumber}</p>}
                            {referral.partnerPayoutPaymentLink && <p>Link de pago: {referral.partnerPayoutPaymentLink}</p>}
                        </div>
                    )}

                    {referral.rewardProofPath && (
                        <Button
                            type="button"
                            variant="link"
                            className="h-auto p-0"
                            disabled={viewProofMutation.isPending}
                            onClick={() => viewProofMutation.mutate()}
                        >
                            <ExternalLink className="mr-1 h-3.5 w-3.5" /> Ver comprobante ya guardado
                        </Button>
                    )}

                    <div className="space-y-2">
                        <Label htmlFor="rewardAmount">Monto de la recompensa (USD)</Label>
                        <Input
                            id="rewardAmount"
                            type="number"
                            min={0}
                            step="0.01"
                            value={rewardAmountText}
                            onChange={(event) => setRewardAmountText(event.target.value)}
                            placeholder="Monto acordado, a criterio del admin"
                            disabled={fieldsDisabled}
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="decisionNote">Nota (opcional)</Label>
                        <Textarea
                            id="decisionNote"
                            value={decisionNote}
                            onChange={(event) => setDecisionNote(event.target.value)}
                            placeholder="Detalle del pago o motivo del rechazo."
                            disabled={fieldsDisabled}
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="proofFile">Comprobante de la transferencia (obligatorio para "Marcar pagado")</Label>
                        <Input
                            id="proofFile"
                            type="file"
                            accept="image/png,image/jpeg,application/pdf"
                            onChange={(event) => {
                                const file = event.target.files?.[0] ?? null;
                                setProofFile(file);
                                if (file) setRewardProofPath(null);
                            }}
                            disabled={fieldsDisabled || uploadProofMutation.isPending}
                        />
                        {proofFile && (
                            <p className="flex items-center gap-1 text-xs text-muted-foreground">
                                <Paperclip className="h-3.5 w-3.5" /> {proofFile.name}
                            </p>
                        )}
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="reason">Motivo de la solicitud *</Label>
                        <Textarea
                            id="reason"
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            placeholder="Por qué (mínimo 4 caracteres) — otra persona debe aprobar la decisión"
                            disabled={fieldsDisabled}
                        />
                    </div>

                    <div className="space-y-1.5 rounded-md border border-dashed p-3 text-xs text-muted-foreground">
                        <p><strong className="text-destructive">Rechazar</strong> — no corresponde recompensa. No pide comprobante. Queda en "Rechazado" y se le avisa al partner por correo que en este caso no aplica.</p>
                        <p><strong>Va a pagarse</strong> — la recompensa se aprobó pero todavía NO se transfirió el dinero. Úsalo para dejar constancia de que ya se decidió pagar, antes de hacer la transferencia real. No pide comprobante todavía.</p>
                        <p><strong>Marcar pagado</strong> — la transferencia YA se hizo de verdad. Exige el comprobante subido arriba; sin él, este botón no deja avanzar. Es el único de los tres que dispara el correo "Hemos abonado $X..." al partner.</p>
                        <p>Los tres pasan por el mismo control: pides la decisión con tu código 2FA, y otra persona (nunca tú mismo) debe aprobarla desde Seguridad → Aprobaciones para que se ejecute de verdad.</p>
                    </div>
                </div>

                <DialogFooter className="flex-wrap justify-end gap-2">
                    <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>
                        Cerrar
                    </Button>
                    <Button
                        variant="destructive"
                        disabled={!canDecide || fieldsDisabled}
                        onClick={() => requestDecision("rejected")}
                    >
                        <XCircle className="mr-2 h-4 w-4" /> Rechazar
                    </Button>
                    <Button
                        variant="outline"
                        disabled={!canDecide || fieldsDisabled}
                        onClick={() => requestDecision("pending_payment")}
                    >
                        <Clock className="mr-2 h-4 w-4" /> Va a pagarse
                    </Button>
                    <Button
                        disabled={!canDecide || fieldsDisabled || uploadProofMutation.isPending}
                        onClick={handleMarkPaidClick}
                    >
                        {mutation.isPending || uploadProofMutation.isPending
                            ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            : <CheckCircle2 className="mr-2 h-4 w-4" />}
                        Marcar pagado
                    </Button>
                </DialogFooter>
            </DialogContent>
            {pendingRequest && (
                <StepUpDialog
                    open={Boolean(pendingRequest)}
                    onOpenChange={(next) => { if (!next) setPendingRequest(null); }}
                    title="Confirmar decisión de recompensa"
                    description="Ingresa tu código 2FA para solicitar esta decisión."
                    target={{
                        actionType: "decide_partner_reward",
                        resourceType: "partner_referral",
                        resourceId: referral.id,
                        payload: pendingRequest,
                    }}
                    onVerified={(challengeId) => {
                        mutation.mutate({ stepUpChallengeId: challengeId });
                        setPendingRequest(null);
                    }}
                />
            )}
        </Dialog>
    );
};

export default PartnerReferralDialog;
