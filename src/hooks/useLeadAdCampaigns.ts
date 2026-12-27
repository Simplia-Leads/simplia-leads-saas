import { useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/useAuth";
import { campaignByConversation } from "@/domain/meta/leadAdAttribution";
import { leadAdAttributionClient } from "@/infrastructure/supabase/LeadAdAttributionClient";

/** Una lectura cada 2 minutos como mucho: la atribución la escribe el webhook y casi nunca cambia. */
const STALE_MS = 2 * 60 * 1000;

/**
 * La campaña del anuncio por el que llegó cada lead (decisión del dueño, 2026-12-26). Es la única fuente de la
 * columna «Campaña» y de su filtro en Conversaciones y Seguimiento: sin atribución, «» (la pantalla dice «Sin campaña»).
 */
export const useLeadAdCampaigns = () => {
    const { organizationId } = useAuth();
    const query = useQuery({
        queryKey: ["lead-ad-attributions", organizationId],
        queryFn: () => leadAdAttributionClient.list(organizationId as string),
        enabled: Boolean(organizationId),
        staleTime: STALE_MS,
        refetchOnWindowFocus: false,
    });
    const byConversation = useMemo(() => campaignByConversation(query.data ?? []), [query.data]);
    const campaignOf = useCallback(
        (conversationId: string | number | null | undefined) =>
            conversationId === null || conversationId === undefined ? "" : byConversation.get(String(conversationId)) ?? "",
        [byConversation],
    );
    return { campaignOf, attributions: query.data ?? [], refetch: query.refetch };
};

/**
 * Los productos que creó el negocio (catálogo y preguntas filtro), para el filtro de producto de las bandejas.
 * Cualquier miembro los lee (`organization_catalog_products`).
 */
export const useCatalogProducts = () => {
    const { organizationId } = useAuth();
    const query = useQuery({
        queryKey: ["organization-catalog-products", organizationId],
        queryFn: () => leadAdAttributionClient.catalogProducts(organizationId as string),
        enabled: Boolean(organizationId),
        staleTime: 10 * 60 * 1000,
        refetchOnWindowFocus: false,
    });
    return useMemo(() => (query.data ?? []).map((product) => product.name), [query.data]);
};
