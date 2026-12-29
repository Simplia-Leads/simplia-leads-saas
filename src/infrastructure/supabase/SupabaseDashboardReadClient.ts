import { supabase } from "../../lib/supabase";
import type { IncomingMessageTrafficEvent, MinifiedConversation } from "../../domain/conversation";
import { uniqueConversationsById } from "../../domain/conversation";
import type { ConversationMessage } from "../../domain/lead";
import { mapIncomingMessageEvent } from "../../shared/conversation/messageTraffic";
import { mapSupabaseConversationRowToMinified } from "../conversation/ConversationMapper";
import { CW_DATA_PLANE } from "./cwDataPlane";
import { readAllPages } from "./readAllPages";

export interface SupabaseConversationReadFilters {
    beforeIso?: string;
    sinceIso?: string;
    untilIso?: string;
    /** Solo las filas que cambiaron desde este instante (`updated_at`): el refresco incremental del dashboard. */
    updatedSinceIso?: string;
    search?: string;
    importedOnly?: boolean;
}

export interface SupabaseConversationReadResult {
    payload: MinifiedConversation[];
    count: number;
    /** El `updated_at` más nuevo leído (del servidor, no del reloj del navegador): el punto de partida del siguiente incremental. */
    maxUpdatedAt: string | null;
}

export interface SupabaseIncomingTrafficFilters {
    sinceIso: string;
    untilIso: string;
    selectedInboxes?: number[];
}

export const supabaseDashboardReadClient = {
    /**
     * Todas las conversaciones que cumplen los filtros, sin el conteo exacto: con `count: "exact"` cada página le
     * pedía a la base un conteo completo más, y el total es el número de filas leídas.
     */
    async fetchConversations(params: SupabaseConversationReadFilters = {}): Promise<SupabaseConversationReadResult> {
        const rows = await readAllPages<Record<string, unknown>>((from, to) => {
            let query = supabase
                .schema("cw")
                .from(CW_DATA_PLANE.conversations)
                .select("*");

            if (params.beforeIso) query = query.lt("created_at_chatwoot", params.beforeIso);
            if (params.sinceIso) query = query.gte("created_at_chatwoot", params.sinceIso);
            if (params.untilIso) query = query.lte("created_at_chatwoot", params.untilIso);
            if (params.updatedSinceIso) query = query.gte("updated_at", params.updatedSinceIso);
            if (params.importedOnly) query = query.lt("chatwoot_conversation_id", 0);
            if (params.search) {
                query = query.or(`nombre_completo.ilike.%${params.search}%,celular.ilike.%${params.search}%,correo.ilike.%${params.search}%,meta->sender->>name.ilike.%${params.search}%`);
            }

            // `created_at_chatwoot` se repite y puede ser nulo: el id desempata (llave primaria con `organization_id`).
            return query
                .order("created_at_chatwoot", { ascending: false })
                .order("chatwoot_conversation_id", { ascending: false })
                .range(from, to);
        });

        let maxUpdatedAt: string | null = null;
        for (const row of rows as Array<{ updated_at?: string | null }>) {
            if (row.updated_at && (!maxUpdatedAt || row.updated_at > maxUpdatedAt)) maxUpdatedAt = row.updated_at;
        }
        const payload = uniqueConversationsById(rows.map(mapSupabaseConversationRowToMinified));
        return { payload, count: payload.length, maxUpdatedAt };
    },

    async fetchIncomingMessageEvents(params: SupabaseIncomingTrafficFilters): Promise<IncomingMessageTrafficEvent[]> {
        const rows = await readAllPages<ConversationMessage>((from, to) => {
            let query = supabase
                .schema("cw")
                .from(CW_DATA_PLANE.messages)
                .select("chatwoot_message_id, chatwoot_conversation_id, chatwoot_inbox_id, message_direction, message_type, sender_type, is_private, created_at_chatwoot")
                .eq("message_direction", "incoming")
                .eq("is_private", false)
                .gte("created_at_chatwoot", params.sinceIso)
                .lte("created_at_chatwoot", params.untilIso);

            if (params.selectedInboxes && params.selectedInboxes.length > 0) {
                query = query.in("chatwoot_inbox_id", params.selectedInboxes);
            }

            // Varios mensajes comparten el mismo segundo: el id del mensaje desempata.
            return query
                .order("created_at_chatwoot", { ascending: true })
                .order("chatwoot_message_id", { ascending: true })
                .range(from, to);
        });

        const payload: IncomingMessageTrafficEvent[] = [];
        for (const message of rows) {
            const event = mapIncomingMessageEvent(message, "supabase");
            if (event) payload.push(event);
        }
        return payload;
    },

    /**
     * Las etiquetas de cada conversación del negocio: el último respaldo del dashboard cuando ni Chatwoot ni el
     * catálogo `cw.labels` responden. Solo la columna `labels`, y completa: sin paginar se cortaba en la fila 1000.
     */
    async fetchConversationLabelLists(): Promise<unknown[]> {
        const rows = await readAllPages<{ labels: unknown }>((from, to) => supabase
            .schema("cw")
            .from(CW_DATA_PLANE.conversations)
            .select("labels")
            .order("organization_id", { ascending: true })
            .order("chatwoot_conversation_id", { ascending: true })
            .range(from, to));
        return rows.map((row) => row.labels);
    },
};
