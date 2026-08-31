// Espejo de solo-lectura de la lógica de public.check_cron_heartbeats()
// (supabase/migrations/20260829130000_cron_heartbeat_monitor.sql) — el panel
// de /admin no decide si se envía una alerta (eso lo hace SIEMPRE el cron
// cron-heartbeat-monitor), solo pinta el mismo criterio de salud para que el
// staff nunca vea un estado distinto al que realmente dispara el correo.
// Deliberadamente NO replica el cooldown de last_alerted_at: ese solo
// throttlea el envío de correos repetidos, no cambia si el job está sano.
export type CronHeartbeatStatus = "ok" | "stale" | "failing" | "never_run";

export interface CronHeartbeatLike {
    expected_interval_minutes: number;
    last_started_at: string | null;
    last_success_at: string | null;
    consecutive_failures: number;
}

const STALE_MULTIPLIER = 3;

export const computeCronHeartbeatStatus = (job: CronHeartbeatLike, nowMs: number): CronHeartbeatStatus => {
    const reference = job.last_success_at ?? job.last_started_at;
    if (!reference) return "never_run";

    const referenceMs = new Date(reference).getTime();
    const minutesSinceReference = (nowMs - referenceMs) / 60_000;
    const isStale = minutesSinceReference > job.expected_interval_minutes * STALE_MULTIPLIER;
    const isFailing = job.consecutive_failures >= 3;

    if (isFailing) return "failing";
    if (isStale) return "stale";
    return "ok";
};
