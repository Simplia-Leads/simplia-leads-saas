import type { ChatwootChannel, ChannelConnectionRequest, ChannelsSnapshot } from "../../../infrastructure/supabase/OrganizationIntegrationsClient";
import {
    CHANNEL_CATALOG,
    findChannelEntry,
    isChannelLockedForTier,
    isChannelQuotaReached,
    type ChannelCatalogEntry,
    type ChannelSlug,
} from "../../../domain/channels/channelCatalog";
import { resolveChannelHealth, type ChannelHealth } from "../../../domain/channels/channelHealth";
import type { PlanTier } from "../../../domain/billing/planTier";

/** Todo lo que una tarjeta de canal necesita para pintarse. */
export interface ChannelCardModel {
    entry: ChannelCatalogEntry;
    channels: ChatwootChannel[];
    health: ChannelHealth;
    locked: boolean;
    quotaReached: boolean;
    /** Solicitud de conexión asistida abierta, si la hay. */
    openRequest: ChannelConnectionRequest | null;
}

export const channelsOfType = (channels: ChatwootChannel[], slug: ChannelSlug): ChatwootChannel[] =>
    channels.filter((channel) => channel.channelType === slug);

/** Inboxes cuyo tipo el catálogo no conoce: se muestran, nunca se ocultan. */
export const unknownChannels = (channels: ChatwootChannel[]): ChatwootChannel[] =>
    channels.filter((channel) => channel.channelType === "otro");

const latestInboundAt = (channels: ChatwootChannel[]): string | null => {
    let latest: string | null = null;
    let latestMs = Number.NEGATIVE_INFINITY;
    for (const channel of channels) {
        if (!channel.lastInboundAt) continue;
        const parsed = Date.parse(channel.lastInboundAt);
        if (Number.isNaN(parsed) || parsed <= latestMs) continue;
        latestMs = parsed;
        latest = channel.lastInboundAt;
    }
    return latest;
};

/**
 * Construye el modelo de una tarjeta. La salud se calcula agregando los
 * inboxes de ese canal: si CUALQUIERA pide reconexión, la tarjeta lo dice, y
 * la actividad es la del inbox más reciente.
 */
export const buildChannelCardModel = (
    entry: ChannelCatalogEntry,
    snapshot: ChannelsSnapshot,
    tier: PlanTier,
    nowMs: number = Date.now(),
): ChannelCardModel => {
    const channels = channelsOfType(snapshot.channels, entry.slug);
    return {
        entry,
        channels,
        health: resolveChannelHealth({
            inboxCount: channels.length,
            reauthorizationRequired: channels.some((channel) => channel.reauthorizationRequired),
            providerStatus: snapshot.providerStatusBySlug[entry.slug] ?? null,
            providerLastSuccessAt: snapshot.providerLastSuccessAt,
            lastInboundAt: latestInboundAt(channels),
        }, nowMs),
        locked: isChannelLockedForTier(tier, entry.slug),
        quotaReached: isChannelQuotaReached(tier, entry.slug, channels.length),
        openRequest: snapshot.requests.find((request) => request.slug === entry.slug) ?? null,
    };
};

export const buildChannelCardModels = (
    snapshot: ChannelsSnapshot,
    tier: PlanTier,
    nowMs: number = Date.now(),
): ChannelCardModel[] =>
    CHANNEL_CATALOG.map((entry) => buildChannelCardModel(entry, snapshot, tier, nowMs));

/**
 * El tier que manda es el que resuelve el backend junto con los canales; el
 * de AuthContext es el respaldo mientras esa respuesta no ha llegado.
 */
export const resolveEffectiveTier = (snapshot: ChannelsSnapshot, fallback: PlanTier): PlanTier =>
    snapshot.planTier ?? fallback;

export const channelLabel = (slug: ChannelSlug): string => findChannelEntry(slug).label;

/** Módulo con el que se etiqueta el ticket de una conexión asistida. */
export const channelRequestModule = (slug: ChannelSlug): string => `integraciones:${slug}`;

export const buildChannelRequestDescription = (slug: ChannelSlug, businessDetail: string): string => {
    const label = findChannelEntry(slug).label;
    const detail = businessDetail.trim();
    return [
        `Solicitud de conexión del canal ${label} desde /integraciones.`,
        detail ? `Datos que aporta el negocio: ${detail}` : "El negocio no añadió datos adicionales.",
    ].join("\n\n");
};

// El snippet de instalación embebe el widget de Chatwoot en la página del
// negocio. baseUrl viene de la Edge Function (la instancia REAL de ese
// negocio — self-hosted o Cloud), nunca hardcodeado a app.chatwoot.com.
export const buildWebsiteWidgetSnippet = (baseUrl: string, websiteToken: string): string => `<script>
  (function(d,t) {
    var BASE_URL="${baseUrl}";
    var g=d.createElement(t),s=d.getElementsByTagName(t)[0];
    g.src=BASE_URL+"/packs/js/sdk.js";
    g.defer = true;
    g.async = true;
    s.parentNode.insertBefore(g,s);
    g.onload=function(){
      window.chatwootSDK.run({
        websiteToken: '${websiteToken}',
        baseUrl: BASE_URL,
      });
    };
  })(document,"script");
</script>`;
