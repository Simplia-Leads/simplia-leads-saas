-- Promoción de lanzamiento compuesta:
--   1) precio promocional del onboarding (antes de IVA), y
--   2) descuento permanente sobre la base del plan en cada renovación.
--
-- No se duplican Starter/Growth/Scale: el beneficio viaja como snapshot de
-- la suscripción. Así conserva cupos, precios de excedentes y cambios futuros
-- de plan, sin contaminar el catálogo con planes paralelos.

alter table public.billing_discounts
    add column if not exists onboarding_price_usd numeric(10,2),
    add column if not exists onboarding_fee_option_code text,
    add column if not exists recurring_plan_discount_percent numeric(5,2) not null default 0;

do $$ begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'billing_discounts_onboarding_price_nonnegative_check'
    ) then
        alter table public.billing_discounts
            add constraint billing_discounts_onboarding_price_nonnegative_check
            check (onboarding_price_usd is null or onboarding_price_usd >= 0);
    end if;
end $$;

do $$ begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'billing_discounts_recurring_percent_range_check'
    ) then
        alter table public.billing_discounts
            add constraint billing_discounts_recurring_percent_range_check
            check (recurring_plan_discount_percent between 0 and 100);
    end if;
end $$;

comment on column public.billing_discounts.onboarding_price_usd is
    'Precio promocional final del onboarding antes de IVA. NULL conserva el precio configurado.';
comment on column public.billing_discounts.onboarding_fee_option_code is
    'Modalidad de onboarding requerida por la promoción (por ejemplo single). NULL permite cualquiera.';
comment on column public.billing_discounts.recurring_plan_discount_percent is
    'Porcentaje vitalicio sobre la base del plan. Se captura en discount_snapshot al crear la suscripción; no descuenta excedentes.';

-- Código listo para la salida comercial. Se mantiene sin fecha fin y sin
-- límite de redenciones; distribución/control del código es comercial.
insert into public.billing_discounts (
    code,
    label,
    discount_type,
    value,
    applies_to,
    starts_at,
    ends_at,
    max_redemptions,
    is_active,
    onboarding_price_usd,
    onboarding_fee_option_code,
    recurring_plan_discount_percent,
    metadata
)
values (
    'LANZAMIENTO',
    'Lanzamiento: onboarding USD 300 + 15% permanente en el plan',
    'fixed_amount',
    0,
    'initial_total',
    now(),
    null,
    null,
    true,
    300,
    'single',
    15,
    jsonb_build_object(
        'promotion_version', 1,
        'recurring_duration', 'lifetime',
        'recurring_scope', 'plan_base_only',
        'created_for', 'launch_2026_10_28'
    )
)
on conflict (code) do update set
    label = excluded.label,
    discount_type = excluded.discount_type,
    value = excluded.value,
    applies_to = excluded.applies_to,
    ends_at = excluded.ends_at,
    max_redemptions = excluded.max_redemptions,
    is_active = excluded.is_active,
    onboarding_price_usd = excluded.onboarding_price_usd,
    onboarding_fee_option_code = excluded.onboarding_fee_option_code,
    recurring_plan_discount_percent = excluded.recurring_plan_discount_percent,
    metadata = public.billing_discounts.metadata || excluded.metadata,
    updated_at = now();

-- El cierre recurrente aplica el porcentaje guardado en la SUSCRIPCIÓN, no
-- vuelve a consultar el código. Esto hace real el "para siempre" aunque el
-- código se desactive para nuevos clientes o el cliente cambie de plan.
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

        recurring_discount_percent := least(
            100,
            greatest(0, coalesce(nullif(sub.discount_snapshot ->> 'recurring_plan_discount_percent', '')::numeric, 0))
        );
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
            plan.code,
            to_jsonb(plan) || jsonb_build_object(
                'billing_cycle', coalesce(sub.billing_cycle, 'monthly'),
                'list_base_price_usd', list_base_amount,
                'recurring_plan_discount_percent', recurring_discount_percent,
                'recurring_discount_amount_usd', recurring_discount_amount,
                'discount_code', nullif(sub.discount_snapshot ->> 'code', '')
            ),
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
    'Cierra períodos, aplica promociones recurrentes vitalicias desde organization_subscriptions.discount_snapshot y registra el heartbeat sin relanzar tras un fallo.';
