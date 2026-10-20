import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BadgeDollarSign, ChevronLeft, ChevronRight, ListChecks, Loader2, MessageCircleQuestion, Save, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { CATALOG_DEFAULT_LIMITS, validateCatalogItems, type CatalogItem } from "@/domain/bre/catalog";
import { CatalogEditor } from "@/shared/ui/catalog/CatalogEditor";
import { SubStepNav } from "@/shared/ui/onboarding/SubStepNav";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { projectKey, LoadingOverlay, toSpanishError } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { useStepDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { useSubStep } from "@/features/onboarding-bre/ui/shared/useSubStep";
import { StepFrame, draftStateOf } from "@/features/onboarding-bre/ui/shared/StepFrame";
import { CatalogConversationPreview } from "@/features/onboarding-bre/ui/steps/catalog/CatalogConversationPreview";
import { OnboardingCatalogItems } from "@/features/onboarding-bre/ui/steps/catalog/OnboardingCatalogItems";

const SUB_STEPS = ["como_funciona", "fichas", "documentos"] as const;
const NO_ITEMS: CatalogItem[] = [];

export const CatalogStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const draft = useStepDraft<CatalogItem[]>(project.id, "catalog", project.catalog?.items || NO_ITEMS);
    const items = draft.value;
    const sub = useSubStep(SUB_STEPS);
    const [errors, setErrors] = useState<string[]>([]);
    const [uploadingFileName, setUploadingFileName] = useState<string | null>(null);
    const [deletingDocumentId, setDeletingDocumentId] = useState<string | null>(null);

    const applyProject = (updated: OnboardingBreProjectV1) => {
        queryClient.setQueryData(projectKey(project.id), updated);
    };

    // Mientras haya documentos indexándose se refresca solo: la ingesta corre en
    // un worker aparte y el negocio no debería tener que recargar para verlo.
    const documents = project.catalog?.documents || [];
    const hasPendingDocuments = documents.some(
        (document) => document.status === "queued" || document.status === "processing" || document.status === "uploaded",
    );
    useEffect(() => {
        if (!hasPendingDocuments) return;
        const timer = window.setInterval(() => {
            queryClient.invalidateQueries({ queryKey: projectKey(project.id) });
        }, 5000);
        return () => window.clearInterval(timer);
    }, [hasPendingDocuments, project.id, queryClient]);

    const uploadMutation = useMutation({
        mutationFn: (file: File) => onboardingBreApiClient.uploadCatalogDocument(project.id, file),
        onMutate: (file: File) => setUploadingFileName(file.name),
        onSuccess: (updated) => {
            applyProject(updated);
            toast.success("Documento subido. Lo estamos indexando.");
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
        onSettled: () => setUploadingFileName(null),
    });

    const deleteMutation = useMutation({
        mutationFn: (documentId: string) => onboardingBreApiClient.deleteCatalogDocument(project.id, documentId),
        onMutate: (documentId: string) => setDeletingDocumentId(documentId),
        onSuccess: (updated) => {
            applyProject(updated);
            toast.success("Documento eliminado.");
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
        onSettled: () => setDeletingDocumentId(null),
    });

    const saveMutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveCatalogItems(project.id, items),
        onSuccess: (updated) => {
            draft.markSaved();
            applyProject(updated);
            toast.success("Productos guardados. Continuamos con lo que preguntará tu asistente.");
            onSaved();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });

    const submit = () => {
        const nextErrors = validateCatalogItems(items, project.catalog?.limits);
        setErrors(nextErrors);
        if (nextErrors.length === 0) saveMutation.mutate();
        else sub.go("fichas");
    };

    const editorProps = {
        items,
        onItemsChange: draft.setValue,
        documents,
        limits: project.catalog?.limits || CATALOG_DEFAULT_LIMITS,
        usage: project.catalog?.usage || { files: 0, totalBytes: 0, chunks: 0 },
        onUpload: (file: File) => uploadMutation.mutate(file),
        onDeleteDocument: (documentId: string) => deleteMutation.mutate(documentId),
        uploadingFileName,
        deletingDocumentId,
        disabled: saveMutation.isPending,
    };

    // Una sola fila de botones para los dos sub-pasos que la usan: en "fichas"
    // vive dentro de la columna de edición y en "documentos", que ocupa todo el
    // ancho, debajo del editor.
    const navRow = (
        <div className="flex flex-wrap items-center justify-between gap-3">
            {sub.current === "fichas" ? (
                <Button type="button" variant="outline" onClick={() => sub.go("documentos")} className="min-h-11">
                    Tengo una lista: subir documento <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
            ) : (
                <Button type="button" variant="outline" onClick={() => sub.go("fichas")} className="min-h-11">
                    <ChevronLeft className="mr-1 h-4 w-4" />Volver a mis productos
                </Button>
            )}
            <Button size="lg" disabled={saveMutation.isPending} onClick={submit} className="min-h-12">
                {saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Guardar lo que vendo
            </Button>
        </div>
    );

    return (
        <StepFrame draft={draftStateOf(draft)} showExample={false} wide>
            <div className="space-y-4">
                {saveMutation.isPending && <LoadingOverlay />}
                <SubStepNav
                    current={sub.current}
                    onSelect={(key) => sub.go(key as (typeof SUB_STEPS)[number])}
                    items={[
                        { key: "como_funciona", label: "Cómo funciona", done: sub.current !== "como_funciona" },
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

                {sub.current === "como_funciona" ? (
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
                                <Button type="button" size="lg" className="min-h-12" onClick={() => sub.go("fichas")}>
                                    {items.length ? "Revisar mis productos y servicios" : "Sí, agregar lo que vendo"}<ChevronRight className="ml-2 h-4 w-4" />
                                </Button>
                                <Button type="button" size="lg" variant="outline" className="min-h-12" disabled={saveMutation.isPending} onClick={submit}>
                                    {items.length ? "Continuar con estas fichas" : "No lo necesito por ahora"}
                                </Button>
                            </div>
                        </div>
                        <CatalogConversationPreview items={items} businessName={project.name} />
                    </div>
                ) : sub.current === "fichas" ? (
                    // Los botones van dentro de la columna de las fichas: al
                    // colgar de la grilla quedaban debajo de la vista previa
                    // del chat, muy abajo cuando todo se apila en una columna.
                    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,380px)]">
                        <div className="min-w-0 space-y-5">
                            <OnboardingCatalogItems
                                items={items}
                                maxItems={(project.catalog?.limits || CATALOG_DEFAULT_LIMITS).maxCatalogItems}
                                disabled={saveMutation.isPending}
                                onChange={draft.setValue}
                            />
                            {navRow}
                        </div>
                        <CatalogConversationPreview items={items} businessName={project.name} />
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

                {sub.current === "documentos" && navRow}
            </div>
        </StepFrame>
    );
};
