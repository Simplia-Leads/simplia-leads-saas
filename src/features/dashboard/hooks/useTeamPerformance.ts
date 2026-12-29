import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/useAuth";
import { buildHandoffCases } from "@/domain/bre/handoffCases";
import { splitTeamPerformance } from "@/domain/dashboard/teamPerformance";
import { teamPerformanceClient } from "@/infrastructure/supabase/TeamPerformanceClient";
import { useOrganizationMembers } from "@/hooks/useOrganizationMembers";

const DAY_MS = 86_400_000;

/**
 * Operación → tiempo de respuesta del asesor y «Desempeño por responsable» (fase 3 del rediseño, 2026-12-01).
 *
 * Respeta el rango de fechas del dashboard (es una medición, no una cola de trabajo). Sin fechas, los últimos
 * 30 días. El fin del rango se lleva al final de ese día para no perder lo que pasó esa tarde.
 */
export const useTeamPerformance = (startDate?: Date, endDate?: Date) => {
    const { organizationId } = useAuth();

    const to = endDate ? new Date(endDate) : new Date();
    to.setHours(23, 59, 59, 999);
    const from = startDate ? new Date(startDate) : new Date(to.getTime() - 30 * DAY_MS);
    if (startDate) from.setHours(0, 0, 0, 0);
    const fromMs = from.getTime();
    const toMs = to.getTime();

    const performance = useQuery({
        queryKey: ["team-lead-performance", organizationId, fromMs, toMs],
        queryFn: () => teamPerformanceClient.fetchTeamPerformance(organizationId as string, new Date(fromMs), new Date(toMs)),
        enabled: Boolean(organizationId),
        staleTime: 60_000,
    });

    const casesQuery = useQuery({
        queryKey: ["handoff-cases", organizationId],
        queryFn: () => teamPerformanceClient.fetchHandoffCases(organizationId as string),
        enabled: Boolean(organizationId),
        staleTime: 5 * 60_000,
    });

    // Cada asesor se muestra por su grupo («Operador 1», decisión del dueño, 2026-12-23), no por la persona.
    const { memberLabel } = useOrganizationMembers();
    const split = useMemo(
        () => splitTeamPerformance((performance.data ?? []).map((row) =>
            row.userId ? { ...row, name: memberLabel(row.userId, row.name) } : row)),
        [performance.data, memberLabel],
    );
    const cases = useMemo(
        () => casesQuery.data ? buildHandoffCases({ published: casesQuery.data.published, tree: casesQuery.data.tree }) : [],
        [casesQuery.data],
    );

    return {
        ...split,
        loading: performance.isLoading,
        error: performance.error instanceof Error ? performance.error.message : null,
        cases,
        casesLoading: casesQuery.isLoading,
        businessName: casesQuery.data?.businessName ?? null,
        reload: () => {
            void performance.refetch();
            void casesQuery.refetch();
        },
    };
};
