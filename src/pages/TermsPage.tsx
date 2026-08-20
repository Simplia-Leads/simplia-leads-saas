import { useQuery } from "@tanstack/react-query";
import { FileText, Loader2, ShieldCheck } from "lucide-react";
import { paymentsOnboardingClient } from "@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient";
import { parseTermsBlocks, parseTermsInline } from "@/features/payments-onboarding/model/termsBlocks";
import { PublicAccessHeader, publicCardClass } from "@/shared/ui/public-access/PublicAccessShell";

// Página pública de Términos y Condiciones. Reusa el mismo contenido vigente (terms_documents)
// que el modal del checkout (get_checkout_catalog, acción pública sin auth), pero como URL
// standalone — necesaria para trámites externos que exigen un enlace directo (p. ej. la solicitud
// de habilitación de tokenización de PayPhone pide "URL pública de tus Términos y Condiciones").
// Mismo criterio que el modal del checkout: la negrita del contrato se conserva.
const TermsInlineText = ({ text }: { text: string }) => (
    <>
        {parseTermsInline(text).map((segment, index) =>
            segment.bold
                ? <strong key={`${segment.text}-${index}`} className="font-semibold text-foreground">{segment.text}</strong>
                : <span key={`${segment.text}-${index}`}>{segment.text}</span>,
        )}
    </>
);

const TermsPage = () => {
    const query = useQuery({
        queryKey: ["payments-onboarding", "catalog", "terms-page"],
        queryFn: () => paymentsOnboardingClient.getCheckoutCatalog(),
    });

    const terms = query.data?.terms;
    const blocks = terms ? parseTermsBlocks(terms.contentMd) : [];
    const effectiveDate = terms?.effectiveAt
        ? new Intl.DateTimeFormat("es-EC", { dateStyle: "long" }).format(new Date(terms.effectiveAt))
        : "Fecha vigente";

    return (
        <div className="public-access-theme min-h-screen bg-[#F5F5F8]">
            <PublicAccessHeader homeTo="/login" eyebrow="Documento legal de contratación" />

            {query.isLoading ? (
                <div className="flex min-h-[60vh] items-center justify-center">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
            ) : !terms ? (
                <div className="mx-auto max-w-4xl px-5 py-16 text-center text-muted-foreground">
                    No se pudo cargar el documento. Intenta de nuevo más tarde.
                </div>
            ) : (
                <article className={`mx-auto my-8 max-w-4xl border px-6 py-8 text-foreground sm:px-12 sm:py-10 ${publicCardClass}`}>
                    <header className="mb-8 border-b border-border pb-6 text-center">
                        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-[#773AFB] to-[#8F64F4] text-white">
                            <FileText className="h-6 w-6" />
                        </div>
                        <h1 className="flex items-center justify-center gap-2 font-display text-2xl font-bold text-foreground">
                            <ShieldCheck className="h-5 w-5 text-[#773AFB]" />
                            {terms.title}
                        </h1>
                        <p className="mt-2 text-sm text-muted-foreground">
                            Simplia Servicios S.A.S. · RUC 1793224254001 · Versión {terms.version} · Vigente desde {effectiveDate}
                        </p>
                    </header>

                    <div className="space-y-5 text-[15px] leading-7">
                        {blocks.map((block, index) => {
                            if (block.type === "heading") {
                                const Tag = block.level <= 1 ? "h2" : "h3";
                                return (
                                    <Tag key={`${block.text}-${index}`} className="pt-4 font-display text-lg font-bold uppercase tracking-wide text-[#5D25DB]">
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
                        <p>La versión aceptada por cada cliente se conserva como evidencia dentro de su checkout.</p>
                    </footer>
                </article>
            )}
        </div>
    );
};

export default TermsPage;
