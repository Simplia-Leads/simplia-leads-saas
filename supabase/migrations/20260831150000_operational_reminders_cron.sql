-- Cron horario para operational-reminders-sweep (ver comentario de cabecera
-- de esa Edge Function). Mismo patrón de vault secrets que los demás crons
-- HTTP (chatwoot_sync_project_url / chatwoot_sync_jwt, un JWT de
-- service_role real reutilizado por varios jobs, no exclusivo de
-- chatwoot-sync pese al nombre).
select cron.schedule(
    'operational-reminders-sweep',
    '0 * * * *',
    $$
    select
        net.http_post(
            url := (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_project_url') || '/functions/v1/operational-reminders-sweep',
            headers := jsonb_build_object(
                'Content-Type', 'application/json',
                'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_jwt')
            ),
            body := '{}'::jsonb,
            timeout_milliseconds := 60000
        ) as request_id;
    $$
);
