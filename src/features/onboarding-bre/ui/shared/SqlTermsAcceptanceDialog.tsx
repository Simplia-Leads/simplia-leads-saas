import { useState } from "react";
import { FileText, Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { parseTermsBlocks, parseTermsInline } from "@/domain/legal/termsBlocks";

export interface SqlTermsDocument {
    code: string;
    version: string;
    title: string;
    contentMd: string;
    effectiveAt: string | null;
}

const InlineText = ({ text }: { text: string }) => (
    <>
        {parseTermsInline(text).map((segment, index) => segment.bold
            ? <strong key={`${segment.text}-${index}`} className="font-semibold text-foreground">{segment.text}</strong>
            : <span key={`${segment.text}-${index}`}>{segment.text}</span>)}
    </>
);

/** El documento completo, con el mismo parser que el contrato del checkout y la página pública /terminos. */
const DocumentBody = ({ document }: { document: SqlTermsDocument }) => (
    <article className="mx-auto my-4 max-w-3xl bg-white px-6 py-8 text-foreground shadow-sm ring-1 ring-border sm:px-10">
        <header className="mb-6 border-b border-border pb-5 text-center">
            <div className="brand-gradient mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl text-white shadow-brand">
                <FileText className="h-5 w-5" />
            </div>
            <h2 className="font-display text-xl font-bold text-foreground">{document.title}</h2>
            <p className="mt-2 text-sm text-muted-foreground">
                Simplia Servicios S.A.S. · Versión {document.version}
                {document.effectiveAt
                    ? ` · Vigente desde ${new Intl.DateTimeFormat("es-EC", { dateStyle: "long" }).format(new Date(document.effectiveAt))}`
                    : ""}
            </p>
        </header>
        <div className="space-y-4 text-[15px] leading-7">
            {parseTermsBlocks(document.contentMd).map((block, index) => {
                if (block.type === "heading") {
                    const Tag = block.level <= 1 ? "h3" : "h4";
                    return (
                        <Tag key={`${block.text}-${index}`} className="pt-3 font-display text-base font-bold uppercase tracking-wide text-[#071D4F]">
                            {block.text}
                        </Tag>
                    );
                }
                if (block.type === "list") {
                    return (
                        <ul key={`list-${index}`} className="space-y-2 pl-5">
                            {block.items.map((item, itemIndex) => (
                                <li key={`${item}-${itemIndex}`} className="list-disc pl-1"><InlineText text={item} /></li>
                            ))}
                        </ul>
                    );
                }
                return <p key={`${block.text}-${index}`}><InlineText text={block.text} /></p>;
            })}
        </div>
    </article>
);

/**
 * Cuadro central de SL-LEGAL-002, una sola vez al guardar preguntas y datos (decisión del dueño): «Leer términos» y
 * la casilla de aceptación. La aceptación es la FRONTERA DE COBRO del negocio — desde ahí sus SQLs se cuentan con la
 * regla nueva (docs/ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md) — así que no se puede guardar sin marcarla. El mismo
 * componente, con `readOnly`, sirve para releerlo después desde el enlace de «Qué preguntar antes».
 */
export const SqlTermsAcceptanceDialog = ({
    open, document, acceptanceText, acceptedAt, saving, readOnly, onOpenChange, onAccept,
}: {
    open: boolean;
    document: SqlTermsDocument | null;
    acceptanceText: string;
    acceptedAt: string | null;
    saving?: boolean;
    readOnly?: boolean;
    onOpenChange: (open: boolean) => void;
    onAccept?: () => void;
}) => {
    const [reading, setReading] = useState(false);
    const [checked, setChecked] = useState(false);
    const alreadyAccepted = Boolean(acceptedAt) || readOnly === true;

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next) { setReading(false); setChecked(false); } onOpenChange(next); }}>
            <DialogContent className="flex max-h-[92dvh] max-w-3xl flex-col overflow-hidden p-0">
                <DialogHeader className="space-y-2 border-b px-6 py-5 text-left">
                    <DialogTitle className="flex items-center gap-2 font-display text-xl text-[#071D4F]">
                        <ShieldCheck className="h-5 w-5 text-[#773AFB]" />
                        Términos y Condiciones de SQL calificado
                    </DialogTitle>
                    <DialogDescription>
                        {alreadyAccepted
                            ? "Estas son las reglas con las que se cuentan y se cobran tus SQLs. Puedes releerlas cuando quieras."
                            : "Tus preguntas definen quién califica como SQL. Antes de guardarlas, lee y acepta cómo se cuentan y se cobran."}
                    </DialogDescription>
                </DialogHeader>

                {!document ? (
                    <div className="px-6 py-10 text-center text-sm text-muted-foreground">
                        No pudimos cargar el documento. Vuelve a intentarlo en un momento.
                    </div>
                ) : reading || alreadyAccepted ? (
                    <ScrollArea className="min-h-0 flex-1 bg-muted/50">
                        <DocumentBody document={document} />
                    </ScrollArea>
                ) : (
                    <div className="space-y-3 px-6 py-6 text-sm leading-6 text-muted-foreground">
                        <p className="text-foreground">
                            Un SQL calificado es el lead que respondió tus preguntas y llegó a una salida hacia la cita,
                            la reunión o tu equipo humano.
                        </p>
                        <ul className="list-disc space-y-1 pl-5">
                            <li>Hacia la cita o la reunión cuenta desde que comparte su primer dato.</li>
                            <li>Hacia tu equipo sin pedir datos cuenta apenas responde.</li>
                            <li>«Si no responde ninguna opción clara» y «No aplica» nunca cuentan.</li>
                            <li>Durante tu prueba gratuita se registra y no se cobra.</li>
                        </ul>
                        <p>Lee el documento completo antes de aceptar: es el que vale.</p>
                    </div>
                )}

                <DialogFooter className="flex-col items-stretch gap-3 border-t bg-white px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                    {alreadyAccepted ? (
                        <>
                            <p className="text-xs text-muted-foreground">
                                {acceptedAt
                                    ? `Aceptado el ${new Intl.DateTimeFormat("es-EC", { dateStyle: "long", timeStyle: "short" }).format(new Date(acceptedAt))}.`
                                    : "Documento vigente."}
                            </p>
                            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cerrar</Button>
                        </>
                    ) : (
                        <>
                            <label className="flex items-start gap-2 text-left text-xs leading-5 text-muted-foreground">
                                <Checkbox
                                    checked={checked}
                                    onCheckedChange={(value) => setChecked(value === true)}
                                    aria-label="Acepto los Términos y Condiciones de SQL calificado"
                                    className="mt-0.5"
                                />
                                <span>{acceptanceText}</span>
                            </label>
                            <div className="flex flex-none gap-2">
                                {!reading && (
                                    <Button type="button" variant="outline" onClick={() => setReading(true)}>Leer términos</Button>
                                )}
                                <Button type="button" disabled={!checked || saving === true || !document} onClick={() => onAccept?.()}>
                                    {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                    Aceptar y guardar
                                </Button>
                            </div>
                        </>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
