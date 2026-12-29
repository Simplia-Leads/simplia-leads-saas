import { supabase } from "@/lib/supabase";
import {
    parseLeadAdCampaignOutcome,
    parseLeadAdNameSource,
    type LeadAdAttribution,
    type LeadAdCampaignOutcome,
} from "@/domain/meta/leadAdAttribution";
import { readAllPages } from "./readAllPages";

/**
 * De qué anuncio vino cada lead y los productos del negocio para los filtros (migración 20261226130000). Las tres
 * funciones comprueban que quien pregunta sea del negocio; las tablas no se leen directo.
 */

type AttributionRow = {
    conversation_id: string;
    channel: string | null;
    ad_id: string | null;
    campaign_id: string | null;
    campaign_name: string | null;
    name_source: string | null;
    first_seen_at: string;
};

type CatalogProductRow = { product: string | null; category: string | null; source: string | null };

export type OrganizationCatalogProduct = { name: string; category: string | null; source: "catalog" | "qualifying" };

export const leadAdAttributionClient = {
    async list(organizationId: string): Promise<LeadAdAttribution[]> {
        // Se pagina con un orden fijo: un negocio con más de mil leads de anuncio vería el resto como «Sin campaña»
        // y los filtros por campaña los dejarían fuera (revisión de Codex en el PR #151). Una fila por conversación
        // (llave `(organization_id, chatwoot_conversation_id)` de `lead_ad_attributions`): el orden es total.
        const rows = await readAllPages<AttributionRow>((from, to) => supabase
            .rpc("lead_ad_attribution_list", { p_organization_id: organizationId })
            .order("conversation_id", { ascending: true })
            .range(from, to));
        return rows
            .filter((row) => Boolean(row.conversation_id && row.campaign_name))
            .map((row) => ({
                conversationId: String(row.conversation_id),
                channel: row.channel ?? "other",
                adId: row.ad_id ?? null,
                campaignId: row.campaign_id ?? null,
                campaignName: String(row.campaign_name),
                nameSource: parseLeadAdNameSource(row.name_source),
                firstSeenAt: row.first_seen_at,
            }));
    },

    /** Leads, citas y ventas por campaña de Meta; `from`/`to` por la fecha en que llegó cada lead. */
    async campaignOutcomes(organizationId: string, range: { from?: string | null; to?: string | null } = {}): Promise<LeadAdCampaignOutcome[]> {
        const { data, error } = await supabase.rpc("lead_ad_campaign_outcomes", {
            p_organization_id: organizationId,
            ...(range.from ? { p_from: range.from } : {}),
            ...(range.to ? { p_to: range.to } : {}),
        });
        if (error) throw error;
        return ((data || []) as Array<Record<string, unknown>>)
            .map((row) => parseLeadAdCampaignOutcome(row))
            .filter((row): row is LeadAdCampaignOutcome => row !== null);
    },

    /** Los productos del catálogo y de las preguntas filtro, para el filtro de producto («con lo que se creó»). */
    async catalogProducts(organizationId: string): Promise<OrganizationCatalogProduct[]> {
        const { data, error } = await supabase.rpc("organization_catalog_products", { p_organization_id: organizationId });
        if (error) throw error;
        return ((data || []) as CatalogProductRow[])
            .filter((row) => Boolean(row.product && row.product.trim()))
            .map((row) => ({
                name: String(row.product).trim(),
                category: row.category ?? null,
                source: row.source === "qualifying" ? "qualifying" : "catalog",
            }));
    },
};
