import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { type BreStylePreferenceV1, type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { EMOJI_MODE_OPTIONS, OPERATIONAL_INFO_SEALS, validateStylePreference } from "@/features/onboarding-bre/model/onboardingBreModel";
import { projectKey, LoadingOverlay, toSpanishError } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { useStepDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { StepFrame, draftStateOf } from "@/features/onboarding-bre/ui/shared/StepFrame";
import { ToneAndEmojiPicker } from "@/shared/ui/onboarding/ToneAndEmojiPicker";
import { DEFAULT_ADDRESS_FORM, normalizeAddressForm } from "@/domain/bre/addressForm";

export const StyleStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const draft = useStepDraft<BreStylePreferenceV1>(project.id, "style",
        project.stylePreference || { emojiMode: "moderate", addressForm: DEFAULT_ADDRESS_FORM });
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
                <ToneAndEmojiPicker
                    value={stylePreference.emojiMode}
                    onChange={(emojiMode) => draft.setValue({ ...stylePreference, emojiMode })}
                    addressForm={normalizeAddressForm(stylePreference.addressForm)}
                    onAddressFormChange={(addressForm) => draft.setValue({ ...stylePreference, addressForm })}
                    options={EMOJI_MODE_OPTIONS}
                    infoSeal={OPERATIONAL_INFO_SEALS.stylePreference}
                />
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
