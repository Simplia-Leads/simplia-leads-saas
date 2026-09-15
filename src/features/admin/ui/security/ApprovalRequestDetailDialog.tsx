import { useMutation } from "@tanstack/react-query";
import { ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { partnersClient } from "@/features/partners/infrastructure/PartnersClient";
import type { PartnerRewardDecision } from "@/features/partners/model/types";
import { PARTNER_REWARD_STATUS_LABELS } from "@/features/admin/model/statusLabels";
import type { ApprovalRequestRow } from "@/infrastructure/supabase/InternalAdminClient";

const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

interface ApprovalRequestDetailDialogProps {
    request: ApprovalRequestRow;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

const isPartnerRewardDecision = (value: unknown): value is PartnerRewardDecision =>
    value === "pending_payment" || value === "paid" || value === "rejected";

/**
 * Detalle de una solicitud de aprobación — antes solo se veía el JSON crudo
 * del payload en la fila de la tabla (`describePayload`'s fallback), sin
 * forma de ver el comprobante de una recompensa de partner ni leer
 * monto/nota con claridad. Con renderizado específico para
 * `decide_partner_reward` (el único caso con un archivo adjunto hoy) y un
 * volcado JSON legible como respaldo para el resto de acciones.
 */
export const ApprovalRequestDetailDialog = ({ request, open, onOpenChange }: ApprovalRequestDetailDialogProps) => {
    const payload = request.payload ?? {};

    // El storagePath viene del payload CONGELADO de la solicitud, no de
    // partner_referrals.reward_proof_path (ese campo sigue null hasta que
    // esta misma solicitud se apruebe) — ver el comentario en
    // partners-api/index.ts::admin_get_partner_reward_proof_url.
    const viewProofMutation = useMutation({
        mutationFn: () => partnersClient.adminGetPartnerRewardProofUrlByPath(String(payload.rewardProofPath ?? "").trim()),
        onSuccess: (url) => window.open(url, "_blank", "noopener,noreferrer"),
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo abrir el comprobante."),
    });
    const isPartnerReward = request.action_type === "decide_partner_reward" && isPartnerRewardDecision(payload.rewardStatus);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle>Detalle de la solicitud</DialogTitle>
                    <DialogDescription>Datos congelados al momento de pedir la decisión.</DialogDescription>
                </DialogHeader>

                <div className="space-y-3 text-sm">
                    <div>
                        <p className="text-xs text-muted-foreground">Motivo de la solicitud</p>
                        <p className="whitespace-pre-wrap">{request.reason || "—"}</p>
                    </div>

                    {isPartnerReward ? (
                        <>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <p className="text-xs text-muted-foreground">Decisión pedida</p>
                                    <p className="font-medium">{PARTNER_REWARD_STATUS_LABELS[payload.rewardStatus as PartnerRewardDecision]}</p>
                                </div>
                                <div>
                                    <p className="text-xs text-muted-foreground">Monto</p>
                                    <p className="font-medium">
                                        {typeof payload.rewardAmountUsd === "number" ? money.format(payload.rewardAmountUsd) : "—"}
                                    </p>
                                </div>
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground">Nota</p>
                                <p className="whitespace-pre-wrap">{(payload.decisionNote as string | null) || "—"}</p>
                            </div>
                            {typeof payload.rewardProofPath === "string" && payload.rewardProofPath && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={viewProofMutation.isPending}
                                    onClick={() => viewProofMutation.mutate()}
                                >
                                    {viewProofMutation.isPending
                                        ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                                        : <ExternalLink className="mr-2 h-3.5 w-3.5" />}
                                    Ver comprobante
                                </Button>
                            )}
                        </>
                    ) : (
                        <div>
                            <p className="text-xs text-muted-foreground">Datos congelados (JSON)</p>
                            <pre className="mt-1 max-h-64 overflow-auto rounded-md bg-muted p-3 text-xs">
                                {JSON.stringify(payload, null, 2)}
                            </pre>
                        </div>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
};

export default ApprovalRequestDetailDialog;
