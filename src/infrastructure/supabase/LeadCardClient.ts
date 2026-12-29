import { supabase } from "@/lib/supabase";
import { parseLeadHistoryOutcome } from "@/domain/lead/leadCard";
import type {
    AssistantIncident,
    LeadAssignedBy,
    LeadAttendReason,
    LeadCardRaw,
    LeadHistoryEntry,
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
    assigned_by: string | null;
    // `leads_to_attend` v5 (migración 20261226130000). Una base sin ella no las manda.
    last_incoming_at?: string | null;
    unread_count?: number | null;
    channel_type?: string | null;
};

type LeadHistoryRow = {
    conversation_id: string;
    outcome: string;
    outcome_at: string;
    credited_user_id: string | null;
    credited_user_name: string | null;
    lead_name: string | null;
    contact: string | null;
    product: string | null;
    entry_id?: string | null;
    exit_label?: string | null;
    origin?: string | null;
    amount?: number | string | null;
    event_date?: string | null;
    event_time?: string | null;
};

const ASSIGNED_BY_VALUES: readonly LeadAssignedBy[] = ["auto", "admin", "transfer", "claim"];
const parseAssignedBy = (value: string | null | undefined): LeadAssignedBy | null =>
    ASSIGNED_BY_VALUES.find((item) => item === value) ?? null;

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
            assignedBy: parseAssignedBy(row.assigned_by),
            lastIncomingAt: row.last_incoming_at ?? null,
            unreadCount: Math.max(0, Number(row.unread_count ?? 0) || 0),
            channelType: row.channel_type ?? null,
        }));
    },

    /**
     * Marca la conversación como leída por quien la abrió (punto verde de «Leads por atender»), hasta `readUpTo`: el
     * último mensaje que la ventana le mostraba (`latestShownMessageAt`). Es por persona y no bloquea: si falla, el
     * punto sigue encendido hasta la próxima vez.
     */
    async markRead(organizationId: string, conversationId: string | number, readUpTo: string): Promise<void> {
        const numeric = Number(conversationId);
        if (!Number.isInteger(numeric) || numeric <= 0) return;
        const { error } = await supabase.rpc("mark_lead_read", {
            p_organization_id: organizationId,
            p_conversation_id: numeric,
            p_read_up_to: readUpTo,
        });
        if (error) throw error;
    },

    /**
     * El Historial de leads: lo que salió de «Leads por atender» (cita, venta o enviado al historial), la última
     * salida de cada conversación. El servidor ya recorta a lo propio para un asesor (migración 20261201150000).
     */
    async listHistory(organizationId: string, range: { from?: Date | null; to?: Date | null } = {}): Promise<LeadHistoryEntry[]> {
        const { data, error } = await supabase.rpc("lead_history", {
            p_organization_id: organizationId,
            ...(range.from ? { p_from: range.from.toISOString() } : {}),
            ...(range.to ? { p_to: range.to.toISOString() } : {}),
        });
        if (error) throw error;
        return ((data || []) as LeadHistoryRow[]).map((row) => ({
            conversationId: row.conversation_id,
            outcome: parseLeadHistoryOutcome(row.outcome),
            outcomeAt: row.outcome_at,
            creditedUserId: row.credited_user_id ?? null,
            creditedUserName: row.credited_user_name ?? null,
            leadName: row.lead_name ?? null,
            contact: row.contact ?? null,
            product: row.product ?? null,
            entryId: row.entry_id ?? null,
            exitLabel: row.exit_label ?? null,
            origin: row.origin ?? null,
            amount: row.amount === null || row.amount === undefined ? null : Number(row.amount),
            eventDate: row.event_date ?? null,
            eventTime: row.event_time ? String(row.event_time).slice(0, 5) : null,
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
