// Deno mirror of src/domain/support/helpVideoUrl.ts — keep both in sync,
// enforced by tests/features/helpVideoUrlParity.test.mjs. See that file for
// the full rationale (Loom kept for the 4 onboarding videos already live;
// our own Cloudflare R2 host added 2026-09-04 because Supabase Storage's
// free-tier egress is shared with the rest of the product).

export type HelpVideoPlayerKind = "loom" | "file";

const LOOM_HOSTS = new Set(["loom.com", "www.loom.com"]);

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

export const helpVideoPlayerKind = (raw: string | null | undefined): HelpVideoPlayerKind | null => {
    const url = parseHelpVideoUrl(raw);
    if (!url) return null;
    if (LOOM_HOSTS.has(url.hostname)) {
        return /^\/(share|embed)\//i.test(url.pathname) ? "loom" : null;
    }
    if (url.hostname === HELP_VIDEO_OWN_HOST) return "file";
    return null;
};

export const isAllowedHelpVideoUrl = (raw: string | null | undefined): boolean =>
    helpVideoPlayerKind(raw) !== null;

export const toEmbeddableHelpVideoUrl = (raw: string): string => {
    const kind = helpVideoPlayerKind(raw);
    if (kind === "loom") return raw.replace("/share/", "/embed/");
    return raw;
};

export const HELP_VIDEO_URL_ERROR_MESSAGE =
    "Un video publicado necesita una URL válida de Loom o de nuestro alojamiento de videos.";
