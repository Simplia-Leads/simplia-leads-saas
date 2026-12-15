// Gemelo para Deno de src/domain/channels/channelCatalog.ts.
//
// Existe porque una Edge Function no puede importar de src/, y el backend
// necesita EXACTAMENTE las mismas reglas: qué slug corresponde a cada
// channel_type de Chatwoot, qué canales puede conectar el negocio por su
// cuenta y qué permite una prueba gratuita. El gate de plan que manda es este
// (SL-PMO-011 §4: el candado de la UI nunca es el control), así que una
// divergencia entre ambos ficheros es un agujero de facturación, no un
// detalle cosmético — tests/features/channelCatalogParity.test.mjs compara el
// comportamiento de los dos.
//
// La SALUD del canal no se duplica aquí a propósito: la Edge Function
// devuelve las señales en crudo y quien las clasifica es
// src/domain/channels/channelHealth.ts, una sola vez.
//
// Si cambias este fichero, cambia también su gemelo del frontend.

export type PlanTier = "trial" | "paid";

export type ChannelSlug =
    | "whatsapp"
    | "telegram"
    | "web_widget"
    | "facebook"
    | "instagram"
    | "tiktok"
    | "otro";

export type ChannelConnectionMode = "self_service" | "assisted";

export interface ChannelCatalogEntry {
    slug: ChannelSlug;
    label: string;
    description: string;
    chatwootChannelTypes: string[];
    connection: ChannelConnectionMode;
    trial: { allowed: boolean; maxChannels: number | null };
    providerComponentMatchers: string[];
}

// El orden va de lo mas simple a lo que depende de mas cosas (dueno, 2026-12-14). Espejo exacto
// de `src/domain/channels/channelCatalog.ts`, comparado con deepEqual: cambia los dos.
export const CHANNEL_CATALOG: readonly ChannelCatalogEntry[] = [
    {
        slug: "web_widget",
        label: "Sitio web",
        description: "Añade el chat en vivo a tu página web con un fragmento de código.",
        chatwootChannelTypes: ["Channel::WebWidget"],
        connection: "self_service",
        trial: { allowed: true, maxChannels: 1 },
        // Deliberadamente NO se incluye "website": el componente "Website" de
        // Chatwoot es su web corporativa (sección Core Platform), no el widget
        // del negocio. El componente real del canal es "Live-Chat Widget".
        providerComponentMatchers: ["live-chat widget", "widget"],
    },
    {
        slug: "telegram",
        label: "Telegram",
        description: "Conecta un bot de Telegram con el token que te da BotFather.",
        chatwootChannelTypes: ["Channel::Telegram"],
        connection: "self_service",
        trial: { allowed: true, maxChannels: 1 },
        providerComponentMatchers: ["telegram"],
    },
    {
        slug: "tiktok",
        label: "TikTok",
        description: "Conecta tu cuenta de TikTok Business para recibir sus mensajes.",
        chatwootChannelTypes: ["Channel::Tiktok"],
        connection: "assisted",
        trial: { allowed: false, maxChannels: null },
        providerComponentMatchers: ["tiktok"],
    },
    {
        slug: "instagram",
        label: "Instagram",
        description: "Conecta tu cuenta de Instagram para recibir sus mensajes directos.",
        chatwootChannelTypes: ["Channel::Instagram"],
        connection: "assisted",
        trial: { allowed: false, maxChannels: null },
        providerComponentMatchers: ["instagram"],
    },
    {
        slug: "facebook",
        label: "Facebook",
        description: "Conecta la página de Facebook de tu negocio para recibir sus mensajes.",
        chatwootChannelTypes: ["Channel::FacebookPage"],
        connection: "assisted",
        trial: { allowed: false, maxChannels: null },
        providerComponentMatchers: ["facebook", "messenger"],
    },
    {
        slug: "whatsapp",
        label: "WhatsApp",
        description: "Conecta tu número de WhatsApp Business con las credenciales de Meta Cloud API.",
        chatwootChannelTypes: ["Channel::Whatsapp"],
        connection: "self_service",
        trial: { allowed: false, maxChannels: null },
        providerComponentMatchers: ["whatsapp"],
    },
];

export const UNKNOWN_CHANNEL_ENTRY: ChannelCatalogEntry = {
    slug: "otro",
    label: "Otros canales",
    description: "Canales conectados que SimpliaLeads todavía no sabe configurar desde aquí.",
    chatwootChannelTypes: [],
    connection: "assisted",
    trial: { allowed: false, maxChannels: null },
    providerComponentMatchers: [],
};

const normalize = (value: unknown): string => String(value ?? "").trim().toLowerCase();

export const resolveChannelSlug = (chatwootChannelType: unknown): ChannelSlug => {
    const target = normalize(chatwootChannelType);
    if (!target) return "otro";
    for (const entry of CHANNEL_CATALOG) {
        if (entry.chatwootChannelTypes.some((type) => normalize(type) === target)) return entry.slug;
    }
    return "otro";
};

export const findChannelEntry = (slug: ChannelSlug): ChannelCatalogEntry =>
    CHANNEL_CATALOG.find((entry) => entry.slug === slug) ?? UNKNOWN_CHANNEL_ENTRY;

export const describeUnknownChannel = (chatwootChannelType: unknown): string => {
    const raw = String(chatwootChannelType ?? "").trim();
    if (!raw) return "Canal sin identificar";
    const bare = raw.replace(/^Channel::/i, "").trim();
    if (!bare) return "Canal sin identificar";
    return bare.replace(/([a-z\d])([A-Z])/g, "$1 $2");
};

export const isChannelLockedForTier = (tier: PlanTier, slug: ChannelSlug): boolean =>
    tier === "trial" && !findChannelEntry(slug).trial.allowed;

export const isChannelQuotaReached = (
    tier: PlanTier,
    slug: ChannelSlug,
    existingCount: number,
): boolean => {
    if (tier !== "trial") return false;
    const { trial } = findChannelEntry(slug);
    if (!trial.allowed) return true;
    if (trial.maxChannels === null) return false;
    return existingCount >= trial.maxChannels;
};

export const isSelfServiceChannel = (slug: ChannelSlug): boolean =>
    findChannelEntry(slug).connection === "self_service";

export const matchesChannelComponent = (slug: ChannelSlug, componentPublicName: unknown): boolean => {
    const name = normalize(componentPublicName);
    if (!name) return false;
    return findChannelEntry(slug).providerComponentMatchers.some((matcher) => name.includes(matcher));
};
