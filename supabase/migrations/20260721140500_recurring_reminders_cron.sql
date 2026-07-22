-- Cron de recordatorios de cobro recurrente (A4·2). Invoca la edge function send-billing-reminders.
-- APLICAR DESPUÉS de desplegar la función (`supabase functions deploy send-billing-reminders`);
-- si se aplica antes, el cron sólo pega a un 404 diario (inofensivo) hasta que exista la función.
-- Reusa los secretos de vault genéricos "URL del proyecto" + "bearer para edge functions"
-- (chatwoot_sync_project_url / chatwoot_sync_jwt), mismo patrón que archive-onboarding-live-data.

do $$
declare job record;
begin
    for job in select jobid from cron.job where jobname = 'billing-send-reminders' loop
        perform cron.unschedule(job.jobid);
    end loop;
end $$;

-- Diario 13:00 UTC (08:00 Ecuador): hora hábil para que el negocio vea el recordatorio.
select cron.schedule(
    'billing-send-reminders',
    '0 13 * * *',
    $$
    select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_project_url') || '/functions/v1/send-billing-reminders',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_jwt')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 60000
    ) as request_id;
    $$
)
where not exists (select 1 from cron.job where jobname = 'billing-send-reminders');
