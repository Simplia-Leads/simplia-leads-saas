import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/useAuth";
import type { LeadToAttend } from "@/domain/lead/leadCard";
import { leadCardClient } from "@/infrastructure/supabase/LeadCardClient";

/**
 * «Leads para atender» (Conversaciones → Leads para atender): los leads que el asistente le dejó al equipo, con
 * su asesor. Desde el 2026-12-01 la base devuelve los de todo el negocio (`leads_to_attend`, migración
 * 20261201100000) y las pastillas de asesor filtran en la pantalla: es una vista, no un permiso.
 */
export const useLeadsToAttend = () => {
    const { organizationId } = useAuth();
    const [leads, setLeads] = useState<LeadToAttend[]>([]);
    const [loading, setLoading] = useState(false);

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
        }
    }, [organizationId]);

    useEffect(() => {
        void load();
    }, [load]);

    return { leads, loading, reload: load };
};
