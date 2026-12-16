import { useEffect, useState } from "react";
import { useAuth } from "@/context/useAuth";
import { fetchPreviousLead } from "@/infrastructure/supabase/LeadWorkflowClient";

export type PreviousLead = { previousConversationId: string; exitLabel: string; closedAt: string };

/**
 * El lead anterior de la misma persona (el «lead extra» de un contacto que ya había cerrado con cita o venta), para
 * que la Ficha lo enlace. Si falla, la ventana sigue siendo usable sin el enlace.
 */
export const usePreviousLead = (conversationId: number | null): PreviousLead | null => {
    const { organizationId } = useAuth();
    const [previous, setPrevious] = useState<PreviousLead | null>(null);

    useEffect(() => {
        setPrevious(null);
        if (!organizationId || !conversationId || conversationId < 0) return;
        let cancelled = false;
        fetchPreviousLead(organizationId, String(conversationId))
            .then((found) => { if (!cancelled) setPrevious(found); })
            .catch((error) => console.error("[usePreviousLead] No se pudo leer el lead anterior:", error));
        return () => { cancelled = true; };
    }, [organizationId, conversationId]);

    return previous;
};
