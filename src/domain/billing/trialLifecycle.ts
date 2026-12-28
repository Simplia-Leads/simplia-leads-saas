export type OrganizationAccessStatus =
    | "onboarding"
    | "activation_pending"
    | "trial_active"
    | "payment_due"
    | "payment_review"
    | "active"
    | "past_due"
    | "suspended"
    | "canceled"
    // La persona no está activa en su negocio (le quitaron el acceso, o su cuenta no es de ese negocio). Antes
    // `get_my_access_state()` lanzaba un error y la app mostraba «Pago inicial pendiente» (2026-12-28).
    | "no_access";

export interface OrganizationAccessState {
    status: OrganizationAccessStatus;
    accessAllowed: boolean;
    organizationId: string | null;
    businessName?: string | null;
    adminEmail?: string | null;
    subscriptionStatus?: "active" | "past_due" | "suspended" | "canceled" | null;
    onboardingStartedAt?: string | null;
    onboardingDueAt?: string | null;
    activationRequestedAt?: string | null;
    trialStartedAt?: string | null;
    trialEndsAt?: string | null;
    paymentGraceEndsAt?: string | null;
    paymentUnderReview?: boolean;
    cleanupEligible?: boolean;
    /** Con `no_access`: `member_disabled` si le quitaron el acceso, `not_member` si nunca fue de ese negocio. */
    reason?: "member_disabled" | "not_member" | null;
    /**
     * Se aceptó al entrar una invitación que había quedado pendiente: lo que la app leyó en paralelo es de antes
     * de la membresía y debe volver a leerse una vez. `acceptedRole` es el rol de esa invitación.
     */
    invitationAccepted?: boolean;
    acceptedRole?: string | null;
}

export interface TrialLifecycleConfig {
    onboardingHours: number;
    trialHours: number;
    paymentGraceHours: number;
}

export interface TrialLifecycleSnapshot {
    now: Date | string;
    onboardingStartedAt?: Date | string | null;
    onboardingDueAt?: Date | string | null;
    activationRequestedAt?: Date | string | null;
    trialStartedAt?: Date | string | null;
    trialEndsAt?: Date | string | null;
    paymentGraceEndsAt?: Date | string | null;
    paymentUnderReview?: boolean;
    converted?: boolean;
}

export interface ResolvedTrialLifecycle {
    status: OrganizationAccessStatus;
    accessAllowed: boolean;
    onboardingDueAt: string | null;
    trialEndsAt: string | null;
    paymentGraceEndsAt: string | null;
    remainingMs: number | null;
    cleanupEligible: boolean;
}

export const hasOperationalDashboardAccess = (
    state: Pick<OrganizationAccessState, "status" | "accessAllowed"> | null | undefined,
): boolean =>
    Boolean(
        state?.accessAllowed
        && ["trial_active", "active", "past_due"].includes(state.status),
    );

const asDate = (value?: Date | string | null) => {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
};

const addHours = (date: Date, hours: number) =>
    new Date(date.getTime() + Math.max(0, hours) * 60 * 60 * 1000);

const iso = (value: Date | null) => value?.toISOString() ?? null;

export const resolveTrialLifecycle = (
    snapshot: TrialLifecycleSnapshot,
    config: TrialLifecycleConfig,
): ResolvedTrialLifecycle => {
    const now = asDate(snapshot.now) ?? new Date();
    const onboardingStartedAt = asDate(snapshot.onboardingStartedAt);
    const onboardingDueAt = asDate(snapshot.onboardingDueAt)
        ?? (onboardingStartedAt ? addHours(onboardingStartedAt, config.onboardingHours) : null);
    const activationRequestedAt = asDate(snapshot.activationRequestedAt);
    const trialStartedAt = asDate(snapshot.trialStartedAt);
    const trialEndsAt = asDate(snapshot.trialEndsAt)
        ?? (trialStartedAt ? addHours(trialStartedAt, config.trialHours) : null);
    const paymentGraceEndsAt = asDate(snapshot.paymentGraceEndsAt)
        ?? (trialEndsAt ? addHours(trialEndsAt, config.paymentGraceHours) : null);

    if (snapshot.converted) {
        return {
            status: "active",
            accessAllowed: true,
            onboardingDueAt: iso(onboardingDueAt),
            trialEndsAt: iso(trialEndsAt),
            paymentGraceEndsAt: iso(paymentGraceEndsAt),
            remainingMs: null,
            cleanupEligible: false,
        };
    }

    if (trialStartedAt && trialEndsAt) {
        if (now < trialEndsAt) {
            return {
                status: "trial_active",
                accessAllowed: true,
                onboardingDueAt: iso(onboardingDueAt),
                trialEndsAt: iso(trialEndsAt),
                paymentGraceEndsAt: iso(paymentGraceEndsAt),
                remainingMs: trialEndsAt.getTime() - now.getTime(),
                cleanupEligible: false,
            };
        }
        if (snapshot.paymentUnderReview) {
            return {
                status: "payment_review",
                accessAllowed: false,
                onboardingDueAt: iso(onboardingDueAt),
                trialEndsAt: iso(trialEndsAt),
                paymentGraceEndsAt: iso(paymentGraceEndsAt),
                remainingMs: null,
                cleanupEligible: false,
            };
        }
        if (paymentGraceEndsAt && now < paymentGraceEndsAt) {
            return {
                status: "payment_due",
                accessAllowed: false,
                onboardingDueAt: iso(onboardingDueAt),
                trialEndsAt: iso(trialEndsAt),
                paymentGraceEndsAt: iso(paymentGraceEndsAt),
                remainingMs: paymentGraceEndsAt.getTime() - now.getTime(),
                cleanupEligible: false,
            };
        }
        return {
            status: "payment_due",
            accessAllowed: false,
            onboardingDueAt: iso(onboardingDueAt),
            trialEndsAt: iso(trialEndsAt),
            paymentGraceEndsAt: iso(paymentGraceEndsAt),
            remainingMs: 0,
            cleanupEligible: true,
        };
    }

    if (activationRequestedAt) {
        return {
            status: "activation_pending",
            accessAllowed: true,
            onboardingDueAt: iso(onboardingDueAt),
            trialEndsAt: null,
            paymentGraceEndsAt: null,
            remainingMs: null,
            cleanupEligible: false,
        };
    }

    if (onboardingDueAt && now >= onboardingDueAt) {
        return {
            status: "onboarding",
            accessAllowed: false,
            onboardingDueAt: onboardingDueAt.toISOString(),
            trialEndsAt: null,
            paymentGraceEndsAt: null,
            remainingMs: 0,
            cleanupEligible: true,
        };
    }

    return {
        status: "onboarding",
        accessAllowed: true,
        onboardingDueAt: iso(onboardingDueAt),
        trialEndsAt: null,
        paymentGraceEndsAt: null,
        remainingMs: onboardingDueAt ? Math.max(0, onboardingDueAt.getTime() - now.getTime()) : null,
        cleanupEligible: false,
    };
};
