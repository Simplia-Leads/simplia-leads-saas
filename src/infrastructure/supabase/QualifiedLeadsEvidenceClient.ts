import { supabase } from "@/lib/supabase";
import { parseSqlEvidenceRow, type SqlEvidenceRow } from "@/domain/billing/sqlEvidence";

/**
 * «Detalle de SQLs calificados» de un período (SQL v2, 2026-12-08).
 *
 * `public.qualified_leads_evidence` devuelve cada SQL de `billing_qualified_leads` en el mismo rango que usa
 * `payments-onboarding-api` para `qualified_leads_count` (`first_qualified_at >= periodStart AND < periodEnd`), así
 * las filas que cuentan suman exactamente el número de la tarjeta. Agrega las citas que no cobraron, con su motivo,
 * y para cada una el mensaje del asistente más cercano y la línea de tiempo de etiquetas. Solo la pueden leer el
 * propietario, los administradores del negocio y Simplia.
 */
export const qualifiedLeadsEvidenceClient = {
    async fetchForPeriod(organizationId: string, periodStart: string, periodEnd: string): Promise<SqlEvidenceRow[]> {
        const { data, error } = await supabase.rpc("qualified_leads_evidence", {
            p_organization_id: organizationId,
            p_from: periodStart,
            p_to: periodEnd,
        });
        if (error) throw error;
        const rows: unknown[] = Array.isArray(data) ? data : [];
        return rows.flatMap((row) => {
            const parsed = parseSqlEvidenceRow(row);
            return parsed ? [parsed] : [];
        });
    },
};
