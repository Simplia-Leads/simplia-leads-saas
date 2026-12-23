import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/useAuth";
import { useOrganizationMembers } from "@/hooks/useOrganizationMembers";
import type { LeadToAttend } from "@/domain/lead/leadCard";
import { leadCardClient } from "@/infrastructure/supabase/LeadCardClient";

/**
 * «Leads por atender» (Conversaciones → Leads por atender): la bandeja de cada asesor. Un administrador recibe la de
 * todo el negocio y las pastillas filtran en la pantalla; un asesor recibe solo la suya, porque la recorta el
 * servidor (`leads_to_attend`, migración 20261201150000).
 *
 * `loaded` dice si ya hubo al menos una carga: un enlace a una conversación espera a saber si el lead está en la
 * bandeja del asesor antes de abrirlo.
 */
export const useLeadsToAttend = () => {
    const { organizationId } = useAuth();
    const [leads, setLeads] = useState<LeadToAttend[]>([]);
    const [loading, setLoading] = useState(false);
    const [loaded, setLoaded] = useState(false);

    const load = useCallback(async () => {
        if (!organizationId) {
            setLeads([]);
            return;
        }
        setLoading(true);
        try {
            setLeads(await leadCardClient.listToAttend(organizationId));
        } catch (error) {
            // Conversaciones tiene que seguir siendo usable aunque esto falle.
            console.error("[useLeadsToAttend] No se pudo cargar la lista:", error);
        } finally {
            setLoading(false);
            setLoaded(true);
        }
    }, [organizationId]);

    useEffect(() => {
        void load();
    }, [load]);

    // El asesor se muestra por su grupo («Operador 1», decisión del dueño, 2026-12-23), no por la persona.
    const { memberLabel } = useOrganizationMembers();
    const namedLeads = useMemo(
        () => leads.map((lead) => ({ ...lead, assignedUserName: memberLabel(lead.assignedUserId, lead.assignedUserName) })),
        [leads, memberLabel],
    );

    return { leads: namedLeads, loading, loaded, reload: load };
};
