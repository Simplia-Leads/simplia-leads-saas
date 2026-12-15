// Catálogo de canales de Chatwoot que /integraciones sabe describir.
//
// Por qué existe: antes el módulo filtraba los inboxes a dos tipos fijos
// (Channel::Telegram y Channel::WebWidget) y descartaba todo lo demás, así que
// el inbox de WhatsApp que Simplia provisiona a mano era INVISIBLE para el
// negocio y cualquier canal nuevo de Chatwoot lo seguiría siendo hasta el
// siguiente despliegue. Aquí el catálogo solo aporta CÓMO se describe y se
// conecta un canal; lo que se muestra sale siempre de lo que Chatwoot
// responde, y un tipo desconocido se degrada a una entrada genérica en vez de
// desaparecer (ver resolveChannelSlug / describeUnknownChannel).
//
// Verificado contra el código fuente de Chatwoot (Api::V1::Accounts::
// InboxesController + config/routes.rb): POST /inboxes solo acepta
// web_widget, api, email, line, telegram, whatsapp y sms. Facebook, Instagram
// y TikTok NO son creables por API — usan un handshake OAuth propio de
// Chatwoot con la Meta App de Chatwoot — y por eso están marcados como
// "assisted": los conecta Simplia, no el negocio.
//
// Sin React, sin Supabase, sin APIs del navegador. Este fichero tiene un
// gemelo para Deno en supabase/functions/_shared/channel-catalog.ts; si
// cambias uno tienes que cambiar el otro (tests/features/channelCatalogParity.test.mjs).
import type { PlanTier } from "../billing/planTier";

export type ChannelSlug =
    | "whatsapp"
    | "telegram"
    | "web_widget"
    | "facebook"
    | "instagram"
    | "tiktok"
    | "otro";

/**
 * self_service: el negocio lo conecta solo desde /integraciones (Chatwoot lo
 *   crea por API con credenciales que se pegan en un formulario).
 * assisted: Chatwoot no permite crearlo por API; el negocio lo solicita y
 *   Simplia lo conecta. Nunca se le enseña Chatwoot al negocio.
 */
export type ChannelConnectionMode = "self_service" | "assisted";

export interface ChannelCatalogEntry {
    slug: ChannelSlug;
    label: string;
    description: string;
    /** Valores de `channel_type` que devuelve Chatwoot para este canal. */
    chatwootChannelTypes: string[];
    connection: ChannelConnectionMode;
    /** Qué puede hacer una organización en prueba gratuita (SL-PMO-011). */
    trial: { allowed: boolean; maxChannels: number | null };
    /**
     * Fragmentos (en minúsculas) que se buscan dentro del nombre público de
     * los componentes de provider_status_components para saber si el
     * proveedor está reportando una caída que afecta a ESTE canal.
     */
    providerComponentMatchers: string[];
}

/**
 * El orden es el de presentación en /integraciones, y va de lo más simple a lo que depende de más
 * cosas (decisión del dueño, 2026-12-14): el sitio web se conecta pegando un código, y WhatsApp
 * exige portafolio comercial, número verificado y una app de Meta. Poner WhatsApp primero hacía
 * que el negocio empezara por lo más difícil y abandonara.
 *
 * **El espejo Deno (`_shared/channel-catalog.ts`) se compara con `deepEqual`: cambia los dos.**
 */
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

/** Entrada sintética para cualquier `Channel::X` que el catálogo no conozca. */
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

/**
 * Traduce el `channel_type` de Chatwoot al slug del catálogo. Un tipo
 * desconocido devuelve "otro" — nunca null, para que la UI no tenga la
 * tentación de ocultarlo.
 */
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

/**
 * Nombre legible para un tipo que no está en el catálogo:
 * "Channel::Line" -> "Line". Se muestra tal cual junto al inbox para que el
 * negocio vea que existe aunque todavía no sepamos configurarlo.
 */
export const describeUnknownChannel = (chatwootChannelType: unknown): string => {
    const raw = String(chatwootChannelType ?? "").trim();
    if (!raw) return "Canal sin identificar";
    const bare = raw.replace(/^Channel::/i, "").trim();
    if (!bare) return "Canal sin identificar";
    // "FacebookPage" -> "Facebook Page"
    return bare.replace(/([a-z\d])([A-Z])/g, "$1 $2");
};

/** true cuando el canal completo debe mostrarse bloqueado por plan. */
export const isChannelLockedForTier = (tier: PlanTier, slug: ChannelSlug): boolean =>
    tier === "trial" && !findChannelEntry(slug).trial.allowed;

/**
 * true cuando el negocio ya agotó su cupo de este canal. Solo aplica en
 * prueba gratuita: un plan de pago no tiene tope propio (lo limita Chatwoot).
 */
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

/** true si el negocio puede conectarlo por su cuenta desde /integraciones. */
export const isSelfServiceChannel = (slug: ChannelSlug): boolean =>
    findChannelEntry(slug).connection === "self_service";

/**
 * Peor estado que el proveedor reporta para los componentes que afectan a
 * este canal. Devuelve null cuando ningún componente le corresponde: eso es
 * "no tengo dato", no "está bien".
 */
export const matchesChannelComponent = (slug: ChannelSlug, componentPublicName: unknown): boolean => {
    const name = normalize(componentPublicName);
    if (!name) return false;
    return findChannelEntry(slug).providerComponentMatchers.some((matcher) => name.includes(matcher));
};
