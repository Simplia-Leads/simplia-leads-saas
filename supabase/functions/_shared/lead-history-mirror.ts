/**
 * El espejo del Historial en Chatwoot para las entradas que nacieron sin él: las que movió la migración de datos
 * (`20261216110000_lead_history_data_migration.sql`, `chatwoot_synced_at` nulo; docs/operacion/BANDEJAS_Y_APROBACIONES.md
 * §7). Les pone la etiqueta de salida, `en_historial` y «Seguimiento manual» apagado, y resuelve la conversación solo
 * si salió con una venta (`planHistoryMirror`). No envía mensajes.
 *
 * Una sola copia para sus dos llamadores: la acción `sync_history_mirror` de lead-workflow-api (un administrador) y
 * scripts/sync_history_mirror.mjs (la subida a un entorno, con la llave de servicio), que la carga con jiti. Por eso
 * aquí no hay nada de Deno.
 *
 * Repetible: cada entrada se marca al terminar y una que falla queda pendiente para la siguiente vuelta. Las que
 * abre la app nacen ya marcadas (`lead_workflow_open_history(..., p_mirror_synced => true)`).
 */
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";
import type { ChatwootConversationAccess } from "./bot-labels.ts";
import { executeLeadPlan, leadWorkflowDb, readLeadState } from "./lead-workflow-executor.ts";
import { planHistoryMirror } from "./lead-workflow-rules.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;

export const MIRROR_BATCH_MAX = 50;

/** Un número de conversación de Chatwoot. Una venta manual o una importación llevan un id negativo: no hay nada allá. */
const CHATWOOT_CONVERSATION = /^\d+$/;

export interface HistoryMirrorFailure {
    conversationId: string;
    message: string;
}

export interface HistoryMirrorBatch {
    synced: number;
    failed: number;
    remaining: number;
    failures: HistoryMirrorFailure[];
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Las entradas abiertas de un negocio que siguen sin espejo (índice parcial `lead_history_entries_unsynced_idx`). */
export const countPendingHistoryMirror = async (supabase: SupabaseClient, organizationId: string): Promise<number> => {
    const { count, error } = await leadWorkflowDb(supabase).from("lead_history_entries")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", organizationId)
        .is("returned_at", null)
        .is("chatwoot_synced_at", null);
    if (error) throw new Error(error.message);
    return count ?? 0;
};

/**
 * Refleja hasta `limit` entradas pendientes de un negocio, de la más antigua a la más nueva. `actorUserId`: quien lo
 * pidió, o nulo si lo corre la subida.
 */
export const mirrorPendingHistory = async (input: {
    supabase: SupabaseClient;
    access: ChatwootConversationAccess;
    organizationId: string;
    limit: number;
    actorUserId: string | null;
}): Promise<HistoryMirrorBatch> => {
    const { supabase, access, organizationId, actorUserId } = input;
    const limit = Math.min(Math.max(Math.trunc(input.limit) || 1, 1), MIRROR_BATCH_MAX);
    const db = leadWorkflowDb(supabase);
    const { data: pending, error } = await db.from("lead_history_entries")
        .select("id, conversation_id, exit_label")
        .eq("organization_id", organizationId)
        .is("returned_at", null)
        .is("chatwoot_synced_at", null)
        .order("closed_at", { ascending: true })
        .limit(limit);
    if (error) throw new Error(error.message);

    const markSynced = async (id: string) => {
        const { error: updateError } = await db.from("lead_history_entries")
            .update({ chatwoot_synced_at: new Date().toISOString() })
            .eq("id", id);
        if (updateError) throw new Error(updateError.message);
    };

    let synced = 0;
    const failures: HistoryMirrorFailure[] = [];
    for (const entry of (pending || []) as Array<{ id: string; conversation_id: string; exit_label: string }>) {
        try {
            if (CHATWOOT_CONVERSATION.test(entry.conversation_id)) {
                const state = await readLeadState(supabase, access, organizationId, entry.conversation_id);
                // Sin conversación en Chatwoot (se borró allá) no queda nada que reflejar.
                if (state) {
                    await executeLeadPlan({
                        supabase, access, organizationId, conversationId: entry.conversation_id, state,
                        plan: planHistoryMirror(entry.exit_label),
                        actor: { actorUserId, creditedUserId: null, onBehalfOfUserId: null },
                    });
                }
            }
            await markSynced(entry.id);
            synced += 1;
        } catch (entryError) {
            failures.push({ conversationId: entry.conversation_id, message: messageOf(entryError) });
        }
    }
    return { synced, failed: failures.length, remaining: await countPendingHistoryMirror(supabase, organizationId), failures };
};
