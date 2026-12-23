import { useState } from "react";
import { FileText, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { parseTermsBlocks, parseTermsInline } from "@/domain/legal/termsBlocks";
import type { SqlTermsDocument } from "@/domain/legal/sqlTerms";

export type { SqlTermsDocument };

const InlineText = ({ text }: { text: string }) => (
    <>
        {parseTermsInline(text).map((segment, index) => segment.bold
            ? <strong key={`${segment.text}-${index}`} className="font-semibold text-foreground">{segment.text}</strong>
            : <span key={`${segment.text}-${index}`}>{segment.text}</span>)}
    </>
);

/**
 * El documento completo, con el mismo parser que el contrato del checkout y la página pública /terminos. Exportado
 * para la vista previa de /admin → Legal: lo que se revisa antes de publicar es lo que verá el negocio.
 */
export const SqlTermsDocumentBody = ({ document }: { document: SqlTermsDocument }) => (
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
 * SL-LEGAL-002, para leerlo desde «Qué preguntar antes». **No pide aceptación**: la frontera de cobro v2 → v3 es una
 * fecha global, igual para todos los negocios (decisión del dueño, 2026-12-22 — estar dentro de la app ya cuenta como
 * haber aceptado los términos), así que no hay casilla y guardar las preguntas no depende de nada de aquí. El resumen
 * de arriba y el documento completo dicen lo mismo que `docs/ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md`.
 */
export const SqlTermsDialog = ({
    open, document, effectiveAt, onOpenChange,
}: {
    open: boolean;
    document: SqlTermsDocument | null;
    /** `billing_settings.sql_rule.v3.effective_at`: desde cuándo se cuentan así los SQLs. */
    effectiveAt: string | null;
    onOpenChange: (open: boolean) => void;
}) => {
    const [reading, setReading] = useState(false);

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next) setReading(false); onOpenChange(next); }}>
            <DialogContent className="flex max-h-[92dvh] max-w-3xl flex-col overflow-hidden p-0">
                <DialogHeader className="space-y-2 border-b px-6 py-5 text-left">
                    <DialogTitle className="flex items-center gap-2 font-display text-xl text-[#071D4F]">
                        <ShieldCheck className="h-5 w-5 text-[#773AFB]" />
                        Términos y Condiciones de SQL calificado
                    </DialogTitle>
                    <DialogDescription>
                        Estas son las reglas con las que se cuentan y se cobran tus SQLs. Puedes releerlas cuando quieras.
                    </DialogDescription>
                </DialogHeader>

                {!document ? (
                    <div className="px-6 py-10 text-center text-sm text-muted-foreground">
                        No pudimos cargar el documento. Vuelve a intentarlo en un momento.
                    </div>
                ) : reading ? (
                    <ScrollArea className="min-h-0 flex-1 bg-muted/50">
                        <SqlTermsDocumentBody document={document} />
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
                        <p>El documento completo es el que vale.</p>
                    </div>
                )}

                <DialogFooter className="flex-col items-stretch gap-3 border-t bg-white px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-muted-foreground">
                        {effectiveAt
                            ? `Tus SQLs se cuentan así desde el ${new Intl.DateTimeFormat("es-EC", { dateStyle: "long" }).format(new Date(effectiveAt))}.`
                            : "Documento vigente."}
                    </p>
                    <div className="flex flex-none gap-2">
                        {!reading && document && (
                            <Button type="button" variant="outline" onClick={() => setReading(true)}>Leer el documento</Button>
                        )}
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cerrar</Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
