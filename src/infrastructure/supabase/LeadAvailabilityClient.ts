import { supabase } from '@/lib/supabase';

/**
 * Disponible / Ausente del propio asesor (2026-11-30, docs/operacion/REPARTO_DE_LEADS_POR_PRODUCTO.md).
 *
 * La lectura es directa: la RLS de `organization_member_lead_settings` deja leer a cualquier miembro del
 * negocio. La escritura va por la RPC `set_my_lead_availability`, que solo toca `available` y solo la fila de
 * quien llama: peso, turno y productos son decisión del dueño y no se pueden cambiar desde aquí.
 */
export async function fetchMyLeadAvailability(organizationId: string, userId: string): Promise<boolean> {
    const { data, error } = await supabase
        .from('organization_member_lead_settings')
        .select('available')
        .eq('organization_id', organizationId)
        .eq('user_id', userId)
        .maybeSingle();
    if (error) throw new Error(error.message);
    // Sin fila = disponible: es lo que hace el reparto cuando el dueño nunca configuró nada.
    return (data as { available?: boolean } | null)?.available !== false;
}

export async function setMyLeadAvailability(organizationId: string, available: boolean): Promise<boolean> {
    const { data, error } = await supabase.rpc('set_my_lead_availability', {
        p_organization_id: organizationId,
        p_available: available,
    });
    if (error) throw new Error(error.message);
    return (data as { available?: boolean } | null)?.available !== false;
}
