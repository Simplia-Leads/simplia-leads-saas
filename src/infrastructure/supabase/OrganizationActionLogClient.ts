import { supabase } from '@/lib/supabase';
import type { MemberIdentityVersion } from '@/domain/team/memberIdentity';

/**
 * Cliente de "Mis acciones" (/ajustes/actividad) — auditoría de negocio,
 * docs/admin/AUDITORIA_ACCIONES_NEGOCIO.md. Lectura directa contra
 * public.organization_action_log: la RLS acota al negocio del usuario y, desde el 2026-11-30,
 * también por rol — un asesor recibe las acciones sobre leads y las suyas, no las del dueño.
 * Por eso sigue sin hacer falta una Edge Function para esta vista de solo lectura.
 */
export interface OrganizationActionLogRow {
    id: string;
    actor_user_id: string | null;
    actor_role: string | null;
    /** El miembro a cuyo nombre actuó Simplia (fase 2, 2026-12-01); null si actuó la persona misma. */
    on_behalf_of_user_id: string | null;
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
    /** `actions`: solo esas acciones (un tema de Ajustes → Actividad); sin ella, todas. */
    params?: { limit?: number; offset?: number; actions?: readonly string[] },
): Promise<{ events: OrganizationActionLogRow[]; total: number }> {
    const limit = params?.limit ?? PAGE_SIZE_DEFAULT;
    const offset = params?.offset ?? 0;
    let query = supabase
        .from('organization_action_log')
        .select('id, actor_user_id, actor_role, on_behalf_of_user_id, source, action, resource_type, resource_id, previous_value, new_value, result, created_at', { count: 'exact' })
        .eq('organization_id', organizationId);
    if (params?.actions?.length) query = query.in('action', [...params.actions]);
    const { data, error, count } = await query
        .order('created_at', { ascending: false })
        // Varias acciones de una misma transacción comparten `created_at`: el id desempata entre páginas.
        .order('id', { ascending: false })
        .range(offset, offset + limit - 1);
    if (error) throw new Error(error.message);
    return { events: (data ?? []) as OrganizationActionLogRow[], total: count ?? 0 };
}

export interface OrganizationMemberName {
    userId: string;
    displayName: string | null;
    email: string | null;
    role: string;
    /** `organization_members.status` ('active', …). Nulo en una base sin la migración 20261201120000. */
    status: string | null;
    /** Grupo del miembro (migración 20261208120000). */
    groupId: string | null;
    groupName: string | null;
}

/**
 * Los nombres del equipo, para poder poner una persona al lado de cada acción.
 *
 * Va por una función `security definer` porque `public.user_profiles` tiene RLS de «solo yo»: desde
 * el navegador no se puede resolver el nombre de un compañero. Hasta hoy esta pantalla pedía
 * `actor_user_id` y lo descartaba justamente por eso, pese a que su propio texto promete «quién
 * configuró qué».
 */
export async function listOrganizationMemberNames(organizationId: string): Promise<OrganizationMemberName[]> {
    const { data, error } = await supabase.rpc('organization_member_names', {
        p_organization_id: organizationId,
    });
    if (error) throw new Error(error.message);
    return ((data ?? []) as Array<{
        user_id: string;
        display_name: string | null;
        email: string | null;
        role: string;
        status?: string | null;
        group_id?: string | null;
        group_name?: string | null;
    }>)
        .map((row) => ({
            userId: row.user_id,
            displayName: row.display_name,
            email: row.email,
            role: row.role,
            status: row.status ?? null,
            groupId: row.group_id ?? null,
            groupName: row.group_name ?? null,
        }));
}

/**
 * La historia del nombre y el correo del equipo (migración 20261223120000), para que cada fila de Actividad diga
 * quién era la persona en ese momento (decisión del dueño, 2026-12-22). `validFrom` nulo = «desde siempre».
 */
export async function listOrganizationMemberIdentityHistory(organizationId: string): Promise<MemberIdentityVersion[]> {
    const { data, error } = await supabase.rpc('organization_member_identity_history', {
        p_organization_id: organizationId,
    });
    if (error) throw new Error(error.message);
    return ((data ?? []) as Array<{
        user_id: string;
        display_name: string | null;
        email: string | null;
        valid_from: string | null;
        valid_to: string | null;
    }>).map((row) => ({
        userId: row.user_id,
        displayName: row.display_name,
        email: row.email,
        validFrom: row.valid_from,
        validTo: row.valid_to,
    }));
}
