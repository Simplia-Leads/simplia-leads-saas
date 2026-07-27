export interface BreProjectTrialAccess {
    status: string;
    onboarding_due_at: string | null;
    activation_requested_at: string | null;
    trial_started_at: string | null;
}

interface CanCreateBreProjectInput {
    paymentApproved: boolean;
    trial: BreProjectTrialAccess | null;
    nowMs?: number;
}

export const canCreateBreProject = ({
    paymentApproved,
    trial,
    nowMs = Date.now(),
}: CanCreateBreProjectInput): boolean => {
    if (paymentApproved) return true;
    if (!trial || trial.status !== "onboarding") return false;
    if (trial.activation_requested_at || trial.trial_started_at) return false;

    const onboardingDueAt = trial.onboarding_due_at
        ? new Date(trial.onboarding_due_at).getTime()
        : Number.NaN;

    return Number.isFinite(onboardingDueAt) && onboardingDueAt > nowMs;
};
