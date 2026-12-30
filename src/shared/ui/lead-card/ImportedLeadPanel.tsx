import { useEffect, useState } from "react";
import { Check, Copy, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    formatImportedDate,
    importedLeadCopyText,
    importedLeadFields,
    type ImportedLeadDetails,
} from "@/domain/lead/importedLead";

interface ImportedLeadPanelProps {
    details: ImportedLeadDetails;
    /** En «Conversación», cuando el lead todavía no tiene mensajes: explica por qué no hay conversación. */
    showNotYetContacted?: boolean;
}

/**
 * Lo que se cargó al importar un lead (pedido del dueño, 2026-12-29): «Test importación» se abría vacío, porque un lead
 * importado no tiene mensajes ni ficha del asistente. Solo presentación: los datos llegan por props
 * (`importedLeadDetails`, src/domain/lead/importedLead.ts). Lo usan las tres ventanas de historial (Conversaciones,
 * Seguimiento y Calidad). Guarda: tests/features/importedLeadPanel.test.mjs.
 */
export const ImportedLeadPanel = ({ details, showNotYetContacted = false }: ImportedLeadPanelProps) => {
    const [copied, setCopied] = useState(false);
    useEffect(() => {
        if (!copied) return undefined;
        const timer = window.setTimeout(() => setCopied(false), 2000);
        return () => window.clearTimeout(timer);
    }, [copied]);
    const fields = importedLeadFields(details);

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(importedLeadCopyText(details));
            setCopied(true);
        } catch {
            setCopied(false);
        }
    };

    return (
        <section className="space-y-3 border-b px-4 py-4 sm:px-6" aria-label="Datos cargados al importar" data-testid="imported-lead-panel">
            {showNotYetContacted && (
                <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900" data-testid="imported-lead-not-contacted">
                    {details.importedAt ? `Este lead se importó el ${formatImportedDate(details.importedAt)}` : "Este lead se importó"} y
                    todavía no escribe por su canal. Esto es lo que se cargó:
                </p>
            )}
            <div className="flex items-center justify-between gap-2">
                <h4 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <FileSpreadsheet className="h-4 w-4 shrink-0 text-primary" />
                    Datos cargados al importar
                </h4>
                <Button type="button" size="sm" variant="outline" className="h-7 gap-1.5 text-xs" onClick={() => void copy()}>
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? "Copiado" : "Copiar datos"}
                </Button>
            </div>
            {fields.length > 0 && (
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                    {fields.map((field) => (
                        <div key={field.label} className="contents">
                            <dt className="text-muted-foreground">{field.label}</dt>
                            <dd className="break-words font-medium text-foreground">{field.value}</dd>
                        </div>
                    ))}
                </dl>
            )}
            <div className="space-y-1">
                <p className="text-xs font-semibold uppercase text-muted-foreground">Resumen del historial</p>
                {details.summary ? (
                    <p className="whitespace-pre-wrap break-words rounded-lg bg-muted/40 px-3 py-2 text-sm text-foreground">{details.summary}</p>
                ) : (
                    <p className="text-sm text-muted-foreground">No se cargó un resumen.</p>
                )}
            </div>
        </section>
    );
};
