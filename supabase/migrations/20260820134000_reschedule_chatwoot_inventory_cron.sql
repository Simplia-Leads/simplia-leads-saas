-- Refresh the five-minute reconciliation job after the tenant-safe data plane
-- migration. Keeping this in its own transaction ensures pg_cron observes the
-- committed job definition immediately on hosted projects.
do $$
declare
    existing_job record;
begin
    for existing_job in
        select jobid
        from cron.job
        where jobname = 'reconcile-chatwoot-inventory'
    loop
        perform cron.unschedule(existing_job.jobid);
    end loop;
end $$;

select cron.schedule(
    'reconcile-chatwoot-inventory',
    '*/5 * * * *',
    $$
    select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_project_url') || '/functions/v1/chatwoot-sync',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_jwt')
        ),
        body := '{"mode":"full","sync_messages":"none","purpose":"inventory_reconciliation"}'::jsonb,
        timeout_milliseconds := 120000
    );
    $$
);
