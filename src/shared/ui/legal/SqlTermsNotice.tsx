import { useState } from "react";
import { CheckCircle2, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SqlTermsDocument } from "@/domain/legal/sqlTerms";
import { SqlTermsDialog } from "./SqlTermsDialog";

const formatDate = (iso: string) => new Intl.DateTimeFormat("es-EC", { dateStyle: "long" }).format(new Date(iso));

/**
 * Al final de «Qué preguntar antes» (onboarding y Configuración del asistente): dónde está SL-LEGAL-002 y que ya está
 * aceptado (decisión del dueño, 2026-12-22). No hay casilla ni registro por negocio: estar dentro de la app cuenta como
 * haber aceptado, y el propio documento lo dice en su §11. Guardar las preguntas nunca depende de esto.
 */
export const SqlTermsNotice = ({
    document, effectiveAt, isLoading, isError,
}: {
    document: SqlTermsDocument | null;
    /** `billing_settings.sql_rule.v3.effective_at`: desde cuándo se cuentan así los SQLs, igual para todos. */
    effectiveAt: string | null;
    isLoading?: boolean;
    isError?: boolean;
}) => {
    const [open, setOpen] = useState(false);
    if (isLoading) return null;

    return (
        <section
            aria-label="Términos y Condiciones de SQL calificado"
            className="flex flex-col gap-3 rounded-2xl border border-[#DFDDED] bg-white p-4 sm:flex-row sm:items-center sm:justify-between"
        >
            <div className="flex items-start gap-3">
                <ScrollText className="mt-0.5 h-5 w-5 flex-none text-[#773AFB]" aria-hidden="true" />
                <div className="space-y-1 text-sm">
                    <p className="font-semibold text-[#071D4F]">
                        Términos y Condiciones de SQL calificado
                        {document ? <span className="font-normal text-muted-foreground"> · Versión {document.version}</span> : null}
                    </p>
                    {isError || !document ? (
                        <p className="text-muted-foreground">
                            No pudimos cargar el documento en este momento. Siguen vigentes y aceptados; vuelve a intentarlo
                            más tarde para leerlo.
                        </p>
                    ) : (
                        <p className="text-muted-foreground">
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />Aceptados.
                            </span>{" "}
                            Forman parte de tus Términos y Condiciones de SimpliaLeads y definen cuándo un lead cuenta como SQL
                            calificado
                            {effectiveAt ? `. Rigen para tu negocio desde el ${formatDate(effectiveAt)}.` : "."}
                        </p>
                    )}
                </div>
            </div>
            {document && !isError ? (
                <Button type="button" variant="outline" className="min-h-11 flex-none" onClick={() => setOpen(true)}>
                    Leer documento
                </Button>
            ) : null}
            <SqlTermsDialog open={open} document={document} effectiveAt={effectiveAt} onOpenChange={setOpen} />
        </section>
    );
};
