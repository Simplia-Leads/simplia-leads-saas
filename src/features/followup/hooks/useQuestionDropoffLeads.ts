import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/useAuth";
import type { QuestionDropoffBucket, QuestionDropoffLead } from "@/domain/lead/leadCard";
import { leadCardClient } from "@/infrastructure/supabase/LeadCardClient";

/**
 * Los leads detrás de uno de los tres números de una pregunta de «Dónde se quedan los leads».
 *
 * Se pide solo cuando el usuario abre ese detalle (`nodeKey` y `bucket` en null = nada que pedir), porque son
 * tantas consultas como preguntas tenga el árbol y casi ninguna se mira.
 */
export const useQuestionDropoffLeads = (nodeKey: string | null, bucket: QuestionDropoffBucket | null) => {
    const { organizationId } = useAuth();
    const [leads, setLeads] = useState<QuestionDropoffLead[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(async () => {
        if (!organizationId || !nodeKey || !bucket) {
            setLeads([]);
            setError(null);
            return;
        }
        setLoading(true);
        setError(null);
        try {
            setLeads(await leadCardClient.listQuestionDropoffLeads(organizationId, nodeKey, bucket));
        } catch (cause) {
            console.error("[useQuestionDropoffLeads] No se pudo cargar el detalle:", cause);
            setLeads([]);
            setError("No se pudo cargar el detalle de esta pregunta.");
        } finally {
            setLoading(false);
        }
    }, [organizationId, nodeKey, bucket]);

    useEffect(() => {
        void load();
    }, [load]);

    return { leads, loading, error, reload: load };
};
