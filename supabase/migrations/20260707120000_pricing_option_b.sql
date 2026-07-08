-- Pricing "Opción B" (Nuevo_Esquema_Pricing_SimpliaLeads_Opcion_B):
--   Starter $149 / 30 SQLs / $4.50 extra  · WhatsApp 200 msgs / $0.05 extra
--   Growth  $549 / 150 SQLs / $4.00 extra · WhatsApp 1200 msgs / $0.04 extra
--   Scale  $1099 / 350 SQLs / $3.50 extra · WhatsApp 3000 msgs / $0.035 extra
--   IVA 15% incluido. IA/OpenAI la asume CADA CLIENTE con su propia key
--   (vault openai_api_key por organización; la key global queda de fallback).
--   Onboarding: $800 único / 2×$450 / 12×$85 (+IVA).
--
-- Billing sigue siendo POR ORGANIZACIÓN (negocio), no por proyecto BRE: hay
-- una sola cuenta de Chatwoot, un dashboard y una suscripción por negocio;
-- los proyectos BRE comparten ese contexto. Si un negocio necesita un
-- segundo dashboard/bot facturado aparte, hoy se registra como otra
-- organización.
--
-- También: public.purge_organization_data() — borrado TOTAL de un negocio
-- (cw por cuenta Chatwoot, bre por organización, vault, usuarios auth
-- exclusivos del negocio y la organización misma), usado por la acción
-- admin_delete_organization del portal /admin.

-- ============================================================
-- 1. WhatsApp quotas on plans
-- ============================================================
alter table public.subscription_plans
    add column if not exists included_whatsapp_messages integer not null default 0,
    add column if not exists extra_whatsapp_message_price_usd numeric(10,4) not null default 0;

-- ============================================================
-- 2. Option B plan rows (rename pyme→growth, enterprise→scale)
-- ============================================================
update public.subscription_plans set code = 'growth' where code = 'pyme';
update public.subscription_plans set code = 'scale' where code = 'enterprise';

insert into public.subscription_plans
    (code, name, monthly_price_usd, included_qualified_leads, extra_lead_price_usd,
     included_whatsapp_messages, extra_whatsapp_message_price_usd,
     support_level, features, is_popular, display_order)
values
    (
        'starter', 'Starter', 149.00, 30, 4.50, 200, 0.05, 'Grupo de WhatsApp',
        '["30 SQLs calificados incluidos al mes", "SQL adicional: $4.50", "200 mensajes de WhatsApp incluidos", "Mensaje adicional: $0.05", "IA/OpenAI con tu propia cuenta", "Agente IA especializado", "Dashboard de resultados", "Soporte por grupo de WhatsApp"]'::jsonb,
        false, 1
    ),
    (
        'growth', 'Growth', 549.00, 150, 4.00, 1200, 0.04, 'Prioritario',
        '["150 SQLs calificados incluidos al mes", "SQL adicional: $4.00", "1.200 mensajes de WhatsApp incluidos", "Mensaje adicional: $0.04", "IA/OpenAI con tu propia cuenta", "Agente IA especializado", "Dashboard de resultados", "Soporte prioritario"]'::jsonb,
        true, 2
    ),
    (
        'scale', 'Scale', 1099.00, 350, 3.50, 3000, 0.035, 'Dedicado con SLA',
        '["350 SQLs calificados incluidos al mes", "SQL adicional: $3.50", "3.000 mensajes de WhatsApp incluidos", "Mensaje adicional: $0.035", "IA/OpenAI con tu propia cuenta", "Agente IA especializado", "Dashboard de resultados", "Soporte dedicado con SLA"]'::jsonb,
        false, 3
    )
on conflict (code) do update set
    name = excluded.name,
    monthly_price_usd = excluded.monthly_price_usd,
    included_qualified_leads = excluded.included_qualified_leads,
    extra_lead_price_usd = excluded.extra_lead_price_usd,
    included_whatsapp_messages = excluded.included_whatsapp_messages,
    extra_whatsapp_message_price_usd = excluded.extra_whatsapp_message_price_usd,
    support_level = excluded.support_level,
    features = excluded.features,
    is_popular = excluded.is_popular,
    display_order = excluded.display_order,
    updated_at = now();

-- ============================================================
-- 3. Billing settings for Option B
-- ============================================================
insert into public.billing_settings (key, value, is_public)
values
    (
        'onboarding_fee_options',
        '[{"code": "single", "payments": 1, "amount_usd": 800, "plus_iva": true, "label": "1 pago único de $800 + IVA"}, {"code": "two_payments", "payments": 2, "amount_usd": 450, "plus_iva": true, "label": "2 pagos de $450 + IVA (inicio + entrega MVP)"}, {"code": "installments_12", "payments": 12, "amount_usd": 85, "plus_iva": true, "label": "12 cuotas de $85 + IVA al mes"}]'::jsonb,
        true
    ),
    ('whatsapp_message_counting', '{"mode": "outgoing_whatsapp"}'::jsonb, false),
    ('openai_billing', '{"mode": "client_key", "global_fallback": true}'::jsonb, false)
on conflict (key) do update set
    value = excluded.value,
    is_public = excluded.is_public,
    updated_at = now();

-- ============================================================
-- 4. WhatsApp usage columns on period snapshots
-- ============================================================
alter table public.organization_billing_periods
    add column if not exists included_whatsapp_messages integer not null default 0,
    add column if not exists whatsapp_messages_count integer not null default 0,
    add column if not exists extra_whatsapp_messages integer not null default 0,
    add column if not exists extra_whatsapp_message_price_usd numeric(10,4) not null default 0,
    add column if not exists whatsapp_extras_amount_usd numeric(10,2) not null default 0;

-- ============================================================
-- 5. WhatsApp usage counter (live, per current period) — same query the
--    period close uses; exposed to service_role for the /admin portal.
-- ============================================================
create or replace function public.count_whatsapp_messages(
    p_organization_id uuid,
    p_from timestamptz,
    p_to timestamptz
)
returns integer
language sql
stable
security definer
set search_path = public, cw
as $$
    select count(*)::integer
    from cw.messages m
    join cw.conversations_current c on c.chatwoot_conversation_id = m.chatwoot_conversation_id
    join public.organization_chatwoot_accounts oca on oca.chatwoot_account_id = m.chatwoot_account_id
    where oca.organization_id = p_organization_id
      and m.message_direction = 'outgoing'
      and not coalesce(m.is_private, false)
      and coalesce(c.canal, '') ilike '%whatsapp%'
      and coalesce(m.created_at_chatwoot, m.created_at) >= p_from
      and coalesce(m.created_at_chatwoot, m.created_at) < p_to;
$$;

revoke execute on function public.count_whatsapp_messages(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.count_whatsapp_messages(uuid, timestamptz, timestamptz) to authenticated, service_role;

-- ============================================================
-- 6. Period close with SQL + WhatsApp extras
-- ============================================================
create or replace function public.close_due_billing_periods()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    period_mode text;
    wpp_mode text;
    sub record;
    plan record;
    leads_count integer;
    extra_count integer;
    extras_amount numeric(10,2);
    wpp_count integer;
    wpp_extra_count integer;
    wpp_extras_amount numeric(10,2);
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

        select count(*) into leads_count
        from public.billing_qualified_leads bql
        where bql.organization_id = sub.organization_id
          and bql.first_qualified_at >= sub.current_period_start
          and bql.first_qualified_at < sub.next_renewal_at;

        extra_count := greatest(0, leads_count - plan.included_qualified_leads);
        extras_amount := round(extra_count * plan.extra_lead_price_usd, 2);

        if wpp_mode = 'outgoing_whatsapp' then
            wpp_count := public.count_whatsapp_messages(sub.organization_id, sub.current_period_start, sub.next_renewal_at);
        else
            raise notice 'close_due_billing_periods: unsupported whatsapp_message_counting mode %, counting 0', wpp_mode;
            wpp_count := 0;
        end if;
        wpp_extra_count := greatest(0, wpp_count - plan.included_whatsapp_messages);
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
            plan.code, to_jsonb(plan),
            plan.included_qualified_leads, leads_count, extra_count,
            plan.monthly_price_usd, plan.extra_lead_price_usd, extras_amount,
            plan.included_whatsapp_messages, wpp_count, wpp_extra_count,
            plan.extra_whatsapp_message_price_usd, wpp_extras_amount,
            round(plan.monthly_price_usd + extras_amount + wpp_extras_amount, 2)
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
-- 7. Full organization purge (admin_delete_organization, /admin portal).
--    Returns the bre-raw storage paths that must be removed via the Storage
--    API afterwards (SQL cannot delete storage objects).
--    NOTE: live public.n8n_* rows have no org linkage and are left alone —
--    the external bot stops writing once the Chatwoot account is gone, and
--    their per-business archives (cw.n8n_*) ARE deleted here.
-- ============================================================
create or replace function public.purge_organization_data(p_organization_id uuid)
returns text[]
language plpgsql
security definer
set search_path = public, cw, bre
as $$
declare
    acc bigint;
    r record;
    member record;
    storage_paths text[] := '{}'::text[];
begin
    if not exists (select 1 from public.organizations where id = p_organization_id) then
        raise exception 'La organización % no existe.', p_organization_id;
    end if;

    select chatwoot_account_id into acc
    from public.organization_chatwoot_accounts
    where organization_id = p_organization_id;

    select coalesce(array_agg(sd.storage_path), '{}'::text[]) into storage_paths
    from bre.source_documents sd
    join bre.projects p on p.id = sd.project_id
    where p.organization_id = p_organization_id
      and sd.storage_path is not null;

    -- cw.* rows keyed by the business's Chatwoot account (both column names)
    if acc is not null then
        for r in
            select distinct table_name, column_name
            from information_schema.columns
            where table_schema = 'cw'
              and column_name in ('chatwoot_account_id', 'account_id')
        loop
            execute format('delete from cw.%I where %I = $1', r.table_name, r.column_name) using acc;
        end loop;
    end if;

    -- cw.* rows keyed directly by organization (n8n archives, watermarks)
    for r in
        select distinct table_name
        from information_schema.columns
        where table_schema = 'cw'
          and column_name = 'organization_id'
    loop
        execute format('delete from cw.%I where organization_id = $1', r.table_name) using p_organization_id;
    end loop;

    -- Vault secrets of this organization
    delete from vault.secrets where name like 'org:' || p_organization_id::text || ':%';

    -- Auth users that belong ONLY to this organization (never platform admins)
    for member in
        select om.user_id
        from public.organization_members om
        where om.organization_id = p_organization_id
          and not exists (
              select 1 from public.organization_members o2
              where o2.user_id = om.user_id and o2.organization_id <> p_organization_id
          )
          and not exists (
              select 1 from public.user_profiles up
              where up.id = om.user_id and up.role = 'platform_admin'
          )
    loop
        delete from auth.users where id = member.user_id;
    end loop;

    -- The organization row cascades: members, invitations, secret mappings,
    -- subscription, billing profile/periods/leads, integration ids and
    -- bre.projects (which cascades every bre child table).
    delete from public.organizations where id = p_organization_id;

    return storage_paths;
end;
$$;

revoke execute on function public.purge_organization_data(uuid) from public, anon, authenticated;
grant execute on function public.purge_organization_data(uuid) to service_role;

comment on function public.purge_organization_data(uuid) is
    'Full tenant deletion for /admin: cw by Chatwoot account, bre by organization, vault secrets, org-exclusive auth users and the organization row. Returns bre-raw storage paths to remove via Storage API.';
