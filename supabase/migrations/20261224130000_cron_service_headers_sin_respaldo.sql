-- Los cron ya no tienen llave antigua de respaldo (Fase 4 del entorno de pruebas, paso 9, 2026-12-24).
--
-- Supabase retira las llaves antiguas (JWT). Los dos entornos ya mandan Vault `cron_service_key` (la
-- `sb_secret_…`) en `apikey`, y las funciones la comprueban con verifyServiceCaller solo por la llave
-- exacta (_shared/service-caller.ts): un JWT que Supabase Auth confirmaba como administrador ya no entra.
-- Doc: docs/operacion/ENTORNO_DE_PRUEBAS.md, «Fase 4» y §9.2.
--
-- public.cron_service_headers(text) conserva su firma, porque los comandos vivos de los cron la llaman, algunos
-- con argumento. El argumento ya no se usa. Según Vault `cron_service_key`:
--   - una `sb_…`: en `apikey`;
--   - un JWT: en `Authorization: Bearer`;
--   - nada: error con el motivo, que queda en cron.job_run_details en vez de un 401 de la función.
-- public.schedule_provider_status_cron() exige `cron_service_key`; horario escalonado '1-59/5' igual.
-- Ningún job cambia de comando aquí.

-- Un proyecto con Vault ya cargado (tiene la URL) y sin cron_service_key dejaría a los 19 cron sin entrar desde
-- esta migración: se aborta antes de cambiar nada. En una base vacía Vault no tiene la URL y no aplica.
do $guard$
begin
    if exists (
        select 1
          from vault.decrypted_secrets
         where name = 'chatwoot_sync_project_url'
           and nullif(trim(decrypted_secret), '') is not null
    ) and not exists (
        select 1
          from vault.decrypted_secrets
         where name = 'cron_service_key'
           and nullif(trim(decrypted_secret), '') is not null
    ) then
        raise exception 'Falta Vault secret cron_service_key: cárgalo antes de esta migración, o los cron dejarán de entrar a las funciones.';
    end if;
end
$guard$;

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
    -- p_legacy_secret no se lee: queda para no romper los comandos vivos que lo pasan.
    select nullif(trim(decrypted_secret), '') into v_key
      from vault.decrypted_secrets
     where name = 'cron_service_key'
     order by created_at desc
     limit 1;

    if v_key is null then
        raise exception 'Falta Vault secret cron_service_key: los cron no tienen con qué entrar a las funciones.'
            using hint = 'Carga en Vault cron_service_key con la llave secreta (sb_secret_…) de este proyecto (docs/operacion/ENTORNO_DE_PRUEBAS.md §16.5).';
    end if;

    if left(v_key, 3) = 'sb_' then
        return jsonb_build_object('Content-Type', 'application/json', 'apikey', v_key);
    end if;

    return jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key);
end;
$function$;

comment on function public.cron_service_headers(text) is
    'Encabezados con que los cron llaman a las Edge Functions: Vault cron_service_key (sb_secret_…) en apikey '
    '(un JWT, en Authorization). Sin ella, error. El argumento ya no se usa: queda por los comandos vivos que lo '
    'pasan. Solo la usa pg_cron (corre como postgres).';

-- Devuelve una llave de servicio: nadie más que el dueño de la función (postgres, que corre pg_cron) la ejecuta.
revoke all on function public.cron_service_headers(text) from public, anon, authenticated, service_role;

-- El monitor de proveedores se agenda al cargar Vault (en una base vacía no hay secretos aún).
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
         where name = 'cron_service_key'
           and nullif(trim(decrypted_secret), '') is not null
    ) then
        raise exception 'Falta Vault secret cron_service_key';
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
        headers := public.cron_service_headers(),
        body := '{"action": "sync"}'::jsonb,
        timeout_milliseconds := 60000
    ) as request_id;
$command$
    ) into scheduled_job_id;

    return scheduled_job_id;
end;
$function$;

revoke all on function public.schedule_provider_status_cron() from public, anon, authenticated;
