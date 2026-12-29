import { supabase } from "../../lib/supabase";
import type { ChatwootConversation } from "../../domain/conversation";
import type { UnknownRecord } from "../../domain/common/types";
import { asRecord, isRecord } from "../../domain/common/types";
import type { ConversationMessage } from "../../domain/lead";
import {
    mapSupabaseConversationRowToChatwoot,
    parseDateToUnix,
} from "../conversation/ConversationMapper";
import { CW_DATA_PLANE } from "./cwDataPlane";
import { readAllPages } from "./readAllPages";

export interface HistoricalFilters {
    organizationId: string;
    page?: number;
    q?: string;
    since?: string;
    until?: string;
}

export interface HistoricalConversationMeta {
    all_count: number;
    page_count: number;
}

export interface HistoricalConversationResult {
    payload: ChatwootConversation[];
    meta: HistoricalConversationMeta;
}

const DEFAULT_PAGE_SIZE = 15;

const toMessageId = (value: unknown) =>
    typeof value === "number" || typeof value === "string" ? value : undefined;

const toOptionalString = (value: unknown) =>
    value === undefined || value === null ? undefined : String(value);

const toBoolean = (value: unknown) => value === true || value === "true";

const resolveMessageType = (row: UnknownRecord) => {
    const numericType = Number(row.message_type);
    if (!Number.isNaN(numericType)) return numericType;
    return row.message_direction === "outgoing" ? 1 : 0;
};

const mapSupabaseMessageRow = (rowValue: unknown): ConversationMessage => {
    const row = asRecord(rowValue);

    return {
        id: toMessageId(row.chatwoot_message_id || row.id),
        content: toOptionalString(row.content),
        message_type: resolveMessageType(row),
        message_direction: toOptionalString(row.message_direction),
        sender_type: toOptionalString(row.sender_type),
        is_private: toBoolean(row.is_private),
        sender: asRecord(row.sender),
        attachments: Array.isArray(row.attachments) ? row.attachments : [],
        content_attributes: asRecord(row.content_attributes),
        created_at: parseDateToUnix(row.created_at_chatwoot),
    };
};

const mapHistoricalMessages = (rows: unknown): ConversationMessage[] =>
    Array.isArray(rows) ? rows.filter(isRecord).map(mapSupabaseMessageRow) : [];

export const supabaseHistoricalClient = {
    async getHistoricalConversations(params: HistoricalFilters): Promise<HistoricalConversationResult> {
        if (!params.organizationId) throw new Error("organizationId is required to load historical conversations");
        try {
            const page = params.page || 1;
            const from = (page - 1) * DEFAULT_PAGE_SIZE;
            const to = from + DEFAULT_PAGE_SIZE - 1;

            let query = supabase
                .schema("cw")
                .from(CW_DATA_PLANE.conversations)
                .select("*", { count: "exact" })
                .eq("organization_id", params.organizationId);

            if (params.q) {
                query = query.or(`nombre_completo.ilike.%${params.q}%,celular.ilike.%${params.q}%,meta->sender->>name.ilike.%${params.q}%`);
            }

            if (params.since) {
                query = query.gte("created_at_chatwoot", params.since);
            }

            if (params.until) {
                query = query.lte("created_at_chatwoot", params.until);
            }

            // El id desempata: con solo la fecha, una conversación del borde de la página salía en dos o en ninguna.
            const { data, error, count } = await query
                .order("created_at_chatwoot", { ascending: false })
                .order("chatwoot_conversation_id", { ascending: false })
                .range(from, to);

            if (error) throw error;

            const payload = (data || []).map(mapSupabaseConversationRowToChatwoot);

            return {
                payload,
                meta: {
                    all_count: count || 0,
                    page_count: payload.length,
                },
            };
        } catch (error) {
            console.error("Error fetching historical conversations:", error);
            return { payload: [], meta: { all_count: 0, page_count: 0 } };
        }
    },

    async getHistoricalMessages(organizationId: string, conversationId: number): Promise<ConversationMessage[]> {
        if (!organizationId) throw new Error("organizationId is required to load historical messages");
        try {
            // Completa y en orden fijo: una conversación larga pasa de 1000 mensajes (el asistente parte sus respuestas)
            // y sin paginar se perdían los más nuevos, justo los que se leen.
            const rows = await readAllPages<UnknownRecord>((from, to) => supabase
                .schema("cw")
                .from(CW_DATA_PLANE.messages)
                .select("*")
                .eq("organization_id", organizationId)
                .eq("chatwoot_conversation_id", conversationId)
                .order("created_at_chatwoot", { ascending: true })
                .order("chatwoot_message_id", { ascending: true })
                .range(from, to));

            return mapHistoricalMessages(rows);
        } catch (error) {
            console.error(`Error fetching historical messages for ${conversationId}:`, error);
            return [];
        }
    },
};
