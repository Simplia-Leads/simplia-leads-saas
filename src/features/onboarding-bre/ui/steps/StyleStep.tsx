import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, FileText, Loader2, Save, Smile, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type BreStylePreferenceV1, type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { EMOJI_MODE_OPTIONS, OPERATIONAL_INFO_SEALS, validateStylePreference } from "@/features/onboarding-bre/model/onboardingBreModel";
import { projectKey, LoadingOverlay, SelectableOptionCard, toSpanishError, InfoSeal } from "@/features/onboarding-bre/ui/shared/wizardShared";

export const StyleStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const [stylePreference, setStylePreference] = useState<BreStylePreferenceV1>(project.stylePreference || { emojiMode: "moderate" });
    const [errors, setErrors] = useState<string[]>([]);
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveStylePreference({ projectId: project.id, stylePreference }),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(project.id), updated);
            toast.success("Preferencia de estilo guardada");
            onSaved();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const submit = () => {
        const nextErrors = validateStylePreference(stylePreference);
        setErrors(nextErrors);
        if (!nextErrors.length) mutation.mutate();
    };
    return (
        <div className="space-y-6">
            {mutation.isPending && <LoadingOverlay />}
            <div><h2 className="text-2xl font-bold">Preferencia de emojis</h2><p className="mt-1 text-muted-foreground">Esta decisión afecta la redacción de plantillas, no la estructura de datos.</p></div>
            <Card className="shadow-card animate-fade-in"><CardHeader><div className="flex items-start justify-between"><div><CardTitle>Estilo final</CardTitle><CardDescription>Tu asistente usará esta preferencia en todos sus mensajes.</CardDescription></div><InfoSeal info={OPERATIONAL_INFO_SEALS.stylePreference} /></div></CardHeader><CardContent className="grid gap-3 md:grid-cols-3">{EMOJI_MODE_OPTIONS.map((option) => <SelectableOptionCard key={option.value} selected={stylePreference.emojiMode === option.value} icon={option.value === "moderate" ? Smile : option.value === "none" ? FileText : Sparkles} label={option.label} description={option.description} onClick={() => setStylePreference({ emojiMode: option.value })} />)}</CardContent></Card>
            {errors.length > 0 && <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>Revisa el estilo</AlertTitle><AlertDescription>{errors.join(" ")}</AlertDescription></Alert>}
            <div className="flex justify-end"><Button size="lg" disabled={mutation.isPending} onClick={submit}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Guardar estilo</Button></div>
        </div>
    );
};
