import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ResolvedGuideMedia } from "@/shared/integration-guides/types";

/**
 * Plays guide media without hurting page weight:
 *  - clips (former GIFs) are muted <video> loops that start only while their
 *    slide is active AND on screen, show the poster first, and can be paused;
 *  - with prefers-reduced-motion or Save-Data they never autoplay — the
 *    poster stays and the user presses play;
 *  - full videos use native controls and `preload="none"`;
 *  - images are lazy and sized up front (no layout shift).
 */
const prefersReducedData = () => {
    if (typeof window === "undefined") return false;
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    return reducedMotion || Boolean(connection?.saveData);
};

// An embedded player (Loom) carries no intrinsic size, so it has no width/height
// to read: it gets the fixed 16:9 box below instead.
const aspectStyle = (media: Exclude<ResolvedGuideMedia, { kind: "embed" }>) =>
    media.width && media.height ? { aspectRatio: `${media.width} / ${media.height}` } : undefined;

const GuideClip = ({ media, active }: { media: Extract<ResolvedGuideMedia, { kind: "clip" }>; active: boolean }) => {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [visible, setVisible] = useState(false);
    const [paused, setPaused] = useState(prefersReducedData);

    useEffect(() => {
        const node = videoRef.current;
        if (!node || typeof IntersectionObserver === "undefined") {
            setVisible(true);
            return;
        }
        const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.35 });
        observer.observe(node);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        const node = videoRef.current;
        if (!node) return;
        if (active && visible && !paused) {
            node.play().catch(() => setPaused(true));
        } else {
            node.pause();
        }
    }, [active, visible, paused]);

    return (
        <div className="relative overflow-hidden rounded-xl border border-border bg-muted/40" style={aspectStyle(media)}>
            <video
                ref={videoRef}
                className="h-full w-full object-contain"
                poster={media.poster}
                muted
                loop
                playsInline
                preload="none"
                aria-label={media.alt}
            >
                {media.sources.map((source) => (
                    <source key={source.src} src={source.src} type={source.type} />
                ))}
            </video>
            <button
                type="button"
                onClick={() => setPaused((value) => !value)}
                className="absolute bottom-2 right-2 inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full bg-[#071D4F]/85 px-3 text-sm font-semibold text-white shadow-lg backdrop-blur transition hover:bg-[#071D4F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:bottom-3 sm:right-3 sm:px-4"
                aria-label={paused ? "Reproducir animación" : "Pausar animación"}
            >
                {paused ? <Play className="h-4 w-4" aria-hidden /> : <Pause className="h-4 w-4" aria-hidden />}
                {/* Icon-only on phones: the label covered a third of a 390px clip. */}
                <span className="hidden sm:inline">{paused ? "Reproducir" : "Pausar"}</span>
            </button>
        </div>
    );
};

export const GuideMedia = ({
    media,
    active = true,
    className,
}: {
    media: ResolvedGuideMedia | null;
    active?: boolean;
    className?: string;
}) => {
    if (!media) return null;
    if (media.kind === "clip") {
        return (
            <div className={className}>
                <GuideClip media={media} active={active} />
            </div>
        );
    }
    if (media.kind === "video") {
        return (
            <div className={cn("overflow-hidden rounded-xl border border-border bg-black", className)} style={aspectStyle(media)}>
                <video className="h-full w-full" src={media.src} poster={media.poster} controls preload="none" playsInline aria-label={media.alt} />
            </div>
        );
    }
    if (media.kind === "embed") {
        // Un Loom trae su propio reproductor. 16:9 fijo, porque el iframe no declara tamaño y sin
        // una relación de aspecto el diálogo colapsaba a cero de alto.
        return (
            <div
                className={cn("overflow-hidden rounded-xl border border-border bg-black", className)}
                style={{ aspectRatio: "16 / 9" }}
            >
                <iframe
                    className="h-full w-full"
                    src={media.src}
                    title={media.alt}
                    allow="fullscreen; picture-in-picture"
                    allowFullScreen
                    loading="lazy"
                    referrerPolicy="strict-origin-when-cross-origin"
                />
            </div>
        );
    }
    return (
        <img
            className={cn("h-auto w-full rounded-xl", className)}
            src={media.src}
            alt={media.alt}
            width={media.width ?? undefined}
            height={media.height ?? undefined}
            // Only the active slide is ever mounted, so the image is needed now:
            // lazy loading here only delayed it.
            loading="eager"
            decoding="async"
        />
    );
};
