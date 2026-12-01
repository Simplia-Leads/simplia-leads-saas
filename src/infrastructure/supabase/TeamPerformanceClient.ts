import { supabase } from "@/lib/supabase";
import { mapTeamPerformanceRows, type TeamPerformanceRow } from "@/domain/dashboard/teamPerformance";

/** Lo que devuelve `public.handoff_cases`: el árbol publicado y lo necesario para listar los casos. */
export interface HandoffCasesPayload {
    businessName: string | null;
    botEnabled: boolean | null;
    published: boolean;
    versionNumber: number | null;
    publishedAt: string | null;
    tree: unknown;
}

const asRecord = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

/**
 * Operación → tiempo de respuesta del asesor y «Desempeño por responsable» (fase 3 del rediseño, 2026-12-01).
 *
 * Todo pasa por funciones `security definer`: `user_profiles` tiene RLS de «solo yo» (el navegador no puede
 * resolver el nombre de un compañero) y el árbol publicado vive en el esquema `bre`, sin acceso del navegador.
 */
export const teamPerformanceClient = {
    async fetchTeamPerformance(organizationId: string, from: Date, to: Date): Promise<TeamPerformanceRow[]> {
        const { data, error } = await supabase.rpc("team_lead_performance", {
            p_organization_id: organizationId,
            p_from: from.toISOString(),
            p_to: to.toISOString(),
        });
        if (error) throw error;
        return mapTeamPerformanceRows((data || []) as Record<string, unknown>[]);
    },

    async fetchHandoffCases(organizationId: string): Promise<HandoffCasesPayload> {
        const { data, error } = await supabase.rpc("handoff_cases", { p_organization_id: organizationId });
        if (error) throw error;
        const row = asRecord(data);
        return {
            businessName: typeof row.businessName === "string" ? row.businessName : null,
            botEnabled: typeof row.botEnabled === "boolean" ? row.botEnabled : null,
            published: row.published === true,
            versionNumber: typeof row.versionNumber === "number" ? row.versionNumber : null,
            publishedAt: typeof row.publishedAt === "string" ? row.publishedAt : null,
            tree: row.tree ?? null,
        };
    },
};
