/**
 * Shape of the integration guides rendered inside the app. The data is
 * extracted verbatim from the approved decks in
 * docs/onboarding-cliente/guias-simples-integraciones/ by
 * scripts/guides/extract-guide-content.mjs — never edited by hand here.
 *
 * Rich text fields use a tiny markup subset: **bold**, `code`, [text](url).
 */
export const INTEGRATION_GUIDE_IDS = [
    "whatsapp",
    "telegram",
    "facebook",
    "instagram",
    "tiktok",
    "gmail",
    "outlook",
    "meta-ads",
    "meta-capi",
    "openai-key",
] as const;

export type IntegrationGuideId = (typeof INTEGRATION_GUIDE_IDS)[number];

export type GuideMediaRef = { src: string; alt: string };

export type IntegrationGuideStep = {
    title: string;
    body: string[];
    notes: string[];
    media: GuideMediaRef | null;
};

export type IntegrationGuide = {
    id: IntegrationGuideId;
    title: string;
    kicker: string;
    lede: string;
    pills: string[];
    cover: GuideMediaRef | null;
    flow: string[];
    story: { who: string; text: string } | null;
    howItWorksArt: GuideMediaRef | null;
    benefitsTitle: string;
    benefits: string[];
    benefitsArt: GuideMediaRef | null;
    requirementsTitle: string;
    requirements: Array<{ text: string; links: Array<{ label: string; href: string }> }>;
    dataChips: Array<{ label: string; value: string }>;
    requirementWarnings: string[];
    requirementsArt: GuideMediaRef | null;
    steps: IntegrationGuideStep[];
    textSteps: { title: string; items: string[] } | null;
    video: { src: string; title: string; description: string } | null;
    faq: Array<{ q: string; a: string }>;
    faqArt: GuideMediaRef | null;
    closing: string;
};

export type GuideMediaManifestItem = {
    kind: "clip" | "video" | "image";
    webm?: string;
    mp4?: string;
    poster?: string;
    webp?: string;
    width: number | null;
    height: number | null;
    duration?: number | null;
    /** File sizes of the source and of each output, for auditing weight. */
    bytes?: Record<string, number>;
};

export type GuideMediaManifest = {
    version: string;
    prefix: string;
    items: Record<string, GuideMediaManifestItem>;
};

/** A media reference resolved to public URLs, ready for <video>/<img>. */
export type ResolvedGuideMedia =
    | { kind: "clip"; sources: Array<{ src: string; type: string }>; poster: string; width: number | null; height: number | null; alt: string }
    | { kind: "video"; src: string; poster: string; width: number | null; height: number | null; duration: number | null; alt: string }
    | { kind: "image"; src: string; width: number | null; height: number | null; alt: string };
