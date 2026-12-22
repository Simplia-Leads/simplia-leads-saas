import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { emptyInternalBusinessData } from "@/domain/business/internalBusinessData";
import { type InternalBusinessDataV1, type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { INTERNAL_INFO_SEALS, validateInternalBusinessData } from "@/features/onboarding-bre/model/onboardingBreModel";
import { projectKey, LoadingOverlay, toSpanishError } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { useStepDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { useSubStep } from "@/features/onboarding-bre/ui/shared/useSubStep";
import { StepFrame, draftStateOf } from "@/features/onboarding-bre/ui/shared/StepFrame";
import { SALES_NUMBERS_SUB_STEPS, SalesNumbersEditor, salesNumbersSubStepHasError } from "@/shared/ui/onboarding/SalesNumbersEditor";

const SUB_STEPS = SALES_NUMBERS_SUB_STEPS;

export const InternalStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const draft = useStepDraft<InternalBusinessDataV1>(project.id, "internal", project.internalData || emptyInternalBusinessData());
    const data = draft.value;
    const sub = useSubStep(SUB_STEPS);
    const [errors, setErrors] = useState<Record<string, string>>({});
    // El intento de finalize_base_context ya NO vive aquí: corre en segundo
    // plano en ProjectWizard sin importar en qué paso esté el usuario.
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveInternalData(project.id, data),
        onSuccess: (updated) => {
            draft.markSaved();
            queryClient.setQueryData(projectKey(project.id), updated);
            queryClient.invalidateQueries({ queryKey: ["onboarding-bre", "projects"] });
            toast.success(updated.status === "scraping"
                ? "Números guardados. Puedes seguir con lo que vendes mientras terminamos de leer tu información."
                : "Números guardados. Continuamos con lo que vendes.");
            onSaved();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const submit = () => {
        const nextErrors = validateInternalBusinessData(data);
        setErrors(nextErrors as Record<string, string>);
        if (Object.keys(nextErrors).length === 0) {
            mutation.mutate();
            return;
        }
        const firstWithError = SUB_STEPS.find((key) => salesNumbersSubStepHasError(key, nextErrors));
        if (firstWithError) sub.go(firstWithError);
    };

    return (
        <StepFrame draft={draftStateOf(draft)}>
            {mutation.isPending && <LoadingOverlay />}
            <SalesNumbersEditor
                data={data}
                onChange={draft.setValue}
                errors={errors}
                sub={sub.current}
                onSubChange={sub.go}
                infoSeals={INTERNAL_INFO_SEALS}
                finalAction={(
                    <Button size="lg" disabled={mutation.isPending} onClick={submit} className="min-h-12">
                        {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        Guardar mis números
                    </Button>
                )}
            />
        </StepFrame>
    );
};
