import { STAGE_SHORT_LABELS, WIZARD_STAGE_ORDER, type WizardStage } from "@/features/onboarding-bre/model/onboardingParts";

// The stage type and its order live in the model (onboardingParts.ts) so the
// pure navigation rules and their tests do not depend on UI files. The old
// single-row WizardProgress was replaced on 2026-10-15 by the three-part
// header (src/shared/ui/onboarding/OnboardingPartsHeader.tsx).
export type { WizardStage };

export const STAGES: Array<{ key: WizardStage; label: string }> = WIZARD_STAGE_ORDER.map((key) => ({
    key,
    label: STAGE_SHORT_LABELS[key],
}));
