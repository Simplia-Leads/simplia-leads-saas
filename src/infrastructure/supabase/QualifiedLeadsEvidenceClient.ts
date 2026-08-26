import { supabase } from "@/lib/supabase";

export type QualifiedLeadEvidenceRow = {
    conversationId: number;
    qualifiedAt: string;
    reason: string | null;
};

/**
 * Cruza `public.billing_qualified_leads` (lo que realmente se factura) con
 * `public.lead_sql_classifications` (el porqué, migración 20260825120000)
 * para el período de facturación indicado — el mismo rango que ya usa
 * `payments-onboarding-api` para calcular `qualified_leads_count`
 * (`first_qualified_at >= periodStart AND first_qualified_at < periodEnd`),
 * así el detalle siempre suma exactamente el número que ya se muestra en la
 * tarjeta de "SQLs calificados".
 *
 * Ambas tablas ya permiten SELECT a miembros de la organización vía RLS
 * (`is_organization_member`), por eso esto es un cliente de solo lectura sin
 * Edge Function nueva — mismo patrón que `LeadAuditTrailClient.ts`.
 */
export const qualifiedLeadsEvidenceClient = {
    async fetchForPeriod(organizationId: string, periodStart: string, periodEnd: string): Promise<QualifiedLeadEvidenceRow[]> {
        const { data: billed, error: billedError } = await supabase
            .from("billing_qualified_leads")
            .select("chatwoot_conversation_id, first_qualified_at")
            .eq("organization_id", organizationId)
            .gte("first_qualified_at", periodStart)
            .lt("first_qualified_at", periodEnd)
            .order("first_qualified_at", { ascending: false });
        if (billedError) throw billedError;

        const rows = billed || [];
        if (rows.length === 0) return [];

        const conversationIds = Array.from(new Set(rows.map((row) => String(row.chatwoot_conversation_id))));
        const { data: classifications, error: classificationsError } = await supabase
            .from("lead_sql_classifications")
            .select("conversation_id, sql_reason, qualified_at")
            .eq("organization_id", organizationId)
            .eq("sql_status", true)
            .in("conversation_id", conversationIds)
            .order("qualified_at", { ascending: true });
        if (classificationsError) throw classificationsError;

        // La primera fila (más antigua) por conversación es la que explica la
        // calificación que `billing_qualified_leads` marcó como "primera vez".
        const reasonByConversation = new Map<string, string | null>();
        for (const row of classifications || []) {
            if (!reasonByConversation.has(row.conversation_id)) {
                reasonByConversation.set(row.conversation_id, row.sql_reason);
            }
        }

        return rows.map((row) => ({
            conversationId: row.chatwoot_conversation_id,
            qualifiedAt: row.first_qualified_at,
            reason: reasonByConversation.get(String(row.chatwoot_conversation_id)) ?? null,
        }));
    },
};
