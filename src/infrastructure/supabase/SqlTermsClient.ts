import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";
import type { SqlTerms } from "@/domain/legal/sqlTerms";

/**
 * SL-LEGAL-002 vigente y desde cuándo rige (`get_sql_terms` de `onboarding-bre-api`). Lo leen «Qué preguntar antes» del
 * onboarding y de Configuración del asistente: solo para mostrarlo, nunca para aceptarlo.
 */
export async function getSqlTerms(): Promise<SqlTerms> {
    const data = await invokeAuthenticatedFunction<Partial<SqlTerms> & { error?: string }>("onboarding-bre-api", {
        action: "get_sql_terms",
    });
    if (data?.error) throw new Error(data.error);
    return { document: data?.document ?? null, effectiveAt: data?.effectiveAt ?? null };
}
