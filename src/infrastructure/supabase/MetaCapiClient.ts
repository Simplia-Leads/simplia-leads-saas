import { supabase } from "@/lib/supabase";
import { requireChatwootAccountId } from "@/lib/chatwootRuntimeConfig";
import type {
    MetaCapiConfigResponse,
    MetaCapiEventResponse,
    SaveMetaCapiConfigParams,
    SendMetaCapiEventParams,
    TestMetaCapiEventParams,
} from "@/domain/meta/metaCapiConfig";

const errorMessage = (error: unknown) => {
    if (error instanceof Error) return error.message;
    if (typeof error === "string") return error;
    const record = error && typeof error === "object" ? error as { message?: unknown } : {};
    return String(record.message || "No se pudo comunicar con Meta CAPI.");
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

const assertEventResponse = (payload: MetaCapiEventResponse & { error?: string }) => {
    if (!payload?.ok) {
        throw new Error(payload?.error || "No se pudo enviar el evento a Meta CAPI.");
    }

    return payload;
};

export const metaCapiClient = {
    async fetchConfig(accountId?: number) {
        const { data, error } = await supabase.functions.invoke("meta-capi", {
            body: { action: "get_config", accountId: accountId ?? requireChatwootAccountId() },
        });

        if (error) throw new Error(await parseFunctionError(error));

        const payload = data as MetaCapiConfigResponse & { error?: string };
        if (!payload?.ok) {
            throw new Error(payload?.error || "No se pudo cargar la configuracion de Meta CAPI.");
        }

        return payload.config;
    },

    async saveConfig(params: SaveMetaCapiConfigParams) {
        const { data, error } = await supabase.functions.invoke("meta-capi", {
            body: {
                action: "save_config",
                accountId: params.accountId ?? requireChatwootAccountId(),
                graphVersion: params.graphVersion,
                datasetId: params.datasetId,
                accessToken: params.accessToken,
                eventSourceUrl: params.eventSourceUrl,
                eventName: params.eventName,
                source: params.source,
                systemName: params.systemName,
                appointmentStatus: params.appointmentStatus,
                actionSource: params.actionSource,
                defaultChannel: params.defaultChannel,
                clientUserAgent: params.clientUserAgent,
                testEventCode: params.testEventCode,
                whatsappBusinessAccountId: params.whatsappBusinessAccountId,
                pageId: params.pageId,
                enabled: params.enabled,
            },
        });

        if (error) throw new Error(await parseFunctionError(error));

        const payload = data as MetaCapiConfigResponse & { error?: string };
        if (!payload?.ok) {
            throw new Error(payload?.error || "No se pudo guardar la configuracion de Meta CAPI.");
        }

        return payload.config;
    },

    async revokeToken(accountId?: number) {
        const { data, error } = await supabase.functions.invoke("meta-capi", {
            body: { action: "revoke_token", accountId: accountId ?? requireChatwootAccountId() },
        });

        if (error) throw new Error(await parseFunctionError(error));

        const payload = data as MetaCapiConfigResponse & { error?: string };
        if (!payload?.ok) {
            throw new Error(payload?.error || "No se pudo revocar el token de Meta CAPI.");
        }

        return payload.config;
    },

    async sendEvent(params: SendMetaCapiEventParams) {
        const { data, error } = await supabase.functions.invoke("meta-capi", {
            body: {
                action: "send_event",
                accountId: requireChatwootAccountId(),
                eventKind: params.eventKind,
                lead: params.lead,
                channel: params.channel,
                appointmentDate: params.appointmentDate,
                appointmentTime: params.appointmentTime,
                // Donde se cerro la venta: Meta lo usa como action_source del evento.
                saleOrigin: params.saleOrigin,
            },
        });

        if (error) throw new Error(await parseFunctionError(error));
        return assertEventResponse(data as MetaCapiEventResponse & { error?: string });
    },

    async testEvent(params: TestMetaCapiEventParams) {
        const { data, error } = await supabase.functions.invoke("meta-capi", {
            body: {
                action: "test_event",
                accountId: requireChatwootAccountId(),
                lead: params.lead,
                channel: params.channel,
                appointmentDate: params.appointmentDate,
                appointmentTime: params.appointmentTime,
                testEventCode: params.testEventCode,
                scenario: params.scenario,
                ctwaClid: params.ctwaClid,
                preview: params.preview,
            },
        });

        if (error) throw new Error(await parseFunctionError(error));
        return assertEventResponse(data as MetaCapiEventResponse & { error?: string });
    },
};
