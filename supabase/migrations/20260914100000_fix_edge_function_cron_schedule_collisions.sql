-- Tercera vuelta del incidente 2026-09-10/14 (ver 20260914080000 y
-- 20260914090000, y docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md §10).
-- Correo real recibido 2026-09-14 ~09:00 UTC: "marketing-campaign-sender
-- sin latido" (2 fallos consecutivos, Gateway Timeout) — ya autorrecuperado
-- al revisar (consecutive_failures vuelto a 0), pero revisando el resto de
-- cron_job_heartbeats en el mismo momento se encontró `cleanup-expired-trials`
-- con 1 fallo consecutivo reciente, mismo error literal, mismo patrón: su
-- minuto (08:53, offset 8 mod 5 = 3) coincide siempre con `send-scheduled-reports`
-- (offset 3, el mismo residuo).
--
-- De los 7 jobs del grupo `*/15 * * * *`, SOLO 3 pasan por `net.http_post` →
-- Edge Function → PostgREST (`cleanup-expired-trials`, `cron-heartbeat-monitor`,
-- `usage-alerts-sweep`) — los otros 4 (`approval-requests-expire`,
-- `billing-expire-payphone-intents`, `billing-qualified-leads-metering`,
-- `enforce-admin-session-max-duration`) son `select public.fn(...)` directo,
-- sin pasar por el gateway/PostgREST, así que NO pueden fallar con este
-- "Gateway Timeout" en particular (verificado leyendo `cron.job.command` de
-- los 7) — quedan donde están, su colisión de residuo mod 5 es irrelevante
-- para esta causa raíz específica. `cron-heartbeat-monitor` ya estaba en un
-- residuo libre (9 mod 5 = 4) por casualidad. Los otros dos SÍ vulnerables
-- (`cleanup-expired-trials` offset 8, `usage-alerts-sweep` offset 11) se
-- mueven al offset 4 (residuo 4 mod 5, libre de los 4 jobs de 5 min, y sin
-- colisión exacta con cron-heartbeat-monitor en 9 ni con support-sla-sweep
-- en 14/44) — comparten minuto entre sí, pero eso es exactamente el mismo
-- trade-off ya aceptado en el fix original (2 jobs coincidiendo, nunca 11).
--
-- Solo si el job existe: `cron.alter_job` con un id nulo aborta la migración
-- en un proyecto nuevo (docs/operacion/ENTORNO_DE_PRUEBAS.md §12).
do $reschedule$
declare
    v_job record;
    v_jobid bigint;
    v_found boolean;
begin
    for v_job in
        select * from (values
            ('cleanup-expired-trials', '4-59/15 * * * *'),
            ('usage-alerts-sweep', '4-59/15 * * * *')
        ) as wanted(jobname, schedule)
    loop
        v_found := false;
        for v_jobid in select jobid from cron.job where jobname = v_job.jobname loop
            perform cron.alter_job(v_jobid, schedule => v_job.schedule);
            v_found := true;
        end loop;
        if not v_found then
            raise notice 'El job % no existe en esta base: no se reprograma.', v_job.jobname;
        end if;
    end loop;
end;
$reschedule$;
