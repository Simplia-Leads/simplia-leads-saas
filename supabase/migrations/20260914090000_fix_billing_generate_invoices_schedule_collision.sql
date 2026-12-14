-- Misma clase de bug que 20260914080000_fix_support_sla_sweep_schedule_collision.sql,
-- encontrada al re-verificar ese fix: `billing-generate-invoices` (diario,
-- `20 5 * * *`) tiene `20 mod 5 = 0` — el mismo residuo que
-- `marketing-campaign-sender` (`*/5 * * * *`, offset 0), así que colisiona
-- con él en el minuto exacto de CADA corrida diaria. Evidencia real, no
-- hipotética: `cron_job_heartbeats` muestra `consecutive_failures: 1`,
-- `last_error: "Gateway Timeout"` para la corrida de hoy (2026-09-14 05:20
-- UTC) — el mismo error literal, misma causa, que ya se diagnosticó para
-- support-sla-sweep y provider-status-api (ver esa migración y
-- docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md §10).
--
-- Movido a :29 (residuo 4 mod 5, libre de los 4 jobs de 5 min) y verificado
-- contra cron.job en vivo que ningún otro job cae exactamente en el minuto
-- 29 de las 05:00 UTC.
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
        select * from (values ('billing-generate-invoices', '29 5 * * *')) as wanted(jobname, schedule)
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
