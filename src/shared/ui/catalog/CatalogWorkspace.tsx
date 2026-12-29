import type { ReactNode } from "react";
import { BadgeDollarSign, ChevronLeft, ChevronRight, ListChecks, Loader2, MessageCircleQuestion, Save, ShieldCheck } from "lucide-react";
import type { CatalogItem, CatalogLimits } from "@/domain/bre/catalog";
import { CatalogEditor, type CatalogEditorDocument } from "@/shared/ui/catalog/CatalogEditor";
import { CatalogConversationPreview } from "@/shared/ui/catalog/CatalogConversationPreview";
import { OnboardingCatalogItems } from "@/shared/ui/catalog/OnboardingCatalogItems";
import { SubStepNav } from "@/shared/ui/onboarding/SubStepNav";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

/**
 * «Qué vendes» (en la app, «Productos»): los tres pasos (cómo funciona, tus productos y servicios, importar un
 * documento) con la vista previa de chat. Es el mismo componente en el onboarding y en Ajustes del asistente
 * (Bloque 6, 2026-12-21). Quien lo usa pone el estado, guarda y dice qué paso está abierto.
 */
export const CATALOG_SUB_STEPS = ["como_funciona", "fichas", "documentos"] as const;
export type CatalogSubStep = (typeof CATALOG_SUB_STEPS)[number];


export const CatalogWorkspace = ({
    items, onItemsChange, documents, limits, usage, onUpload, onDeleteDocument, uploadingFileName, deletingDocumentId,
    errors, sub, onSubChange, saving, onSubmit, saveLabel = "Guardar lo que vendo", continueLabel = (hasItems) => (hasItems ? "Continuar con estas fichas" : "No lo necesito por ahora"),
    businessName, afterContent,
}: {
    items: CatalogItem[];
    onItemsChange: (items: CatalogItem[]) => void;
    documents: CatalogEditorDocument[];
    limits: CatalogLimits;
    usage: { files: number; totalBytes: number };
    onUpload: (file: File) => void;
    onDeleteDocument: (documentId: string) => void;
    uploadingFileName: string | null;
    deletingDocumentId: string | null;
    errors: string[];
    sub: CatalogSubStep;
    onSubChange: (next: CatalogSubStep) => void;
    saving: boolean;
    onSubmit: () => void;
    saveLabel?: string;
    continueLabel?: (hasItems: boolean) => string;
    businessName?: string;
    afterContent?: ReactNode;
}) => {
    const editorProps = {
        items,
        onItemsChange,
        documents,
        limits,
        usage,
        onUpload,
        onDeleteDocument,
        uploadingFileName,
        deletingDocumentId,
        disabled: saving,
    };

    // Una sola fila de botones para los dos sub-pasos que la usan: en "fichas"
    // vive dentro de la columna de edición y en "documentos", que ocupa todo el
    // ancho, debajo del editor.
    const navRow = (
        <div className="flex flex-wrap items-center justify-between gap-3">
            {sub === "fichas" ? (
                <Button type="button" variant="outline" onClick={() => onSubChange("documentos")} className="min-h-11">
                    Tengo una lista: subir documento <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
            ) : (
                <Button type="button" variant="outline" onClick={() => onSubChange("fichas")} className="min-h-11">
                    <ChevronLeft className="mr-1 h-4 w-4" />Volver a mis productos
                </Button>
            )}
            <Button size="lg" disabled={saving} onClick={onSubmit} className="min-h-12">
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                {saveLabel}
            </Button>
        </div>
    );


    return (
            <div className="space-y-4">
                <SubStepNav
                    current={sub}
                    onSelect={(key) => onSubChange(key as CatalogSubStep)}
                    items={[
                        { key: "como_funciona", label: "Cómo funciona", done: sub !== "como_funciona" },
                        { key: "fichas", label: "Tus productos y servicios", done: items.length > 0, error: errors.length > 0 },
                        { key: "documentos", label: "Importar un documento (opcional)", done: documents.length > 0 },
                    ]}
                />

                {errors.length > 0 && (
                    <Alert variant="destructive">
                        <AlertDescription>
                            <ul className="list-disc space-y-1 pl-4">
                                {errors.map((error) => <li key={error}>{error}</li>)}
                            </ul>
                        </AlertDescription>
                    </Alert>
                )}

                {sub === "como_funciona" ? (
                    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,380px)]">
                        <div className="space-y-4">
                            <Card className="border-primary/20 shadow-card">
                                <CardContent className="space-y-5 p-5 sm:p-6">
                                    <div className="space-y-2">
                                        <p className="text-xs font-bold uppercase tracking-[0.08em] text-primary">Antes de agregar información</p>
                                        <h2 className="font-display text-xl font-bold leading-tight text-[#071D4F]">¿Tus clientes preguntan qué ofreces, cuánto cuesta o qué incluye?</h2>
                                        <p className="text-sm leading-6 text-muted-foreground">
                                            Al registrar tus productos y servicios, tu asistente puede presentar todo lo que vendes y responder consultas específicas con los datos que tú confirmaste.
                                        </p>
                                    </div>

                                    <div className="grid gap-3 sm:grid-cols-3">
                                        {[
                                            { icon: ListChecks, title: "Qué ofreces", text: "Nombra todos los productos y servicios registrados." },
                                            { icon: BadgeDollarSign, title: "Precio y detalle", text: "Responde con esos datos cuando estén disponibles." },
                                            { icon: ShieldCheck, title: "Sin inventar", text: "Si falta información, no presenta un dato como confirmado." },
                                        ].map(({ icon: Icon, title, text }) => (
                                            <div key={title} className="rounded-xl bg-muted/60 p-3">
                                                <Icon className="mb-2 h-5 w-5 text-primary" aria-hidden />
                                                <p className="text-sm font-semibold text-[#071D4F]">{title}</p>
                                                <p className="mt-1 text-xs leading-5 text-muted-foreground">{text}</p>
                                            </div>
                                        ))}
                                    </div>
                                </CardContent>
                            </Card>

                            <div className="flex gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm leading-6 text-muted-foreground">
                                <MessageCircleQuestion className="mt-0.5 h-5 w-5 flex-none text-primary" aria-hidden />
                                <p><strong className="text-[#071D4F]">Te recomendamos agregar</strong> primero lo que más vendes, lo que tiene precios definidos y aquello por lo que tus clientes preguntan con mayor frecuencia.</p>
                            </div>

                            <div className="flex flex-wrap gap-3">
                                <Button type="button" size="lg" className="min-h-12" onClick={() => onSubChange("fichas")}>
                                    {items.length ? "Revisar mis productos y servicios" : "Sí, agregar lo que vendo"}<ChevronRight className="ml-2 h-4 w-4" />
                                </Button>
                                <Button type="button" size="lg" variant="outline" className="min-h-12" disabled={saving} onClick={onSubmit}>
                                    {continueLabel(items.length > 0)}
                                </Button>
                            </div>
                        </div>
                        <CatalogConversationPreview items={items} businessName={businessName} />
                    </div>
                ) : sub === "fichas" ? (
                    // Los botones van dentro de la columna de las fichas: al
                    // colgar de la grilla quedaban debajo de la vista previa
                    // del chat, muy abajo cuando todo se apila en una columna.
                    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,380px)]">
                        <div className="min-w-0 space-y-5">
                            <OnboardingCatalogItems
                                items={items}
                                maxItems={limits.maxCatalogItems}
                                disabled={saving}
                                onChange={onItemsChange}
                            />
                            {navRow}
                        </div>
                        <CatalogConversationPreview items={items} businessName={businessName} />
                    </div>
                ) : (
                    <CatalogEditor
                        {...editorProps}
                        section="documents"
                        documentsHeader={(
                            <div className="space-y-2">
                                <h3 className="text-base font-semibold text-[#071D4F]">¿Deseas subir un documento con tus productos y servicios?</h3>
                                <p className="text-sm leading-6 text-muted-foreground">
                                    Si ya tienes un catálogo, una lista de precios o fichas técnicas, súbelos para que el asistente consulte esa información cuando un cliente pida más detalles. Así no tienes que copiar todo manualmente.
                                </p>
                                <p className="text-xs leading-5 text-muted-foreground">
                                    Te recomendamos incluir nombres claros, descripciones, precios vigentes, requisitos y condiciones. El texto debe poder seleccionarse; una fotografía o un PDF escaneado no se puede leer correctamente.
                                </p>
                            </div>
                        )}
                    />
                )}

                {sub === "documentos" && navRow}
            </div>
    );
};
