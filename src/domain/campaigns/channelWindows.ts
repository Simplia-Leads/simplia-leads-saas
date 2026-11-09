/**
 * Ventana de atención por canal para campañas.
 *
 * | Canal     | Dentro de ventana           | Fuera de ventana            |
 * |-----------|-----------------------------|-----------------------------|
 * | WhatsApp  | texto libre, < 24 h         | solo plantilla aprobada     |
 * | Instagram | texto libre, < 24 h         | bloqueado para campañas     |
 * | Facebook  | texto libre, < 24 h         | bloqueado para campañas     |
 * | TikTok    | texto libre, < 48 h         | bloqueado                   |
 * | Telegram  | texto libre                 | no caduca                   |
 *
 * El reloj corre desde el último mensaje ENTRANTE del lead: lo que escribe el
 * asistente o un asesor no reabre la ventana.
 *
 * El mismo mapa vive en SQL (`public.campaign_channel_window_hours` y
 * `public.campaign_channel_kind`), que es quien decide de verdad al reclamar un
 * envío. Paridad: `tests/features/campaignsParity.test.mjs`.
 */

export type CampaignChannelKind = "whatsapp" | "instagram" | "facebook" | "tiktok" | "telegram" | "web" | "other";

export type OutsideWindowPolicy = "template" | "blocked" | "never_expires" | "not_supported";

export interface CampaignChannelRule {
    kind: CampaignChannelKind;
    label: string;
    /** Horas de ventana; null si el canal no caduca. */
    windowHours: number | null;
    /** Qué se puede hacer cuando la ventana ya cerró. */
    outsideWindow: OutsideWindowPolicy;
    /** Si una campaña con ventana abierta puede escribirle. */
    supportsWindowCampaigns: boolean;
}

export const CAMPAIGN_CHANNEL_RULES: Record<CampaignChannelKind, CampaignChannelRule> = {
    whatsapp: { kind: "whatsapp", label: "WhatsApp", windowHours: 24, outsideWindow: "template", supportsWindowCampaigns: true },
    instagram: { kind: "instagram", label: "Instagram", windowHours: 24, outsideWindow: "blocked", supportsWindowCampaigns: true },
    facebook: { kind: "facebook", label: "Facebook", windowHours: 24, outsideWindow: "blocked", supportsWindowCampaigns: true },
    tiktok: { kind: "tiktok", label: "TikTok", windowHours: 48, outsideWindow: "blocked", supportsWindowCampaigns: true },
    telegram: { kind: "telegram", label: "Telegram", windowHours: null, outsideWindow: "never_expires", supportsWindowCampaigns: true },
    // El widget solo entrega cuando el visitante vuelve a abrir la página: no sirve para una tanda.
    web: { kind: "web", label: "Sitio web", windowHours: null, outsideWindow: "not_supported", supportsWindowCampaigns: false },
    other: { kind: "other", label: "Otro", windowHours: null, outsideWindow: "not_supported", supportsWindowCampaigns: false },
};

export const WINDOW_CAMPAIGN_CHANNELS: CampaignChannelKind[] = (
    Object.values(CAMPAIGN_CHANNEL_RULES).filter((rule) => rule.supportsWindowCampaigns).map((rule) => rule.kind)
);

/** `cw.inboxes_v2.channel_type` (p. ej. `Channel::Whatsapp`) → tipo de canal de campañas. */
export const classifyInboxChannelType = (channelType: unknown): CampaignChannelKind => {
    switch (String(channelType ?? "").trim()) {
        case "Channel::Whatsapp":
            return "whatsapp";
        case "Channel::Instagram":
            return "instagram";
        case "Channel::FacebookPage":
            return "facebook";
        case "Channel::Tiktok":
            return "tiktok";
        case "Channel::Telegram":
            return "telegram";
        case "Channel::WebWidget":
            return "web";
        default:
            return "other";
    }
};

export const isCampaignChannelKind = (value: unknown): value is CampaignChannelKind =>
    typeof value === "string" && Object.prototype.hasOwnProperty.call(CAMPAIGN_CHANNEL_RULES, value);

export interface ChannelWindowState {
    open: boolean;
    /** null si el canal no caduca o si nunca escribió. */
    expiresAtMs: number | null;
    remainingMs: number | null;
}

export const resolveChannelWindow = (
    kind: CampaignChannelKind,
    lastIncomingAtMs: number | null,
    nowMs: number,
): ChannelWindowState => {
    const rule = CAMPAIGN_CHANNEL_RULES[kind];
    if (!rule.supportsWindowCampaigns) return { open: false, expiresAtMs: null, remainingMs: null };
    if (lastIncomingAtMs === null || !Number.isFinite(lastIncomingAtMs)) {
        return { open: false, expiresAtMs: null, remainingMs: null };
    }
    if (rule.windowHours === null) return { open: true, expiresAtMs: null, remainingMs: null };
    const expiresAtMs = lastIncomingAtMs + rule.windowHours * 3_600_000;
    const remainingMs = expiresAtMs - nowMs;
    return { open: remainingMs > 0, expiresAtMs, remainingMs: Math.max(0, remainingMs) };
};

/** «23 h 59 min», «12 min», «menos de 1 min». */
export const formatWindowRemaining = (remainingMs: number | null): string => {
    if (remainingMs === null) return "Sin vencimiento";
    if (remainingMs <= 0) return "Vencida";
    const totalMinutes = Math.floor(remainingMs / 60_000);
    if (totalMinutes < 1) return "menos de 1 min";
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours === 0) return `${minutes} min`;
    return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
};

/** «23:59:12», para la cuenta regresiva en vivo. */
export const formatWindowCountdown = (remainingMs: number | null): string => {
    if (remainingMs === null) return "—";
    const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000));
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    return [h, m, s].map((part) => String(part).padStart(2, "0")).join(":");
};
