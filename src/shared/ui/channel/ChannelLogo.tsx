import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * The channels this component can draw. Same values as `ChannelSlug` (src/domain/channels/channelCatalog.ts); repeated
 * here because `shared/` does not import `domain/` (the layer rule in CLAUDE.md). Anything else shows the generic mark.
 */
export type ChannelLogoSlug = "whatsapp" | "telegram" | "web_widget" | "facebook" | "instagram" | "tiktok" | "otro";

type ChannelLogoProps = {
    slug: ChannelLogoSlug;
    /** What the tooltip and screen readers say: the channel's name. */
    label: string;
    className?: string;
};

/**
 * The logo of a channel (2026-12-26): the tables show WhatsApp, Facebook, Instagram, Telegram, TikTok or the website as
 * a logo instead of a word (owner's decision). Inline SVG, no image request; the name is the tooltip and the
 * accessible name, so the channel is never lost for someone who does not recognize the mark.
 */
export const ChannelLogo = ({ slug, label, className }: ChannelLogoProps) => {
    // React's ids carry colons, which some browsers reject inside `url(#…)`.
    const gradientId = `channel-logo-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
    return (
        <svg
            viewBox="0 0 24 24"
            role="img"
            aria-label={label}
            className={cn("h-6 w-6 shrink-0", className)}
            data-channel={slug}
        >
            <title>{label}</title>
            <ChannelMark slug={slug} gradientId={gradientId} />
        </svg>
    );
};

const TIKTOK_NOTE =
    "M13.9 5.9h1.95c.12 1.28 1.04 2.4 2.45 2.55v1.98c-.92 0-1.76-.3-2.45-.78v4.05a3.65 3.65 0 1 1-3.65-3.65c.2 0 .4.01.6.05v2.03a1.67 1.67 0 1 0 1.1 1.57z";

const ChannelMark = ({ slug, gradientId }: { slug: ChannelLogoSlug; gradientId: string }) => {
    switch (slug) {
        case "whatsapp":
            return (
                <>
                    <circle cx="12" cy="12" r="12" fill="#25D366" />
                    <path d="M12 5.4a6.6 6.6 0 0 0-5.7 9.95L5.4 18.6l3.33-.87A6.6 6.6 0 1 0 12 5.4z" fill="#FFFFFF" />
                    <path
                        d="M9.75 8.75c.16-.33.33-.34.49-.35h.42c.14 0 .33.05.45.33l.6 1.45c.05.12.08.27 0 .41l-.26.42c-.09.12-.18.24-.07.44.44.78 1.07 1.4 1.86 1.83.2.1.32.08.43-.05l.48-.56c.12-.15.25-.12.4-.07l1.35.64c.16.08.27.12.3.19.05.22-.03.85-.36 1.2-.4.43-1.05.6-1.62.46-2.07-.53-3.73-2.14-4.33-4.2-.17-.59.04-1.27.26-1.54z"
                        fill="#25D366"
                    />
                </>
            );
        case "facebook":
            return (
                <>
                    <circle cx="12" cy="12" r="12" fill="#1877F2" />
                    <path
                        d="M13.25 19.2v-5.65h1.9l.29-2.2h-2.19V9.94c0-.64.18-1.07 1.1-1.07h1.17V6.9c-.2-.03-.9-.09-1.71-.09-1.69 0-2.85 1.03-2.85 2.93v1.62H9.05v2.2h1.91v5.65z"
                        fill="#FFFFFF"
                    />
                </>
            );
        case "instagram":
            return (
                <>
                    <defs>
                        <linearGradient id={gradientId} x1="0" y1="1" x2="1" y2="0">
                            <stop offset="0" stopColor="#FEDA75" />
                            <stop offset="0.35" stopColor="#FA7E1E" />
                            <stop offset="0.6" stopColor="#D62976" />
                            <stop offset="1" stopColor="#4F5BD5" />
                        </linearGradient>
                    </defs>
                    <rect width="24" height="24" rx="6.5" fill={`url(#${gradientId})`} />
                    <rect x="6.3" y="6.3" width="11.4" height="11.4" rx="3.4" fill="none" stroke="#FFFFFF" strokeWidth="1.6" />
                    <circle cx="12" cy="12" r="2.7" fill="none" stroke="#FFFFFF" strokeWidth="1.6" />
                    <circle cx="15.4" cy="8.6" r="0.85" fill="#FFFFFF" />
                </>
            );
        case "telegram":
            return (
                <>
                    <circle cx="12" cy="12" r="12" fill="#29A9EB" />
                    <path
                        d="M6.3 11.75l9.94-3.83c.46-.17.86.11.71.81l-1.69 7.97c-.12.57-.46.7-.94.44l-2.6-1.92-1.25 1.21c-.14.14-.26.26-.53.26l.19-2.65 4.83-4.36c.21-.19-.05-.29-.32-.11l-5.97 3.76-2.57-.8c-.56-.18-.57-.56.12-.83z"
                        fill="#FFFFFF"
                    />
                </>
            );
        case "tiktok":
            return (
                <>
                    <rect width="24" height="24" rx="6.5" fill="#111111" />
                    <path d={TIKTOK_NOTE} fill="#25F4EE" transform="translate(-0.6 -0.4)" />
                    <path d={TIKTOK_NOTE} fill="#FE2C55" transform="translate(0.6 0.4)" />
                    <path d={TIKTOK_NOTE} fill="#FFFFFF" />
                </>
            );
        case "web_widget":
            return (
                <>
                    <circle cx="12" cy="12" r="12" fill="#773AFB" />
                    <circle cx="12" cy="12" r="5.6" fill="none" stroke="#FFFFFF" strokeWidth="1.4" />
                    <ellipse cx="12" cy="12" rx="2.4" ry="5.6" fill="none" stroke="#FFFFFF" strokeWidth="1.3" />
                    <path d="M6.6 10.2h10.8M6.6 13.8h10.8" stroke="#FFFFFF" strokeWidth="1.2" />
                </>
            );
        default:
            return (
                <>
                    <circle cx="12" cy="12" r="12" fill="#8A94A6" />
                    <path
                        d="M7 8.6c0-.88.72-1.6 1.6-1.6h6.8c.88 0 1.6.72 1.6 1.6v4.6c0 .88-.72 1.6-1.6 1.6h-4.2L8.6 17v-2.2C7.72 14.8 7 14.08 7 13.2z"
                        fill="#FFFFFF"
                    />
                </>
            );
    }
};
