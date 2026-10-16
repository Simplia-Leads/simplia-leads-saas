import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { CATALOG_DEFAULT_LIMITS, validateCatalogItems, type CatalogItem } from "@/domain/bre/catalog";
import { CatalogEditor } from "@/shared/ui/catalog/CatalogEditor";
import { CatalogItemExample } from "@/shared/ui/onboarding/examples/CatalogItemExample";
import { SubStepNav } from "@/shared/ui/onboarding/SubStepNav";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { projectKey, LoadingOverlay, toSpanishError } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { useStepDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { useSubStep } from "@/features/onboarding-bre/ui/shared/useSubStep";
import { StepFrame, draftStateOf } from "@/features/onboarding-bre/ui/shared/StepFrame";
import { OnboardingCatalogItems } from "@/features/onboarding-bre/ui/steps/catalog/OnboardingCatalogItems";

const SUB_STEPS = ["fichas", "documentos"] as const;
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

    return (
        <StepFrame draft={draftStateOf(draft)} exampleSlot={<CatalogItemExample />} wide>
            <div className="space-y-4">
                {saveMutation.isPending && <LoadingOverlay />}
                <SubStepNav
                    current={sub.current}
                    onSelect={(key) => sub.go(key as (typeof SUB_STEPS)[number])}
                    items={[
                        { key: "fichas", label: "Tus productos y servicios", done: items.length > 0, error: errors.length > 0 },
                        { key: "documentos", label: "Documentos (opcional)", done: documents.length > 0 },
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

                {sub.current === "fichas" ? (
                    <OnboardingCatalogItems
                        items={items}
                        maxItems={(project.catalog?.limits || CATALOG_DEFAULT_LIMITS).maxCatalogItems}
                        disabled={saveMutation.isPending}
                        onChange={draft.setValue}
                    />
                ) : (
                    <CatalogEditor {...editorProps} section="documents" />
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                    {sub.current === "fichas" ? (
                        <Button type="button" variant="outline" onClick={() => sub.go("documentos")} className="min-h-11">
                            Subir documentos (opcional) <ChevronRight className="ml-1 h-4 w-4" />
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
            </div>
        </StepFrame>
    );
};
