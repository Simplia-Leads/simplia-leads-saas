import { supabase } from "@/lib/supabase";
import { CW_DATA_PLANE } from "./cwDataPlane";
import { readAllPages } from "./readAllPages";

/** Una conversación como la usa la tendencia histórica del dashboard. */
export type HistoricalTrendConversationRow = {
    created_at_chatwoot?: string | null;
    /** La primera respuesta según Chatwoot (`first_reply_created_at_chatwoot` en la base). */
    first_reply_created_at?: string | null;
    status?: string | null;
    labels?: unknown;
    canal?: string | null;
};

type HistoricalTrendColumns = {
    created_at_chatwoot: string | null;
    first_reply_created_at_chatwoot: string | null;
    status: string | null;
    labels: unknown;
    canal: string | null;
};

/**
 * Las conversaciones del negocio de la sesión (la RLS de `cw` lo limita) para la tendencia histórica: todas, por
 * páginas, y solo las columnas que usa. Leía `select("*")` sin paginar: se cortaba en la fila 1000, bajaba el
 * `raw_payload` de cada conversación y buscaba `first_reply_created_at`, que no existe en la tabla, así que la
 * mediana de respuesta salía 0 min y el SLA 100 % siempre.
 */
export async function fetchHistoricalTrendConversations(): Promise<HistoricalTrendConversationRow[]> {
    const rows = await readAllPages<HistoricalTrendColumns>((from, to) => supabase
        .schema("cw")
        .from(CW_DATA_PLANE.conversations)
        .select("created_at_chatwoot, first_reply_created_at_chatwoot, status, labels, canal")
        .order("organization_id", { ascending: true })
        .order("chatwoot_conversation_id", { ascending: true })
        .range(from, to));
    return rows.map((row) => ({
        created_at_chatwoot: row.created_at_chatwoot,
        first_reply_created_at: row.first_reply_created_at_chatwoot,
        status: row.status,
        labels: row.labels,
        canal: row.canal,
    }));
}
