import { FileText, ShieldCheck } from "lucide-react";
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
import type { TermsDocument } from "../model/types";
import { parseTermsBlocks, parseTermsInline } from "@/domain/legal/termsBlocks";

// Los segmentos en negrita del contrato (las definiciones de la sección 1) se pintan
// como <strong>; el parser los deja marcados en vez de borrarlos.
const TermsInlineText = ({ text }: { text: string }) => (
    <>
        {parseTermsInline(text).map((segment, index) =>
            segment.bold
                ? <strong key={`${segment.text}-${index}`} className="font-semibold text-foreground">{segment.text}</strong>
                : <span key={`${segment.text}-${index}`}>{segment.text}</span>,
        )}
    </>
);

interface TermsDocumentDialogProps {
    open: boolean;
    terms: TermsDocument;
    onOpenChange: (open: boolean) => void;
    onRead?: () => void;
}

export const TermsDocumentDialog = ({ open, terms, onOpenChange, onRead }: TermsDocumentDialogProps) => {
    const blocks = parseTermsBlocks(terms.contentMd);
    const effectiveDate = terms.effectiveAt
        ? new Intl.DateTimeFormat("es-EC", { dateStyle: "long" }).format(new Date(terms.effectiveAt))
        : "Fecha vigente";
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
                    <article className="mx-auto my-6 max-w-3xl bg-white px-8 py-10 text-foreground shadow-sm ring-1 ring-border sm:px-12">
                        <header className="mb-8 border-b border-border pb-6 text-center">
                            <div className="brand-gradient mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl text-white shadow-brand">
                                <FileText className="h-6 w-6" />
                            </div>
                            <h2 className="font-display text-2xl font-bold text-foreground">{terms.title}</h2>
                            <p className="mt-2 text-sm text-muted-foreground">
                                Simplia Servicios S.A.S. · RUC 1793224254001 · Vigente desde {effectiveDate}
                            </p>
                        </header>

                        <div className="space-y-5 text-[15px] leading-7">
                            {blocks.map((block, index) => {
                                if (block.type === "heading") {
                                    const Tag = block.level <= 1 ? "h3" : "h4";
                                    return (
                                        <Tag key={`${block.text}-${index}`} className="pt-4 font-display text-lg font-bold uppercase tracking-wide text-[#071D4F]">
                                            {block.text}
                                        </Tag>
                                    );
                                }

                                if (block.type === "list") {
                                    return (
                                        <ol key={`list-${index}`} className="space-y-3 pl-5">
                                            {block.items.map((item, itemIndex) => (
                                                <li key={`${item}-${itemIndex}`} className="list-decimal pl-2">
                                                    <TermsInlineText text={item} />
                                                </li>
                                            ))}
                                        </ol>
                                    );
                                }

                                return <p key={`${block.text}-${index}`}><TermsInlineText text={block.text} /></p>;
                            })}
                        </div>

                        <footer className="mt-10 border-t border-border pt-5 text-xs leading-6 text-muted-foreground">
                            <p>Documento controlado SL-LEGAL-001 · Simplia Servicios S.A.S. · Quito, Ecuador.</p>
                            <p>La versión aceptada se conserva como evidencia dentro del checkout.</p>
                        </footer>
                    </article>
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
