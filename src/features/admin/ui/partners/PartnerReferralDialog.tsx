import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";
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
                        disabled={!canDecide || mutation.isPending}
                        onClick={() => setPendingDecision("paid")}
                    >
                        {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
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
                        payload: { rewardStatus: pendingDecision, rewardAmountUsd, decisionNote: decisionNoteTrimmed },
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
