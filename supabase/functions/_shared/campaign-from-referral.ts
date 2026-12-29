/**
 * De qué anuncio viene un lead y cómo se llama su campaña (2026-12-15).
 *
 * Pedido del dueño: que el asistente llene solo el atributo `campana` del contacto cuando la persona
 * entra por un anuncio, con el nombre de campaña que se pueda averiguar, sin intervención de nadie.
 *
 * Reglas puras, sin red ni base. La lectura de Meta (Graph) y la escritura en Chatwoot viven en
 * `_shared/campaign-from-ad.ts`.
 * Copia exacta de src/domain/meta/campaignFromReferral.ts (`campaignFromReferralParity`). Si cambias una, cambia la otra.
 *
 * Qué trae el `referral` según el canal (docs/integraciones/META_ADS_Y_CAPI.md §11):
 *   - WhatsApp (clic a WhatsApp): `source_id` (el id del ANUNCIO), `source_type` («ad» o «post»), `headline`,
 *     `source_url`, `ctwa_clid`. Chatwoot lo guarda tal cual en `content_attributes.referral`.
 *   - Facebook e Instagram (clic a Messenger o a mensajes de Instagram): `source = "ADS"`, `type`, `ad_id` y
 *     `ads_context_data.ad_title`. Chatwoot de serie NO lo guarda; si alguna instancia lo guarda, se lee aquí.
 *   - TikTok: no trae nada, ni Meta ni Chatwoot tienen un equivalente. Queda vacío.
 */

export type AdReferralShape = "whatsapp" | "messenger";

export interface AdReferral {
    shape: AdReferralShape;
    /** Id del anuncio (o de la publicación, si `sourceType` es «post»). Vacío si el referral no lo trae. */
    sourceId: string;
    /** «ad», «post» o vacío. Solo viene en WhatsApp. */
    sourceType: string;
    /** Título del anuncio tal como lo ve la persona. Vacío si no viene. */
    headline: string;
}

export type CampaignNameSource = "graph" | "headline" | "source_id";

export interface ResolvedCampaign {
    name: string;
    source: CampaignNameSource;
}

export type CampaignWriteDecision =
    | { action: "skip"; reason: "no_referral" | "has_campaign" }
    | { action: "write"; referral: AdReferral };

export const CAMPAIGN_NAME_MAX_LENGTH = 120;

const text = (value: unknown): string => {
    if (typeof value === "string") return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
    return "";
};

const asRecord = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

/** Una sola línea, sin espacios repetidos y con un tope: el nombre acaba en una celda y en un filtro. */
export const cleanCampaignName = (value: unknown): string =>
    text(value).replace(/\s+/g, " ").slice(0, CAMPAIGN_NAME_MAX_LENGTH).trim();

/**
 * Lee el `referral` de un anuncio desde `content_attributes` de un mensaje. Devuelve `null` si no hay referral,
 * si no viene de un anuncio (un enlace `m.me` corto no lo es) o si no trae nada con qué nombrar la campaña.
 */
export const readAdReferral = (contentAttributes: unknown): AdReferral | null => {
    const referral = asRecord(asRecord(contentAttributes).referral);
    if (Object.keys(referral).length === 0) return null;

    // Facebook e Instagram: `source` es «ADS» o «SHORTLINK». Solo el primero es un anuncio.
    const messengerSource = text(referral.source).toUpperCase();
    const isMessengerShape = Boolean(messengerSource) || referral.ad_id !== undefined
        || referral.ads_context_data !== undefined;
    if (isMessengerShape) {
        if (messengerSource && messengerSource !== "ADS") return null;
        const sourceId = text(referral.ad_id);
        const headline = cleanCampaignName(asRecord(referral.ads_context_data).ad_title);
        if (!sourceId && !headline) return null;
        return { shape: "messenger", sourceId, sourceType: "ad", headline };
    }

    const sourceId = text(referral.source_id);
    const headline = cleanCampaignName(referral.headline);
    if (!sourceId && !headline) return null;
    return { shape: "whatsapp", sourceId, sourceType: text(referral.source_type).toLowerCase(), headline };
};

/**
 * El id con el que se le pregunta a Graph por la campaña: solo un id de ANUNCIO, que son dígitos. En WhatsApp un
 * `source_type` «post» trae el id de una publicación, que Graph no resuelve como anuncio.
 */
export const graphAdIdOf = (referral: AdReferral | null): string => {
    if (!referral || referral.sourceType === "post") return "";
    return /^\d{5,25}$/.test(referral.sourceId) ? referral.sourceId : "";
};

/**
 * El nombre que se escribe en `campana`: el de la campaña que devolvió Graph; si no hay, el título del anuncio;
 * si tampoco, el id que trae el referral. `null` solo si el referral no trae ninguna de las tres cosas.
 */
export const resolveCampaignFromReferral = (
    referral: AdReferral | null,
    graphCampaignName?: unknown,
): ResolvedCampaign | null => {
    if (!referral) return null;
    const fromGraph = cleanCampaignName(graphCampaignName);
    if (fromGraph) return { name: fromGraph, source: "graph" };
    const fromHeadline = cleanCampaignName(referral.headline);
    if (fromHeadline) return { name: fromHeadline, source: "headline" };
    const fromSourceId = cleanCampaignName(referral.sourceId);
    if (fromSourceId) return { name: fromSourceId, source: "source_id" };
    return null;
};

/** ¿Alguno de estos valores de `campana` ya tiene contenido? Un valor humano o de importación nunca se pisa. */
export const hasCampaignValue = (...values: unknown[]): boolean =>
    values.some((value) => text(value) !== "");

/**
 * ¿Hay que escribir `campana`? Solo si el mensaje trae el referral de un anuncio y el lead no tiene campaña
 * (ni en el contacto ni en la conversación).
 */
export const decideCampaignWrite = (input: {
    contentAttributes: unknown;
    existingCampaigns: unknown[];
}): CampaignWriteDecision => {
    const referral = readAdReferral(input.contentAttributes);
    if (!referral) return { action: "skip", reason: "no_referral" };
    if (hasCampaignValue(...input.existingCampaigns)) return { action: "skip", reason: "has_campaign" };
    return { action: "write", referral };
};
