-- Cobro mensual claro (2026-12-28, plan de Metrovalores, Fase 3).
--
-- 1) count_whatsapp_messages también cuenta para quien llama sin sesión (pg_cron o Postgres directo).
--    close_due_billing_periods() corre desde pg_cron con auth.role() nulo, y la guarda de la función devolvía 0 a
--    todo lo que no fuera service_role, miembro o administrador de plataforma: todos los períodos cerrados guardaban
--    «WhatsApp 0» aunque hubiera mensajes (Metrovalores, período del 27 nov al 27 dic: 0 guardado, 36 reales). Un
--    usuario de PostgREST siempre trae su rol (anon o authenticated), nunca nulo: es la frontera interna que usa
--    el resto de las funciones (CLAUDE.md, «SECURITY DEFINER no está protegida por RLS»). El extra de WhatsApp vale
--    $0 en todos los planes, así que no cambió ningún monto; los períodos ya cerrados no se reescriben.
--
-- 2) enqueue_billing_dunning_events: «Tu mensualidad ya se puede pagar» (COB-04) sale en la primera corrida después
--    del cierre y ocupa el lugar de «1 día pendiente» (COB-05). Los días de aviso previo salen de
--    billing_settings.recurring_dunning.preventive_days_before, igual que en Facturación, y el aviso lleva
--    `days_before` para que el correo diga los días que faltan. Y comprueba dentro quién la llama, como su vecina
--    enqueue_one_time_charge_reminders. El resto de la función es la de 20260725160000_recurring_dunning_v2.sql
--    sin cambios.

create or replace function public.count_whatsapp_messages(
    p_organization_id uuid,
    p_from timestamp with time zone,
    p_to timestamp with time zone
)
returns integer
language sql
stable
security definer
set search_path to 'public', 'cw'
as $$
    select case
        when auth.role() = 'service_role'
          or auth.role() is null
          or public.is_organization_member(p_organization_id)
          or public.check_is_platform_admin()
        then (
            select count(*)::integer
            from cw.messages_v2 m
            join cw.conversations_current_v2 c
                on c.organization_id = m.organization_id
               and c.chatwoot_conversation_id = m.chatwoot_conversation_id
            where m.organization_id = p_organization_id
              and m.message_direction = 'outgoing'
              and not coalesce(m.is_private, false)
              and coalesce(c.canal, '') ilike '%whatsapp%'
              and coalesce(m.created_at_chatwoot, m.created_at) >= p_from
              and coalesce(m.created_at_chatwoot, m.created_at) < p_to
        )
        else 0
    end;
$$;

revoke execute on function public.count_whatsapp_messages(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.count_whatsapp_messages(uuid, timestamptz, timestamptz) to authenticated, service_role;

create or replace function public.enqueue_billing_dunning_events(
    p_now timestamptz default now(),
    p_dry_run boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    cfg jsonb := coalesce((select value from public.billing_settings where key = 'recurring_dunning'), '{}'::jsonb);
    features jsonb := coalesce((select value from public.billing_settings where key = 'billing_collection_features'), '{}'::jsonb);
    tz text := coalesce(cfg ->> 'timezone', 'America/Guayaquil');
    -- Los días de aviso previo salen de la configuración (la misma que lee Facturación), de mayor a menor:
    -- el primero manda COB-01, el segundo COB-02 y el resto COB-03.
    preventive_days integer[] := coalesce(
        (
            select array_agg(distinct value::integer order by value::integer desc)
            from jsonb_array_elements_text(
                case when jsonb_typeof(cfg -> 'preventive_days_before') = 'array'
                     then cfg -> 'preventive_days_before' else '[]'::jsonb end
            ) as value
            where value ~ '^[0-9]+$' and value::integer > 0
        ),
        array[7, 3, 1]
    );
    local_today date;
    notifications_enabled boolean;
    rec record;
    days_before integer;
    overdue_days integer;
    event_code text;
    template_code text;
    recipient_email text;
    fallback_email text;
    recipient_source text;
    candidate_count integer := 0;
    inserted_count integer := 0;
    case_count integer := 0;
    row_count_value integer;
begin
    -- Solo el servidor encola avisos de cobro (send-billing-reminders), como enqueue_one_time_charge_reminders.
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    local_today := (p_now at time zone tz)::date;
    notifications_enabled := coalesce((features ->> 'notifications_enabled')::boolean, false);

    -- Preventivos: no se envían si ya existe deuda abierta del negocio.
    for rec in
        select
            s.organization_id,
            s.next_renewal_at as cycle_due_at,
            s.current_period_start,
            p.code as plan_code,
            p.monthly_price_usd,
            p.included_qualified_leads,
            p.extra_lead_price_usd,
            p.included_whatsapp_messages,
            p.extra_whatsapp_message_price_usd,
            coalesce(bp.billing_email, owner.email) as email,
            owner.email as owner_email,
            case when bp.billing_email is not null then 'billing_profile' else 'company_owner' end as email_source,
            (
                select count(*)::integer
                from public.billing_qualified_leads bql
                where bql.organization_id = s.organization_id
                  and bql.first_qualified_at >= s.current_period_start
                  and bql.first_qualified_at < s.next_renewal_at
            ) as leads_count,
            public.count_whatsapp_messages(
                s.organization_id,
                s.current_period_start,
                least(s.next_renewal_at, p_now)
            ) as whatsapp_count
        from public.organization_subscriptions s
        join public.subscription_plans p on p.id = s.plan_id
        left join public.organization_billing_profiles bp on bp.organization_id = s.organization_id
        left join lateral (
            select up.email
            from public.organization_members om
            join public.user_profiles up on up.id = om.user_id
            where om.organization_id = s.organization_id
              and om.role = 'company_owner'
              and om.status = 'active'
            order by om.created_at
            limit 1
        ) owner on true
        where s.status = 'active'
          and not exists (
              select 1 from public.organization_billing_periods open_period
              where open_period.organization_id = s.organization_id
                and open_period.payment_status = 'pending'
          )
    loop
        days_before := ((rec.cycle_due_at at time zone tz)::date - local_today);
        if not (days_before = any(preventive_days)) then
            continue;
        end if;

        candidate_count := candidate_count + 1;
        event_code := 'upcoming_d' || days_before::text;
        template_code := case array_position(preventive_days, days_before)
            when 1 then 'COB-01' when 2 then 'COB-02' else 'COB-03' end;
        recipient_email := nullif(trim(coalesce(rec.email, '')), '');
        fallback_email := nullif(trim(coalesce(rec.owner_email, '')), '');
        recipient_source := coalesce(rec.email_source, 'fallback');

        if recipient_email is null then
            if not p_dry_run then
                insert into public.billing_collection_cases (
                    organization_id, billing_period_id, stage, priority, metadata
                )
                select rec.organization_id, period.id, 'recipient_missing', 'urgent',
                    jsonb_build_object('cycle_due_at', rec.cycle_due_at, 'event_code', event_code)
                from public.organization_billing_periods period
                where period.organization_id = rec.organization_id
                order by period.period_end desc
                limit 1
                on conflict (billing_period_id, stage) do nothing;
            end if;
            continue;
        end if;

        if not p_dry_run and notifications_enabled then
            insert into public.billing_notification_deliveries (
                organization_id, cycle_due_at, event_code, template_code,
                recipient_email, fallback_email, recipient_source, scheduled_for,
                idempotency_key, payload
            )
            values (
                rec.organization_id,
                rec.cycle_due_at,
                event_code,
                template_code,
                recipient_email,
                fallback_email,
                recipient_source,
                p_now,
                format('billing/%s/%s/%s/%s', rec.organization_id, rec.cycle_due_at::date, event_code, lower(recipient_email)),
                jsonb_build_object(
                    'policy_version', 2,
                    'is_estimate', true,
                    'days_before', days_before,
                    'estimate_cutoff_at', p_now,
                    'plan_code', rec.plan_code,
                    'leads_count', rec.leads_count,
                    'whatsapp_count', rec.whatsapp_count,
                    'estimated_amount_usd', round(
                        rec.monthly_price_usd
                        + greatest(0, rec.leads_count - rec.included_qualified_leads) * rec.extra_lead_price_usd
                        + greatest(0, rec.whatsapp_count - rec.included_whatsapp_messages) * rec.extra_whatsapp_message_price_usd,
                        2
                    )
                )
            )
            on conflict (idempotency_key) do nothing;
            get diagnostics row_count_value = row_count;
            inserted_count := inserted_count + row_count_value;
        end if;
    end loop;

    -- Vencidos: una sola comunicación consolidada por negocio, gobernada por el período
    -- impago más antiguo y detenida si ese período está bajo hold.
    for rec in
        select
            oldest.*,
            coalesce(bp.billing_email, owner.email) as email,
            owner.email as owner_email,
            case when bp.billing_email is not null then 'billing_profile' else 'company_owner' end as email_source,
            (
                select jsonb_agg(
                    jsonb_build_object(
                        'id', p2.id,
                        'period_start', p2.period_start,
                        'period_end', p2.period_end,
                        'plan_code', p2.plan_code,
                        'total_amount_usd', p2.total_amount_usd
                    )
                    order by p2.period_end
                )
                from public.organization_billing_periods p2
                where p2.organization_id = oldest.organization_id
                  and p2.payment_status = 'pending'
            ) as open_periods,
            (
                select coalesce(sum(p3.total_amount_usd), 0)
                from public.organization_billing_periods p3
                where p3.organization_id = oldest.organization_id
                  and p3.payment_status = 'pending'
            ) as outstanding_total_usd
        from (
            select distinct on (p.organization_id)
                p.id as billing_period_id,
                p.organization_id,
                p.period_start,
                p.period_end,
                p.plan_code,
                p.total_amount_usd,
                p.dunning_policy_version
            from public.organization_billing_periods p
            join public.organization_subscriptions s on s.organization_id = p.organization_id
            where p.payment_status = 'pending'
              and s.status <> 'canceled'
            order by p.organization_id, p.period_end asc
        ) oldest
        left join public.organization_billing_profiles bp on bp.organization_id = oldest.organization_id
        left join lateral (
            select up.email
            from public.organization_members om
            join public.user_profiles up on up.id = om.user_id
            where om.organization_id = oldest.organization_id
              and om.role = 'company_owner'
              and om.status = 'active'
            order by om.created_at
            limit 1
        ) owner on true
    loop
        overdue_days := greatest(0, local_today - (rec.period_end at time zone tz)::date);

        if public.billing_has_active_hold(rec.billing_period_id, p_now) then
            continue;
        end if;

        -- Política v1 sólo conserva su calendario previo hasta que el período se resuelva.
        if rec.dunning_policy_version = 1 then
            if overdue_days not in (0, 3, 7, 12) then
                continue;
            end if;
            event_code := 'legacy_overdue_d' || overdue_days::text;
            template_code := 'COB-L1';
        else
            -- Los casos usan umbral (no día exacto) para recuperarse de una
            -- indisponibilidad del cron sin perder el escalamiento.
            if overdue_days >= 15 and not p_dry_run then
                insert into public.billing_collection_cases (
                    organization_id, billing_period_id, stage, priority, next_action_at, metadata
                )
                values (
                    rec.organization_id, rec.billing_period_id, 'escalation_d15', 'high', p_now,
                    jsonb_build_object(
                        'overdue_days', overdue_days,
                        'outstanding_total_usd', rec.outstanding_total_usd,
                        'open_periods', rec.open_periods
                    )
                )
                on conflict (billing_period_id, stage) do nothing;
                get diagnostics row_count_value = row_count;
                case_count := case_count + row_count_value;
            end if;
            if overdue_days >= 30 and not p_dry_run then
                insert into public.billing_collection_cases (
                    organization_id, billing_period_id, stage, priority, next_action_at, metadata
                )
                values (
                    rec.organization_id, rec.billing_period_id, 'cancellation_review_d30', 'urgent', p_now,
                    jsonb_build_object(
                        'overdue_days', overdue_days,
                        'outstanding_total_usd', rec.outstanding_total_usd,
                        'open_periods', rec.open_periods
                    )
                )
                on conflict (billing_period_id, stage) do nothing;
                get diagnostics row_count_value = row_count;
                case_count := case_count + row_count_value;
            end if;

            -- Ventanas por etapa: si el cron estuvo caído el día exacto, se
            -- encola únicamente la etapa vigente (no todo el backlog).
            --
            -- El período se cierra a las 00:10 del día siguiente a su fin y este barrido corre a las 08:00, así que
            -- la primera corrida ya lo ve con 1 día: hasta 2026-12-28 el primer correo era «Tu pago lleva 1 día
            -- pendiente» y «Tu mensualidad ya se puede pagar» (COB-04) no salía nunca. Ahora, hasta el día 2, la
            -- primera corrida manda COB-04 una sola vez y ocupa el lugar de COB-05: si ya salió cualquiera de los
            -- dos para este período, no se manda nada más hasta el día 3.
            if overdue_days < 3 then
                if exists (
                    select 1 from public.billing_notification_deliveries sent
                    where sent.organization_id = rec.organization_id
                      and sent.cycle_due_at = rec.period_end
                      and sent.event_code in ('due_d0', 'overdue_d1')
                ) then
                    continue;
                end if;
                event_code := 'due_d0';
                template_code := 'COB-04';
            else
                event_code := case
                    when overdue_days >= 8 then 'suspended_d8'
                    when overdue_days >= 5 then 'overdue_d5'
                    else 'overdue_d3'
                end;
                template_code := case
                    when overdue_days >= 8 then 'COB-08'
                    when overdue_days >= 5 then 'COB-07'
                    else 'COB-06'
                end;
            end if;
        end if;

        candidate_count := candidate_count + 1;
        recipient_email := nullif(trim(coalesce(rec.email, '')), '');
        fallback_email := nullif(trim(coalesce(rec.owner_email, '')), '');
        recipient_source := coalesce(rec.email_source, 'fallback');

        if recipient_email is null then
            if not p_dry_run then
                insert into public.billing_collection_cases (
                    organization_id, billing_period_id, stage, priority, metadata
                )
                values (
                    rec.organization_id,
                    rec.billing_period_id,
                    'recipient_missing',
                    'urgent',
                    jsonb_build_object('event_code', event_code, 'overdue_days', overdue_days)
                )
                on conflict (billing_period_id, stage) do nothing;
            end if;
            continue;
        end if;

        if not p_dry_run and notifications_enabled then
            insert into public.billing_notification_deliveries (
                organization_id, billing_period_id, cycle_due_at, event_code, template_code,
                recipient_email, fallback_email, recipient_source, scheduled_for,
                idempotency_key, payload
            )
            values (
                rec.organization_id,
                rec.billing_period_id,
                rec.period_end,
                event_code,
                template_code,
                recipient_email,
                fallback_email,
                recipient_source,
                p_now,
                format('billing/%s/%s/%s/%s', rec.organization_id, rec.period_end::date, event_code, lower(recipient_email)),
                jsonb_build_object(
                    'policy_version', rec.dunning_policy_version,
                    'is_estimate', false,
                    'overdue_days', overdue_days,
                    'outstanding_total_usd', rec.outstanding_total_usd,
                    'open_periods', rec.open_periods
                )
            )
            on conflict (idempotency_key) do nothing;
            get diagnostics row_count_value = row_count;
            inserted_count := inserted_count + row_count_value;
        end if;
    end loop;

    return jsonb_build_object(
        'ok', true,
        'dryRun', p_dry_run or not notifications_enabled,
        'notificationsEnabled', notifications_enabled,
        'candidateCount', candidate_count,
        'queuedCount', inserted_count,
        'caseCount', case_count,
        'evaluatedAt', p_now,
        'timezone', tz
    );
end;
$$;

revoke execute on function public.enqueue_billing_dunning_events(timestamptz, boolean)
    from public, anon, authenticated;
grant execute on function public.enqueue_billing_dunning_events(timestamptz, boolean)
    to service_role;
