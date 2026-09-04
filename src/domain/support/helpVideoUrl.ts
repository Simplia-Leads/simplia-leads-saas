/**
 * Allowlist of hosts a `help_videos.video_url` may point at, and the pure
 * helpers that decide how to embed each kind — pure domain, no React/Supabase.
 *
 * Loom is kept for backward compatibility with the 4 onboarding-wizard Loom
 * videos already live in production (see KIT_DATOS_PREVIOS_ONBOARDING_v1.0.md
 * §Anexo B). Our own Cloudflare R2 bucket was added 2026-09-04 because
 * Supabase Storage would have shared its 5 GB/month free-tier egress with the
 * rest of the product (a handful of full-catalog views would exhaust it) and
 * R2 never charges egress at all.
 *
 * Mirrored in Deno at supabase/functions/_shared/help-video-url.ts — keep
 * both in sync (enforced by tests/features/helpVideoUrlParity.test.mjs), the
 * same pattern already used for src/domain/billing/taxId.ts.
 */

export type HelpVideoPlayerKind = "loom" | "file";

const LOOM_HOSTS = new Set(["loom.com", "www.loom.com"]);

/**
 * Our own R2 video host. A single constant (not an env var) because this
 * value is public by construction — it appears in the `video_url` column
 * returned to every authenticated customer, so there is nothing to protect
 * by hiding it, and hardcoding it keeps the allowlist auditable without a
 * deploy-time dependency.
 */
export const HELP_VIDEO_OWN_HOST = "videos.simpliaconsulting.com";

const parseHelpVideoUrl = (raw: string | null | undefined): URL | null => {
    const value = (raw ?? "").trim();
    if (!value) return null;
    try {
        const url = new URL(value);
        if (url.protocol !== "https:") return null;
        return url;
    } catch {
        return null;
    }
};

/**
 * Which player a given `video_url` should use, or null if the URL is not on
 * an allowed host / not in an allowed shape. Loom needs `/share/` or
 * `/embed/` in its path (the two forms Loom itself issues); our own host
 * accepts any HTTPS path, since we control what gets uploaded there.
 */
export const helpVideoPlayerKind = (raw: string | null | undefined): HelpVideoPlayerKind | null => {
    const url = parseHelpVideoUrl(raw);
    if (!url) return null;
    if (LOOM_HOSTS.has(url.hostname)) {
        return /^\/(share|embed)\//i.test(url.pathname) ? "loom" : null;
    }
    if (url.hostname === HELP_VIDEO_OWN_HOST) return "file";
    return null;
};

/** True when the URL is publishable as a help video (any allowed host/shape). */
export const isAllowedHelpVideoUrl = (raw: string | null | undefined): boolean =>
    helpVideoPlayerKind(raw) !== null;

/** Loom issues `/share/...`; the embeddable form is `/embed/...`. Own-host URLs are already embeddable as-is. */
export const toEmbeddableHelpVideoUrl = (raw: string): string => {
    const kind = helpVideoPlayerKind(raw);
    if (kind === "loom") return raw.replace("/share/", "/embed/");
    return raw;
};

export const HELP_VIDEO_URL_ERROR_MESSAGE =
    "Un video publicado necesita una URL válida de Loom o de nuestro alojamiento de videos.";
