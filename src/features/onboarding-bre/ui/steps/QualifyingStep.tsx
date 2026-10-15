import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { emptyQualifyingTree, validateQualifyingTree, type QualifyingTree } from "@/domain/bre/qualifyingTree";
import { collectQualifyingWarnings, qualifyingQuestionNumbering } from "@/domain/bre/qualifyingWarnings";
import { enumerateQualifyingRoutes } from "@/domain/bre/qualifyingRoutes";
import { QualifyingTreeEditor } from "@/shared/ui/qualifying/QualifyingTreeEditor";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { projectKey, LoadingOverlay, toSpanishError } from "@/features/onboarding-bre/ui/shared/wizardShared";

export const QualifyingStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const [tree, setTree] = useState<QualifyingTree>(project.qualifyingTree || emptyQualifyingTree());
    const [errors, setErrors] = useState<string[]>([]);
    const numbering = useMemo(() => qualifyingQuestionNumbering(tree.questions), [tree.questions]);
    const warnings = useMemo(() => collectQualifyingWarnings(tree), [tree]);

    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveQualifyingTree(project.id, tree),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(project.id), updated);
            toast.success(tree.config.enabled
                ? "Preguntas filtro guardadas. Continuamos al objetivo operativo."
                : "Continuamos al objetivo operativo sin preguntas filtro.");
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
        <div className="space-y-6">
            {mutation.isPending && <LoadingOverlay />}
            <div>
                <h2 className="text-2xl font-bold">Preguntas filtro</h2>
                <p className="mt-1 text-muted-foreground">
                    Este árbol califica al lead antes de agendar: cada respuesta decide la siguiente pregunta, si
                    continúa a la agenda o si no aplica. Solo se recorren las preguntas de la rama elegida. Para
                    pedir nombre, teléfono, correo u otros datos personales, usa «Datos del lead».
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

            <QualifyingTreeEditor
                value={tree}
                onChange={setTree}
                catalogItemNames={(project.catalog?.items || []).map((item) => item.name).filter(Boolean)}
                numbering={numbering}
                warnings={warnings}
                routePreviews={enumerateQualifyingRoutes(tree)}
                disabled={mutation.isPending}
            />

            <div className="flex justify-end">
                <Button size="lg" disabled={mutation.isPending} onClick={submit}>
                    {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Guardar y continuar a objetivo
                </Button>
            </div>
        </div>
    );
};
