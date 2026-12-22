import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, RefreshCw, Save } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { type BreOperationalObjective, type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { OPERATIONAL_INFO_SEALS } from "@/features/onboarding-bre/model/onboardingBreModel";
import { projectKey, LoadingOverlay, toSpanishError, InfoSeal } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { useStepDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { OBJECTIVE_CHOICES, ObjectiveOptionCards } from "@/shared/ui/onboarding/ObjectiveOptions";
import { StepFrame, draftStateOf } from "@/features/onboarding-bre/ui/shared/StepFrame";

export const ObjectiveStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: (objective: BreOperationalObjective) => void }) => {
    const queryClient = useQueryClient();
    const draft = useStepDraft<BreOperationalObjective>(project.id, "objective", project.operationalObjective?.objective || "appointments");
    const objective = draft.value;
    // "Objetivo" (y todo lo que sigue) sí necesita el contexto base cerrado de
    // verdad — a diferencia de Catálogo/Preguntas filtro, esto SÍ lee
    // context_fields para compilar el prompt. Mientras no esté listo, en vez
    // de dejar que el guardado falle con un error genérico del servidor,
    // explicamos la causa real y ofrecemos actualizar en vez de adivinar.
    const baseContextPending = !project.completionEvent;
    const pendingReason = !project.internalData
        ? "Aún falta guardar «Tus números de venta»."
        : project.dynamicQuestions.length > 0
            ? "Aún faltan respuestas en «Revisa lo que encontramos»."
            : project.status === "scraping"
                ? "Todavía estamos leyendo tu web y tus redes en segundo plano."
                : "Estamos terminando de preparar la información de tu negocio; suele tardar solo unos segundos.";
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveOperationalObjective({
            projectId: project.id,
            objective,
            calendarEmail: null,
            locationTerm: objective === "appointments" ? "sedes" : null,
        }),
        onSuccess: (updated) => {
            draft.markSaved();
            queryClient.setQueryData(projectKey(project.id), updated);
            toast.success("Objetivo guardado");
            onSaved(objective);
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const selected = OBJECTIVE_CHOICES.find((option) => option.value === objective);
    return (
        <StepFrame draft={draftStateOf(draft)}>
            <div className="space-y-5">
                {mutation.isPending && <LoadingOverlay />}
                {baseContextPending && (
                    <Alert>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <AlertTitle>Todavía no puedes guardar este paso</AlertTitle>
                        <AlertDescription className="space-y-2">
                            <p>{pendingReason} Este paso necesita la información de tu negocio completa; mientras tanto puedes seguir con «Qué vendes» o «Qué preguntar antes».</p>
                            <Button type="button" variant="outline" size="sm" onClick={() => queryClient.invalidateQueries({ queryKey: projectKey(project.id) })}>
                                <RefreshCw className="mr-2 h-4 w-4" />Actualizar
                            </Button>
                        </AlertDescription>
                    </Alert>
                )}
                <div className="flex items-center justify-end"><InfoSeal info={OPERATIONAL_INFO_SEALS.objective} /></div>
                <ObjectiveOptionCards value={objective} onSelect={draft.setValue} />
                {selected && <p className="text-sm text-muted-foreground">{selected.next}</p>}
                <div className="flex flex-col items-end gap-2">
                    <Button size="lg" className="min-h-12" disabled={mutation.isPending || baseContextPending} onClick={() => mutation.mutate()}>
                        {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        Elegir {selected?.label.toLowerCase()}
                    </Button>
                    {baseContextPending && <p className="text-sm text-muted-foreground" role="status">Se habilita cuando la información de tu negocio esté lista.</p>}
                </div>
            </div>
        </StepFrame>
    );
};
