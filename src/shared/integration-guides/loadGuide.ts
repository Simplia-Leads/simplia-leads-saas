import type { IntegrationGuide, IntegrationGuideId } from "./types";

/**
 * Each guide is its own chunk: opening the WhatsApp guide never downloads
 * the other eleven. Nothing here runs until a user opens a guide.
 */
const LOADERS: Record<IntegrationGuideId, () => Promise<{ default: IntegrationGuide }>> = {
    whatsapp: () => import("./data/whatsapp"),
    telegram: () => import("./data/telegram"),
    facebook: () => import("./data/facebook"),
    instagram: () => import("./data/instagram"),
    tiktok: () => import("./data/tiktok"),
    gmail: () => import("./data/gmail"),
    outlook: () => import("./data/outlook"),
    "meta-ads": () => import("./data/meta-ads"),
    "meta-ads-manager": () => import("./data/meta-ads-manager"),
    "meta-capi": () => import("./data/meta-capi"),
    "meta-whatsapp-anuncio": () => import("./data/meta-whatsapp-anuncio"),
    "openai-key": () => import("./data/openai-key"),
};

export const loadIntegrationGuide = async (id: IntegrationGuideId): Promise<IntegrationGuide> =>
    (await LOADERS[id]()).default;
