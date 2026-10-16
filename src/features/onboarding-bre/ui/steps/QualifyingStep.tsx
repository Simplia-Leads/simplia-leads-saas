import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { emptyQualifyingTree, validateQualifyingTree, type QualifyingTree } from "@/domain/bre/qualifyingTree";
import { collectQualifyingWarnings, qualifyingQuestionNumbering } from "@/domain/bre/qualifyingWarnings";
import { enumerateQualifyingRoutes } from "@/domain/bre/qualifyingRoutes";
import { WhatsAppChatPreview } from "@/shared/ui/onboarding/examples/WhatsAppChatPreview";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { projectKey, LoadingOverlay, toSpanishError } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { useStepDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { StepFrame, draftStateOf } from "@/features/onboarding-bre/ui/shared/StepFrame";
import { GuidedQualifyingEditor } from "@/features/onboarding-bre/ui/steps/qualifying/GuidedQualifyingEditor";

const QUALIFYING_EXAMPLE = (
    <WhatsAppChatPreview
        caption="Las opciones salen numeradas: el cliente puede responder «2» o escribirlo con sus palabras."
        messages={[
            { from: "client", text: "Hola, quiero agendar una cita" },
            { from: "bot", text: "¡Con gusto! ¿Qué servicio te interesa?\n1. Limpieza dental\n2. Ortodoncia\n3. Implantes" },
            { from: "client", text: "2" },
            { from: "bot", text: "Perfecto, ortodoncia. ¿Es para ti o para otra persona?" },
        ]}
    />
);

export const QualifyingStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const draft = useStepDraft<QualifyingTree>(project.id, "qualifying", project.qualifyingTree || emptyQualifyingTree());
    const tree = draft.value;
    const [errors, setErrors] = useState<string[]>([]);
    const numbering = useMemo(() => qualifyingQuestionNumbering(tree.questions), [tree.questions]);
    const warnings = useMemo(() => collectQualifyingWarnings(tree), [tree]);

    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveQualifyingTree(project.id, tree),
        onSuccess: (updated) => {
            draft.markSaved();
            queryClient.setQueryData(projectKey(project.id), updated);
            toast.success(tree.config.enabled
                ? "Preguntas guardadas. Ahora elige qué quieres lograr."
                : "Seguimos sin preguntas antes de agendar. Ahora elige qué quieres lograr.");
            onSaved();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });

    const submit = () => {
        const nextErrors = validateQualifyingTree(tree);
        setErrors(nextErrors);
        if (nextErrors.length === 0) mutation.mutate();
    };

    return (
        <StepFrame draft={draftStateOf(draft)} exampleSlot={QUALIFYING_EXAMPLE} wide>
            <div className="space-y-5">
                {mutation.isPending && <LoadingOverlay />}
                <p className="text-sm text-muted-foreground">
                    Cada respuesta decide la siguiente pregunta, si el cliente pasa a agendar o si no aplica. Solo se hacen
                    las preguntas del camino que eligió el cliente. Para pedir nombre, teléfono o correo usa el paso
                    «Datos que pedirá».
                </p>

                {errors.length > 0 && (
                    <Alert variant="destructive">
                        <AlertDescription>
                            <ul className="list-disc space-y-1 pl-4">
                                {errors.map((error) => <li key={error}>{error}</li>)}
                            </ul>
                        </AlertDescription>
                    </Alert>
                )}

                {warnings.length > 0 && (
                    <Alert className="border-amber-200 bg-amber-50 text-amber-900">
                        <AlertTitle>Avisos: esto no impide guardar, pero revísalo</AlertTitle>
                        <AlertDescription>
                            <ul className="list-disc space-y-1 pl-4">
                                {warnings.map((warning) => <li key={warning.id}>{warning.message}</li>)}
                            </ul>
                        </AlertDescription>
                    </Alert>
                )}

                <GuidedQualifyingEditor
                    value={tree}
                    onChange={draft.setValue}
                    catalogItemNames={(project.catalog?.items || []).map((item) => item.name).filter(Boolean)}
                    objective={project.operationalObjective?.objective}
                    numbering={numbering}
                    warnings={warnings}
                    routePreviews={enumerateQualifyingRoutes(tree)}
                    disabled={mutation.isPending}
                />

                <div className="flex justify-end">
                    <Button size="lg" className="min-h-12" disabled={mutation.isPending} onClick={submit}>
                        {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        {tree.config.enabled ? "Guardar mis preguntas" : "Seguir sin preguntas"}
                    </Button>
                </div>
            </div>
        </StepFrame>
    );
};
