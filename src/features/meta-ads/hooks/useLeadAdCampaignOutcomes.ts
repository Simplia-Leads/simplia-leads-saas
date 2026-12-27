import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/useAuth";
import { leadAdAttributionClient } from "@/infrastructure/supabase/LeadAdAttributionClient";

/** «Actualizar» de Tendencias la invalida junto con el gasto de Meta (revisión de Codex en el PR #151). */
export const LEAD_AD_CAMPAIGN_OUTCOMES_QUERY_KEY = "lead-ad-campaign-outcomes";

/** Leads, citas y ventas por campaña de Meta en el rango (`lead_ad_campaign_outcomes`). */
export const useLeadAdCampaignOutcomes = (from: string | null, to: string | null) => {
    const { organizationId } = useAuth();
    return useQuery({
        queryKey: [LEAD_AD_CAMPAIGN_OUTCOMES_QUERY_KEY, organizationId, from, to],
        queryFn: () => leadAdAttributionClient.campaignOutcomes(organizationId as string, { from, to }),
        enabled: Boolean(organizationId && from && to),
        staleTime: 5 * 60 * 1000,
        refetchOnWindowFocus: false,
    });
};
