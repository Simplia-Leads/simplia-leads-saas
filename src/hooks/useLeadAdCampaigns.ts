import { useCallback, useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/useAuth";
import { campaignByConversation } from "@/domain/meta/leadAdAttribution";
import { leadAdAttributionClient } from "@/infrastructure/supabase/LeadAdAttributionClient";

/** La atribución la escribe el webhook: se relee cuando llegan datos nuevos, como mínimo cada 30 s. */
const STALE_MS = 2 * 60 * 1000;
const RELOAD_MIN_GAP_MS = 30_000;

/**
 * La campaña del anuncio por el que llegó cada lead (decisión del dueño, 2026-12-26). Es la única fuente de la
 * columna «Campaña» y de su filtro en Conversaciones y Seguimiento: sin atribución, «» (la pantalla dice «Sin campaña»).
 *
 * `refreshKey` es la foto de conversaciones o de leads de la pantalla: cuando cambia (llegó un lead), la atribución se
 * vuelve a pedir, nunca antes de 30 s desde la última lectura ni con la pestaña oculta (comentario de Codex en el
 * PR #151; CLAUDE.md, incidente del 2026-12-01). Varias pantallas a la vez comparten una sola lectura.
 */
export const useLeadAdCampaigns = (refreshKey?: unknown) => {
    const { organizationId } = useAuth();
    const query = useQuery({
        queryKey: ["lead-ad-attributions", organizationId],
        queryFn: () => leadAdAttributionClient.list(organizationId as string),
        enabled: Boolean(organizationId),
        staleTime: STALE_MS,
        refetchOnWindowFocus: false,
    });
    const { refetch, dataUpdatedAt } = query;
    const firstKey = useRef(true);
    useEffect(() => {
        if (firstKey.current) {
            firstKey.current = false;
            return;
        }
        if (!organizationId) return;
        const wait = Math.max(0, RELOAD_MIN_GAP_MS - (Date.now() - dataUpdatedAt));
        const timer = window.setTimeout(() => {
            // Sin cancelar una lectura en curso: si otra pantalla ya la pidió, se usa esa.
            if (document.visibilityState === "visible") void refetch({ cancelRefetch: false });
        }, wait);
        return () => window.clearTimeout(timer);
        // dataUpdatedAt fuera: una lectura nueva no debe programar otra.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [refreshKey, organizationId, refetch]);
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
