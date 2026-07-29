import { supabase } from "@/lib/supabase";
import { requireChatwootAccountId } from "@/lib/chatwootRuntimeConfig";
import type {
    MetaAdsCampaignConfigResponse,
    MetaCampaignInsightsResponse,
    SaveMetaAdsCampaignConfigParams,
} from "@/features/meta-ads/model/metaAdsInsightsModel";

export interface FetchMetaCampaignInsightsParams {
    since: string;
    until: string;
    forceRefresh?: boolean;
}

const errorMessage = (error: unknown) => {
    if (error instanceof Error) return error.message;
    if (typeof error === "string") return error;
    const record = error && typeof error === "object" ? error as { message?: unknown } : {};
    return String(record.message || "No se pudo cargar Meta Ads.");
};

const parseFunctionError = async (error: unknown) => {
    const context = error && typeof error === "object"
        ? (error as { context?: Response }).context
        : null;

    if (context) {
        try {
            const payload = await context.clone().json() as { error?: unknown; message?: unknown };
            return String(payload.error || payload.message || errorMessage(error));
        } catch {
            return errorMessage(error);
        }
    }

    return errorMessage(error);
};

export const metaAdsInsightsClient = {
    async fetchCampaignInsights(params: FetchMetaCampaignInsightsParams): Promise<MetaCampaignInsightsResponse> {
        const { data, error } = await supabase.functions.invoke("meta-campaign-insights", {
            body: {
                accountId: requireChatwootAccountId(),
                since: params.since,
                until: params.until,
                forceRefresh: params.forceRefresh === true,
            },
        });

        if (error) throw new Error(await parseFunctionError(error));

        const payload = data as MetaCampaignInsightsResponse & { error?: string };
        if (!payload?.ok) {
            throw new Error(payload?.error || "No se pudo cargar Meta Ads.");
        }

        return payload;
    },

    async fetchCampaignConfig(accountId?: number) {
        const { data, error } = await supabase.functions.invoke("meta-campaign-insights", {
            body: { action: "get_config", accountId: accountId ?? requireChatwootAccountId() },
        });

        if (error) throw new Error(await parseFunctionError(error));

        const payload = data as MetaAdsCampaignConfigResponse & { error?: string };
        if (!payload?.ok) {
            throw new Error(payload?.error || "No se pudo cargar la configuracion de Meta Ads.");
        }

        return payload.config;
    },

    async saveCampaignConfig(params: SaveMetaAdsCampaignConfigParams) {
        const { data, error } = await supabase.functions.invoke("meta-campaign-insights", {
            body: {
                action: "save_config",
                accountId: params.accountId ?? requireChatwootAccountId(),
                adAccountId: params.adAccountId,
                accessToken: params.accessToken,
                graphApiVersion: params.graphApiVersion,
            },
        });

        if (error) throw new Error(await parseFunctionError(error));

        const payload = data as MetaAdsCampaignConfigResponse & { error?: string };
        if (!payload?.ok) {
            throw new Error(payload?.error || "No se pudo guardar la configuracion de Meta Ads.");
        }

        return payload.config;
    },

    async revokeToken(accountId?: number) {
        const { data, error } = await supabase.functions.invoke("meta-campaign-insights", {
            body: { action: "revoke_token", accountId: accountId ?? requireChatwootAccountId() },
        });

        if (error) throw new Error(await parseFunctionError(error));

        const payload = data as MetaAdsCampaignConfigResponse & { error?: string };
        if (!payload?.ok) {
            throw new Error(payload?.error || "No se pudo revocar el token de Meta Ads.");
        }

        return payload.config;
    },
};
