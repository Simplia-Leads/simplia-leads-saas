import type { ChatwootChannel } from "../../../infrastructure/supabase/OrganizationIntegrationsClient";
import { isChannelQuotaExceededForTrial, isFeatureLockedForTier, type PlanTier } from "../../../domain/billing/planTier";

export const telegramChannels = (channels: ChatwootChannel[]): ChatwootChannel[] =>
    channels.filter((channel) => channel.channelType === "telegram");

export const websiteChannels = (channels: ChatwootChannel[]): ChatwootChannel[] =>
    channels.filter((channel) => channel.channelType === "web_widget");

/** true cuando el negocio ya no puede conectar OTRO canal de Telegram (tope de trial). */
export const isTelegramQuotaReached = (tier: PlanTier, channels: ChatwootChannel[]): boolean =>
    isChannelQuotaExceededForTrial(tier, telegramChannels(channels).length);

/** true cuando el módulo de Sitio web debe mostrarse bloqueado (trial). */
export const isWebsiteChannelLocked = (tier: PlanTier): boolean =>
    isFeatureLockedForTier(tier, "website_channel");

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
