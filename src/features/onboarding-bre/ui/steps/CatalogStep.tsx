import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CATALOG_DEFAULT_LIMITS, validateCatalogItems, type CatalogItem } from "@/domain/bre/catalog";
import { type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { projectKey, LoadingOverlay, toSpanishError } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { useStepDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { useSubStep } from "@/features/onboarding-bre/ui/shared/useSubStep";
import { StepFrame, draftStateOf } from "@/features/onboarding-bre/ui/shared/StepFrame";
import { CATALOG_SUB_STEPS, CatalogWorkspace } from "@/shared/ui/catalog/CatalogWorkspace";

const SUB_STEPS = CATALOG_SUB_STEPS;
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

    return (
        <StepFrame draft={draftStateOf(draft)} showExample={false} wide>
            {saveMutation.isPending && <LoadingOverlay />}
            <CatalogWorkspace
                items={items}
                onItemsChange={draft.setValue}
                documents={documents}
                limits={project.catalog?.limits || CATALOG_DEFAULT_LIMITS}
                usage={project.catalog?.usage || { files: 0, totalBytes: 0, chunks: 0 }}
                onUpload={(file) => uploadMutation.mutate(file)}
                onDeleteDocument={(documentId) => deleteMutation.mutate(documentId)}
                uploadingFileName={uploadingFileName}
                deletingDocumentId={deletingDocumentId}
                errors={errors}
                sub={sub.current}
                onSubChange={sub.go}
                saving={saveMutation.isPending}
                onSubmit={submit}
                businessName={project.name}
            />
        </StepFrame>
    );
};
