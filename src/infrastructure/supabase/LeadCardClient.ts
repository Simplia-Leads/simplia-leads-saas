import { supabase } from "@/lib/supabase";
import type { LeadAttendReason, LeadCardRaw, LeadToAttend, QuestionDropoff } from "@/domain/lead/leadCard";

type LeadToAttendRow = {
    conversation_id: string;
    reason: LeadAttendReason;
    waiting_since: string;
    product: string | null;
    lead_name: string | null;
    contact: string | null;
    missing_fields: string[] | null;
    appointment_date: string | null;
    appointment_time: string | null;
};

type QuestionDropoffRow = {
    node_key: string;
    question: string;
    reached: number;
    stuck: number;
    handed_off: number;
};

/**
 * Lee lo que el asistente recopiló de cada lead. Las tablas de calificación no tienen políticas de lectura
 * (guardan el árbol y el prompt de cada versión), así que todo pasa por funciones que solo entregan lo que se
 * muestra y comprueban la membresía del negocio (migración 20261105140000).
 */
export const leadCardClient = {
    async fetchCard(organizationId: string, conversationId: number): Promise<LeadCardRaw | null> {
        const { data, error } = await supabase.rpc("lead_card", {
            p_organization_id: organizationId,
            p_conversation_id: String(conversationId),
        });
        if (error) throw error;
        return (data as LeadCardRaw | null) ?? null;
    },

    async listToAttend(organizationId: string): Promise<LeadToAttend[]> {
        const { data, error } = await supabase.rpc("leads_to_attend", { p_organization_id: organizationId });
        if (error) throw error;
        return ((data || []) as LeadToAttendRow[]).map((row) => ({
            conversationId: row.conversation_id,
            reason: row.reason,
            waitingSince: row.waiting_since,
            product: row.product,
            leadName: row.lead_name,
            contact: row.contact,
            missingFields: row.missing_fields ?? [],
            appointmentDate: row.appointment_date,
            appointmentTime: row.appointment_time,
        }));
    },

    async listQuestionDropoff(organizationId: string): Promise<QuestionDropoff[]> {
        const { data, error } = await supabase.rpc("qualification_question_dropoff", { p_organization_id: organizationId });
        if (error) throw error;
        return ((data || []) as QuestionDropoffRow[]).map((row) => ({
            nodeKey: row.node_key,
            question: row.question,
            reached: Number(row.reached),
            stuck: Number(row.stuck),
            handedOff: Number(row.handed_off),
        }));
    },
};
