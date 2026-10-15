import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, FileText, Loader2, Save, Smile, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { type BreStylePreferenceV1, type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { EMOJI_MODE_OPTIONS, OPERATIONAL_INFO_SEALS, validateStylePreference } from "@/features/onboarding-bre/model/onboardingBreModel";
import { projectKey, LoadingOverlay, SelectableOptionCard, toSpanishError, InfoSeal } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { useStepDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { StepFrame, draftStateOf } from "@/features/onboarding-bre/ui/shared/StepFrame";
import { EmojiStylePreview } from "@/shared/ui/onboarding/examples/EmojiStylePreview";

export const StyleStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const draft = useStepDraft<BreStylePreferenceV1>(project.id, "style", project.stylePreference || { emojiMode: "moderate" });
    const stylePreference = draft.value;
    const [errors, setErrors] = useState<string[]>([]);
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveStylePreference({ projectId: project.id, stylePreference }),
        onSuccess: (updated) => {
            draft.markSaved();
            queryClient.setQueryData(projectKey(project.id), updated);
            toast.success("Tono guardado");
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
        <StepFrame draft={draftStateOf(draft)} wide>
            <div className="space-y-5">
                {mutation.isPending && <LoadingOverlay />}
                <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-start">
                    <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-[#071D4F]">Elige una opción</p>
                            <InfoSeal info={OPERATIONAL_INFO_SEALS.stylePreference} />
                        </div>
                        <div className="grid gap-3" role="radiogroup" aria-label="Uso de emojis">
                            {EMOJI_MODE_OPTIONS.map((option) => (
                                <SelectableOptionCard
                                    key={option.value}
                                    selected={stylePreference.emojiMode === option.value}
                                    icon={option.value === "moderate" ? Smile : option.value === "none" ? FileText : Sparkles}
                                    label={option.label}
                                    description={option.description}
                                    onClick={() => draft.setValue({ emojiMode: option.value })}
                                />
                            ))}
                        </div>
                    </div>
                    <div className="space-y-2 lg:sticky lg:top-24">
                        <p className="text-sm font-semibold text-[#071D4F]">Así le escribiría a un cliente</p>
                        <EmojiStylePreview mode={stylePreference.emojiMode} />
                    </div>
                </div>
                {errors.length > 0 && <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>Revisa el estilo</AlertTitle><AlertDescription>{errors.join(" ")}</AlertDescription></Alert>}
                <div className="flex justify-end">
                    <Button size="lg" className="min-h-12" disabled={mutation.isPending} onClick={submit}>
                        {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        Así debe escribir
                    </Button>
                </div>
            </div>
        </StepFrame>
    );
};
