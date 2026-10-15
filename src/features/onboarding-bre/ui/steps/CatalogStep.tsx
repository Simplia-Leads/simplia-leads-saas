import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { CATALOG_DEFAULT_LIMITS, validateCatalogItems, type CatalogItem } from "@/domain/bre/catalog";
import { CatalogEditor } from "@/shared/ui/catalog/CatalogEditor";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { projectKey, LoadingOverlay, toSpanishError } from "@/features/onboarding-bre/ui/shared/wizardShared";

export const CatalogStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const [items, setItems] = useState<CatalogItem[]>(project.catalog?.items || []);
    const [errors, setErrors] = useState<string[]>([]);
    const [uploadingFileName, setUploadingFileName] = useState<string | null>(null);
    const [deletingDocumentId, setDeletingDocumentId] = useState<string | null>(null);

    const applyProject = (updated: OnboardingBreProjectV1) => {
        queryClient.setQueryData(projectKey(project.id), updated);
    };

    // Mientras haya documentos indexándose se refresca solo: la ingesta corre en
    // un worker aparte y el negocio no debería tener que recargar para verlo.
    const hasPendingDocuments = (project.catalog?.documents || []).some(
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
            applyProject(updated);
            toast.success("Catálogo guardado. Continuamos con las preguntas filtro.");
            onSaved();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });

    const submit = () => {
        const nextErrors = validateCatalogItems(items, project.catalog?.limits);
        setErrors(nextErrors);
        if (nextErrors.length === 0) saveMutation.mutate();
    };

    return (
        <div className="space-y-6">
            {saveMutation.isPending && <LoadingOverlay />}
            <div>
                <h2 className="text-2xl font-bold">Productos y servicios</h2>
                <p className="mt-1 text-muted-foreground">
                    Aquí le dices al asistente qué vendes. Usa el catálogo para responder consultas sobre productos,
                    servicios, precios y condiciones cuando el lead las hace; no envía toda la lista automáticamente
                    ni sustituye las preguntas filtro. Si un detalle no está confirmado, no debe inventarlo.
                </p>
            </div>

            {errors.length > 0 && (
                <Alert variant="destructive">
                    <AlertDescription>
                        <ul className="list-disc space-y-1 pl-4">
                            {errors.map((error) => <li key={error}>{error}</li>)}
                        </ul>
                    </AlertDescription>
                </Alert>
            )}

            <CatalogEditor
                items={items}
                onItemsChange={setItems}
                documents={project.catalog?.documents || []}
                limits={project.catalog?.limits || CATALOG_DEFAULT_LIMITS}
                usage={project.catalog?.usage || { files: 0, totalBytes: 0, chunks: 0 }}
                onUpload={(file) => uploadMutation.mutate(file)}
                onDeleteDocument={(documentId) => deleteMutation.mutate(documentId)}
                uploadingFileName={uploadingFileName}
                deletingDocumentId={deletingDocumentId}
                disabled={saveMutation.isPending}
            />

            <div className="flex justify-end">
                <Button size="lg" disabled={saveMutation.isPending} onClick={submit}>
                    {saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Guardar y continuar a preguntas filtro
                </Button>
            </div>
        </div>
    );
};
