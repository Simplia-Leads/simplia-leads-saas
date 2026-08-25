import { useEffect, useState } from "react";
import {
    leadAuditTrailClient,
    type LeadAppointmentStatusEventRow,
    type LeadSqlClassificationRow,
} from "@/infrastructure/supabase/LeadAuditTrailClient";

export const useLeadAuditTrail = (conversationId: number | null) => {
    const [classifications, setClassifications] = useState<LeadSqlClassificationRow[]>([]);
    const [appointmentEvents, setAppointmentEvents] = useState<LeadAppointmentStatusEventRow[]>([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!conversationId) {
            setClassifications([]);
            setAppointmentEvents([]);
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
            })
            .catch((error) => {
                console.error("[useLeadAuditTrail] No se pudo cargar la auditoría:", error);
                if (!cancelled) {
                    setClassifications([]);
                    setAppointmentEvents([]);
                }
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [conversationId]);

    return { classifications, appointmentEvents, loading };
};
