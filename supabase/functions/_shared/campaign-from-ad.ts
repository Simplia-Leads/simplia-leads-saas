/**
 * `campana` se llena sola cuando el lead entra por un anuncio (2026-12-15), y de qué anuncio vino queda guardado
 * (2026-12-26, `public.lead_ad_attributions`).
 *
 * Lo llama `chatwoot-label-webhook` con un mensaje ENTRANTE. Sin modelo y sin bloquear nada:
 *   1. lee el `referral` del anuncio (`content_attributes.referral`);
 *   2. si el negocio tiene Meta conectado, le pregunta a Graph la campaña del anuncio (id y nombre); si no hay
 *      token o Graph falla, el nombre es el título del anuncio y, si tampoco hay, el id que trae el referral;
 *   3. guarda la atribución (`recordAttribution`) aunque el lead ya tenga `campana`: es lo que lee la columna
 *      «Campaña» y lo que se cruza con Meta Ads por el id de la campaña;
 *   4. si el lead no tiene `campana` (contacto o conversación; un valor humano o de importación nunca se pisa),
 *      relee el contacto en Chatwoot (el payload del webhook puede ir un mensaje atrás), vuelve a comprobarlo y
 *      escribe `campana` en el contacto, con el token del negocio.
 *
 * El negocio ya viene resuelto por token + cuenta (nunca solo por `account_id`). Nunca lanza y no registra tokens,
 * ids de anuncio, de contacto ni de conversación: solo el resultado.
 */
import {
    graphAdIdOf,
    hasCampaignValue,
    readAdReferral,
    resolveCampaignFromReferral,
    type AdReferral,
    type CampaignNameSource,
} from "./campaign-from-referral.ts";
import { normalizeMetaGraphVersion } from "./meta-graph-version.ts";

type UnknownRecord = Record<string, unknown>;

export type ChatwootContactAccess = { baseUrl: string; accountId: number; apiToken: string };
export type MetaGraphCredential = { accessToken: string; graphVersion: string };

/** Lo que se guarda en `public.lead_ad_attributions`. El canal lo pone la base, desde la conversación. */
export type AdAttribution = {
    /** Id del anuncio, solo si es uno (dígitos, no una publicación). */
    adId: string | null;
    /** Id de la campaña de Meta, solo si Graph lo devolvió: es lo que se cruza con Meta Ads Insights. */
    campaignId: string | null;
    campaignName: string;
    nameSource: CampaignNameSource;
};

/** `recorded`: quedó guardada; `unchanged`: la base no la aceptó (sin conversación); `failed`: la escritura falló. */
export type AttributionOutcome = "recorded" | "unchanged" | "failed";

type CampaignWriteOutcome =
    | { outcome: "not_applicable" }
    | { outcome: "has_campaign" }
    | { outcome: "no_contact" | "no_access" | "failed" }
    | { outcome: "written"; source: CampaignNameSource };

/** `attribution` solo aparece cuando se pasó `recordAttribution` y el mensaje traía un anuncio. */
export type CampaignFromAdOutcome = CampaignWriteOutcome & { attribution?: AttributionOutcome };

export type AdCampaign = { id: string; name: string };

const GRAPH_TIMEOUT_MS = 3000;
const CHATWOOT_TIMEOUT_MS = 4000;

const asRecord = (value: unknown): UnknownRecord =>
    value && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};

const positiveInteger = (value: unknown): number | null => {
    const numeric = Number(value);
    return Number.isInteger(numeric) && numeric > 0 ? numeric : null;
};

const NO_CAMPAIGN: AdCampaign = { id: "", name: "" };

/**
 * La campaña de un anuncio, según Graph (`/{ad-id}?fields=campaign{id,name}`, permiso `ads_read`). El id es el
 * mismo de Meta Ads Insights. Devuelve id y nombre vacíos ante cualquier fallo (sin token, sin permiso, anuncio de
 * otra cuenta, red, tiempo). El token viaja en el encabezado, no en la URL.
 */
export const fetchAdCampaign = async (params: {
    adId: string;
    accessToken: string;
    graphVersion: unknown;
    fetchImpl?: typeof fetch;
}): Promise<AdCampaign> => {
    const adId = String(params.adId ?? "").trim();
    const accessToken = String(params.accessToken ?? "").replace(/^Bearer\s+/i, "").trim();
    if (!/^\d{5,25}$/.test(adId) || !accessToken) return NO_CAMPAIGN;
    try {
        const version = normalizeMetaGraphVersion(params.graphVersion);
        const response = await (params.fetchImpl ?? fetch)(
            `https://graph.facebook.com/${version}/${adId}?fields=${encodeURIComponent("campaign{id,name}")}`,
            {
                headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
                signal: AbortSignal.timeout(GRAPH_TIMEOUT_MS),
            },
        );
        if (!response.ok) {
            console.warn("[campana-anuncio] Graph no devolvió la campaña", { status: response.status });
            return NO_CAMPAIGN;
        }
        const campaign = asRecord(asRecord(await response.json().catch(() => null)).campaign);
        const id = String(campaign.id ?? "").trim();
        return { id: /^\d{5,25}$/.test(id) ? id : "", name: String(campaign.name ?? "").trim() };
    } catch {
        console.warn("[campana-anuncio] no se pudo consultar a Graph");
        return NO_CAMPAIGN;
    }
};

/** Solo el nombre de la campaña (cadena vacía ante cualquier fallo). */
export const fetchAdCampaignName = async (params: Parameters<typeof fetchAdCampaign>[0]): Promise<string> =>
    (await fetchAdCampaign(params)).name;

/** El contacto del mensaje entrante: `sender` (un contacto en `message_created`) o el de la conversación. */
const incomingContactId = (body: UnknownRecord): number | null => {
    const sender = asRecord(body.sender);
    const senderType = String(sender.type ?? "").toLowerCase();
    const fromSender = senderType === "user" ? null : positiveInteger(sender.id);
    return fromSender ?? positiveInteger(asRecord(asRecord(asRecord(body.conversation).meta).sender).id);
};

const referralCandidates = (body: UnknownRecord): unknown[] => [
    body.content_attributes,
    asRecord(body.message).content_attributes,
];

const existingCampaigns = (body: UnknownRecord): unknown[] => [
    asRecord(asRecord(body.sender).custom_attributes).campana,
    asRecord(asRecord(asRecord(asRecord(body.conversation).meta).sender).custom_attributes).campana,
    asRecord(asRecord(body.conversation).custom_attributes).campana,
];

export const applyCampaignFromAdReferral = async (params: {
    /** El cuerpo del webhook `message_created` de Chatwoot. */
    body: unknown;
    getChatwootAccess: () => Promise<ChatwootContactAccess | null>;
    getMetaCredential: () => Promise<MetaGraphCredential | null>;
    /** Guarda de qué anuncio vino la conversación. `true` si la base la aceptó. Sin ella no se guarda nada. */
    recordAttribution?: (attribution: AdAttribution) => Promise<boolean>;
    fetchImpl?: typeof fetch;
}): Promise<CampaignFromAdOutcome> => {
    let attribution: AttributionOutcome | undefined;
    const withAttribution = (result: CampaignWriteOutcome): CampaignFromAdOutcome =>
        attribution ? { ...result, attribution } : result;
    try {
        const body = asRecord(params.body);
        const fetchImpl = params.fetchImpl ?? fetch;

        let referral: AdReferral | null = null;
        for (const candidate of referralCandidates(body)) {
            referral = readAdReferral(candidate);
            if (referral) break;
        }
        if (!referral) return { outcome: "not_applicable" };
        const adReferral = referral;
        const payloadHasCampaign = hasCampaignValue(...existingCampaigns(body));
        if (payloadHasCampaign && !params.recordAttribution) return { outcome: "has_campaign" };

        // A Graph se le pregunta una sola vez, y solo si hace falta (para la atribución o para escribir `campana`).
        let campaign: AdCampaign | null = null;
        const askGraph = async (): Promise<AdCampaign> => {
            if (campaign) return campaign;
            campaign = NO_CAMPAIGN;
            const adId = graphAdIdOf(adReferral);
            if (adId) {
                const credential = await params.getMetaCredential().catch(() => null);
                if (credential?.accessToken) {
                    campaign = await fetchAdCampaign({
                        adId,
                        accessToken: credential.accessToken,
                        graphVersion: credential.graphVersion,
                        fetchImpl,
                    });
                }
            }
            return campaign;
        };

        if (params.recordAttribution) {
            const fromGraph = await askGraph();
            const named = resolveCampaignFromReferral(adReferral, fromGraph.name);
            if (named) {
                try {
                    const saved = await params.recordAttribution({
                        adId: graphAdIdOf(adReferral) || null,
                        campaignId: fromGraph.id || null,
                        campaignName: named.name,
                        nameSource: named.source,
                    });
                    attribution = saved ? "recorded" : "unchanged";
                } catch {
                    console.warn("[campana-anuncio] no se pudo guardar de qué anuncio vino el lead");
                    attribution = "failed";
                }
            }
        }
        if (payloadHasCampaign) return withAttribution({ outcome: "has_campaign" });

        const contactId = incomingContactId(body);
        if (!contactId) return withAttribution({ outcome: "no_contact" });
        const access = await params.getChatwootAccess();
        if (!access) return withAttribution({ outcome: "no_access" });

        const contactUrl = `${access.baseUrl.replace(/\/+$/, "")}/api/v1/accounts/${access.accountId}/contacts/${contactId}`;
        const headers = { api_access_token: access.apiToken, "Content-Type": "application/json" };

        // El payload del webhook puede ir un mensaje atrás de lo que ya escribió otro (una persona, la importación).
        const currentResponse = await fetchImpl(contactUrl, {
            method: "GET",
            headers,
            signal: AbortSignal.timeout(CHATWOOT_TIMEOUT_MS),
        });
        if (!currentResponse.ok) return withAttribution({ outcome: "failed" });
        const currentBody = asRecord(await currentResponse.json().catch(() => null));
        const currentAttributes = asRecord(asRecord(currentBody.payload ?? currentBody).custom_attributes);
        if (hasCampaignValue(currentAttributes.campana)) return withAttribution({ outcome: "has_campaign" });

        const resolved = resolveCampaignFromReferral(adReferral, (await askGraph()).name);
        if (!resolved) return withAttribution({ outcome: "not_applicable" });

        const writeResponse = await fetchImpl(contactUrl, {
            method: "PUT",
            headers,
            body: JSON.stringify({ custom_attributes: { ...currentAttributes, campana: resolved.name } }),
            signal: AbortSignal.timeout(CHATWOOT_TIMEOUT_MS),
        });
        if (!writeResponse.ok) {
            console.warn("[campana-anuncio] Chatwoot rechazó la escritura de campana", { status: writeResponse.status });
            return withAttribution({ outcome: "failed" });
        }
        return withAttribution({ outcome: "written", source: resolved.source });
    } catch {
        console.warn("[campana-anuncio] no se pudo llenar campana desde el anuncio");
        return withAttribution({ outcome: "failed" });
    }
};
