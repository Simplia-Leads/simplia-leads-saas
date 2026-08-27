-- Fase E (Marketing): barre campañas 'scheduled' cuya hora ya llegó, cada 5
-- minutos, e invoca marketing-api con el mismo JWT de service_role que ya
-- usan otros cron (send-scheduled-reports) — hasExpectedServiceRoleClaims
-- en marketing-api/index.ts verifica que sea un JWT real de service_role,
-- no solo un secreto compartido.
do $$
declare
    job record;
begin
    for job in
        select jobid from cron.job where jobname = 'marketing-campaign-sender'
    loop
        perform cron.unschedule(job.jobid);
    end loop;
end $$;

select cron.schedule(
    'marketing-campaign-sender',
    '*/5 * * * *',
    $$
    select
        net.http_post(
            url := (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_project_url') || '/functions/v1/marketing-api',
            headers := jsonb_build_object(
                'Content-Type', 'application/json',
                'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_jwt')
            ),
            body := jsonb_build_object('action', 'sweep_scheduled_campaigns'),
            timeout_milliseconds := 60000
        ) as request_id;
    $$
)
where not exists (
    select 1 from cron.job where jobname = 'marketing-campaign-sender'
);
