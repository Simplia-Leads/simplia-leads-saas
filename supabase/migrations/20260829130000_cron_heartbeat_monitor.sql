-- Dead man's switch para cron jobs / Edge Functions invocadas por pg_cron
-- (Fase 2 del roadmap de confiabilidad, docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md).
--
-- Por qué existe: pg_cron's net.http_post es fire-and-forget — el job de cron
-- queda "succeeded" con solo confirmar que el HTTP se despachó, nunca que la
-- función hizo algo real. Este es exactamente el patrón que dejó
-- cw.conversations_current/messages vacías desde la creación del proyecto sin
-- que nada lo detectara (ver CLAUDE.md, "Chatwoot credential resolution
-- gotcha") — el bug más citado y más caro de todo el historial documentado
-- del proyecto. cron.job_run_details tampoco alcanza: solo confirma que
-- pg_net recibió la request, no que la lógica de negocio corrió.
--
-- Mecanismo: cada job instrumentado registra un heartbeat real (éxito/fallo)
-- en public.cron_job_heartbeats al terminar. Un cron nuevo
-- (cron-heartbeat-monitor, cada 15 min) revisa cuáles llevan más de
-- expected_interval_minutes × 3 sin un heartbeat exitoso, o 3+ fallos
-- consecutivos, y avisa a los destinatarios técnicos de Simplia — reusando
-- deliberadamente n8n_alert_targets()/n8n_alert_recipients (la lista ya
-- existente de "a quién avisar cuando algo de la plataforma se rompe"; su
-- nombre viene de que se creó para errores de n8n, pero el público al que
-- avisa es el mismo).
--
-- Alcance deliberado de esta fase: se instrumentan 4 jobs de los ~16 que
-- corren hoy, elegidos por riesgo real — chatwoot-sync (el que ya causó el
-- incidente), support_sla_sweep (tema de esta misma fase), cleanup-expired-
-- trials (anti-abuso/ciclo de vida de prueba gratuita) y
-- close_due_billing_periods (financiero, instrumentado directo en SQL como
-- referencia de ese patrón). Extender al resto es mecánico y queda
-- documentado como trabajo futuro, no un olvido.

create table if not exists public.cron_job_heartbeats (
    job_name text primary key,
    expected_interval_minutes integer not null,
    last_started_at timestamptz,
    last_success_at timestamptz,
    last_failure_at timestamptz,
    last_error text,
    last_result jsonb,
    consecutive_failures integer not null default 0,
    last_alerted_at timestamptz,
    updated_at timestamptz not null default now()
);

comment on table public.cron_job_heartbeats is
    'Dead man''s switch: cada job/Edge Function instrumentada registra aquí si realmente corrió, no solo si pg_cron logró despachar el HTTP. Ver el comentario de cabecera de esta migración.';

alter table public.cron_job_heartbeats enable row level security;

revoke all on public.cron_job_heartbeats from anon, authenticated;
grant all on public.cron_job_heartbeats to service_role;

drop policy if exists cron_job_heartbeats_platform_admin_read on public.cron_job_heartbeats;
create policy cron_job_heartbeats_platform_admin_read
on public.cron_job_heartbeats
for select
to authenticated
using (public.check_is_platform_admin());

-- =============================================================================
-- 1. Registrar un heartbeat (llamado por cada job instrumentado al terminar)
-- =============================================================================
create or replace function public.record_cron_heartbeat(
    p_job_name text,
    p_expected_interval_minutes integer,
    p_success boolean,
    p_error text default null,
    p_result jsonb default null
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
    insert into public.cron_job_heartbeats (
        job_name, expected_interval_minutes, last_started_at,
        last_success_at, last_failure_at, last_error, last_result,
        consecutive_failures, updated_at
    )
    values (
        p_job_name, p_expected_interval_minutes, now(),
        case when p_success then now() else null end,
        case when p_success then null else now() end,
        p_error, p_result,
        case when p_success then 0 else 1 end,
        now()
    )
    on conflict (job_name) do update set
        expected_interval_minutes = excluded.expected_interval_minutes,
        last_started_at = now(),
        last_success_at = case when p_success then now() else public.cron_job_heartbeats.last_success_at end,
        last_failure_at = case when p_success then public.cron_job_heartbeats.last_failure_at else now() end,
        last_error = case when p_success then null else p_error end,
        last_result = coalesce(p_result, public.cron_job_heartbeats.last_result),
        consecutive_failures = case when p_success then 0 else public.cron_job_heartbeats.consecutive_failures + 1 end,
        updated_at = now();
end;
$function$;

comment on function public.record_cron_heartbeat(text, integer, boolean, text, jsonb) is
    'Nunca lanza en el sentido de romper al llamador si se usa bien (ver _shared/cron-heartbeat.ts, que además atrapa cualquier excepción) — un fallo al registrar telemetría no debe tumbar el job real.';

revoke all on function public.record_cron_heartbeat(text, integer, boolean, text, jsonb) from public, anon, authenticated;
grant execute on function public.record_cron_heartbeat(text, integer, boolean, text, jsonb) to service_role;

-- =============================================================================
-- 2. Qué jobs necesitan aviso ahora mismo
-- =============================================================================
create or replace function public.check_cron_heartbeats(p_stale_multiplier numeric default 3, p_alert_cooldown_hours numeric default 2)
returns table (
    job_name text,
    expected_interval_minutes integer,
    minutes_since_success numeric,
    consecutive_failures integer,
    last_error text,
    should_alert boolean
)
language sql
stable
security definer
set search_path to 'public'
as $function$
    select
        h.job_name,
        h.expected_interval_minutes,
        round(extract(epoch from (now() - coalesce(h.last_success_at, h.last_started_at))) / 60, 1) as minutes_since_success,
        h.consecutive_failures,
        h.last_error,
        (
            (
                coalesce(h.last_success_at, h.last_started_at) is null
                or now() - coalesce(h.last_success_at, h.last_started_at) > (h.expected_interval_minutes * p_stale_multiplier) * interval '1 minute'
            )
            or h.consecutive_failures >= 3
        )
        and (h.last_alerted_at is null or h.last_alerted_at < now() - (p_alert_cooldown_hours * interval '1 hour'))
        as should_alert
    from public.cron_job_heartbeats h;
$function$;

comment on function public.check_cron_heartbeats(numeric, numeric) is
    'should_alert combina staleness (sin heartbeat exitoso en expected_interval_minutes x multiplicador) O 3+ fallos consecutivos, con un cooldown para no reenviar el mismo aviso cada 15 min mientras el problema sigue activo.';

revoke all on function public.check_cron_heartbeats(numeric, numeric) from public, anon, authenticated;
grant execute on function public.check_cron_heartbeats(numeric, numeric) to service_role;

create or replace function public.mark_cron_heartbeat_alerted(p_job_name text)
returns void
language sql
security definer
set search_path to 'public'
as $function$
    update public.cron_job_heartbeats set last_alerted_at = now() where job_name = p_job_name;
$function$;

revoke all on function public.mark_cron_heartbeat_alerted(text) from public, anon, authenticated;
grant execute on function public.mark_cron_heartbeat_alerted(text) to service_role;

-- =============================================================================
-- 3. Instrumentación directa en SQL: close_due_billing_periods
--    (referencia del patrón "SQL puro", sin pasar por una Edge Function)
-- =============================================================================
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
        perform public.record_cron_heartbeat('close_due_billing_periods', 1440, true, null, jsonb_build_object('closed_count', 0, 'skipped_reason', 'unsupported_mode'));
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

    perform public.record_cron_heartbeat('close_due_billing_periods', 1440, true, null, jsonb_build_object('closed_count', closed_count));
    return closed_count;
exception when others then
    perform public.record_cron_heartbeat('close_due_billing_periods', 1440, false, sqlerrm, null);
    raise;
end;
$function$;

-- =============================================================================
-- 4. El cron que revisa y avisa
-- =============================================================================
select cron.schedule(
    'cron-heartbeat-monitor',
    '*/15 * * * *',
    $$
    select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_project_url')
            || '/functions/v1/cron-heartbeat-monitor',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer '
                || (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_jwt')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 30000
    ) as request_id;
    $$
);
