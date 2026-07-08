-- Hourly, on the 59: checks every business's own local time and archives
-- (public -> cw) whichever ones are due for their end-of-day, or overdue
-- past the 26h safety margin. Reuses the same generic "call an edge
-- function from cron" vault secrets already set up for sync-chatwoot-diario
-- (chatwoot_sync_project_url / chatwoot_sync_jwt are not Chatwoot-specific —
-- they're just "this project's URL" and "a bearer token for edge functions").

do $$
declare
    job record;
begin
    for job in
        select jobid
        from cron.job
        where jobname = 'archive-onboarding-live-data'
    loop
        perform cron.unschedule(job.jobid);
    end loop;
end $$;

select cron.schedule(
    'archive-onboarding-live-data',
    '59 * * * *',
    $$
    select
        net.http_post(
            url := (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_project_url') || '/functions/v1/archive-onboarding-live-data',
            headers := jsonb_build_object(
                'Content-Type', 'application/json',
                'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_jwt')
            ),
            body := '{}'::jsonb,
            timeout_milliseconds := 60000
        ) as request_id;
    $$
)
where not exists (
    select 1
    from cron.job
    where jobname = 'archive-onboarding-live-data'
);
