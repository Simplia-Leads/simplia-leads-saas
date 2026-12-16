/**
 * `campana` se llena sola cuando el lead entra por un anuncio (2026-12-15).
 *
 * Lo llama `chatwoot-label-webhook` con un mensaje ENTRANTE. Sin modelo y sin bloquear nada:
 *   1. lee el `referral` del anuncio (`content_attributes.referral`) y comprueba que el lead no tenga ya `campana`
 *      (contacto o conversación): un valor humano o de importación nunca se pisa;
 *   2. relee el contacto en Chatwoot (el payload del webhook puede ir un mensaje atrás) y vuelve a comprobarlo;
 *   3. si el negocio tiene Meta conectado, le pregunta a Graph el nombre de la campaña del anuncio; si no hay
 *      token o Graph falla, usa el título del anuncio y, si tampoco hay, el id que trae el referral;
 *   4. escribe `campana` en el contacto, con el token del negocio.
 *
 * El negocio ya viene resuelto por token + cuenta (nunca solo por `account_id`). Nunca lanza y no registra tokens,
 * ids de anuncio, de contacto ni de conversación: solo el resultado.
 */
import {
    decideCampaignWrite,
    graphAdIdOf,
    hasCampaignValue,
    resolveCampaignFromReferral,
    type CampaignNameSource,
} from "./campaign-from-referral.ts";
import { normalizeMetaGraphVersion } from "./meta-graph-version.ts";

type UnknownRecord = Record<string, unknown>;

export type ChatwootContactAccess = { baseUrl: string; accountId: number; apiToken: string };
export type MetaGraphCredential = { accessToken: string; graphVersion: string };

export type CampaignFromAdOutcome =
    | { outcome: "not_applicable" }
    | { outcome: "has_campaign" }
    | { outcome: "no_contact" | "no_access" | "failed" }
    | { outcome: "written"; source: CampaignNameSource };

const GRAPH_TIMEOUT_MS = 3000;
const CHATWOOT_TIMEOUT_MS = 4000;

const asRecord = (value: unknown): UnknownRecord =>
    value && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};

const positiveInteger = (value: unknown): number | null => {
    const numeric = Number(value);
    return Number.isInteger(numeric) && numeric > 0 ? numeric : null;
};

/**
 * El nombre de la campaña de un anuncio, según Graph (`/{ad-id}?fields=campaign{name}`, permiso `ads_read`).
 * Devuelve cadena vacía ante cualquier fallo (sin token, sin permiso, anuncio de otra cuenta, red, tiempo).
 * El token viaja en el encabezado, no en la URL.
 */
export const fetchAdCampaignName = async (params: {
    adId: string;
    accessToken: string;
    graphVersion: unknown;
    fetchImpl?: typeof fetch;
}): Promise<string> => {
    const adId = String(params.adId ?? "").trim();
    const accessToken = String(params.accessToken ?? "").replace(/^Bearer\s+/i, "").trim();
    if (!/^\d{5,25}$/.test(adId) || !accessToken) return "";
    try {
        const version = normalizeMetaGraphVersion(params.graphVersion);
        const response = await (params.fetchImpl ?? fetch)(
            `https://graph.facebook.com/${version}/${adId}?fields=${encodeURIComponent("campaign{name}")}`,
            {
                headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
                signal: AbortSignal.timeout(GRAPH_TIMEOUT_MS),
            },
        );
        if (!response.ok) {
            console.warn("[campana-anuncio] Graph no devolvió la campaña", { status: response.status });
            return "";
        }
        const payload = asRecord(await response.json().catch(() => null));
        return String(asRecord(payload.campaign).name ?? "").trim();
    } catch {
        console.warn("[campana-anuncio] no se pudo consultar a Graph");
        return "";
    }
};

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
    fetchImpl?: typeof fetch;
}): Promise<CampaignFromAdOutcome> => {
    try {
        const body = asRecord(params.body);
        const fetchImpl = params.fetchImpl ?? fetch;

        let decision = decideCampaignWrite({ contentAttributes: null, existingCampaigns: [] });
        for (const candidate of referralCandidates(body)) {
            decision = decideCampaignWrite({ contentAttributes: candidate, existingCampaigns: existingCampaigns(body) });
            if (decision.action === "write" || decision.reason === "has_campaign") break;
        }
        if (decision.action === "skip") {
            return { outcome: decision.reason === "has_campaign" ? "has_campaign" : "not_applicable" };
        }

        const contactId = incomingContactId(body);
        if (!contactId) return { outcome: "no_contact" };
        const access = await params.getChatwootAccess();
        if (!access) return { outcome: "no_access" };

        const contactUrl = `${access.baseUrl.replace(/\/+$/, "")}/api/v1/accounts/${access.accountId}/contacts/${contactId}`;
        const headers = { api_access_token: access.apiToken, "Content-Type": "application/json" };

        // El payload del webhook puede ir un mensaje atrás de lo que ya escribió otro (una persona, la importación).
        const currentResponse = await fetchImpl(contactUrl, {
            method: "GET",
            headers,
            signal: AbortSignal.timeout(CHATWOOT_TIMEOUT_MS),
        });
        if (!currentResponse.ok) return { outcome: "failed" };
        const currentBody = asRecord(await currentResponse.json().catch(() => null));
        const currentAttributes = asRecord(asRecord(currentBody.payload ?? currentBody).custom_attributes);
        if (hasCampaignValue(currentAttributes.campana)) return { outcome: "has_campaign" };

        const adId = graphAdIdOf(decision.referral);
        let graphName = "";
        if (adId) {
            const credential = await params.getMetaCredential().catch(() => null);
            if (credential?.accessToken) {
                graphName = await fetchAdCampaignName({
                    adId,
                    accessToken: credential.accessToken,
                    graphVersion: credential.graphVersion,
                    fetchImpl,
                });
            }
        }

        const resolved = resolveCampaignFromReferral(decision.referral, graphName);
        if (!resolved) return { outcome: "not_applicable" };

        const writeResponse = await fetchImpl(contactUrl, {
            method: "PUT",
            headers,
            body: JSON.stringify({ custom_attributes: { ...currentAttributes, campana: resolved.name } }),
            signal: AbortSignal.timeout(CHATWOOT_TIMEOUT_MS),
        });
        if (!writeResponse.ok) {
            console.warn("[campana-anuncio] Chatwoot rechazó la escritura de campana", { status: writeResponse.status });
            return { outcome: "failed" };
        }
        return { outcome: "written", source: resolved.source };
    } catch {
        console.warn("[campana-anuncio] no se pudo llenar campana desde el anuncio");
        return { outcome: "failed" };
    }
};
