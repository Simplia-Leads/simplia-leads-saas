import { supabase } from '@/lib/supabase';

/**
 * Cliente de "Mis acciones" (/ajustes/actividad) — auditoría de negocio,
 * docs/admin/AUDITORIA_ACCIONES_NEGOCIO.md. Lectura directa contra
 * public.organization_action_log: la RLS (is_organization_member) ya acota
 * al negocio del usuario autenticado, así que no hace falta una Edge
 * Function para esta vista de solo lectura.
 */
export interface OrganizationActionLogRow {
    id: string;
    actor_user_id: string | null;
    actor_role: string | null;
    source: string;
    action: string;
    resource_type: string | null;
    resource_id: string | null;
    previous_value: unknown;
    new_value: unknown;
    result: 'success' | 'failure' | 'denied';
    created_at: string;
}

const PAGE_SIZE_DEFAULT = 50;

export async function listMyOrganizationActions(
    organizationId: string,
    params?: { limit?: number; offset?: number },
): Promise<{ events: OrganizationActionLogRow[]; total: number }> {
    const limit = params?.limit ?? PAGE_SIZE_DEFAULT;
    const offset = params?.offset ?? 0;
    const { data, error, count } = await supabase
        .from('organization_action_log')
        .select('id, actor_user_id, actor_role, source, action, resource_type, resource_id, previous_value, new_value, result, created_at', { count: 'exact' })
        .eq('organization_id', organizationId)
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1);
    if (error) throw new Error(error.message);
    return { events: (data ?? []) as OrganizationActionLogRow[], total: count ?? 0 };
}
