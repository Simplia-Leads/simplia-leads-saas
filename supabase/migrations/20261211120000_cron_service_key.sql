-- Los cron entran a las funciones con la llave nueva de Supabase (Fase 4 del entorno de pruebas, 2026-12-11).
--
-- Supabase retira las llaves antiguas (`anon` y `service_role`, que son JWT). La nueva llave secreta
-- (`sb_secret_…`) no es un JWT: va en el encabezado `apikey`, nunca en `Authorization: Bearer`, y la
-- función la comprueba con verifyServiceCaller (_shared/service-caller.ts), porque el portón verify_jwt
-- de la plataforma solo entiende JWT. Doc: docs/operacion/ENTORNO_DE_PRUEBAS.md, «Fase 4».
--
-- Compatible con los dos mundos, sin tocar nada en producción hasta que el dueño cargue la llave nueva:
--   - con Vault `cron_service_key` = una `sb_secret_…`, los cron la mandan en `apikey`;
--   - sin ella, mandan lo de siempre: la llave antigua de Vault (`chatwoot_sync_jwt`, o
--     `provider_status_cron_jwt` para el monitor de proveedores) en `Authorization: Bearer`.
-- Cambia solo el comando de cada job (cron.alter_job): horario y encendido/apagado quedan como estaban.
-- En una base vacía los jobs ya existen (los crean las migraciones anteriores), salvo el del monitor de
-- proveedores, que se agenda al cargar Vault con public.schedule_provider_status_cron().

create or replace function public.cron_service_headers(p_legacy_secret text default 'chatwoot_sync_jwt')
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $function$
declare
    v_key text;
begin
    select nullif(trim(decrypted_secret), '') into v_key
      from vault.decrypted_secrets
     where name = 'cron_service_key'
     order by created_at desc
     limit 1;

    if left(v_key, 3) = 'sb_' then
        return jsonb_build_object('Content-Type', 'application/json', 'apikey', v_key);
    end if;

    if v_key is null then
        select nullif(trim(decrypted_secret), '') into v_key
          from vault.decrypted_secrets
         where name = p_legacy_secret
         order by created_at desc
         limit 1;
    end if;

    -- Llave antigua (JWT): exactamente lo que mandaban los cron hasta hoy.
    return jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key);
end;
$function$;

comment on function public.cron_service_headers(text) is
    'Encabezados con que los cron llaman a las Edge Functions: Vault cron_service_key (sb_secret_…) en apikey, '
    'o la llave antigua de respaldo en Authorization. Solo la usa pg_cron (corre como postgres).';

-- Devuelve una llave de servicio: nadie más que el dueño de la función (postgres, que corre pg_cron) la ejecuta.
revoke all on function public.cron_service_headers(text) from public, anon, authenticated, service_role;

-- El comando de cada job HTTP: misma función, cuerpo y tiempo de espera de antes; solo cambian los encabezados.
do $migration$
declare
    v_job record;
    v_jobid bigint;
    v_found integer;
begin
    if to_regclass('cron.job') is null then
        raise notice 'pg_cron no está instalado: no hay jobs que actualizar.';
        return;
    end if;

    for v_job in
        select *
          from (values
            ('archive-onboarding-live-data', 'archive-onboarding-live-data', '{}'::jsonb, 60000, 'chatwoot_sync_jwt'),
            ('billing-generate-invoices', 'payments-onboarding-api', '{"action": "generate_pending_invoices", "limit": 25}'::jsonb, 120000, 'chatwoot_sync_jwt'),
            ('billing-send-reminders', 'send-billing-reminders', '{}'::jsonb, 60000, 'chatwoot_sync_jwt'),
            ('bot-event-delivery-retry', 'bot-delivery-worker', '{}'::jsonb, 60000, 'chatwoot_sync_jwt'),
            ('campaign-dispatch-worker', 'campaign-dispatch-worker', '{}'::jsonb, 150000, 'chatwoot_sync_jwt'),
            ('cleanup-expired-trials', 'cleanup-expired-trials', '{}'::jsonb, 60000, 'chatwoot_sync_jwt'),
            ('cron-heartbeat-monitor', 'cron-heartbeat-monitor', '{}'::jsonb, 30000, 'chatwoot_sync_jwt'),
            ('lead-file-maintenance', 'lead-file-maintenance-api', '{}'::jsonb, 60000, 'chatwoot_sync_jwt'),
            ('marketing-campaign-sender', 'marketing-api', '{"action": "sweep_scheduled_campaigns"}'::jsonb, 60000, 'chatwoot_sync_jwt'),
            ('meta-capi-sweeper', 'meta-capi-sweeper', '{"batchLimit": 50}'::jsonb, 60000, 'chatwoot_sync_jwt'),
            ('operational-reminders-sweep', 'operational-reminders-sweep', '{}'::jsonb, 60000, 'chatwoot_sync_jwt'),
            ('partner-rewards-third-period-scan', 'partners-api', '{"action": "cron_flag_third_paid_period"}'::jsonb, 60000, 'chatwoot_sync_jwt'),
            ('provider-status-chatwoot', 'provider-status-api', '{"action": "sync"}'::jsonb, 60000, 'provider_status_cron_jwt'),
            ('qualification-handoff-notifications', 'qualification-handoff-dispatcher', '{}'::jsonb, 60000, 'chatwoot_sync_jwt'),
            ('reconcile-chatwoot-inventory', 'chatwoot-sync', '{"mode": "full", "sync_messages": "none", "purpose": "inventory_reconciliation"}'::jsonb, 120000, 'chatwoot_sync_jwt'),
            ('send-scheduled-reports', 'send-scheduled-reports', '{"source": "pg_cron"}'::jsonb, 60000, 'chatwoot_sync_jwt'),
            ('support-sla-sweep', 'support-api', '{"action": "support_sla_sweep"}'::jsonb, 60000, 'chatwoot_sync_jwt'),
            ('sync-chatwoot-diario', 'chatwoot-sync', '{"mode": "full", "window_hours": 72, "sync_messages": "recent"}'::jsonb, 60000, 'chatwoot_sync_jwt'),
            ('usage-alerts-sweep', 'send-billing-reminders', '{"onlyUsageAlerts": true}'::jsonb, 60000, 'chatwoot_sync_jwt')
          ) as jobs(jobname, function_slug, body, timeout_ms, legacy_secret)
    loop
        v_found := 0;
        for v_jobid in select jobid from cron.job where jobname = v_job.jobname loop
            perform cron.alter_job(v_jobid, command := format(
                $command$
    select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_project_url') || '/functions/v1/%s',
        headers := public.cron_service_headers(%L),
        body := %L::jsonb,
        timeout_milliseconds := %s
    ) as request_id;
$command$,
                v_job.function_slug, v_job.legacy_secret, v_job.body::text, v_job.timeout_ms
            ));
            v_found := v_found + 1;
        end loop;
        if v_found = 0 then
            raise notice 'El job % no existe: no se actualiza (se agenda con su propia migración o al cargar Vault).', v_job.jobname;
        end if;
    end loop;
end
$migration$;

-- El monitor de proveedores se agenda al cargar Vault (en una base vacía no hay secretos aún): mismo
-- comando que arriba y el horario escalonado de 20260914060000 ('1-59/5'), que antes no heredaba.
create or replace function public.schedule_provider_status_cron()
returns bigint
language plpgsql
security definer
set search_path = public, vault, cron
as $function$
declare
    project_url text;
    existing_job record;
    scheduled_job_id bigint;
begin
    select decrypted_secret into project_url
    from vault.decrypted_secrets
    where name = 'chatwoot_sync_project_url'
    order by created_at desc
    limit 1;

    if nullif(trim(project_url), '') is null then
        raise exception 'Falta Vault secret chatwoot_sync_project_url';
    end if;
    if not exists (
        select 1
          from vault.decrypted_secrets
         where name in ('cron_service_key', 'provider_status_cron_jwt')
           and nullif(trim(decrypted_secret), '') is not null
    ) then
        raise exception 'Falta Vault secret cron_service_key (o el antiguo provider_status_cron_jwt)';
    end if;

    for existing_job in
        select jobid from cron.job where jobname = 'provider-status-chatwoot'
    loop
        perform cron.unschedule(existing_job.jobid);
    end loop;

    select cron.schedule(
        'provider-status-chatwoot',
        '1-59/5 * * * *',
        $command$
    select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_project_url') || '/functions/v1/provider-status-api',
        headers := public.cron_service_headers('provider_status_cron_jwt'),
        body := '{"action": "sync"}'::jsonb,
        timeout_milliseconds := 60000
    ) as request_id;
$command$
    ) into scheduled_job_id;

    return scheduled_job_id;
end;
$function$;

revoke all on function public.schedule_provider_status_cron() from public, anon, authenticated;
