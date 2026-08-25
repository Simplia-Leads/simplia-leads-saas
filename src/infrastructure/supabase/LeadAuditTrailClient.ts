import { supabase } from "@/lib/supabase";

export type LeadSqlClassificationRow = {
    id: string;
    conversation_id: string;
    trigger_message_id: number | null;
    trigger_template: string | null;
    pipeline_stage: string;
    sql_status: boolean;
    qualified_at: string | null;
    sql_reason: string | null;
    rule_version: string;
    created_at: string;
};

export type LeadAppointmentStatusEventRow = {
    id: string;
    conversation_id: string;
    appointment_status: string;
    created_by: string | null;
    created_at: string;
};

export type LeadQualifyingAnswerRow = {
    id: string;
    conversation_id: string;
    variable: string;
    captured_value: string;
    created_at: string;
};

/**
 * Lee la auditoría de clasificación SQL / progreso de cita de un lead
 * (`public.lead_sql_classifications` / `public.lead_appointment_status_events`,
 * migración 20260825120000). Solo lectura: la escritura la hacen n8n y la
 * acción `record_appointment_status_event` de onboarding-bre-api, nunca el
 * frontend directamente.
 */
export const leadAuditTrailClient = {
    async fetchForConversation(conversationId: number) {
        const conversationIdText = String(conversationId);
        const [classifications, appointmentEvents, qualifyingAnswers] = await Promise.all([
            supabase
                .from("lead_sql_classifications")
                .select("*")
                .eq("conversation_id", conversationIdText)
                .order("created_at", { ascending: false }),
            supabase
                .from("lead_appointment_status_events")
                .select("*")
                .eq("conversation_id", conversationIdText)
                .order("created_at", { ascending: false }),
            supabase
                .from("lead_qualifying_answers")
                .select("*")
                .eq("conversation_id", conversationIdText)
                .order("created_at", { ascending: false }),
        ]);

        if (classifications.error) throw classifications.error;
        if (appointmentEvents.error) throw appointmentEvents.error;
        if (qualifyingAnswers.error) throw qualifyingAnswers.error;

        return {
            classifications: (classifications.data || []) as LeadSqlClassificationRow[],
            appointmentEvents: (appointmentEvents.data || []) as LeadAppointmentStatusEventRow[],
            qualifyingAnswers: (qualifyingAnswers.data || []) as LeadQualifyingAnswerRow[],
        };
    },
};
