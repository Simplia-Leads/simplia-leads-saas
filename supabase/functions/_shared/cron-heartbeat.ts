// Dead man's switch para jobs invocados por pg_cron — ver el comentario de
// cabecera de supabase/migrations/20260829130000_cron_heartbeat_monitor.sql.
//
// recordCronHeartbeat() nunca lanza: registrar telemetría no debe tumbar el
// job real (mismo principio que logAuditEvent()/logOrgActionEvent()).
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database, Json } from "./database.types.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;

export async function recordCronHeartbeat(
    supabase: SupabaseClient,
    jobName: string,
    expectedIntervalMinutes: number,
    success: boolean,
    error?: string | null,
    result?: unknown,
): Promise<void> {
    try {
        const { error: rpcError } = await supabase.rpc("record_cron_heartbeat", {
            p_job_name: jobName,
            p_expected_interval_minutes: expectedIntervalMinutes,
            p_success: success,
            p_error: error ?? null,
            p_result: result === undefined ? null : (result as Json),
        });
        if (rpcError) console.error("recordCronHeartbeat: no se pudo registrar", jobName, rpcError.message);
    } catch (err) {
        console.error("recordCronHeartbeat: excepción inesperada", jobName, err instanceof Error ? err.message : String(err));
    }
}
