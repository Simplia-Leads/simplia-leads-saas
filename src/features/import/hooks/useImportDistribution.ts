import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/useAuth";
import { useCatalogProducts } from "@/hooks/useLeadAdCampaigns";
import { useOrganizationMembers } from "@/hooks/useOrganizationMembers";
import { fetchImportDistributionPool } from "@/infrastructure/supabase/LeadAvailabilityClient";
import {
    importDistributionGroup,
    importDistributionProblem,
    type ImportCandidate,
    type ImportDistributionMode,
} from "@/domain/assignment/importDistribution";

export type ImportDistributionKind = ImportDistributionMode["kind"];

/**
 * A quién van los leads de una carga masiva, elegido ANTES de subir el archivo (pedido del dueño, 2026-12-29): a un
 * asesor, repartidos parejo entre el equipo o entre quienes tienen un producto. Los candidatos los da el servidor
 * (`lead-availability-api` → `import_pool`); la regla de reparto es `src/domain/assignment/importDistribution.ts`.
 */
/** La consulta de candidatos de un negocio (todas las variantes de producto comparten este prefijo). */
export const importDistributionPoolKey = (organizationId: string | null | undefined) => ["import-distribution-pool", organizationId] as const;

export const useImportDistribution = () => {
    const { organizationId } = useAuth();
    const queryClient = useQueryClient();
    const { responsableOptions } = useOrganizationMembers();
    const catalogProducts = useCatalogProducts();
    const [kind, setKind] = useState<ImportDistributionKind>("team");
    const [advisorUserId, setAdvisorUserId] = useState("");
    const [product, setProduct] = useState("");

    const mode = useMemo<ImportDistributionMode>(() => {
        if (kind === "advisor") return { kind, userId: advisorUserId };
        if (kind === "product") return { kind, product };
        return { kind: "team" };
    }, [kind, advisorUserId, product]);

    const poolProduct = kind === "product" ? product.trim() : "";
    const poolEnabled = Boolean(organizationId) && (kind === "team" || poolProduct !== "");
    const pool = useQuery({
        queryKey: [...importDistributionPoolKey(organizationId), poolProduct || null],
        queryFn: () => fetchImportDistributionPool(poolProduct || null),
        enabled: poolEnabled,
        staleTime: 30_000,
        refetchOnWindowFocus: false,
    });

    const team = useMemo<ImportCandidate[]>(
        () => (kind === "advisor" || !poolEnabled ? [] : pool.data ?? []),
        [kind, poolEnabled, pool.data],
    );
    // Como el asistente: sin producto, primero los generalistas (`importDistributionGroup`).
    const group = useMemo(() => importDistributionGroup(mode, team), [mode, team]);
    const candidates = group.candidates;
    // Cómo se nombra a cada uno en la vista previa y el resumen: el grupo («Operador 1»).
    const names = useMemo(() => {
        const map = new Map<string, string>(responsableOptions.map((option) => [option.value, option.label]));
        for (const candidate of candidates) map.set(candidate.userId, candidate.name);
        return map;
    }, [responsableOptions, candidates]);

    // Los leads abiertos cambian con cada carga y alguien puede quedar «No disponible»: se vuelve a leer el equipo
    // al preparar cada carga y al terminarla, nunca se reparte con los números de la anterior (Codex, PR #187).
    const refresh = useCallback(
        () => queryClient.invalidateQueries({ queryKey: importDistributionPoolKey(organizationId) }),
        [queryClient, organizationId],
    );

    const loading = poolEnabled && (pool.isLoading || pool.isFetching);
    const problem = loading
        ? null
        : pool.isError && kind !== "advisor"
            ? "No se pudo leer el equipo para repartir. Intenta de nuevo en un momento."
            : importDistributionProblem(mode, candidates);

    return {
        kind,
        setKind,
        advisorUserId,
        setAdvisorUserId,
        product,
        setProduct,
        mode,
        candidates,
        specialistsLeftOut: group.specialistsLeftOut,
        names,
        loading,
        problem,
        ready: !loading && problem === null,
        refresh,
        responsableOptions,
        catalogProducts,
    };
};
