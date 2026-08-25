import { useEffect, useState } from "react";
import {
    leadAuditTrailClient,
    type LeadAppointmentStatusEventRow,
    type LeadQualifyingAnswerRow,
    type LeadSqlClassificationRow,
} from "@/infrastructure/supabase/LeadAuditTrailClient";

export const useLeadAuditTrail = (conversationId: number | null) => {
    const [classifications, setClassifications] = useState<LeadSqlClassificationRow[]>([]);
    const [appointmentEvents, setAppointmentEvents] = useState<LeadAppointmentStatusEventRow[]>([]);
    const [qualifyingAnswers, setQualifyingAnswers] = useState<LeadQualifyingAnswerRow[]>([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!conversationId) {
            setClassifications([]);
            setAppointmentEvents([]);
            setQualifyingAnswers([]);
            return;
        }

        let cancelled = false;
        setLoading(true);
        leadAuditTrailClient
            .fetchForConversation(conversationId)
            .then((result) => {
                if (cancelled) return;
                setClassifications(result.classifications);
                setAppointmentEvents(result.appointmentEvents);
                setQualifyingAnswers(result.qualifyingAnswers);
            })
            .catch((error) => {
                console.error("[useLeadAuditTrail] No se pudo cargar la auditoría:", error);
                if (!cancelled) {
                    setClassifications([]);
                    setAppointmentEvents([]);
                    setQualifyingAnswers([]);
                }
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [conversationId]);

    return { classifications, appointmentEvents, qualifyingAnswers, loading };
};
