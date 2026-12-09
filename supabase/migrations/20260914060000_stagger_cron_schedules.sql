-- Incidente 2026-09-10/14: alud de correos "job(s) sin latido" / Gateway
-- Timeout en cron-heartbeat-monitor, para funciones completamente distintas
-- entre sí (provider-status-api, chatwoot-sync, marketing-api, support-api,
-- send-scheduled-reports, cleanup-expired-trials...). Diagnosticado en logs
-- reales (function_edge_logs / function_logs, ventana 2026-09-14 04:00-05:35
-- UTC): el error real es un "Gateway Timeout" que surge de una consulta
-- PostgREST trivial (select ... where provider_key = 'chatwoot' .single()),
-- no de la lógica de cada función. Causa raíz: 11 jobs (`*/15 * * * *`,
-- `*/5 * * * *`, más `support-sla-sweep` cada 30 min) estaban TODOS
-- agendados para disparar en el mismo segundo en los minutos múltiplos de
-- 15 (:00/:15/:30/:45) — un "thundering herd" que satura brevemente
-- PostgREST/el pooler y hace que cualquier función atrapada en la ráfaga
-- reciba un 504 al primer intento (se autorecupera en el siguiente ciclo,
-- por eso el patrón intermitente y no una caída total).
--
-- Fix: repartir cada job en un minuto distinto dentro de su propio
-- intervalo, vía cron.alter_job (conserva jobid/historial, no recrea el
-- job). Los 4 jobs de 5 min quedan en offsets 0-3; los 7 de 15 min en
-- offsets 5-11 (nunca coinciden entre sí, y cada uno comparte minuto como
-- máximo con UN job del grupo de 5 min, nunca con los otros 6); el de 30
-- min y el horario quedan en 12 y 13. Máximo 2 jobs coincidiendo en el
-- mismo minuto, nunca 11.
--
-- Solo se reprograman los jobs que existen: en un proyecto nuevo,
-- `provider-status-chatwoot` se agenda únicamente si sus secretos ya están en
-- Vault, y `cron.alter_job` con un id nulo aborta la migración
-- (docs/operacion/ENTORNO_DE_PRUEBAS.md §12).
begin;

do $stagger$
declare
    v_job record;
    v_jobid bigint;
    v_found boolean;
begin
    for v_job in
        select * from (values
            ('marketing-campaign-sender', '*/5 * * * *'),
            ('provider-status-chatwoot', '1-59/5 * * * *'),
            ('reconcile-chatwoot-inventory', '2-59/5 * * * *'),
            ('send-scheduled-reports', '3-59/5 * * * *'),

            ('approval-requests-expire', '5-59/15 * * * *'),
            ('billing-expire-payphone-intents', '6-59/15 * * * *'),
            ('billing-qualified-leads-metering', '7-59/15 * * * *'),
            ('cleanup-expired-trials', '8-59/15 * * * *'),
            ('cron-heartbeat-monitor', '9-59/15 * * * *'),
            ('enforce-admin-session-max-duration', '10-59/15 * * * *'),
            ('usage-alerts-sweep', '11-59/15 * * * *'),

            ('support-sla-sweep', '12-59/30 * * * *'),
            ('operational-reminders-sweep', '13 * * * *'),

            -- Ganancia menor de paso: separa dos jobs diarios que coincidían al
            -- minuto (05:20 UTC), aunque una colisión de 2 jobs una vez al día no
            -- era la causa del incidente.
            ('billing-suspend-overdue', '25 5 * * *')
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
$stagger$;

commit;
