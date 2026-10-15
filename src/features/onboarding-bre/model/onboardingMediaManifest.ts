import type { GuideMediaManifest } from "@/shared/integration-guides/types";

/**
 * Recorded "cómo hacerlo" clips for the onboarding's own steps, keyed
 * `<stage>/<sub-module>` (`main` when the step has no sub-modules), e.g.
 * `internal/ticket` or `style/main`.
 *
 * A screen that looks different for citas and reuniones (agenda, lead
 * fields, the summary…) can carry an objective-specific clip with an
 * `@appointments` / `@meetings` suffix; it wins over the shared key, which
 * stays the fallback. Recorded with two fictitious test businesses (doc
 * REDISENO_ONBOARDING_UI_UX.md §8). Same shape and pipeline as the
 * integration guides (scripts/guides/), under the `guias/v1/onboarding`
 * prefix. While a key is missing, the step shows only its simulated example.
 */
export const ONBOARDING_MEDIA_MANIFEST: GuideMediaManifest = {
    version: "v1",
    prefix: "guias/v1/onboarding",
    items: {},
};

export type OnboardingObjective = "appointments" | "meetings";

export const onboardingMediaKey = (stage: string, sub: string | null | undefined) => `${stage}/${sub || "main"}`;

/** Most specific recorded clip for this screen, or null when none exists. */
export const resolveOnboardingMediaKey = (
    manifest: GuideMediaManifest,
    stage: string,
    sub: string | null | undefined,
    objective: OnboardingObjective | null | undefined,
): string | null => {
    const base = onboardingMediaKey(stage, sub);
    const candidates = objective ? [`${base}@${objective}`, base] : [base];
    return candidates.find((key) => Boolean(manifest.items[key])) ?? null;
};
