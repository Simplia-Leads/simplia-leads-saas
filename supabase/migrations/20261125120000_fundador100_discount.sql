-- Código FUNDADOR100 (2026-11-25): mismos precios, 100 SQLs incluidos en Starter.
--
-- Los descuentos existentes solo cubren porcentajes de precio. FUNDADOR100 no
-- cambia ningún precio; su único efecto es que el plan Starter cuente 100 SQLs
-- incluidos en lugar de los 30 del catálogo. Mecanismo: plan_leads_overrides,
-- un mapa plan-code → SQLs que el snapshot copia y close_due_billing_periods()
-- aplica al calcular el excedente.

-- 1) Columna nueva en billing_discounts.
alter table public.billing_discounts
    add column if not exists plan_leads_overrides jsonb;

comment on column public.billing_discounts.plan_leads_overrides is
    'Override del cupo de SQLs incluidos por plan. Ej: {"starter": 100}. '
    'Se copia al discount_snapshot y close_due_billing_periods() lo aplica '
    'en lugar de plan.included_qualified_leads cuando está presente.';

-- 2) Insertar FUNDADOR100.
insert into public.billing_discounts (
    code,
    label,
    discount_type,
    value,
    applies_to,
    is_active,
    onboarding_price_usd,
    onboarding_fee_option_code,
    recurring_plan_discount_percent,
    recurring_discount_scope,
    recurring_ends_at,
    plan_leads_overrides,
    metadata
)
values (
    'FUNDADOR100',
    'Fundadores: 100 SQLs incluidos en Starter (precio sin cambios)',
    'fixed_amount',
    0,
    'initial_total',
    true,
    null,
    null,
    0,
    'base',
    null,
    '{"starter": 100}'::jsonb,
    jsonb_build_object(
        'internal', true,
        'created_for', 'founders_starter_100_sqls_2026_11_25',
        'effect', 'starter_included_leads_30_to_100'
    )
)
on conflict (code) do update set
    label = excluded.label,
    is_active = true,
    plan_leads_overrides = excluded.plan_leads_overrides,
    metadata = public.billing_discounts.metadata || excluded.metadata,
    updated_at = now();

-- 3) apply_discount_to_organization: incluir plan_leads_overrides en el snapshot.
create or replace function public.apply_discount_to_organization(
    p_organization_id uuid,
    p_code text,
    p_note text default null
) returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    v_discount public.billing_discounts%rowtype;
    v_snapshot jsonb;
begin
    if auth.role() is not null and auth.role() <> 'service_role' then
        raise exception 'Solo service_role puede asignar códigos de descuento.' using errcode = '42501';
    end if;
    select * into v_discount from public.billing_discounts where code = p_code;
    if v_discount.id is null then
        raise exception 'El código % no existe.', p_code;
    end if;
    insert into public.organization_assigned_discounts (organization_id, discount_id, note)
    values (p_organization_id, v_discount.id, p_note)
    on conflict (organization_id) do update set
        discount_id = excluded.discount_id, note = excluded.note, assigned_at = now();
    v_snapshot := jsonb_build_object(
        'code', v_discount.code,
        'label', v_discount.label,
        'recurring_plan_discount_percent', v_discount.recurring_plan_discount_percent,
        'recurring_discount_scope', v_discount.recurring_discount_scope,
        'recurring_ends_at', v_discount.recurring_ends_at,
        'recurring_duration', case when v_discount.recurring_ends_at is null then 'lifetime' else 'until_date' end,
        'plan_leads_overrides', coalesce(v_discount.plan_leads_overrides, 'null'::jsonb),
        'assigned_at', now()
    );
    update public.organization_subscriptions
    set discount_snapshot = coalesce(discount_snapshot, '{}'::jsonb) || v_snapshot,
        updated_at = now()
    where organization_id = p_organization_id;
    return v_snapshot;
end;
$function$;
revoke all on function public.apply_discount_to_organization(uuid, text, text) from public, anon, authenticated;
grant execute on function public.apply_discount_to_organization(uuid, text, text) to service_role;

-- 4) close_due_billing_periods: aplicar plan_leads_overrides al calcular excedentes.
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
    list_base_amount numeric(10,2);
    base_amount numeric(10,2);
    recurring_discount_percent numeric(5,2);
    recurring_discount_amount numeric(10,2);
    v_scope text;
    v_ends timestamptz;
    v_code text;
    v_list_total numeric(10,2);
    v_discount_total numeric(10,2);
    v_net_total numeric(10,2);
    v_leads_override text;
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
            list_base_amount := coalesce(
                plan.annual_price_usd,
                round(plan.monthly_price_usd * 12 * (1 - coalesce(plan.annual_discount_percent, 0) / 100), 2)
            );
            included_leads := plan.included_qualified_leads * 12;
            included_wpp := plan.included_whatsapp_messages * 12;
        else
            next_interval := interval '1 month';
            list_base_amount := plan.monthly_price_usd;
            included_leads := plan.included_qualified_leads;
            included_wpp := plan.included_whatsapp_messages;
        end if;

        -- Override de SQLs incluidos (ej. FUNDADOR100 en Starter: 30 → 100).
        v_leads_override := sub.discount_snapshot -> 'plan_leads_overrides' ->> lower(plan.code);
        if v_leads_override is not null then
            if coalesce(sub.billing_cycle, 'monthly') = 'annual' then
                included_leads := v_leads_override::integer * 12;
            else
                included_leads := v_leads_override::integer;
            end if;
        end if;

        recurring_discount_percent := least(
            100,
            greatest(0, coalesce(nullif(sub.discount_snapshot ->> 'recurring_plan_discount_percent', '')::numeric, 0))
        );
        v_scope := case when sub.discount_snapshot ->> 'recurring_discount_scope' = 'total' then 'total' else 'base' end;
        v_ends := nullif(sub.discount_snapshot ->> 'recurring_ends_at', '')::timestamptz;
        if v_ends is not null and sub.current_period_start >= v_ends then
            recurring_discount_percent := 0;
        end if;
        v_code := case when recurring_discount_percent > 0 then nullif(sub.discount_snapshot ->> 'code', '') end;
        recurring_discount_amount := round(list_base_amount * recurring_discount_percent / 100, 2);
        base_amount := round(list_base_amount - recurring_discount_amount, 2);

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

        v_list_total := round(list_base_amount + extras_amount + wpp_extras_amount, 2);
        v_discount_total := case
            when v_scope = 'total' then round(v_list_total * recurring_discount_percent / 100, 2)
            else recurring_discount_amount
        end;
        v_net_total := round(v_list_total - v_discount_total, 2);

        insert into public.organization_billing_periods (
            organization_id, period_start, period_end,
            plan_code, plan_snapshot,
            included_qualified_leads, qualified_leads_count, extra_leads,
            base_price_usd, extra_lead_price_usd, extras_amount_usd,
            included_whatsapp_messages, whatsapp_messages_count, extra_whatsapp_messages,
            extra_whatsapp_message_price_usd, whatsapp_extras_amount_usd,
            total_amount_usd,
            list_total_usd, discount_amount_usd, discount_code,
            payment_status, paid_at, payment_note
        )
        values (
            sub.organization_id, sub.current_period_start, sub.next_renewal_at,
            plan.code,
            to_jsonb(plan) || jsonb_build_object(
                'billing_cycle', coalesce(sub.billing_cycle, 'monthly'),
                'list_base_price_usd', list_base_amount,
                'recurring_plan_discount_percent', recurring_discount_percent,
                'recurring_discount_amount_usd', v_discount_total,
                'recurring_discount_scope', v_scope,
                'discount_code', v_code,
                'plan_leads_override', v_leads_override
            ),
            included_leads, leads_count, extra_count,
            base_amount, plan.extra_lead_price_usd, extras_amount,
            included_wpp, wpp_count, wpp_extra_count,
            plan.extra_whatsapp_message_price_usd, wpp_extras_amount,
            v_net_total,
            v_list_total, v_discount_total, v_code,
            case when v_net_total = 0 and v_discount_total > 0 then 'waived' else 'pending' end,
            case when v_net_total = 0 and v_discount_total > 0 then now() end,
            case when v_net_total = 0 and v_discount_total > 0 then format('Descuento %s: sin costo.', v_code) end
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
    'Cierra períodos, aplica promociones recurrentes vitalicias y overrides de cupo de SQL (plan_leads_overrides) desde organization_subscriptions.discount_snapshot. Registra el heartbeat sin relanzar tras un fallo.';
