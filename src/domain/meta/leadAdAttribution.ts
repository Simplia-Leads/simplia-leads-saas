/**
 * De qué anuncio vino cada lead (decisión del dueño, 2026-12-26; docs/integraciones/META_ADS_Y_CAPI.md §11).
 *
 * La columna «Campaña» y su filtro leen SOLO esto: lo que guardó `chatwoot-label-webhook` del `referral` del anuncio
 * (`public.lead_ad_attributions`). Lo que una persona o la importación escribió en `campana` no cuenta como campaña
 * de un anuncio. Sin atribución, la conversación es «Sin campaña».
 *
 * El cruce con Meta Ads Insights va por el id de la campaña (`campaignId`), que solo existe si Graph lo devolvió: sin
 * Meta conectado, la atribución queda con el título del anuncio y no se cruza.
 */

export type LeadAdNameSource = "graph" | "headline" | "source_id";

export interface LeadAdAttribution {
    conversationId: string;
    channel: string;
    adId: string | null;
    campaignId: string | null;
    campaignName: string;
    nameSource: LeadAdNameSource;
    firstSeenAt: string;
}

/** Leads, citas y ventas que trajo una campaña de Meta (`public.lead_ad_campaign_outcomes`). */
export interface LeadAdCampaignOutcome {
    campaignId: string;
    campaignName: string;
    leads: number;
    appointments: number;
    sales: number;
}

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** La campaña de cada conversación, por su id. Una conversación sin atribución no está en el mapa. */
export const campaignByConversation = (attributions: readonly LeadAdAttribution[]): Map<string, string> => {
    const byConversation = new Map<string, string>();
    for (const attribution of attributions) {
        const name = text(attribution.campaignName);
        if (name) byConversation.set(String(attribution.conversationId), name);
    }
    return byConversation;
};

/** Lo que vale cada `name_source` desconocido o raro: el id, que es lo menos informativo. */
export const parseLeadAdNameSource = (value: unknown): LeadAdNameSource =>
    value === "graph" || value === "headline" ? value : "source_id";

const nonNegative = (value: unknown): number => {
    const numeric = Number(value);
    return Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : 0;
};

export const parseLeadAdCampaignOutcome = (row: {
    campaign_id?: unknown;
    campaign_name?: unknown;
    leads?: unknown;
    appointments?: unknown;
    sales?: unknown;
}): LeadAdCampaignOutcome | null => {
    const campaignId = text(row.campaign_id);
    if (!campaignId) return null;
    return {
        campaignId,
        campaignName: text(row.campaign_name) || campaignId,
        leads: nonNegative(row.leads),
        appointments: nonNegative(row.appointments),
        sales: nonNegative(row.sales),
    };
};

export interface CampaignLeadResult {
    campaignId: string;
    campaignName: string;
    /** Gasto en Meta del rango (suma de sus conjuntos de anuncios); 0 si Meta no lo reporta. */
    spend: number;
    leads: number;
    appointments: number;
    sales: number;
    /** Gasto / leads; null sin leads o sin gasto. */
    costPerLead: number | null;
    /** Gasto / citas; null sin citas o sin gasto. */
    costPerAppointment: number | null;
}

/**
 * Une el gasto de Meta (filas por conjunto de anuncios) con lo que trajo cada campaña. Se agrupa por campaña para no
 * contar dos veces los leads de una campaña con varios conjuntos. Solo entran las campañas con gasto o con leads; las
 * que trajeron leads van primero, después por gasto.
 */
export const buildCampaignLeadResults = (
    metaRows: ReadonlyArray<{ campaignId: string; campaignName: string; spend: number }>,
    outcomes: readonly LeadAdCampaignOutcome[],
): CampaignLeadResult[] => {
    const byId = new Map<string, CampaignLeadResult>();
    const ensure = (campaignId: string, campaignName: string) => {
        let entry = byId.get(campaignId);
        if (!entry) {
            entry = { campaignId, campaignName, spend: 0, leads: 0, appointments: 0, sales: 0, costPerLead: null, costPerAppointment: null };
            byId.set(campaignId, entry);
        }
        return entry;
    };
    for (const row of metaRows) {
        const campaignId = text(row.campaignId);
        if (!campaignId) continue;
        const entry = ensure(campaignId, text(row.campaignName) || campaignId);
        entry.spend += Number.isFinite(row.spend) ? row.spend : 0;
    }
    for (const outcome of outcomes) {
        // El nombre de Meta manda sobre el que se guardó al llegar el lead (pudo renombrarse después).
        const entry = ensure(outcome.campaignId, outcome.campaignName);
        entry.leads += outcome.leads;
        entry.appointments += outcome.appointments;
        entry.sales += outcome.sales;
    }
    return [...byId.values()]
        .filter((entry) => entry.spend > 0 || entry.leads > 0)
        .map((entry) => ({
            ...entry,
            costPerLead: entry.leads > 0 && entry.spend > 0 ? entry.spend / entry.leads : null,
            costPerAppointment: entry.appointments > 0 && entry.spend > 0 ? entry.spend / entry.appointments : null,
        }))
        .sort((a, b) => Number(b.leads > 0) - Number(a.leads > 0) || b.spend - a.spend || a.campaignName.localeCompare(b.campaignName, "es"));
};
