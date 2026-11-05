import { useEffect, useState } from "react";
import { useAuth } from "@/context/useAuth";
import { buildLeadCard, type LeadCardView } from "@/domain/lead/leadCard";
import { leadCardClient } from "@/infrastructure/supabase/LeadCardClient";

/**
 * La ficha del lead de una conversación. Si falla, la ventana sigue siendo usable sin ella: el historial y
 * responder no dependen de esto. Un negocio sin motor de calificación no tiene ficha, y es lo normal.
 */
export const useLeadCard = (conversationId: number | null) => {
    const { organizationId } = useAuth();
    const [card, setCard] = useState<LeadCardView | null>(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        setCard(null);
        if (!organizationId || !conversationId) return;
        let cancelled = false;
        setLoading(true);
        leadCardClient.fetchCard(organizationId, conversationId)
            .then((raw) => {
                if (!cancelled) setCard(raw ? buildLeadCard(raw) : null);
            })
            .catch((error) => {
                console.error("[useLeadCard] No se pudo cargar la ficha del lead:", error);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [organizationId, conversationId]);

    return { card, loading };
};
