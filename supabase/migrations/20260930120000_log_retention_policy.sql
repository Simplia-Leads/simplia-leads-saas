-- Política de retención de logs + estado de capacidad de la base
-- (docs/operacion/RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md).
--
-- Por qué existe: medido el 2026-09-30, la base ocupaba 235 MB de los 500 MB
-- del plan Free de Supabase y el 71 % eran logs que nada borraba —
-- cron.job_run_details solo, 126 MB (54 % de la base). A ese ritmo la base
-- llega al límite (y Supabase puede ponerla en solo lectura) en meses con 2
-- negocios de prueba, y en semanas con negocios reales, porque
-- cw.sync_runs_v2 crece por cada negocio.
--
-- Reglas de diseño (no romperlas al editar):
-- 1. Solo se purga telemetría operativa (clase A de la política). La
--    evidencia de facturación/legal, la auditoría y las tablas que parecen log
--    pero se leen para decidir (n8n_chat_histories, n8n_followups_sent,
--    trial_lifecycle_events, bre.ai_runs, bre.scrape_runs...) NUNCA se tocan
--    aquí. tests/features/logRetentionPolicy.test.mjs lo bloquea.
-- 2. Un bloque explícito por tabla, sin SQL dinámico: la configuración solo
--    aporta números, nunca nombres de tabla.
-- 3. Pisos fijos en código: un valor mal puesto en billing_settings (0 días)
--    no puede vaciar una tabla.
-- 4. Siempre se conservan los últimos registros por clave, aunque sean
--    viejos: cw.get_dashboard_freshness_evidence lee el último sync y el
--    último webhook de cada negocio, y "¿el sync está muriendo?" se diagnostica
--    mirando cw.sync_runs_v2 (CLAUDE.md).
-- 5. El modo de prueba ejecuta los mismos DELETE dentro de un bloque que se
--    revierte al final: los conteos son exactamente los de una corrida real,
--    sin mantener dos copias del mismo predicado.
-- 6. El fallo se registra en cron_job_heartbeats y NO se relanza. Si se
--    relanzara, el error abortaría la transacción de pg_cron y revertiría
--    también la escritura del latido de fallo, que nunca llegaría a guardarse.

insert into public.billing_settings (key, value, is_public)
values (
    'log_retention',
    jsonb_build_object(
        'enabled', true,
        'keep_last_per_key', 20,
        'batch_size', 5000,
        'max_batches_per_table', 40,
        'cron_job_run_details', jsonb_build_object('success_days', 7, 'failure_days', 30),
        'sync_runs', jsonb_build_object('success_days', 3, 'failure_days', 14),
        'provider_status_sync_runs', jsonb_build_object('success_days', 30, 'failure_days', 90),
        'raw_ingest', jsonb_build_object('days', 30),
        'database_limit_mb', 500,
        'capacity_warning_pct', 70,
        'capacity_critical_pct', 85
    ),
    false
)
on conflict (key) do nothing;

-- =============================================================================
-- 1. Capacidad de la base frente al límite del plan
-- =============================================================================
create or replace function public.database_capacity_status()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
    v_cfg jsonb;
    v_limit_mb numeric;
    v_warning_pct numeric;
    v_critical_pct numeric;
    v_size_bytes bigint;
    v_limit_bytes bigint;
    v_used_pct numeric;
    v_top_tables jsonb;
begin
    select value into v_cfg from public.billing_settings where key = 'log_retention';
    v_cfg := coalesce(v_cfg, '{}'::jsonb);

    v_limit_mb := greatest(coalesce((v_cfg ->> 'database_limit_mb')::numeric, 500), 100);
    v_warning_pct := least(greatest(coalesce((v_cfg ->> 'capacity_warning_pct')::numeric, 70), 1), 99);
    v_critical_pct := least(greatest(coalesce((v_cfg ->> 'capacity_critical_pct')::numeric, 85), v_warning_pct), 100);

    v_size_bytes := pg_database_size(current_database());
    v_limit_bytes := (v_limit_mb * 1024 * 1024)::bigint;
    v_used_pct := round(v_size_bytes::numeric * 100 / v_limit_bytes, 1);

    select coalesce(jsonb_agg(jsonb_build_object('table', top.table_name, 'bytes', top.bytes) order by top.bytes desc), '[]'::jsonb)
    into v_top_tables
    from (
        select n.nspname || '.' || c.relname as table_name, pg_total_relation_size(c.oid) as bytes
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        where c.relkind in ('r', 'p')
          and n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast')
        order by pg_total_relation_size(c.oid) desc
        limit 5
    ) top;

    return jsonb_build_object(
        'size_bytes', v_size_bytes,
        'limit_bytes', v_limit_bytes,
        'used_pct', v_used_pct,
        'warning_pct', v_warning_pct,
        'critical_pct', v_critical_pct,
        'level', case
            when v_used_pct >= v_critical_pct then 'critical'
            when v_used_pct >= v_warning_pct then 'warning'
            else 'ok'
        end,
        'top_tables', v_top_tables
    );
end;
$function$;

comment on function public.database_capacity_status() is
    'Tamaño real de la base frente al límite del plan (billing_settings.log_retention.database_limit_mb). La consume cron-heartbeat-monitor para avisar antes de que Supabase ponga la base en solo lectura.';

revoke all on function public.database_capacity_status() from public, anon, authenticated;
grant execute on function public.database_capacity_status() to service_role;

-- =============================================================================
-- 2. provider_status_sync_runs: misma firma (provider-status-api la llama en
--    cada sincronización), ahora con ventanas configurables y "últimos N".
-- =============================================================================
create or replace function public.cleanup_provider_status_sync_runs()
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
    v_cfg jsonb;
    v_keep_last integer;
    v_success_days integer;
    v_failure_days integer;
    deleted_count integer;
begin
    select value into v_cfg from public.billing_settings where key = 'log_retention';
    v_cfg := coalesce(v_cfg, '{}'::jsonb);

    v_keep_last := greatest(coalesce((v_cfg ->> 'keep_last_per_key')::integer, 20), 5);
    v_success_days := greatest(coalesce((v_cfg #>> '{provider_status_sync_runs,success_days}')::integer, 30), 2);
    v_failure_days := greatest(coalesce((v_cfg #>> '{provider_status_sync_runs,failure_days}')::integer, 90), v_success_days, 7);

    delete from public.provider_status_sync_runs run
    using (
        select ranked.id
        from (
            select r.id, r.status, r.created_at,
                   row_number() over (partition by r.source_id order by r.started_at desc, r.id desc) as rn
            from public.provider_status_sync_runs r
        ) ranked
        where ranked.rn > v_keep_last
          and (
              (ranked.status = 'success' and ranked.created_at < now() - make_interval(days => v_success_days))
              or (coalesce(ranked.status, '') <> 'success' and ranked.created_at < now() - make_interval(days => v_failure_days))
          )
    ) doomed
    where run.id = doomed.id;
    get diagnostics deleted_count = row_count;
    return deleted_count;
end;
$function$;

revoke all on function public.cleanup_provider_status_sync_runs() from public, anon, authenticated;
grant execute on function public.cleanup_provider_status_sync_runs() to service_role;

-- =============================================================================
-- 3. El barrido diario
-- =============================================================================
create or replace function public.run_log_retention(p_dry_run boolean default false)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
    v_cfg jsonb;
    v_batch integer;
    v_max_batches integer;
    v_keep_last integer;
    v_jrd_success_days integer;
    v_jrd_failure_days integer;
    v_sync_success_days integer;
    v_sync_failure_days integer;
    v_raw_days integer;
    v_rows integer;
    v_batches integer;
    v_deleted_jrd bigint := 0;
    v_deleted_sync bigint := 0;
    v_deleted_raw bigint := 0;
    v_deleted_provider bigint := 0;
    v_capped text[] := '{}';
    v_result jsonb;
begin
    select value into v_cfg from public.billing_settings where key = 'log_retention';
    v_cfg := coalesce(v_cfg, '{}'::jsonb);

    if coalesce((v_cfg ->> 'enabled')::boolean, true) = false then
        v_result := jsonb_build_object('dry_run', p_dry_run, 'skipped', 'disabled');
        if not p_dry_run then
            perform public.record_cron_heartbeat('log-retention-sweep', 1440, true, null, v_result);
        end if;
        return v_result;
    end if;

    v_batch := least(greatest(coalesce((v_cfg ->> 'batch_size')::integer, 5000), 500), 20000);
    v_max_batches := least(greatest(coalesce((v_cfg ->> 'max_batches_per_table')::integer, 40), 1), 200);
    v_keep_last := greatest(coalesce((v_cfg ->> 'keep_last_per_key')::integer, 20), 5);
    v_jrd_success_days := greatest(coalesce((v_cfg #>> '{cron_job_run_details,success_days}')::integer, 7), 2);
    v_jrd_failure_days := greatest(coalesce((v_cfg #>> '{cron_job_run_details,failure_days}')::integer, 30), v_jrd_success_days, 7);
    v_sync_success_days := greatest(coalesce((v_cfg #>> '{sync_runs,success_days}')::integer, 3), 2);
    v_sync_failure_days := greatest(coalesce((v_cfg #>> '{sync_runs,failure_days}')::integer, 14), v_sync_success_days, 7);
    v_raw_days := greatest(coalesce((v_cfg #>> '{raw_ingest,days}')::integer, 30), 7);

    begin
        -- cron.job_run_details: historial interno de pg_cron.
        v_batches := 0;
        loop
            delete from cron.job_run_details
            where runid in (
                select j.runid
                from cron.job_run_details j
                where (j.status = 'succeeded' and coalesce(j.end_time, j.start_time) < now() - make_interval(days => v_jrd_success_days))
                   or (j.status <> 'succeeded' and coalesce(j.end_time, j.start_time) < now() - make_interval(days => v_jrd_failure_days))
                limit v_batch
            );
            get diagnostics v_rows = row_count;
            v_deleted_jrd := v_deleted_jrd + v_rows;
            v_batches := v_batches + 1;
            exit when v_rows < v_batch;
            if v_batches >= v_max_batches then
                v_capped := array_append(v_capped, 'cron.job_run_details');
                exit;
            end if;
        end loop;

        -- cw.sync_runs_v2: una fila por negocio cada 5 minutos.
        v_batches := 0;
        loop
            delete from cw.sync_runs_v2
            where (organization_id, id) in (
                select ranked.organization_id, ranked.id
                from (
                    select s.organization_id, s.id, s.status, s.started_at,
                           row_number() over (partition by s.organization_id, s.sync_type order by s.started_at desc, s.id desc) as rn
                    from cw.sync_runs_v2 s
                ) ranked
                where ranked.rn > v_keep_last
                  and (
                      (ranked.status = 'success' and ranked.started_at < now() - make_interval(days => v_sync_success_days))
                      or (coalesce(ranked.status, '') <> 'success' and ranked.started_at < now() - make_interval(days => v_sync_failure_days))
                  )
                limit v_batch
            );
            get diagnostics v_rows = row_count;
            v_deleted_sync := v_deleted_sync + v_rows;
            v_batches := v_batches + 1;
            exit when v_rows < v_batch;
            if v_batches >= v_max_batches then
                v_capped := array_append(v_capped, 'cw.sync_runs_v2');
                exit;
            end if;
        end loop;

        -- cw.raw_ingest_v2: payloads crudos de Chatwoot (datos personales).
        -- Se conserva el último por (negocio, source_type) para la evidencia
        -- de frescura del dashboard.
        v_batches := 0;
        loop
            delete from cw.raw_ingest_v2
            where (organization_id, id) in (
                select ranked.organization_id, ranked.id
                from (
                    select r.organization_id, r.id, r.fetched_at,
                           row_number() over (partition by r.organization_id, r.source_type order by r.fetched_at desc, r.id desc) as rn
                    from cw.raw_ingest_v2 r
                ) ranked
                where ranked.rn > 1
                  and ranked.fetched_at < now() - make_interval(days => v_raw_days)
                limit v_batch
            );
            get diagnostics v_rows = row_count;
            v_deleted_raw := v_deleted_raw + v_rows;
            v_batches := v_batches + 1;
            exit when v_rows < v_batch;
            if v_batches >= v_max_batches then
                v_capped := array_append(v_capped, 'cw.raw_ingest_v2');
                exit;
            end if;
        end loop;

        -- public.provider_status_sync_runs: provider-status-api ya la limpia
        -- en cada sincronización; aquí queda como respaldo y para el conteo.
        v_deleted_provider := public.cleanup_provider_status_sync_runs();

        if p_dry_run then
            raise exception using errcode = 'SL001', message = 'log_retention_dry_run';
        end if;
    exception
        when sqlstate 'SL001' then
            null; -- modo de prueba: se revierten los DELETE, los contadores se conservan
    end;

    v_result := jsonb_build_object(
        'dry_run', p_dry_run,
        'deleted', jsonb_build_object(
            'cron.job_run_details', v_deleted_jrd,
            'cw.sync_runs_v2', v_deleted_sync,
            'cw.raw_ingest_v2', v_deleted_raw,
            'public.provider_status_sync_runs', v_deleted_provider
        ),
        'capped', to_jsonb(v_capped),
        'windows_days', jsonb_build_object(
            'cron_job_run_details', jsonb_build_object('success', v_jrd_success_days, 'failure', v_jrd_failure_days),
            'sync_runs', jsonb_build_object('success', v_sync_success_days, 'failure', v_sync_failure_days, 'keep_last', v_keep_last),
            'raw_ingest', v_raw_days
        ),
        'capacity', public.database_capacity_status()
    );

    if not p_dry_run then
        perform public.record_cron_heartbeat('log-retention-sweep', 1440, true, null, v_result);
    end if;
    return v_result;
exception when others then
    v_result := jsonb_build_object('dry_run', p_dry_run, 'error', sqlerrm);
    if not p_dry_run then
        perform public.record_cron_heartbeat('log-retention-sweep', 1440, false, sqlerrm, null);
    end if;
    return v_result;
end;
$function$;

comment on function public.run_log_retention(boolean) is
    'Barrido diario de telemetría operativa (cron.job_run_details, cw.sync_runs_v2, cw.raw_ingest_v2, provider_status_sync_runs) según billing_settings.log_retention. p_dry_run=true ejecuta y revierte, devolviendo los conteos exactos. Ver docs/operacion/RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md.';

revoke all on function public.run_log_retention(boolean) from public, anon, authenticated;
grant execute on function public.run_log_retention(boolean) to service_role;

-- 07:29 UTC (02:29 Ecuador). :29 es el único minuto de residuo 4 que ningún
-- job recurrente usa, y ningún job diario corre a las 07 — ver
-- docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md §10.
select cron.schedule(
    'log-retention-sweep',
    '29 7 * * *',
    $$select public.run_log_retention(false);$$
);
