-- Deploy cleanup-expired-trials before enabling this schedule. The rollout
-- keeps free_trial.enabled=false until the synthetic audit run succeeds.

do $unschedule$
declare
    job record;
begin
    for job in
        select jobid from cron.job where jobname = 'cleanup-expired-trials'
    loop
        perform cron.unschedule(job.jobid);
    end loop;
end;
$unschedule$;

select cron.schedule(
    'cleanup-expired-trials',
    '*/15 * * * *',
    $cron$
    select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_project_url')
            || '/functions/v1/cleanup-expired-trials',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer '
                || (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_jwt')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 60000
    ) as request_id;
    $cron$
)
where not exists (
    select 1 from cron.job where jobname = 'cleanup-expired-trials'
);
