-- Cron del barrido de SLA de Soporte (SL-PMO-009 C04). Corre cada 30 min y
-- siempre invoca support-api con action=support_sla_sweep; el propio handler
-- decide dry-run según billing_settings.support_sla_automation.enabled (hoy
-- en false — no escribe ni envía nada hasta que se encienda manualmente tras
-- verificar una corrida limpia). Mismo patrón que
-- 20260724161000_free_trial_cleanup_cron.sql.

do $unschedule$
declare
    job record;
begin
    for job in
        select jobid from cron.job where jobname = 'support-sla-sweep'
    loop
        perform cron.unschedule(job.jobid);
    end loop;
end;
$unschedule$;

select cron.schedule(
    'support-sla-sweep',
    '*/30 * * * *',
    $cron$
    select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_project_url')
            || '/functions/v1/support-api',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer '
                || (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_jwt')
        ),
        body := '{"action":"support_sla_sweep"}'::jsonb,
        timeout_milliseconds := 60000
    ) as request_id;
    $cron$
)
where not exists (
    select 1 from cron.job where jobname = 'support-sla-sweep'
);
