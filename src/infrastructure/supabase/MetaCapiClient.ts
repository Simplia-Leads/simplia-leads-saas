import { supabase } from "@/lib/supabase";
import { requireChatwootAccountId } from "@/lib/chatwootRuntimeConfig";
import type { AdClickItem, AdClickListParams, AdClickListResult } from "@/domain/meta/adClickPicker";
import { AD_CLICK_PAGE_SIZE } from "@/domain/meta/adClickPicker";
import type {
    MetaCapiConfigResponse,
    MetaCapiErrorInfo,
    MetaCapiEventResponse,
    MetaAssignDatasetResult,
    MetaCredential,
    MetaDatasetAssignmentKey,
    MetaDatasetAssignmentResponse,
    SaveMetaCapiConfigParams,
    SaveMetaCredentialParams,
    SendMetaCapiEventParams,
    TestMetaCapiEventParams,
} from "@/domain/meta/metaCapiConfig";

/**
 * Error de una llamada a Meta CAPI que conserva lo que contestó Meta. Sin esto el navegador solo
 * recibía un texto y se perdían `error_user_title`, `error_user_msg` y el `fbtrace_id`, que son lo
 * único que permite saber por qué Meta rechazó un evento.
 */
export class MetaCapiRequestError extends Error {
    readonly metaError: MetaCapiErrorInfo | null;

    constructor(message: string, metaError: MetaCapiErrorInfo | null = null) {
        super(message);
        this.name = "MetaCapiRequestError";
        this.metaError = metaError;
    }
}

const errorMessage = (error: unknown) => {
    if (error instanceof Error) return error.message;
    if (typeof error === "string") return error;
    const record = error && typeof error === "object" ? error as { message?: unknown } : {};
    return String(record.message || "No se pudo comunicar con Meta CAPI.");
};

// El cuerpo de la respuesta fallida trae el texto de Meta y su detalle: se devuelven los dos.
const parseFunctionFailure = async (error: unknown): Promise<{ message: string; metaError: MetaCapiErrorInfo | null }> => {
    const context = error && typeof error === "object"
        ? (error as { context?: Response }).context
        : null;

    if (context) {
        try {
            const payload = await context.clone().json() as {
                error?: unknown;
                message?: unknown;
                metaError?: MetaCapiErrorInfo | null;
            };
            return {
                message: String(payload.error || payload.message || errorMessage(error)),
                metaError: payload.metaError || null,
            };
        } catch {
            return { message: errorMessage(error), metaError: null };
        }
    }

    return { message: errorMessage(error), metaError: null };
};

const parseFunctionError = async (error: unknown) => (await parseFunctionFailure(error)).message;

const throwFunctionError = async (error: unknown): Promise<never> => {
    const failure = await parseFunctionFailure(error);
    throw new MetaCapiRequestError(failure.message, failure.metaError);
};

const assertEventResponse = (payload: MetaCapiEventResponse & { error?: string }) => {
    if (!payload?.ok) {
        throw new MetaCapiRequestError(
            payload?.error || "No se pudo enviar el evento a Meta CAPI.",
            payload?.metaError || null,
        );
    }

    return payload;
};

export const metaCapiClient = {
    async fetchConfig(accountId?: number) {
        const { data, error } = await supabase.functions.invoke("meta-capi", {
            body: { action: "get_config", accountId: accountId ?? requireChatwootAccountId() },
        });

        if (error) throw new Error(await parseFunctionError(error));

        const payload = data as MetaCapiConfigResponse & { error?: string; credential?: MetaCredential };
        if (!payload?.ok) {
            throw new Error(payload?.error || "No se pudo cargar la configuracion de Meta CAPI.");
        }

        return { config: payload.config, credential: payload.credential };
    },

    async saveConfig(params: SaveMetaCapiConfigParams) {
        const { data, error } = await supabase.functions.invoke("meta-capi", {
            body: {
                action: "save_config",
                accountId: params.accountId ?? requireChatwootAccountId(),
                datasetId: params.datasetId,
                eventSourceUrl: params.eventSourceUrl,
                eventName: params.eventName,
                source: params.source,
                systemName: params.systemName,
                appointmentStatus: params.appointmentStatus,
                actionSource: params.actionSource,
                defaultChannel: params.defaultChannel,
                clientUserAgent: params.clientUserAgent,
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

    /**
     * Guarda la credencial COMPARTIDA de Meta (token + versión de la Graph API) para las dos
     * integraciones. Si Meta dice que el token no sirve, no se guarda nada y el anterior sigue vivo.
     */
    async saveCredential(params: SaveMetaCredentialParams) {
        const { data, error } = await supabase.functions.invoke("meta-capi", {
            body: {
                action: "save_credential",
                accountId: params.accountId ?? requireChatwootAccountId(),
                accessToken: params.accessToken,
                graphVersion: params.graphVersion,
            },
        });

        if (error) await throwFunctionError(error);

        const payload = data as { ok?: boolean; error?: string; credential?: MetaCredential };
        if (!payload?.ok) throw new Error(payload?.error || "No se pudo guardar tu conexión con Meta.");
        return payload.credential as MetaCredential;
    },

    /** Le pregunta a Meta qué permisos tiene el token y hasta cuándo vale. No cambia nada. */
    async verifyCredential(accountId?: number) {
        const { data, error } = await supabase.functions.invoke("meta-capi", {
            body: { action: "verify_credential", accountId: accountId ?? requireChatwootAccountId() },
        });

        if (error) await throwFunctionError(error);

        const payload = data as { ok?: boolean; error?: string; credential?: MetaCredential };
        if (!payload?.credential) throw new Error(payload?.error || "No se pudo comprobar tu conexión con Meta.");
        return payload.credential;
    },

    /** Estado REAL de la asignación de cada conjunto a la cuenta publicitaria, leído de Meta. */
    async verifyDatasetAssignment(accountId?: number) {
        const { data, error } = await supabase.functions.invoke("meta-capi", {
            body: { action: "verify_dataset_assignment", accountId: accountId ?? requireChatwootAccountId() },
        });

        if (error) await throwFunctionError(error);

        const payload = data as MetaDatasetAssignmentResponse & { error?: string };
        if (!payload?.ok) throw new Error(payload?.error || "No se pudo comprobar la asignación en Meta.");
        return payload;
    },

    /** Asocia UN conjunto de Simplia Leads a la cuenta publicitaria, con un clic. */
    async assignDatasetToAdAccount(key: MetaDatasetAssignmentKey, accountId?: number) {
        const { data, error } = await supabase.functions.invoke("meta-capi", {
            body: { action: "assign_dataset_to_ad_account", key, accountId: accountId ?? requireChatwootAccountId() },
        });

        if (error) await throwFunctionError(error);

        const payload = data as MetaAssignDatasetResult;
        if (!payload?.ok) throw new Error(payload?.error || "Meta no permitió asociar el conjunto.");
        return payload;
    },

    /**
     * Clics de anuncio (`ctwa_clid`) de las conversaciones de WhatsApp del negocio, del más
     * reciente al más antiguo, con la paginación y los filtros resueltos en el servidor.
     */
    async listAdClicks(params: AdClickListParams): Promise<AdClickListResult> {
        const { data, error } = await supabase.functions.invoke("meta-capi", {
            body: {
                action: "list_ad_clicks",
                accountId: requireChatwootAccountId(),
                search: params.search.trim() || undefined,
                sinceDays: params.sinceDays,
                from: params.from || undefined,
                to: params.to || undefined,
                limit: AD_CLICK_PAGE_SIZE,
                offset: (Math.max(1, params.page) - 1) * AD_CLICK_PAGE_SIZE,
            },
        });

        if (error) await throwFunctionError(error);

        const payload = data as { ok?: boolean; error?: string; total?: number; items?: AdClickItem[]; truncated?: boolean };
        if (!payload?.ok) throw new Error(payload?.error || "No se pudieron consultar los clics de anuncio.");
        return { total: Number(payload.total) || 0, items: payload.items ?? [], truncated: Boolean(payload.truncated) };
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
                // La acción elegida decide el nombre del evento; la venta además manda su monto,
                // porque Meta exige `value` en `Purchase`.
                eventName: params.eventName,
                value: params.value,
            },
        });

        if (error) await throwFunctionError(error);
        return assertEventResponse(data as MetaCapiEventResponse & { error?: string });
    },
};
