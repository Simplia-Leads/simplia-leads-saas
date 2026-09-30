import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, EyeOff, Loader2, XCircle } from "lucide-react";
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
import { partnersClient } from "@/features/partners/infrastructure/PartnersClient";
import type { PartnerPublicProfile, PartnerPublicProfileDecision } from "@/features/partners/model/types";
import { PARTNER_PUBLIC_PROFILE_STATUS_LABELS, partnerPublicProfileStatusVariant } from "@/features/admin/model/statusLabels";

const PARTNER_LOGO_BASE_URL = "https://simpliaconsulting.com/api/partner-logo";

interface PartnerPublicProfileReviewDialogProps {
    profile: PartnerPublicProfile;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSaved: () => void;
}

/**
 * Aprueba/oculta/rechaza el perfil público de un partner (foto + descripción
 * que se muestra en simpliaconsulting.com/partnernetwork). Un solo admin
 * decide — sin step-up/maker-checker, mismo nivel de confianza que
 * PartnerLinkDialog.tsx (reversible con un clic, no mueve dinero). Ver
 * docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md §8.
 */
export const PartnerPublicProfileReviewDialog = ({ profile, open, onOpenChange, onSaved }: PartnerPublicProfileReviewDialogProps) => {
    const [reviewNotes, setReviewNotes] = useState(profile.reviewNotes ?? "");

    const mutation = useMutation({
        mutationFn: (decision: PartnerPublicProfileDecision) => partnersClient.adminDecidePartnerPublicProfile({
            partnerPublicProfileId: profile.id,
            decision,
            reviewNotes: reviewNotes.trim() || undefined,
        }),
        onSuccess: (_, decision) => {
            const messages: Record<PartnerPublicProfileDecision, string> = {
                published: `${profile.displayName} quedó publicado en el Partner Network.`,
                hidden: `${profile.displayName} quedó oculto del Partner Network.`,
                rejected: `${profile.displayName} quedó rechazado.`,
            };
            toast.success(messages[decision]);
            onOpenChange(false);
            onSaved();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo actualizar el perfil público."),
    });

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) onOpenChange(next); }}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        {profile.displayName}
                        <Badge variant={partnerPublicProfileStatusVariant(profile.status)}>
                            {PARTNER_PUBLIC_PROFILE_STATUS_LABELS[profile.status]}
                        </Badge>
                    </DialogTitle>
                    <DialogDescription>
                        {profile.partnerCompany ?? "(empresa)"} · {profile.partnerContactName ?? "—"} · {profile.partnerEmail ?? "—"}
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <img
                        src={`${PARTNER_LOGO_BASE_URL}/${profile.id}`}
                        alt={profile.logoAlt}
                        className="h-24 w-24 rounded-md border object-contain p-2"
                    />
                    <div className="space-y-1">
                        <Label>Descripción pública</Label>
                        <p className="whitespace-pre-wrap rounded-md border bg-muted/40 p-3 text-sm">{profile.description}</p>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="reviewNotes">Nota de revisión (opcional, interna)</Label>
                        <Textarea
                            id="reviewNotes"
                            value={reviewNotes}
                            onChange={(event) => setReviewNotes(event.target.value)}
                            placeholder="Motivo del rechazo, o cualquier observación interna."
                            disabled={mutation.isPending}
                        />
                    </div>
                </div>

                <DialogFooter className="flex-wrap gap-2">
                    <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>
                        Cancelar
                    </Button>
                    {profile.status === "pending_review" && (
                        <>
                            <Button variant="destructive" disabled={mutation.isPending} onClick={() => mutation.mutate("rejected")}>
                                {mutation.isPending && mutation.variables === "rejected"
                                    ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    : <XCircle className="mr-2 h-4 w-4" />}
                                Rechazar
                            </Button>
                            <Button disabled={mutation.isPending} onClick={() => mutation.mutate("published")}>
                                {mutation.isPending && mutation.variables === "published"
                                    ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    : <CheckCircle2 className="mr-2 h-4 w-4" />}
                                Aprobar y publicar
                            </Button>
                        </>
                    )}
                    {profile.status === "published" && (
                        <Button variant="destructive" disabled={mutation.isPending} onClick={() => mutation.mutate("hidden")}>
                            {mutation.isPending
                                ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                : <EyeOff className="mr-2 h-4 w-4" />}
                            Ocultar
                        </Button>
                    )}
                    {(profile.status === "hidden" || profile.status === "rejected") && (
                        <Button disabled={mutation.isPending} onClick={() => mutation.mutate("published")}>
                            {mutation.isPending
                                ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                : <CheckCircle2 className="mr-2 h-4 w-4" />}
                            Publicar
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export default PartnerPublicProfileReviewDialog;
