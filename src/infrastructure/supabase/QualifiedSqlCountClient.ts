import { supabase } from "@/lib/supabase";

/**
 * Cuántos SQL calificados se cobran en un rango (SQL v3, SL-LEGAL-002).
 *
 * Es la MISMA fuente que el cobro: cada fila de `public.billing_qualified_leads` dentro del rango, exactamente lo que
 * cuenta `close_due_billing_periods()`. La tarjeta «Leads calificados» de Estrategia la usa para no mostrar un número
 * distinto al de la factura. Las filas son inmutables, así que un mes ya cerrado nunca cambia de valor.
 *
 * `head: true` trae solo el COUNT, sin filas: un plan Scale son 450 SQLs al mes y aquí solo se necesita el número.
 */
export const qualifiedSqlCountClient = {
    async countBilledInRange(organizationId: string, from: string, to: string): Promise<number> {
        const { count, error } = await supabase
            .from("billing_qualified_leads")
            .select("id", { count: "exact", head: true })
            .eq("organization_id", organizationId)
            .gte("first_qualified_at", from)
            .lt("first_qualified_at", to);
        if (error) throw error;
        return count ?? 0;
    },
};
