import { isAllowedHelpVideoUrl, toEmbeddableHelpVideoUrl } from "@/domain/support/helpVideoUrl";
import type { GuideMediaManifest, GuideMediaRef, GuideVideo, ResolvedGuideMedia } from "./types";

/**
 * Public host of the guide media. Same Cloudflare R2 bucket and custom
 * domain the Help Center videos already use (see
 * docs/help-center/PRODUCCION_DE_VIDEOS.md), under a versioned prefix so
 * every object can be cached as immutable.
 */
export const GUIDE_MEDIA_HOST = "https://videos.simpliaconsulting.com";

/**
 * Maps an original asset name (as written in the guide decks, e.g.
 * `whatsapp-step1-abrir-integraciones.gif`) to the optimized files the app
 * actually loads. Returns null when the manifest has no entry, so a missing
 * file degrades to "no media" instead of a broken player.
 */
export const resolveGuideMedia = (
    manifest: GuideMediaManifest,
    ref: GuideMediaRef | null | undefined,
): ResolvedGuideMedia | null => {
    if (!ref) return null;
    const item = manifest.items[ref.src];
    if (!item) return null;
    const url = (file: string) => `${GUIDE_MEDIA_HOST}/${manifest.prefix}/${file}`;
    if (item.kind === "clip" && item.poster && (item.webm || item.mp4)) {
        const sources = [
            item.webm ? { src: url(item.webm), type: "video/webm" } : null,
            item.mp4 ? { src: url(item.mp4), type: "video/mp4" } : null,
        ].filter((source): source is { src: string; type: string } => source !== null);
        return { kind: "clip", sources, poster: url(item.poster), width: item.width, height: item.height, alt: ref.alt };
    }
    if (item.kind === "video" && item.mp4 && item.poster) {
        return {
            kind: "video",
            src: url(item.mp4),
            poster: url(item.poster),
            width: item.width,
            height: item.height,
            duration: item.duration ?? null,
            alt: ref.alt,
        };
    }
    if (item.kind === "image" && item.webp) {
        return { kind: "image", src: url(item.webp), width: item.width, height: item.height, alt: ref.alt };
    }
    return null;
};

/**
 * Resuelve una videoguía. A diferencia del resto de medios, `src` puede ser:
 *  - una URL completa de un host permitido (hoy Loom, mañana nuestro R2): se incrusta tal cual, con
 *    la forma `/embed/` que exige Loom;
 *  - el nombre de un archivo del manifest: se sirve desde R2 como cualquier otro video nuestro.
 *
 * Una URL de un host que no está en la lista blanca devuelve `null` y la diapositiva no se pinta:
 * nunca se incrusta un origen arbitrario dentro de la app.
 */
export const resolveGuideVideo = (
    manifest: GuideMediaManifest,
    video: GuideVideo | null | undefined,
): ResolvedGuideMedia | null => {
    if (!video) return null;
    const src = video.src.trim();
    if (/^https?:/i.test(src)) {
        if (!isAllowedHelpVideoUrl(src)) return null;
        return { kind: "embed", src: toEmbeddableHelpVideoUrl(src), alt: video.title };
    }
    return resolveGuideMedia(manifest, { src, alt: video.title });
};

/** A still image for any media kind (clip/video posters, or the image itself). */
export const guideMediaStill = (media: ResolvedGuideMedia | null): string | null => {
    if (!media) return null;
    if (media.kind === "image") return media.src;
    // Un Loom trae su propia miniatura dentro del iframe: no tenemos póster que mostrar.
    if (media.kind === "embed") return null;
    return media.poster;
};
