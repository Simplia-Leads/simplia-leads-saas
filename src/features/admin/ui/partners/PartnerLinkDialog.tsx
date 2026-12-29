import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link2, Loader2 } from "lucide-react";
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
import { OrganizationPicker } from "@/features/admin/ui/partners/OrganizationPicker";
import { partnersClient } from "@/features/partners/infrastructure/PartnersClient";
import type { OrganizationSearchResult, PartnerSignup } from "@/features/partners/model/types";

interface PartnerLinkDialogProps {
    signup: PartnerSignup;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSaved: () => void;
}

/**
 * Vincula un registro de partner (proyecto externo) a un negocio de
 * SimpliaLeads. No mueve dinero — sin step-up/maker-checker, a diferencia de
 * PartnerReferralDialog.tsx (la decisión de recompensa).
 */
export const PartnerLinkDialog = ({ signup, open, onOpenChange, onSaved }: PartnerLinkDialogProps) => {
    const [organization, setOrganization] = useState<OrganizationSearchResult | null>(null);
    const [linkedNote, setLinkedNote] = useState("");

    const mutation = useMutation({
        mutationFn: () => partnersClient.adminLinkPartnerReferral({
            organizationId: organization!.id,
            partnerSignupId: signup.id,
            linkedNote: linkedNote.trim() || undefined,
        }),
        onSuccess: () => {
            toast.success(`${signup.company} vinculado a ${organization?.name}`);
            setOrganization(null);
            setLinkedNote("");
            onOpenChange(false);
            onSaved();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo vincular el partner."),
    });

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) onOpenChange(next); }}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle>Vincular partner a un negocio</DialogTitle>
                    <DialogDescription>
                        {signup.company} ({signup.contactName}) — elige qué negocio de SimpliaLeads refirió este partner.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    {signup.potentialClient && (
                        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
                            <p className="font-medium">Negocio que el partner dice haber referido:</p>
                            <p className="mt-1 whitespace-pre-wrap">{signup.potentialClient}</p>
                        </div>
                    )}
                    {(signup.payoutBank || signup.payoutAccountNumber || signup.payoutPaymentLink) && (
                        <div className="rounded-md border bg-muted/40 p-3 text-sm">
                            <p className="font-medium text-muted-foreground">Datos de cobro que dejó el partner</p>
                            {signup.payoutBank && <p>Banco: {signup.payoutBank}</p>}
                            {signup.payoutAccountNumber && <p>Cuenta: {signup.payoutAccountNumber}</p>}
                            {signup.payoutPaymentLink && <p>Link de pago: {signup.payoutPaymentLink}</p>}
                        </div>
                    )}
                    <div className="space-y-2">
                        <Label>Negocio referido</Label>
                        <OrganizationPicker value={organization} onChange={setOrganization} disabled={mutation.isPending} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="linkedNote">Nota (opcional)</Label>
                        <Textarea
                            id="linkedNote"
                            value={linkedNote}
                            onChange={(event) => setLinkedNote(event.target.value)}
                            placeholder="Contexto de la referencia, si hace falta."
                            disabled={mutation.isPending}
                        />
                    </div>
                </div>

                <DialogFooter>
                    <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>
                        Cancelar
                    </Button>
                    <Button disabled={!organization || mutation.isPending} onClick={() => mutation.mutate()}>
                        {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Link2 className="mr-2 h-4 w-4" />}
                        Vincular
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export default PartnerLinkDialog;
