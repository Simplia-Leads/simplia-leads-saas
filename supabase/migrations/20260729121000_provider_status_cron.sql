-- El bearer se guarda en Vault como provider_status_cron_jwt y debe contener
-- el SUPABASE_SERVICE_ROLE_KEY del proyecto. provider-status-api compara el
-- valor exacto: un JWT normal de usuario no puede invocar `sync`.

create or replace function public.schedule_provider_status_cron()
returns bigint
language plpgsql
security definer
set search_path = public, vault, cron
as $function$
declare
    project_url text;
    cron_jwt text;
    existing_job record;
    scheduled_job_id bigint;
begin
    select decrypted_secret into project_url
    from vault.decrypted_secrets
    where name = 'chatwoot_sync_project_url'
    order by created_at desc
    limit 1;

    select decrypted_secret into cron_jwt
    from vault.decrypted_secrets
    where name = 'provider_status_cron_jwt'
    order by created_at desc
    limit 1;

    if nullif(trim(project_url), '') is null then
        raise exception 'Falta Vault secret chatwoot_sync_project_url';
    end if;
    if nullif(trim(cron_jwt), '') is null then
        raise exception 'Falta Vault secret provider_status_cron_jwt';
    end if;

    for existing_job in
        select jobid from cron.job where jobname = 'provider-status-chatwoot'
    loop
        perform cron.unschedule(existing_job.jobid);
    end loop;

    select cron.schedule(
        'provider-status-chatwoot',
        '*/5 * * * *',
        $command$
        select net.http_post(
            url := (
                select decrypted_secret
                from vault.decrypted_secrets
                where name = 'chatwoot_sync_project_url'
                order by created_at desc
                limit 1
            ) || '/functions/v1/provider-status-api',
            headers := jsonb_build_object(
                'Content-Type', 'application/json',
                'Authorization', 'Bearer ' || (
                    select decrypted_secret
                    from vault.decrypted_secrets
                    where name = 'provider_status_cron_jwt'
                    order by created_at desc
                    limit 1
                )
            ),
            body := jsonb_build_object('action', 'sync'),
            timeout_milliseconds := 60000
        ) as request_id;
        $command$
    ) into scheduled_job_id;

    return scheduled_job_id;
end;
$function$;

revoke all on function public.schedule_provider_status_cron() from public, anon, authenticated;
grant execute on function public.schedule_provider_status_cron() to service_role;

-- En entornos ya configurados queda agendado durante la migración. En un
-- despliegue nuevo: crear ambos secretos y ejecutar después
-- `select public.schedule_provider_status_cron();` con service_role.
do $schedule_if_ready$
begin
    if exists (
        select 1 from vault.decrypted_secrets
        where name = 'chatwoot_sync_project_url'
          and nullif(trim(decrypted_secret), '') is not null
    ) and exists (
        select 1 from vault.decrypted_secrets
        where name = 'provider_status_cron_jwt'
          and nullif(trim(decrypted_secret), '') is not null
    ) then
        perform public.schedule_provider_status_cron();
    end if;
end;
$schedule_if_ready$;
