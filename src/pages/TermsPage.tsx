import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { FileText, Loader2, ShieldCheck } from "lucide-react";
import { paymentsOnboardingClient } from "@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient";
import { parseTermsBlocks } from "@/features/payments-onboarding/model/termsBlocks";

// Página pública de Términos y Condiciones. Reusa el mismo contenido vigente (terms_documents)
// que el modal del checkout (get_checkout_catalog, acción pública sin auth), pero como URL
// standalone — necesaria para trámites externos que exigen un enlace directo (p. ej. la solicitud
// de habilitación de tokenización de PayPhone pide "URL pública de tus Términos y Condiciones").
const TermsPage = () => {
    const query = useQuery({
        queryKey: ["payments-onboarding", "catalog", "terms-page"],
        queryFn: paymentsOnboardingClient.getCheckoutCatalog,
    });

    const terms = query.data?.terms;
    const blocks = terms ? parseTermsBlocks(terms.contentMd) : [];
    const effectiveDate = terms?.effectiveAt
        ? new Intl.DateTimeFormat("es-EC", { dateStyle: "long" }).format(new Date(terms.effectiveAt))
        : "Fecha vigente";

    return (
        <div className="min-h-screen bg-slate-100">
            <header className="bg-[#152252]">
                <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
                    <Link to="/" className="font-display text-lg font-bold text-white">
                        Simplia<span className="text-[hsl(45,93%,58%)]">Leads</span>
                    </Link>
                    <p className="text-xs uppercase tracking-[0.2em] text-slate-300">Documento legal de contratación</p>
                </div>
            </header>

            {query.isLoading ? (
                <div className="flex min-h-[60vh] items-center justify-center">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
            ) : !terms ? (
                <div className="mx-auto max-w-3xl px-5 py-16 text-center text-slate-600">
                    No se pudo cargar el documento. Intenta de nuevo más tarde.
                </div>
            ) : (
                <article className="mx-auto my-6 max-w-3xl bg-white px-8 py-10 text-slate-800 shadow-sm ring-1 ring-slate-200 sm:px-12">
                    <header className="mb-8 border-b border-slate-200 pb-6 text-center">
                        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-md bg-[#152252] text-white">
                            <FileText className="h-6 w-6" />
                        </div>
                        <h1 className="flex items-center justify-center gap-2 font-display text-2xl font-bold text-slate-950">
                            <ShieldCheck className="h-5 w-5 text-[#152252]" />
                            {terms.title}
                        </h1>
                        <p className="mt-2 text-sm text-slate-500">
                            Simplia Servicios S.A.S. · RUC 1793224254001 · Versión {terms.version} · Vigente desde {effectiveDate}
                        </p>
                    </header>

                    <div className="space-y-5 text-[15px] leading-7">
                        {blocks.map((block, index) => {
                            if (block.type === "heading") {
                                const Tag = block.level <= 1 ? "h2" : "h3";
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
                        <p>La versión aceptada por cada cliente se conserva como evidencia dentro de su checkout.</p>
                    </footer>
                </article>
            )}
        </div>
    );
};

export default TermsPage;
