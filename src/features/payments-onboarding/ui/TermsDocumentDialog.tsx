import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ContractTermsArticle } from "@/shared/ui/legal/ContractTermsArticle";
import type { TermsDocument } from "../model/types";

interface TermsDocumentDialogProps {
    open: boolean;
    terms: TermsDocument;
    onOpenChange: (open: boolean) => void;
    onRead?: () => void;
}

// El cuerpo del contrato es `ContractTermsArticle`, el mismo que pinta la vista previa de /admin → Legal.
export const TermsDocumentDialog = ({ open, terms, onOpenChange, onRead }: TermsDocumentDialogProps) => {
    const handleConfirmRead = () => {
        onRead?.();
        onOpenChange(false);
    };

    return (
        <Dialog
            open={open}
            onOpenChange={onOpenChange}
        >
            <DialogContent className="max-h-[92vh] max-w-5xl overflow-hidden p-0">
                <div className="brand-gradient border-b px-6 py-5 text-white">
                    <DialogHeader className="space-y-3 text-left">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                            <div>
                                <p className="font-display text-xl font-bold">
                                    Simplia<span className="text-white/80">Leads</span>
                                </p>
                                <p className="mt-1 text-xs uppercase tracking-[0.2em] text-white/70">
                                    Documento legal de contratación
                                </p>
                            </div>
                            <div className="rounded-md border border-white/20 px-3 py-2 text-right text-xs text-white/80">
                                <p>SL-LEGAL-001</p>
                                <p>Versión {terms.version}</p>
                            </div>
                        </div>
                        <div>
                            <DialogTitle className="flex items-center gap-2 font-display text-2xl text-white">
                                <ShieldCheck className="h-5 w-5 text-white/80" />
                                {terms.title}
                            </DialogTitle>
                            <DialogDescription className="mt-2 text-white/80">
                                Revisa el documento antes de aceptar. La aceptación quedará registrada con versión, fecha y evidencia del checkout.
                            </DialogDescription>
                        </div>
                    </DialogHeader>
                </div>

                <ScrollArea className="h-[64vh] bg-muted/50">
                    <ContractTermsArticle title={terms.title} contentMd={terms.contentMd} effectiveAt={terms.effectiveAt} />
                </ScrollArea>

                <DialogFooter className="border-t bg-white px-6 py-4">
                    <Button type="button" onClick={handleConfirmRead}>
                        He leído el documento
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
