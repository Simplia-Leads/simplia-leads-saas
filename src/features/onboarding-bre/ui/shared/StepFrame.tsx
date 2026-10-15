import { createContext, useContext, type ReactNode } from "react";
import { OnboardingStepShell, type StepDraftState } from "@/shared/ui/onboarding/OnboardingStepShell";
import type { WizardStage } from "@/features/onboarding-bre/model/onboardingParts";
import { ONBOARDING_STEP_COPY, type StageCopy } from "@/features/onboarding-bre/model/onboardingStepCopy";

/**
 * Lets every step render the shared frame (title, purpose, help) without the
 * wizard threading copy and "Parte · Paso n de m" through each component.
 */
type StepFrameValue = { stage: WizardStage; eyebrow: string };

const StepFrameContext = createContext<StepFrameValue | null>(null);

export const StepFrameProvider = ({ value, children }: { value: StepFrameValue; children: ReactNode }) => (
    <StepFrameContext.Provider value={value}>{children}</StepFrameContext.Provider>
);

/** Adapts useStepDraft's result to what the frame's notice needs. */
export const draftStateOf = (draft: { restored: boolean; dirty: boolean; discardedStale: boolean; discardDraft: () => void }): StepDraftState => ({
    restored: draft.restored,
    dirty: draft.dirty,
    discardedStale: draft.discardedStale,
    onDiscard: draft.discardDraft,
});

export const StepFrame = ({
    draft,
    exampleSlot,
    wide,
    copy,
    children,
}: {
    draft?: StepDraftState;
    exampleSlot?: ReactNode;
    wide?: boolean;
    /** Per-objective wording (citas vs reuniones) on top of the default copy. */
    copy?: Partial<StageCopy>;
    children: ReactNode;
}) => {
    const frame = useContext(StepFrameContext);
    if (!frame) return <>{children}</>;
    const text = { ...ONBOARDING_STEP_COPY[frame.stage], ...copy };
    return (
        <OnboardingStepShell
            eyebrow={frame.eyebrow}
            title={text.title}
            purpose={text.purpose}
            example={text.example}
            exampleSlot={exampleSlot}
            check={text.check}
            fallback={text.fallback}
            draft={draft}
            wide={wide}
        >
            {children}
        </OnboardingStepShell>
    );
};
