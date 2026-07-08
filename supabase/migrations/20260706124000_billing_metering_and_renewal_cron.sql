-- Qualified-lead metering + billing period close, both as SQL functions run
-- by pg_cron directly (they only touch Postgres — no edge function needed,
-- unlike the http-post cron jobs).
--
-- run_qualified_leads_metering: records the FIRST moment each conversation
-- gained any of its organization's sqlTags (from cw.dashboard_tag_settings,
-- same source the dashboard uses; falls back to the DEFAULT_TAG_CONFIG
-- values in src/domain/dashboard/tagConfig.ts). Monotonic + idempotent:
-- re-scans insert nothing thanks to the unique(org, conversation) conflict.
--
-- close_due_billing_periods: for every subscription whose renewal date has
-- passed, snapshots the period (plan terms at close time + qualified-lead
-- count) into organization_billing_periods and advances the period. The
-- arithmetic mirrors src/domain/billing/pricing.ts::computePeriodCharges.

-- ============================================================
-- 1. Metering
-- ============================================================
create or replace function public.run_qualified_leads_metering()
returns integer
language plpgsql
security definer
set search_path = public, cw
as $$
declare
    inserted_count integer := 0;
begin
    with org_tags as (
        select
            oca.organization_id,
            oca.chatwoot_account_id,
            coalesce(
                (
                    select array_agg(tag)
                    from jsonb_array_elements_text(dts.settings -> 'sqlTags') as tag
                ),
                array['interesado', 'crear_confianza', 'crear_urgencia']
            ) as sql_tags
        from public.organization_chatwoot_accounts oca
        left join cw.dashboard_tag_settings dts on dts.account_id = oca.chatwoot_account_id
    ),
    first_qualified as (
        select
            ot.organization_id,
            ot.chatwoot_account_id,
            e.chatwoot_conversation_id,
            min(e.occurred_at) as first_qualified_at
        from cw.conversation_label_events e
        join cw.conversations_current c
            on c.chatwoot_conversation_id = e.chatwoot_conversation_id
        join org_tags ot
            on ot.chatwoot_account_id = c.chatwoot_account_id
        where coalesce(e.added_labels, '{}'::text[]) && ot.sql_tags
           or (
                coalesce(e.next_labels, '{}'::text[]) && ot.sql_tags
                and not (coalesce(e.previous_labels, '{}'::text[]) && ot.sql_tags)
           )
        group by 1, 2, 3
    )
    insert into public.billing_qualified_leads (
        organization_id, chatwoot_account_id, chatwoot_conversation_id, first_qualified_at
    )
    select organization_id, chatwoot_account_id, chatwoot_conversation_id, first_qualified_at
    from first_qualified
    on conflict (organization_id, chatwoot_conversation_id) do nothing;

    get diagnostics inserted_count = row_count;
    return inserted_count;
end;
$$;

revoke execute on function public.run_qualified_leads_metering() from public, anon, authenticated;
grant execute on function public.run_qualified_leads_metering() to service_role;

-- ============================================================
-- 2. Period close
-- ============================================================
create or replace function public.close_due_billing_periods()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    period_mode text;
    sub record;
    plan record;
    leads_count integer;
    extra_count integer;
    extras_amount numeric(10,2);
    closed_count integer := 0;
begin
    period_mode := coalesce(
        (select value ->> 'mode' from public.billing_settings where key = 'billing_period'),
        'subscription_anniversary'
    );

    if period_mode <> 'subscription_anniversary' then
        raise notice 'close_due_billing_periods: unsupported billing_period mode %, skipping', period_mode;
        return 0;
    end if;

    -- Catch up usage before cutting periods.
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

        select count(*) into leads_count
        from public.billing_qualified_leads bql
        where bql.organization_id = sub.organization_id
          and bql.first_qualified_at >= sub.current_period_start
          and bql.first_qualified_at < sub.next_renewal_at;

        extra_count := greatest(0, leads_count - plan.included_qualified_leads);
        extras_amount := round(extra_count * plan.extra_lead_price_usd, 2);

        insert into public.organization_billing_periods (
            organization_id, period_start, period_end,
            plan_code, plan_snapshot,
            included_qualified_leads, qualified_leads_count, extra_leads,
            base_price_usd, extra_lead_price_usd, extras_amount_usd, total_amount_usd
        )
        values (
            sub.organization_id, sub.current_period_start, sub.next_renewal_at,
            plan.code, to_jsonb(plan),
            plan.included_qualified_leads, leads_count, extra_count,
            plan.monthly_price_usd, plan.extra_lead_price_usd, extras_amount,
            round(plan.monthly_price_usd + extras_amount, 2)
        )
        on conflict (organization_id, period_start) do nothing;

        update public.organization_subscriptions
        set current_period_start = sub.next_renewal_at,
            next_renewal_at = sub.next_renewal_at + interval '1 month',
            updated_at = now()
        where id = sub.id;

        closed_count := closed_count + 1;
    end loop;

    return closed_count;
end;
$$;

revoke execute on function public.close_due_billing_periods() from public, anon, authenticated;
grant execute on function public.close_due_billing_periods() to service_role;

-- ============================================================
-- 3. Cron jobs (idempotent reschedule, pattern from 20260704120100)
-- ============================================================
do $$
declare
    job record;
begin
    for job in
        select jobid from cron.job where jobname = 'billing-qualified-leads-metering'
    loop
        perform cron.unschedule(job.jobid);
    end loop;
end $$;

select cron.schedule(
    'billing-qualified-leads-metering',
    '*/15 * * * *',
    $$select public.run_qualified_leads_metering();$$
)
where not exists (
    select 1 from cron.job where jobname = 'billing-qualified-leads-metering'
);

do $$
declare
    job record;
begin
    for job in
        select jobid from cron.job where jobname = 'billing-close-due-periods'
    loop
        perform cron.unschedule(job.jobid);
    end loop;
end $$;

-- 05:10 UTC, after the daily Chatwoot sync (05:01) has refreshed label events.
select cron.schedule(
    'billing-close-due-periods',
    '10 5 * * *',
    $$select public.close_due_billing_periods();$$
)
where not exists (
    select 1 from cron.job where jobname = 'billing-close-due-periods'
);
