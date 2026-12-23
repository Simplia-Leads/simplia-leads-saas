import type { EditableTermsDocument } from "@/domain/legal/termsEditor";
import { ContractTermsArticle } from "@/shared/ui/legal/ContractTermsArticle";
import { SqlTermsDocumentBody } from "@/shared/ui/legal/SqlTermsDialog";

interface TermsDocumentPreviewProps {
    document: Pick<EditableTermsDocument, "code" | "surface">;
    title: string;
    version: string;
    contentMd: string;
    effectiveAt: string | null;
}

/**
 * El documento tal como lo verá el cliente, con el MISMO componente de la pantalla real: el contrato del checkout
 * (`ContractTermsArticle`), el cuadro de SQL calificado (`SqlTermsDocumentBody`) o el texto del registro de la prueba.
 */
export const TermsDocumentPreview = ({ document, title, version, contentMd, effectiveAt }: TermsDocumentPreviewProps) => {
    if (document.surface === "contract") {
        return <ContractTermsArticle title={title} contentMd={contentMd} effectiveAt={effectiveAt} />;
    }
    if (document.surface === "sql") {
        return <SqlTermsDocumentBody document={{ code: document.code, version, title, contentMd, effectiveAt }} />;
    }
    // El registro de la prueba (src/pages/Register.tsx) muestra el texto tal cual, sin formato, en una caja con
    // desplazamiento sobre la casilla «Acepto». Aquí sin el alto máximo, para leerlo entero.
    return (
        <div className="mx-auto my-6 max-w-xl rounded-xl border bg-white p-4">
            <p className="mb-2 text-xs font-medium text-muted-foreground">
                Así aparece en el registro de la prueba gratuita: texto sin formato, en una caja con desplazamiento.
            </p>
            <div className="rounded-xl border bg-muted/35 p-4">
                <div className="whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">{contentMd}</div>
                <p className="mt-4 text-sm leading-relaxed">☐ Acepto {title}, incluida la conservación limitada del fingerprint antifraude…</p>
            </div>
        </div>
    );
};
