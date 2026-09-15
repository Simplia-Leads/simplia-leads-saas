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
    const [pendingDecision, setPendingDecision] = useState<PartnerRewardDecision | null>(null);
    const [proofFile, setProofFile] = useState<File | null>(null);
    const [rewardProofPath, setRewardProofPath] = useState<string | null>(referral.rewardProofPath);

    const rewardAmountUsd = rewardAmountText.trim() === "" ? null : Number(rewardAmountText);
    const decisionNoteTrimmed = decisionNote.trim() || null;
    const canDecide = reason.trim().length >= 4 && (rewardAmountText.trim() === "" || Number.isFinite(rewardAmountUsd));

    const mutation = useMutation({
        mutationFn: async (input: { rewardStatus: PartnerRewardDecision; stepUpChallengeId: string }) =>
            partnersClient.adminRequestPartnerRewardDecision({
                referralId: referral.id,
                rewardStatus: input.rewardStatus,
                rewardAmountUsd,
                decisionNote: decisionNote.trim(),
                rewardProofPath: input.rewardStatus === "paid" ? rewardProofPath : null,
                stepUpChallengeId: input.stepUpChallengeId,
                reason: reason.trim(),
            }),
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
            setPendingDecision("paid");
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo subir el comprobante."),
    });

    const viewProofMutation = useMutation({
        mutationFn: () => partnersClient.adminGetPartnerRewardProofUrl(referral.id),
        onSuccess: (url) => window.open(url, "_blank", "noopener,noreferrer"),
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo abrir el comprobante."),
    });

    const handleMarkPaidClick = () => {
        if (!proofFile && !rewardProofPath) {
            toast.error("Sube el comprobante de la transferencia antes de marcar pagado.");
            return;
        }
        if (proofFile) {
            uploadProofMutation.mutate(proofFile);
        } else {
            setPendingDecision("paid");
        }
    };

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
                            disabled={mutation.isPending}
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="decisionNote">Nota (opcional)</Label>
                        <Textarea
                            id="decisionNote"
                            value={decisionNote}
                            onChange={(event) => setDecisionNote(event.target.value)}
                            placeholder="Detalle del pago o motivo del rechazo."
                            disabled={mutation.isPending}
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
                            disabled={mutation.isPending || uploadProofMutation.isPending}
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
                            disabled={mutation.isPending}
                        />
                    </div>
                </div>

                <DialogFooter className="flex-wrap justify-end gap-2">
                    <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>
                        Cerrar
                    </Button>
                    <Button
                        variant="destructive"
                        disabled={!canDecide || mutation.isPending}
                        onClick={() => setPendingDecision("rejected")}
                    >
                        <XCircle className="mr-2 h-4 w-4" /> Rechazar
                    </Button>
                    <Button
                        variant="outline"
                        disabled={!canDecide || mutation.isPending}
                        onClick={() => setPendingDecision("pending_payment")}
                    >
                        <Clock className="mr-2 h-4 w-4" /> Va a pagarse
                    </Button>
                    <Button
                        disabled={!canDecide || mutation.isPending || uploadProofMutation.isPending}
                        onClick={handleMarkPaidClick}
                    >
                        {mutation.isPending || uploadProofMutation.isPending
                            ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            : <CheckCircle2 className="mr-2 h-4 w-4" />}
                        Marcar pagado
                    </Button>
                </DialogFooter>
            </DialogContent>
            {pendingDecision && (
                <StepUpDialog
                    open={Boolean(pendingDecision)}
                    onOpenChange={(next) => { if (!next) setPendingDecision(null); }}
                    title="Confirmar decisión de recompensa"
                    description="Ingresa tu código 2FA para solicitar esta decisión."
                    target={{
                        actionType: "decide_partner_reward",
                        resourceType: "partner_referral",
                        resourceId: referral.id,
                        payload: {
                            rewardStatus: pendingDecision,
                            rewardAmountUsd,
                            decisionNote: decisionNoteTrimmed,
                            rewardProofPath: pendingDecision === "paid" ? rewardProofPath : null,
                        },
                    }}
                    onVerified={(challengeId) => {
                        mutation.mutate({ rewardStatus: pendingDecision, stepUpChallengeId: challengeId });
                        setPendingDecision(null);
                    }}
                />
            )}
        </Dialog>
    );
};

export default PartnerReferralDialog;
