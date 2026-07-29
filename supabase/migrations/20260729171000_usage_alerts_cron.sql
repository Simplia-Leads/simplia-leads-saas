-- Barrido de alertas de consumo cada 15 min (mismo cadencia que
-- billing-qualified-leads-metering, para no dejar pasar horas entre que el
-- negocio cruza 90/100% de su cupo y se le avisa). Reutiliza
-- send-billing-reminders con onlyUsageAlerts=true: solo llama a
-- enqueue_usage_alerts, no re-encola dunning fuera de su horario diario.
do $unschedule$
declare
    job record;
begin
    for job in
        select jobid from cron.job where jobname = 'usage-alerts-sweep'
    loop
        perform cron.unschedule(job.jobid);
    end loop;
end;
$unschedule$;

select cron.schedule(
    'usage-alerts-sweep',
    '*/15 * * * *',
    $cron$
    select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_project_url')
            || '/functions/v1/send-billing-reminders',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer '
                || (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_jwt')
        ),
        body := '{"onlyUsageAlerts":true}'::jsonb,
        timeout_milliseconds := 60000
    ) as request_id;
    $cron$
)
where not exists (
    select 1 from cron.job where jobname = 'usage-alerts-sweep'
);
