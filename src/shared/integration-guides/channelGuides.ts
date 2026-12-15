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

/**
 * Guías de apoyo de un canal, además de la principal (dueño, 2026-12-14): WhatsApp tiene una aparte
 * para cambiar el nombre y la foto de la cuenta, que no hace falta para conectarlo.
 */
const CHANNEL_EXTRA_GUIDES: Record<string, Array<{ guideId: IntegrationGuideId; label: string }>> = {
    whatsapp: [{ guideId: "whatsapp-nombre-foto", label: "Ver guía para cambiar el nombre y la foto del WhatsApp" }],
};

export const extraGuidesForChannel = (slug: string) => CHANNEL_EXTRA_GUIDES[slug] ?? [];
