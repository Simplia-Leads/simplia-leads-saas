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

interface TermsDocumentDialogProps {
    open: boolean;
    terms: TermsDocument;
    onOpenChange: (open: boolean) => void;
    onRead?: () => void;
}

type RenderBlock =
    | { type: "heading"; level: number; text: string }
    | { type: "paragraph"; text: string }
    | { type: "list"; items: string[] };

const normalizeTermsContent = (content: string) =>
    content
        .replace(/\\n/g, "\n")
        .replace(/\r\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

const stripMarkdown = (text: string) =>
    text
        .replace(/^\s*#+\s*/, "")
        .replace(/\*\*(.*?)\*\*/g, "$1")
        .replace(/\*(.*?)\*/g, "$1")
        .trim();

const parseTermsBlocks = (content: string): RenderBlock[] => {
    const lines = normalizeTermsContent(content).split("\n");
    const blocks: RenderBlock[] = [];
    let paragraph: string[] = [];
    let listItems: string[] = [];

    const flushParagraph = () => {
        if (!paragraph.length) return;
        blocks.push({ type: "paragraph", text: stripMarkdown(paragraph.join(" ")) });
        paragraph = [];
    };

    const flushList = () => {
        if (!listItems.length) return;
        blocks.push({ type: "list", items: listItems.map(stripMarkdown) });
        listItems = [];
    };

    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) {
            flushParagraph();
            flushList();
            continue;
        }

        const heading = line.match(/^(#{1,4})\s+(.+)$/);
        if (heading) {
            flushParagraph();
            flushList();
            blocks.push({ type: "heading", level: heading[1].length, text: stripMarkdown(heading[2]) });
            continue;
        }

        const listItem = line.match(/^(\d+\.|-)\s+(.+)$/);
        if (listItem) {
            flushParagraph();
            listItems.push(listItem[2]);
            continue;
        }

        flushList();
        paragraph.push(line);
    }

    flushParagraph();
    flushList();
    return blocks;
};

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
                <div className="border-b bg-[#152252] px-6 py-5 text-white">
                    <DialogHeader className="space-y-3 text-left">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                            <div>
                                <p className="font-display text-xl font-bold">
                                    Simplia<span className="text-[hsl(45,93%,58%)]">Leads</span>
                                </p>
                                <p className="mt-1 text-xs uppercase tracking-[0.2em] text-slate-300">
                                    Documento legal de contratación
                                </p>
                            </div>
                            <div className="rounded-md border border-white/20 px-3 py-2 text-right text-xs text-slate-200">
                                <p>SL-LEGAL-001</p>
                                <p>Versión {terms.version}</p>
                            </div>
                        </div>
                        <div>
                            <DialogTitle className="flex items-center gap-2 font-display text-2xl text-white">
                                <ShieldCheck className="h-5 w-5 text-[hsl(45,93%,58%)]" />
                                {terms.title}
                            </DialogTitle>
                            <DialogDescription className="mt-2 text-slate-200">
                                Revisa el documento antes de aceptar. La aceptación quedará registrada con versión, fecha y evidencia del checkout.
                            </DialogDescription>
                        </div>
                    </DialogHeader>
                </div>

                <ScrollArea className="h-[64vh] bg-slate-100">
                    <article className="mx-auto my-6 max-w-3xl bg-white px-8 py-10 text-slate-800 shadow-sm ring-1 ring-slate-200 sm:px-12">
                        <header className="mb-8 border-b border-slate-200 pb-6 text-center">
                            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-md bg-[#152252] text-white">
                                <FileText className="h-6 w-6" />
                            </div>
                            <h2 className="font-display text-2xl font-bold text-slate-950">{terms.title}</h2>
                            <p className="mt-2 text-sm text-slate-500">
                                Simplia Servicios S.A.S. · RUC 1793224254001 · Vigente desde {effectiveDate}
                            </p>
                        </header>

                        <div className="space-y-5 text-[15px] leading-7">
                            {blocks.map((block, index) => {
                                if (block.type === "heading") {
                                    const Tag = block.level <= 1 ? "h3" : "h4";
                                    return (
                                        <Tag key={`${block.text}-${index}`} className="pt-4 font-display text-lg font-bold uppercase tracking-wide text-[#152252]">
                                            {block.text}
                                        </Tag>
                                    );
                                }

                                if (block.type === "list") {
                                    return (
                                        <ol key={`list-${index}`} className="space-y-3 pl-5">
                                            {block.items.map((item, itemIndex) => (
                                                <li key={`${item}-${itemIndex}`} className="list-decimal pl-2">
                                                    {item}
                                                </li>
                                            ))}
                                        </ol>
                                    );
                                }

                                return <p key={`${block.text}-${index}`}>{block.text}</p>;
                            })}
                        </div>

                        <footer className="mt-10 border-t border-slate-200 pt-5 text-xs leading-6 text-slate-500">
                            <p>Documento controlado para el proceso de pago inicial SimpliaLeads MVP.</p>
                            <p>La versión aceptada se conserva como evidencia dentro del checkout.</p>
                        </footer>
                    </article>
                </ScrollArea>

                <DialogFooter className="border-t bg-white px-6 py-4">
                    <Button type="button" onClick={handleConfirmRead} className="bg-[#152252] hover:bg-[#101a40]">
                        He leído el documento
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
