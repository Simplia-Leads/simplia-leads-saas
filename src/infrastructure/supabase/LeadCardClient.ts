import { supabase } from "@/lib/supabase";
import type {
    AssistantIncident,
    LeadAttendReason,
    LeadCardRaw,
    LeadToAttend,
    QuestionDropoff,
    QuestionDropoffBucket,
    QuestionDropoffLead,
} from "@/domain/lead/leadCard";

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
    priority: number | null;
    assigned_user_id: string | null;
    assigned_user_name: string | null;
    last_human_reply_at: string | null;
};

type QuestionDropoffRow = {
    node_key: string;
    question: string;
    reached: number;
    stuck: number;
    handed_off: number;
};

type QuestionDropoffLeadRow = {
    conversation_id: string;
    lead_name: string | null;
    contact: string | null;
    status: string;
    last_activity_at: string;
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
            // 6 = el último lugar del orden del RPC: una base sin la migración 20261201100000 no manda prioridad.
            priority: row.priority ?? 6,
            assignedUserId: row.assigned_user_id ?? null,
            assignedUserName: row.assigned_user_name ?? null,
            lastHumanReplyAt: row.last_human_reply_at ?? null,
        }));
    },

    async listRecentAssistantIncidents(organizationId: string): Promise<AssistantIncident[]> {
        const { data, error } = await supabase
            .from("assistant_incidents")
            .select("kind, detail, created_at")
            .eq("organization_id", organizationId)
            .gte("created_at", new Date(Date.now() - 86_400_000).toISOString())
            .order("created_at", { ascending: false })
            .limit(100);
        if (error) throw error;
        return (data || []).map((row) => ({ kind: String(row.kind), detail: row.detail ? String(row.detail) : null, createdAt: String(row.created_at) }));
    },

    /** Los leads detrás de uno de los tres números de una pregunta. Solo lo puede leer quien ve todo el negocio. */
    async listQuestionDropoffLeads(
        organizationId: string,
        nodeKey: string,
        bucket: QuestionDropoffBucket,
    ): Promise<QuestionDropoffLead[]> {
        const { data, error } = await supabase.rpc("qualification_question_dropoff_leads", {
            p_organization_id: organizationId,
            p_node_key: nodeKey,
            p_bucket: bucket,
        });
        if (error) throw error;
        return ((data || []) as QuestionDropoffLeadRow[]).map((row) => ({
            conversationId: row.conversation_id,
            leadName: row.lead_name,
            contact: row.contact,
            status: row.status,
            lastActivityAt: row.last_activity_at,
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
