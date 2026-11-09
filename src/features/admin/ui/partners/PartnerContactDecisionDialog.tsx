import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { toast } from "sonner";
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
import type { PartnerContactDecision, PartnerSignup } from "@/features/partners/model/types";

interface PartnerContactDecisionDialogProps {
    signup: PartnerSignup;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSaved: () => void;
}

/**
 * ¿Simplia ya se reunió con el negocio referido y se suscribió? Gate previo
 * a vincular (PartnerLinkDialog) y a que el perfil público del partner entre
 * a revisión — un solo admin decide, sin step-up/maker-checker (no mueve
 * dinero por sí misma). Ver docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md §10.
 */
export const PartnerContactDecisionDialog = ({ signup, open, onOpenChange, onSaved }: PartnerContactDecisionDialogProps) => {
    const [decisionNote, setDecisionNote] = useState("");

    const mutation = useMutation({
        mutationFn: (decision: PartnerContactDecision) => partnersClient.adminDecidePartnerContact({
            partnerSignupId: signup.id,
            decision,
            decisionNote: decisionNote.trim() || undefined,
        }),
        onSuccess: (_, decision) => {
            toast.success(decision === "approved"
                ? `${signup.company}: contacto confirmado — ya puedes vincular y revisar su perfil público.`
                : `${signup.company}: contacto rechazado — ya no aparecerá para vincular ni para perfil público.`);
            onOpenChange(false);
            onSaved();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo registrar la decisión de contacto."),
    });

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) onOpenChange(next); }}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle>Decidir contacto</DialogTitle>
                    <DialogDescription>
                        {signup.company} ({signup.contactName}) — ¿Simplia ya se reunió con el negocio que este partner refirió, y ese negocio se suscribió?
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    {signup.potentialClient && (
                        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
                            <p className="font-medium">Negocio que el partner dice haber referido:</p>
                            <p className="mt-1 whitespace-pre-wrap">{signup.potentialClient}</p>
                        </div>
                    )}
                    <div className="space-y-2">
                        <Label htmlFor="decisionNote">Nota (opcional, interna)</Label>
                        <Textarea
                            id="decisionNote"
                            value={decisionNote}
                            onChange={(event) => setDecisionNote(event.target.value)}
                            placeholder="Contexto de la reunión, motivo del rechazo, etc."
                            disabled={mutation.isPending}
                        />
                    </div>
                </div>

                <DialogFooter>
                    <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>
                        Cancelar
                    </Button>
                    <Button variant="destructive" disabled={mutation.isPending} onClick={() => mutation.mutate("rejected")}>
                        {mutation.isPending && mutation.variables === "rejected"
                            ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            : <XCircle className="mr-2 h-4 w-4" />}
                        No se suscribió
                    </Button>
                    <Button disabled={mutation.isPending} onClick={() => mutation.mutate("approved")}>
                        {mutation.isPending && mutation.variables === "approved"
                            ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            : <CheckCircle2 className="mr-2 h-4 w-4" />}
                        Sí, se suscribió
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export default PartnerContactDecisionDialog;
