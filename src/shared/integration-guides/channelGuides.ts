import type { IntegrationGuideId } from "./types";

/**
 * Which approved guide explains each conversation channel (by channel-catalog
 * slug). The website widget has no guide on purpose — none was produced, and
 * the app never invents one.
 */
const CHANNEL_GUIDES: Record<string, IntegrationGuideId> = {
    whatsapp: "whatsapp",
    telegram: "telegram",
    facebook: "facebook",
    instagram: "instagram",
    tiktok: "tiktok",
};

export const guideIdForChannel = (slug: string): IntegrationGuideId | null => CHANNEL_GUIDES[slug] ?? null;
