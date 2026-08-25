import { supabase } from '@/lib/supabase';

/**
 * Asignaciones de leads a asesores.
 *
 * No hace falta filtrar por rol aquí: la RLS de `lead_assignments` ya devuelve a
 * cada uno su porción — un asesor solo ve las suyas, y owner/admin/project_admin
 * ven todas las del negocio. El filtro de la UI es para refinar, no para
 * proteger.
 */
export interface LeadAssignment {
    conversationId: string;
    advisorUserId: string | null;
    productValue: string | null;
}

export const listOpenLeadAssignments = async (organizationId: string): Promise<LeadAssignment[]> => {
    const { data, error } = await supabase
        .from('lead_assignments')
        .select('conversation_id, assigned_user_id, product_value')
        .eq('organization_id', organizationId)
        .eq('status', 'open');

    if (error) throw new Error(error.message);

    return (data || []).map((row) => ({
        conversationId: String(row.conversation_id),
        advisorUserId: row.assigned_user_id ? String(row.assigned_user_id) : null,
        productValue: row.product_value ? String(row.product_value) : null,
    }));
};
