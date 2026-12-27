/**
 * Which channel a lead came from, as a catalog slug (2026-12-26).
 *
 * The tables show the channel as its logo, not as text (owner's decision, 2026-12-26). The name keeps coming from
 * `getLeadChannelName` (`src/lib/leadDisplay.ts`), which already reads every hint of a conversation; this only turns
 * that name into the slug the logo needs, so the name in the tooltip and the logo can never disagree.
 */
import type { ChannelSlug } from "./channelCatalog";

/** The names `getLeadChannelName` returns, and the slug of each. Anything else is «otro». */
const SLUG_BY_CHANNEL_NAME: Readonly<Record<string, ChannelSlug>> = {
    whatsapp: "whatsapp",
    instagram: "instagram",
    facebook: "facebook",
    telegram: "telegram",
    tiktok: "tiktok",
    "sitio web": "web_widget",
};

/** Visible name of each slug, for the logo's tooltip when only the slug is known. */
export const CHANNEL_DISPLAY_NAME: Readonly<Record<ChannelSlug, string>> = {
    whatsapp: "WhatsApp",
    instagram: "Instagram",
    facebook: "Facebook",
    telegram: "Telegram",
    tiktok: "TikTok",
    web_widget: "Sitio web",
    otro: "Otro canal",
};

const fold = (value: string): string =>
    value.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

export const channelSlugFromName = (channelName: string | null | undefined): ChannelSlug =>
    SLUG_BY_CHANNEL_NAME[fold(channelName ?? "")] ?? "otro";

/** What a lead table shows for the channel: the logo and the name for its tooltip and screen readers. */
export type LeadChannelView = { slug: ChannelSlug; label: string };

export const describeLeadChannel = (channelName: string | null | undefined): LeadChannelView => {
    const slug = channelSlugFromName(channelName);
    return { slug, label: (channelName ?? "").trim() || CHANNEL_DISPLAY_NAME[slug] };
};
