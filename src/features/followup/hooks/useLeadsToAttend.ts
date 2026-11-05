import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/useAuth";
import type { LeadToAttend, QuestionDropoff } from "@/domain/lead/leadCard";
import { leadCardClient } from "@/infrastructure/supabase/LeadCardClient";

/**
 * Los leads que necesitan a una persona y dónde se quedan los demás. El reparto por producto se aplica en la
 * base (`leads_to_attend`): un asesor no recibe los leads de otros aunque mire la red.
 */
export const useLeadsToAttend = (includeDropoff: boolean) => {
    const { organizationId } = useAuth();
    const [leads, setLeads] = useState<LeadToAttend[]>([]);
    const [dropoff, setDropoff] = useState<QuestionDropoff[]>([]);
    const [loading, setLoading] = useState(false);

    const load = useCallback(async () => {
        if (!organizationId) {
            setLeads([]);
            setDropoff([]);
            return;
        }
        setLoading(true);
        try {
            const [nextLeads, nextDropoff] = await Promise.all([
                leadCardClient.listToAttend(organizationId),
                includeDropoff ? leadCardClient.listQuestionDropoff(organizationId) : Promise.resolve([]),
            ]);
            setLeads(nextLeads);
            setDropoff(nextDropoff);
        } catch (error) {
            // Seguimiento tiene que seguir siendo usable aunque esto falle.
            console.error("[useLeadsToAttend] No se pudo cargar la lista:", error);
        } finally {
            setLoading(false);
        }
    }, [organizationId, includeDropoff]);

    useEffect(() => {
        void load();
    }, [load]);

    return { leads, dropoff, loading, reload: load };
};
