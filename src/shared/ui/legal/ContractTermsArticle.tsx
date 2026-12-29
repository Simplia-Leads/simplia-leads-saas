import { FileText } from "lucide-react";
import { parseTermsBlocks, parseTermsInline } from "@/domain/legal/termsBlocks";

// El contrato tal como lo lee el cliente en el checkout (TermsDocumentDialog). Lo usa también la vista previa de
// /admin → Legal, para que lo que se revisa antes de publicar sea exactamente lo que verá el cliente.
// Los segmentos en negrita (las definiciones de la sección 1) se pintan como <strong>.
const TermsInlineText = ({ text }: { text: string }) => (
    <>
        {parseTermsInline(text).map((segment, index) =>
            segment.bold
                ? <strong key={`${segment.text}-${index}`} className="font-semibold text-foreground">{segment.text}</strong>
                : <span key={`${segment.text}-${index}`}>{segment.text}</span>,
        )}
    </>
);

interface ContractTermsArticleProps {
    title: string;
    contentMd: string;
    effectiveAt: string | null;
}

export const ContractTermsArticle = ({ title, contentMd, effectiveAt }: ContractTermsArticleProps) => {
    const blocks = parseTermsBlocks(contentMd);
    const effectiveDate = effectiveAt
        ? new Intl.DateTimeFormat("es-EC", { dateStyle: "long" }).format(new Date(effectiveAt))
        : "Fecha vigente";
    return (
        <article className="mx-auto my-6 max-w-3xl bg-white px-8 py-10 text-foreground shadow-sm ring-1 ring-border sm:px-12">
            <header className="mb-8 border-b border-border pb-6 text-center">
                <div className="brand-gradient mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl text-white shadow-brand">
                    <FileText className="h-6 w-6" />
                </div>
                <h2 className="font-display text-2xl font-bold text-foreground">{title}</h2>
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
    );
};
