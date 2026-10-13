-- Uses the existing service-role JWT and project URL already stored in Vault
-- for the Chatwoot maintenance jobs. The Edge handler verifies service role.
select cron.schedule(
    'lead-file-maintenance',
    '7,37 * * * *',
    $$
    select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets
            where name = 'chatwoot_sync_project_url') || '/functions/v1/lead-file-maintenance-api',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || (select decrypted_secret
                from vault.decrypted_secrets where name = 'chatwoot_sync_jwt')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 60000
    ) as request_id;
    $$
);
