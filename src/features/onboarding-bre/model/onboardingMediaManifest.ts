import type { GuideMediaManifest } from "@/shared/integration-guides/types";

/**
 * Recorded "cómo hacerlo" clips for the onboarding's own steps, keyed
 * `<stage>/<sub-module>` (`main` when the step has no sub-modules), e.g.
 * `internal/ticket` or `style/main`.
 *
 * Empty on purpose until the recordings are produced (doc
 * REDISENO_ONBOARDING_UI_UX.md §8 — a new test business walked through the
 * finished UI, approved first because it spends OpenAI). Until then every
 * step shows its simulated example. Filling this object is the only change
 * needed: StepFrame already renders a clip when its key exists here. Same
 * shape and pipeline as the integration guides (scripts/guides/), under the
 * `guias/v1/onboarding` prefix.
 */
export const ONBOARDING_MEDIA_MANIFEST: GuideMediaManifest = {
    version: "v1",
    prefix: "guias/v1/onboarding",
    items: {},
};

export const onboardingMediaKey = (stage: string, sub: string | null | undefined) => `${stage}/${sub || "main"}`;
