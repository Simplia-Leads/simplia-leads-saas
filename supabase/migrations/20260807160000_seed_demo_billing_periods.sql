-- Demo data for Test 2 (the only org with an active paid subscription today)
-- so the new Facturas UI has something real to show without waiting for the
-- first real close_due_billing_periods() run. Idempotent and keyed on
-- tax_id (organization NAMES are user-editable, tax_id is stable) — safe to
-- re-run, and a no-op once real periods exist for this org.
--
-- Generates documents through create_invoice_for_billing_period(), the SAME
-- path production uses — never a direct insert into tax_documents — so this
-- seed also exercises the real code path end to end.
do $seed$
declare
    v_org uuid;
    v_plan record;
    v_sub record;
    v_p1 uuid;
    v_p2 uuid;
begin
    select organization_id into v_org
    from public.organization_billing_profiles
    where tax_id = '1707745913001';

    if v_org is null then
        raise notice 'seed_demo_billing_periods: Test 2 (tax_id 1707745913001) no encontrada, no-op.';
        return;
    end if;

    if exists (select 1 from public.organization_billing_periods where organization_id = v_org) then
        raise notice 'seed_demo_billing_periods: % ya tiene periodos, no-op.', v_org;
        return;
    end if;

    select * into v_sub from public.organization_subscriptions where organization_id = v_org;
    if v_sub.id is null then
        raise notice 'seed_demo_billing_periods: % no tiene suscripcion activa, no-op.', v_org;
        return;
    end if;

    select * into v_plan from public.subscription_plans where id = v_sub.plan_id;
    if v_plan is null then
        raise notice 'seed_demo_billing_periods: suscripcion sin plan, no-op.';
        return;
    end if;

    -- Período -2 meses: PAGADO, solo el valor base (para que la lista muestre
    -- ambos estados: uno saldado y uno pendiente).
    insert into public.organization_billing_periods (
        organization_id, period_start, period_end, plan_code, plan_snapshot,
        included_qualified_leads, qualified_leads_count, extra_leads,
        base_price_usd, extra_lead_price_usd, extras_amount_usd,
        included_whatsapp_messages, whatsapp_messages_count, extra_whatsapp_messages,
        extra_whatsapp_message_price_usd, whatsapp_extras_amount_usd,
        total_amount_usd, payment_status, paid_at, payment_note
    )
    values (
        v_org, (now() - interval '2 months')::date, (now() - interval '1 month')::date,
        v_plan.code, to_jsonb(v_plan) || '{"billing_cycle":"monthly","seed":"demo"}'::jsonb,
        v_plan.included_qualified_leads, greatest(0, v_plan.included_qualified_leads - 5), 0,
        v_plan.monthly_price_usd, v_plan.extra_lead_price_usd, 0,
        v_plan.included_whatsapp_messages, greatest(0, v_plan.included_whatsapp_messages - 40), 0,
        v_plan.extra_whatsapp_message_price_usd, 0,
        v_plan.monthly_price_usd, 'paid', now() - interval '25 days',
        'Semilla de demostración (no es un cobro real).'
    )
    returning id into v_p1;

    -- Período -1 mes: PENDIENTE, con extras de SQL y de WhatsApp, para que el
    -- documento tenga las tres líneas (base + 2 extras).
    insert into public.organization_billing_periods (
        organization_id, period_start, period_end, plan_code, plan_snapshot,
        included_qualified_leads, qualified_leads_count, extra_leads,
        base_price_usd, extra_lead_price_usd, extras_amount_usd,
        included_whatsapp_messages, whatsapp_messages_count, extra_whatsapp_messages,
        extra_whatsapp_message_price_usd, whatsapp_extras_amount_usd,
        total_amount_usd, payment_status
    )
    values (
        v_org, (now() - interval '1 month')::date, now()::date,
        v_plan.code, to_jsonb(v_plan) || '{"billing_cycle":"monthly","seed":"demo"}'::jsonb,
        v_plan.included_qualified_leads, v_plan.included_qualified_leads + 18, 18,
        v_plan.monthly_price_usd, v_plan.extra_lead_price_usd, round(18 * v_plan.extra_lead_price_usd, 2),
        v_plan.included_whatsapp_messages, v_plan.included_whatsapp_messages + 140, 140,
        v_plan.extra_whatsapp_message_price_usd, round(140 * v_plan.extra_whatsapp_message_price_usd, 2),
        round(
            v_plan.monthly_price_usd
            + 18 * v_plan.extra_lead_price_usd
            + 140 * v_plan.extra_whatsapp_message_price_usd,
            2
        ),
        'pending'
    )
    returning id into v_p2;

    -- Mismo camino que usará producción — no un insert directo en tax_documents.
    -- create_invoice_for_billing_period() exige auth.role() = 'service_role',
    -- que fuera de una request PostgREST es NULL; set_config(..., true) lo fija
    -- solo para esta transacción (la migración corre en una), sin persistir.
    perform set_config('request.jwt.claim.role', 'service_role', true);
    perform public.create_invoice_for_billing_period(v_p1);
    perform public.create_invoice_for_billing_period(v_p2);

    raise notice 'seed_demo_billing_periods: 2 periodos + comprobantes generados para %.', v_org;
end;
$seed$;
