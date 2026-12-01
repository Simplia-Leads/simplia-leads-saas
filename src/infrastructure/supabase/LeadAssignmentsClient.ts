import { supabase } from '@/lib/supabase';

/**
 * Asignaciones de leads a asesores: de quién es cada lead.
 *
 * Desde 2026-11-27 la RLS devuelve a cualquier miembro del negocio TODAS las asignaciones, no solo
 * las suyas: el selector de asesor necesita saber de quién es cada lead, y un asesor puede atender el
 * de otro quedando registrado. Las escrituras siguen siendo exclusivas de `service_role`.
 *
 * Antes este comentario decía que la RLS «devuelve a cada uno su porción»; de aquello solo sigue
 * siendo cierto que el filtro de la UI es para refinar, no para proteger.
 */
export interface LeadAssignment {
    conversationId: string;
    advisorUserId: string | null;
    productValue: string | null;
}

/** PostgREST devuelve 1000 filas como máximo por petición y NO avisa de que recortó. */
const PAGE_SIZE = 1000;

export const listOpenLeadAssignments = async (organizationId: string): Promise<LeadAssignment[]> => {
    const rows: LeadAssignment[] = [];

    // Se pagina porque este mapa pasó de alimentar solo la cola de Seguimiento (unas decenas de
    // leads) a decidir de quién es cada conversación del negocio. Sin esto, a partir de mil
    // asignaciones el mapa quedaría incompleto en silencio y habría leads sin asesor en pantalla.
    for (let offset = 0; ; offset += PAGE_SIZE) {
        const { data, error } = await supabase
            .from('lead_assignments')
            .select('conversation_id, assigned_user_id, product_value')
            .eq('organization_id', organizationId)
            .eq('status', 'open')
            .order('conversation_id', { ascending: true })
            .range(offset, offset + PAGE_SIZE - 1);

        if (error) throw new Error(error.message);
        const page = data || [];
        rows.push(...page.map((row) => ({
            conversationId: String(row.conversation_id),
            advisorUserId: row.assigned_user_id ? String(row.assigned_user_id) : null,
            productValue: row.product_value ? String(row.product_value) : null,
        })));
        if (page.length < PAGE_SIZE) break;
    }

    return rows;
};

/** Un asesor del equipo para las pastillas «Viendo los leads de…». */
export interface AssignmentAdvisor {
    userId: string;
    displayName: string;
    openLeads: number;
}

type AdvisorDbRow = { user_id: string; display_name: string | null; open_leads: number | string | null };

/**
 * Los asesores del equipo, con nombre, aunque todavía no tengan un lead (`public.lead_assignment_advisors`,
 * security definer: la RLS de `user_profiles` es «solo yo» y el navegador no puede resolver el nombre de otro).
 * Vivía en `FollowupResponseClient`, que se borró con las tarjetas de tiempo de respuesta (2026-12-01).
 */
export const listAssignmentAdvisors = async (organizationId: string): Promise<AssignmentAdvisor[]> => {
    const { data, error } = await supabase.rpc('lead_assignment_advisors', {
        p_organization_id: organizationId,
    });
    if (error) throw error;
    return ((data || []) as AdvisorDbRow[]).map((row) => ({
        userId: row.user_id,
        displayName: row.display_name?.trim() || 'Asesor',
        openLeads: Number(row.open_leads),
    }));
};
