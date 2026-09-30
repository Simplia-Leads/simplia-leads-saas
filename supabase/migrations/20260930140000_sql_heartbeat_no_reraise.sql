-- Corrige el "latido de fallo nunca se guarda" documentado en
-- docs/operacion/RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md §6 y
-- docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md §11.
--
-- Probado empíricamente antes de escribir este fix (no solo razonado): una
-- función de prueba que hace `perform record_cron_heartbeat(..., false, ...)`
-- dentro de su manejador `exception when others` y LUEGO `raise;` para
-- relanzar, deja CERO filas en cron_job_heartbeats tras invocarla con un
-- `select public.fn();` suelto (el mismo patrón que usa pg_cron) — el relanzar
-- aborta la única transacción implícita de esa sentencia, y Postgres revierte
-- TODO lo que pasó dentro, incluido el insert del latido escrito en el propio
-- manejador de la excepción.
--
-- Las 6 funciones de abajo hacían exactamente eso. El fix es idéntico en las
-- 6: quitar el `raise;` final y devolver el conteo parcial (o 0 si la función
-- envuelta nunca llegó a asignar `result`) en vez de propagar el error. Esto
-- no cambia nada para el llamador: estas funciones solo las invoca pg_cron
-- directo (`select public.fn();`), a quien nunca le importó el valor de
-- retorno, y el objetivo de cron_job_heartbeats es precisamente ser la fuente
-- de verdad en vez de `cron.job_run_details` (ver el comentario de cabecera
-- de 20260829130000_cron_heartbeat_monitor.sql) — así que un "succeeded" en
-- cron.job_run_details con un fallo real registrado en cron_job_heartbeats es
-- el comportamiento correcto, no una regresión.
--
-- Hallazgo aparte encontrado al verificar esto: `close_due_billing_periods`
-- registraba su latido bajo el nombre de la FUNCIÓN ('close_due_billing_periods',
-- con guion bajo) en vez del nombre del JOB de cron ('billing-close-due-periods',
-- con guiones) — el único de todos los jobs SQL-directos con ese desajuste.
-- No rompía la alerta (check_cron_heartbeats no cruza contra cron.job, lee
-- cron_job_heartbeats directo), pero sí generaba un nombre inconsistente con
-- el resto del sistema. Se corrige aquí y se borra la fila vieja huérfana en
-- el mismo despliegue, como ya quedó documentado que hay que hacer (ver
-- CLAUDE.md, "Real incidente, mismo día" sobre el renombrado de chatwoot-sync).

create or replace function public.close_due_billing_periods()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    period_mode text;
    wpp_mode text;
    sub record;
    plan record;
    leads_count integer;
    included_leads integer;
    extra_count integer;
    extras_amount numeric(10,2);
    wpp_count integer;
    included_wpp integer;
    wpp_extra_count integer;
    wpp_extras_amount numeric(10,2);
    base_amount numeric(10,2);
    next_interval interval;
    closed_count integer := 0;
    v_period_id uuid;
begin
    period_mode := coalesce(
        (select value ->> 'mode' from public.billing_settings where key = 'billing_period'),
        'subscription_anniversary'
    );
    if period_mode <> 'subscription_anniversary' then
        raise notice 'close_due_billing_periods: unsupported billing_period mode %, skipping', period_mode;
        perform public.record_cron_heartbeat('billing-close-due-periods', 1440, true, null, jsonb_build_object('closed_count', 0, 'skipped_reason', 'unsupported_mode'));
        return 0;
    end if;

    wpp_mode := coalesce(
        (select value ->> 'mode' from public.billing_settings where key = 'whatsapp_message_counting'),
        'outgoing_whatsapp'
    );

    perform public.run_qualified_leads_metering();

    for sub in
        select s.*
        from public.organization_subscriptions s
        where s.next_renewal_at <= now()
          and s.status in ('active', 'past_due')
        order by s.next_renewal_at
        for update of s skip locked
    loop
        select * into plan
        from public.subscription_plans
        where id = sub.plan_id;

        if plan is null then
            raise notice 'close_due_billing_periods: subscription % has no plan, skipping', sub.id;
            continue;
        end if;

        if coalesce(sub.billing_cycle, 'monthly') = 'annual' then
            next_interval := interval '1 year';
            base_amount := coalesce(
                plan.annual_price_usd,
                round(plan.monthly_price_usd * 12 * (1 - coalesce(plan.annual_discount_percent, 0) / 100), 2)
            );
            included_leads := plan.included_qualified_leads * 12;
            included_wpp := plan.included_whatsapp_messages * 12;
        else
            next_interval := interval '1 month';
            base_amount := plan.monthly_price_usd;
            included_leads := plan.included_qualified_leads;
            included_wpp := plan.included_whatsapp_messages;
        end if;

        select count(*) into leads_count
        from public.billing_qualified_leads bql
        where bql.organization_id = sub.organization_id
          and bql.first_qualified_at >= sub.current_period_start
          and bql.first_qualified_at < sub.next_renewal_at;

        extra_count := greatest(0, leads_count - included_leads);
        extras_amount := round(extra_count * plan.extra_lead_price_usd, 2);

        if wpp_mode = 'outgoing_whatsapp' then
            wpp_count := public.count_whatsapp_messages(sub.organization_id, sub.current_period_start, sub.next_renewal_at);
        else
            raise notice 'close_due_billing_periods: unsupported whatsapp_message_counting mode %, counting 0', wpp_mode;
            wpp_count := 0;
        end if;
        wpp_extra_count := greatest(0, wpp_count - included_wpp);
        wpp_extras_amount := round(wpp_extra_count * plan.extra_whatsapp_message_price_usd, 2);

        insert into public.organization_billing_periods (
            organization_id, period_start, period_end,
            plan_code, plan_snapshot,
            included_qualified_leads, qualified_leads_count, extra_leads,
            base_price_usd, extra_lead_price_usd, extras_amount_usd,
            included_whatsapp_messages, whatsapp_messages_count, extra_whatsapp_messages,
            extra_whatsapp_message_price_usd, whatsapp_extras_amount_usd,
            total_amount_usd
        )
        values (
            sub.organization_id, sub.current_period_start, sub.next_renewal_at,
            plan.code, to_jsonb(plan) || jsonb_build_object('billing_cycle', coalesce(sub.billing_cycle, 'monthly')),
            included_leads, leads_count, extra_count,
            base_amount, plan.extra_lead_price_usd, extras_amount,
            included_wpp, wpp_count, wpp_extra_count,
            plan.extra_whatsapp_message_price_usd, wpp_extras_amount,
            round(base_amount + extras_amount + wpp_extras_amount, 2)
        )
        on conflict (organization_id, period_start) do nothing
        returning id into v_period_id;

        if v_period_id is null then
            select id into v_period_id
            from public.organization_billing_periods
            where organization_id = sub.organization_id and period_start = sub.current_period_start;
        end if;

        if v_period_id is not null then
            begin
                perform public.create_invoice_for_billing_period(v_period_id);
            exception when others then
                raise notice 'close_due_billing_periods: no se pudo generar el comprobante para el período % (org %): %',
                    v_period_id, sub.organization_id, sqlerrm;
            end;
        end if;

        update public.organization_subscriptions
        set current_period_start = sub.next_renewal_at,
            next_renewal_at = sub.next_renewal_at + next_interval,
            updated_at = now()
        where id = sub.id;

        closed_count := closed_count + 1;
    end loop;

    perform public.record_cron_heartbeat('billing-close-due-periods', 1440, true, null, jsonb_build_object('closed_count', closed_count));
    return closed_count;
exception when others then
    perform public.record_cron_heartbeat('billing-close-due-periods', 1440, false, sqlerrm, jsonb_build_object('closed_count', closed_count));
    return closed_count;
end;
$function$;

comment on function public.close_due_billing_periods() is
    'Ya NO relanza tras registrar el latido de fallo (ver cabecera de esta migración) — relanzar deshacía esa misma escritura. Nombre de latido corregido a billing-close-due-periods para que coincida con cron.job.jobname.';

-- Limpia la fila huérfana bajo el nombre viejo (mismo patrón ya documentado en
-- CLAUDE.md para el renombrado de chatwoot-sync: no dejar que expire sola).
delete from public.cron_job_heartbeats where job_name = 'close_due_billing_periods';

create or replace function public.expire_stale_bre_scrape_runs()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    stale_run record;
    expired_count integer := 0;
    touched_source_ids uuid[];
    archived_msg record;
begin
    for stale_run in
        select id, project_id
        from bre.scrape_runs
        where status in ('queued', 'processing')
          and updated_at < now() - interval '30 minutes'
    loop
        with updated as (
            update bre.scrape_source_runs
            set status = 'failed',
                error_code = 'worker_stalled',
                error_message = 'El worker no reportó avance en más de 30 minutos (posible caída/timeout del contenedor). Cerrado automáticamente, puedes reintentar.',
                finished_at = now()
            where run_id = stale_run.id
              and status in ('queued', 'processing')
            returning source_id
        )
        select array_agg(source_id) into touched_source_ids from updated;

        if touched_source_ids is not null then
            update bre.sources
            set status = 'failed',
                error_code = 'worker_stalled',
                error_message = 'El worker no reportó avance en más de 30 minutos (posible caída/timeout del contenedor). Cerrado automáticamente, puedes reintentar.',
                last_scraped_at = now()
            where id = any(touched_source_ids)
              and project_id = stale_run.project_id;
        end if;

        update bre.scrape_runs r
        set status = case
                when exists (
                    select 1 from bre.scrape_source_runs
                    where run_id = r.id and status in ('completed', 'partial')
                ) then 'partial'
                else 'failed'
            end,
            sources_completed = (
                select count(*) from bre.scrape_source_runs
                where run_id = r.id and status = 'completed'
            ),
            finished_at = now()
        where r.id = stale_run.id;

        update bre.projects
        set status = 'sources_ready',
            current_step = 'processing'
        where id = stale_run.project_id
          and status = 'scraping';

        insert into bre.audit_logs (project_id, actor_type, action, entity_type, entity_id, payload)
        values (
            stale_run.project_id,
            'system',
            'scrape_stalled_expired',
            'scrape_run',
            stale_run.id,
            jsonb_build_object('reason', 'No worker progress for 30+ minutes; auto-closed by expire_stale_bre_scrape_runs sweep.')
        );

        for archived_msg in
            select msg_id from pgmq.q_bre_scrape_jobs
            where (message ->> 'runId') = stale_run.id::text
        loop
            perform pgmq.archive('bre_scrape_jobs', archived_msg.msg_id);
        end loop;

        expired_count := expired_count + 1;
    end loop;

    perform public.record_cron_heartbeat('bre-scrape-stall-sweep', 15, true, null, jsonb_build_object('expired_count', expired_count));
    return expired_count;
exception when others then
    perform public.record_cron_heartbeat('bre-scrape-stall-sweep', 15, false, sqlerrm, jsonb_build_object('expired_count', expired_count));
    return expired_count;
end;
$function$;

comment on function public.expire_stale_bre_scrape_runs() is
    'Ya NO relanza tras registrar el latido de fallo — ver cabecera de 20260930140000_sql_heartbeat_no_reraise.sql.';

create or replace function public.expire_stale_payphone_intents_with_heartbeat()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    result integer;
begin
    result := public.expire_stale_payphone_intents();
    perform public.record_cron_heartbeat('billing-expire-payphone-intents', 15, true, null, jsonb_build_object('canceled_count', result));
    return result;
exception when others then
    perform public.record_cron_heartbeat('billing-expire-payphone-intents', 15, false, sqlerrm, null);
    return coalesce(result, 0);
end;
$function$;

create or replace function public.run_qualified_leads_metering_with_heartbeat()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    result integer;
begin
    result := public.run_qualified_leads_metering();
    perform public.record_cron_heartbeat('billing-qualified-leads-metering', 15, true, null, jsonb_build_object('inserted_count', result));
    return result;
exception when others then
    perform public.record_cron_heartbeat('billing-qualified-leads-metering', 15, false, sqlerrm, null);
    return coalesce(result, 0);
end;
$function$;

create or replace function public.suspend_overdue_subscriptions_with_heartbeat()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    result integer;
begin
    result := public.suspend_overdue_subscriptions();
    perform public.record_cron_heartbeat('billing-suspend-overdue', 1440, true, null, jsonb_build_object('changed_count', result));
    return result;
exception when others then
    perform public.record_cron_heartbeat('billing-suspend-overdue', 1440, false, sqlerrm, null);
    return coalesce(result, 0);
end;
$function$;

create or replace function public.enforce_admin_session_max_duration_with_heartbeat(p_max_hours integer default 8)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    result integer;
begin
    result := public.enforce_admin_session_max_duration(p_max_hours);
    perform public.record_cron_heartbeat('enforce-admin-session-max-duration', 15, true, null, jsonb_build_object('deleted_count', result));
    return result;
exception when others then
    perform public.record_cron_heartbeat('enforce-admin-session-max-duration', 15, false, sqlerrm, null);
    return coalesce(result, 0);
end;
$function$;

comment on function public.expire_stale_payphone_intents_with_heartbeat() is
    'Ya NO relanza tras registrar el latido de fallo — ver cabecera de 20260930140000_sql_heartbeat_no_reraise.sql.';
comment on function public.run_qualified_leads_metering_with_heartbeat() is
    'Ya NO relanza tras registrar el latido de fallo — ver cabecera de 20260930140000_sql_heartbeat_no_reraise.sql.';
comment on function public.suspend_overdue_subscriptions_with_heartbeat() is
    'Ya NO relanza tras registrar el latido de fallo — ver cabecera de 20260930140000_sql_heartbeat_no_reraise.sql.';
comment on function public.enforce_admin_session_max_duration_with_heartbeat(integer) is
    'Ya NO relanza tras registrar el latido de fallo — ver cabecera de 20260930140000_sql_heartbeat_no_reraise.sql.';
