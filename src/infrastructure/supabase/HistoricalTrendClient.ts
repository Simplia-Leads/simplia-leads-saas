import { supabase } from "@/lib/supabase";
import { CW_DATA_PLANE } from "./cwDataPlane";

/** Una conversación como la usa la tendencia histórica del dashboard. */
export type HistoricalTrendConversationRow = {
    created_at_chatwoot?: string | null;
    first_reply_created_at?: string | null;
    status?: string | null;
    labels?: unknown;
    canal?: string | null;
};

/** Las conversaciones del negocio de la sesión (la RLS de `cw` lo limita) para la tendencia histórica. */
export async function fetchHistoricalTrendConversations(): Promise<HistoricalTrendConversationRow[]> {
    const { data, error } = await supabase.schema("cw").from(CW_DATA_PLANE.conversations).select("*");
    if (error) throw error;
    return (data ?? []) as HistoricalTrendConversationRow[];
}
