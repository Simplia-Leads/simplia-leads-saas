import { createContext, useContext, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { GuideMedia } from "@/shared/ui/integration-guide/GuideMedia";
import { resolveGuideMedia } from "@/shared/integration-guides/media";
import { ONBOARDING_MEDIA_MANIFEST, resolveOnboardingMediaKey, type OnboardingObjective } from "@/features/onboarding-bre/model/onboardingMediaManifest";
import { SUB_STEP_PARAM } from "@/features/onboarding-bre/ui/shared/useSubStep";
import { OnboardingStepShell, type StepDraftState } from "@/shared/ui/onboarding/OnboardingStepShell";
import type { WizardStage } from "@/features/onboarding-bre/model/onboardingParts";
import { ONBOARDING_STEP_COPY, type StageCopy } from "@/features/onboarding-bre/model/onboardingStepCopy";

/**
 * Lets every step render the shared frame (title, purpose, help) without the
 * wizard threading copy and "Parte · Paso n de m" through each component.
 */
type StepFrameValue = { stage: WizardStage; objective: OnboardingObjective | null; eyebrow: string };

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
    showHelp = true,
    showExample = true,
    wide,
    copy,
    children,
}: {
    draft?: StepDraftState;
    exampleSlot?: ReactNode;
    /** Keeps the shared guidance accordions out of screens that do not need them. */
    showHelp?: boolean;
    /** Hides only "Ver un ejemplo" while preserving the other guidance. */
    showExample?: boolean;
    wide?: boolean;
    /** Per-objective wording (citas vs reuniones) on top of the default copy. */
    copy?: Partial<StageCopy>;
    children: ReactNode;
}) => {
    const frame = useContext(StepFrameContext);
    const [params] = useSearchParams();
    if (!frame) return <>{children}</>;
    const text = { ...ONBOARDING_STEP_COPY[frame.stage], ...copy };
    // A recorded clip for this step/sub-module, when one exists, goes first in
    // "Ver un ejemplo"; the simulated example stays below it.
    const mediaKey = resolveOnboardingMediaKey(ONBOARDING_MEDIA_MANIFEST, frame.stage, params.get(SUB_STEP_PARAM), frame.objective);
    const recorded = resolveGuideMedia(ONBOARDING_MEDIA_MANIFEST, mediaKey ? { src: mediaKey, alt: `Cómo hacerlo: ${text.title}` } : null);
    const exampleContent = showHelp && showExample
        ? recorded ? <><GuideMedia media={recorded} />{exampleSlot}</> : exampleSlot
        : undefined;
    return (
        <OnboardingStepShell
            eyebrow={frame.eyebrow}
            title={text.title}
            purpose={text.purpose}
            example={showHelp && showExample ? text.example : undefined}
            exampleSlot={exampleContent}
            check={showHelp ? text.check : undefined}
            fallback={showHelp ? text.fallback : undefined}
            draft={draft}
            wide={wide}
        >
            {children}
        </OnboardingStepShell>
    );
};
