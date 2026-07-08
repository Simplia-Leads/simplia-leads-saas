-- Subscription & billing model (SimpliaLeads SaaS pricing).
--
-- Parameterizable plans + per-organization subscription state + Ecuadorian
-- billing profile (RUC) + qualified-lead usage metering tables. Prices and
-- quotas are data (seeded from the SimpliaLeadsPricing workbook), never code:
-- changing a plan or a billing rule is an UPDATE, not a deploy.
--
-- The qualified-lead counter is intentionally monotonic: a lead counts the
-- FIRST time its conversation gains any of the organization's sqlTags, and
-- keeps counting even if it later converts to appointment/sale (billing must
-- not shrink when leads succeed). See 20260706124000 for the metering jobs.

-- ============================================================
-- 1. Ecuadorian RUC validation (mirror of src/domain/billing/ruc.ts —
--    keep both implementations in sync)
-- ============================================================
create or replace function public.is_valid_ec_ruc(p_ruc text)
returns boolean
language plpgsql
immutable
set search_path = public
as $$
declare
    v_ruc text := trim(coalesce(p_ruc, ''));
    v_province integer;
    v_third integer;
    v_sum integer := 0;
    v_product integer;
    v_remainder integer;
    v_check integer;
    i integer;
begin
    if v_ruc !~ '^\d{13}$' then
        return false;
    end if;

    v_province := substring(v_ruc from 1 for 2)::integer;
    if not ((v_province between 1 and 24) or v_province = 30) then
        return false;
    end if;

    v_third := substring(v_ruc from 3 for 1)::integer;

    if v_third <= 5 then
        -- Natural person: cédula mod-10 on digit 10, suffix digits 11-13.
        if substring(v_ruc from 11 for 3) = '000' then
            return false;
        end if;
        for i in 1..9 loop
            v_product := substring(v_ruc from i for 1)::integer * (case when i % 2 = 1 then 2 else 1 end);
            if v_product > 9 then
                v_product := v_product - 9;
            end if;
            v_sum := v_sum + v_product;
        end loop;
        v_check := (10 - (v_sum % 10)) % 10;
        return v_check = substring(v_ruc from 10 for 1)::integer;
    elsif v_third = 6 then
        -- Public institution: mod-11 coefficients [3,2,7,6,5,4,3,2] on digit 9,
        -- suffix digits 10-13.
        if substring(v_ruc from 10 for 4) = '0000' then
            return false;
        end if;
        v_sum := 0;
        for i in 1..8 loop
            v_sum := v_sum + substring(v_ruc from i for 1)::integer * (array[3,2,7,6,5,4,3,2])[i];
        end loop;
        v_remainder := v_sum % 11;
        if v_remainder = 1 then
            return false;
        end if;
        v_check := case when v_remainder = 0 then 0 else 11 - v_remainder end;
        return v_check = substring(v_ruc from 9 for 1)::integer;
    elsif v_third = 9 then
        -- Juridical person: mod-11 coefficients [4,3,2,7,6,5,4,3,2] on digit 10,
        -- suffix digits 11-13.
        if substring(v_ruc from 11 for 3) = '000' then
            return false;
        end if;
        v_sum := 0;
        for i in 1..9 loop
            v_sum := v_sum + substring(v_ruc from i for 1)::integer * (array[4,3,2,7,6,5,4,3,2])[i];
        end loop;
        v_remainder := v_sum % 11;
        if v_remainder = 1 then
            return false;
        end if;
        v_check := case when v_remainder = 0 then 0 else 11 - v_remainder end;
        return v_check = substring(v_ruc from 10 for 1)::integer;
    end if;

    return false;
end;
$$;

comment on function public.is_valid_ec_ruc(text) is
    'Ecuadorian RUC checksum validation (natural/public/juridical). Mirror of src/domain/billing/ruc.ts.';

-- ============================================================
-- 2. subscription_plans — parameterizable catalog (register page reads it
--    BEFORE login, so anon needs SELECT on active plans)
-- ============================================================
create table if not exists public.subscription_plans (
    id uuid primary key default gen_random_uuid(),
    code text not null unique,
    name text not null,
    monthly_price_usd numeric(10,2) not null check (monthly_price_usd >= 0),
    iva_included boolean not null default true,
    included_qualified_leads integer not null check (included_qualified_leads >= 0),
    extra_lead_price_usd numeric(10,2) not null check (extra_lead_price_usd >= 0),
    support_level text not null default '',
    features jsonb not null default '[]'::jsonb,
    is_popular boolean not null default false,
    display_order integer not null default 0,
    is_active boolean not null default true,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.subscription_plans enable row level security;

drop policy if exists subscription_plans_public_read on public.subscription_plans;
create policy subscription_plans_public_read on public.subscription_plans
    for select to anon, authenticated
    using (is_active);

drop policy if exists subscription_plans_admin_all on public.subscription_plans;
create policy subscription_plans_admin_all on public.subscription_plans
    for all to authenticated
    using (public.check_is_platform_admin())
    with check (public.check_is_platform_admin());

grant select on public.subscription_plans to anon, authenticated;
grant insert, update, delete on public.subscription_plans to authenticated;
grant all on public.subscription_plans to service_role;

drop trigger if exists update_subscription_plans_updated_at on public.subscription_plans;
create trigger update_subscription_plans_updated_at
    before update on public.subscription_plans
    for each row execute function public.update_updated_at();

-- ============================================================
-- 3. billing_settings — key/value knobs (is_public rows are readable
--    pre-login, e.g. onboarding fee options shown on the register page)
-- ============================================================
create table if not exists public.billing_settings (
    key text primary key,
    value jsonb not null,
    is_public boolean not null default false,
    updated_at timestamptz not null default now()
);

alter table public.billing_settings enable row level security;

drop policy if exists billing_settings_public_read on public.billing_settings;
create policy billing_settings_public_read on public.billing_settings
    for select to anon, authenticated
    using (is_public or public.check_is_platform_admin());

drop policy if exists billing_settings_admin_all on public.billing_settings;
create policy billing_settings_admin_all on public.billing_settings
    for all to authenticated
    using (public.check_is_platform_admin())
    with check (public.check_is_platform_admin());

grant select on public.billing_settings to anon, authenticated;
grant insert, update, delete on public.billing_settings to authenticated;
grant all on public.billing_settings to service_role;

drop trigger if exists update_billing_settings_updated_at on public.billing_settings;
create trigger update_billing_settings_updated_at
    before update on public.billing_settings
    for each row execute function public.update_updated_at();

-- ============================================================
-- 4. organization_subscriptions — one live subscription per organization
-- ============================================================
create table if not exists public.organization_subscriptions (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null unique references public.organizations(id) on delete cascade,
    plan_id uuid not null references public.subscription_plans(id),
    status text not null default 'active' check (status in ('active', 'past_due', 'suspended', 'canceled')),
    subscribed_at timestamptz not null default now(),
    current_period_start timestamptz not null default now(),
    next_renewal_at timestamptz not null,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.organization_subscriptions enable row level security;

drop policy if exists organization_subscriptions_member_read on public.organization_subscriptions;
create policy organization_subscriptions_member_read on public.organization_subscriptions
    for select to authenticated
    using (public.is_organization_member(organization_id) or public.check_is_platform_admin());

drop policy if exists organization_subscriptions_admin_write on public.organization_subscriptions;
create policy organization_subscriptions_admin_write on public.organization_subscriptions
    for all to authenticated
    using (public.check_is_platform_admin())
    with check (public.check_is_platform_admin());

grant select on public.organization_subscriptions to authenticated;
grant insert, update, delete on public.organization_subscriptions to authenticated;
grant all on public.organization_subscriptions to service_role;

drop trigger if exists update_organization_subscriptions_updated_at on public.organization_subscriptions;
create trigger update_organization_subscriptions_updated_at
    before update on public.organization_subscriptions
    for each row execute function public.update_updated_at();

create index if not exists organization_subscriptions_renewal_idx
    on public.organization_subscriptions(next_renewal_at)
    where status in ('active', 'past_due');

-- ============================================================
-- 5. organization_billing_profiles — Ecuadorian invoicing data collected
--    at registration (the administrative email is the auth user's email)
-- ============================================================
create table if not exists public.organization_billing_profiles (
    organization_id uuid primary key references public.organizations(id) on delete cascade,
    ruc text not null check (public.is_valid_ec_ruc(ruc)),
    razon_social text not null check (char_length(trim(razon_social)) between 2 and 200),
    direccion text,
    telefono text,
    billing_email text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.organization_billing_profiles enable row level security;

drop policy if exists organization_billing_profiles_member_read on public.organization_billing_profiles;
create policy organization_billing_profiles_member_read on public.organization_billing_profiles
    for select to authenticated
    using (public.is_organization_member(organization_id) or public.check_is_platform_admin());

drop policy if exists organization_billing_profiles_admin_update on public.organization_billing_profiles;
create policy organization_billing_profiles_admin_update on public.organization_billing_profiles
    for update to authenticated
    using (
        public.has_organization_role(organization_id, array['company_owner', 'company_admin']::public.app_role[])
        or public.check_is_platform_admin()
    )
    with check (
        public.has_organization_role(organization_id, array['company_owner', 'company_admin']::public.app_role[])
        or public.check_is_platform_admin()
    );

grant select, update on public.organization_billing_profiles to authenticated;
grant all on public.organization_billing_profiles to service_role;

drop trigger if exists update_organization_billing_profiles_updated_at on public.organization_billing_profiles;
create trigger update_organization_billing_profiles_updated_at
    before update on public.organization_billing_profiles
    for each row execute function public.update_updated_at();

-- ============================================================
-- 6. billing_qualified_leads — monotonic usage ledger: one row per
--    conversation the first time it gains any of the org's sqlTags
-- ============================================================
create table if not exists public.billing_qualified_leads (
    id bigint generated always as identity primary key,
    organization_id uuid not null references public.organizations(id) on delete cascade,
    chatwoot_account_id bigint not null,
    chatwoot_conversation_id bigint not null,
    first_qualified_at timestamptz not null,
    created_at timestamptz not null default now(),
    unique (organization_id, chatwoot_conversation_id)
);

alter table public.billing_qualified_leads enable row level security;

drop policy if exists billing_qualified_leads_member_read on public.billing_qualified_leads;
create policy billing_qualified_leads_member_read on public.billing_qualified_leads
    for select to authenticated
    using (public.is_organization_member(organization_id) or public.check_is_platform_admin());

grant select on public.billing_qualified_leads to authenticated;
grant all on public.billing_qualified_leads to service_role;

create index if not exists billing_qualified_leads_org_period_idx
    on public.billing_qualified_leads(organization_id, first_qualified_at);

-- ============================================================
-- 7. organization_billing_periods — immutable snapshot written when a
--    billing period closes (renewal date passes)
-- ============================================================
create table if not exists public.organization_billing_periods (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    period_start timestamptz not null,
    period_end timestamptz not null,
    plan_code text not null,
    plan_snapshot jsonb not null,
    included_qualified_leads integer not null,
    qualified_leads_count integer not null,
    extra_leads integer not null,
    base_price_usd numeric(10,2) not null,
    extra_lead_price_usd numeric(10,2) not null,
    extras_amount_usd numeric(10,2) not null,
    total_amount_usd numeric(10,2) not null,
    created_at timestamptz not null default now(),
    unique (organization_id, period_start)
);

alter table public.organization_billing_periods enable row level security;

drop policy if exists organization_billing_periods_member_read on public.organization_billing_periods;
create policy organization_billing_periods_member_read on public.organization_billing_periods
    for select to authenticated
    using (public.is_organization_member(organization_id) or public.check_is_platform_admin());

grant select on public.organization_billing_periods to authenticated;
grant all on public.organization_billing_periods to service_role;

create index if not exists organization_billing_periods_org_idx
    on public.organization_billing_periods(organization_id, period_start desc);

-- ============================================================
-- 8. Seeds — SimpliaLeadsPricing workbook (IVA 15% included in prices)
-- ============================================================
insert into public.subscription_plans
    (code, name, monthly_price_usd, included_qualified_leads, extra_lead_price_usd, support_level, features, is_popular, display_order)
values
    (
        'starter', 'Starter', 99.00, 20, 4.00, 'Grupo de WhatsApp',
        '["20 leads calificados incluidos al mes", "Lead calificado adicional: $4.00", "Conexión OpenAI incluida", "Agente IA especializado", "Dashboard de resultados", "Soporte por grupo de WhatsApp"]'::jsonb,
        false, 1
    ),
    (
        'pyme', 'PYME', 499.00, 150, 3.50, 'Prioritario',
        '["150 leads calificados incluidos al mes", "Lead calificado adicional: $3.50", "Conexión OpenAI incluida", "Agente IA especializado", "Dashboard de resultados", "Soporte prioritario"]'::jsonb,
        true, 2
    ),
    (
        'enterprise', 'Enterprise', 999.00, 300, 3.00, 'Dedicado 24/7',
        '["300 leads calificados incluidos al mes", "Lead calificado adicional: $3.00", "Conexión OpenAI incluida", "Agente IA especializado", "Dashboard de resultados", "Soporte dedicado 24/7"]'::jsonb,
        false, 3
    )
on conflict (code) do update set
    name = excluded.name,
    monthly_price_usd = excluded.monthly_price_usd,
    included_qualified_leads = excluded.included_qualified_leads,
    extra_lead_price_usd = excluded.extra_lead_price_usd,
    support_level = excluded.support_level,
    features = excluded.features,
    is_popular = excluded.is_popular,
    display_order = excluded.display_order,
    updated_at = now();

insert into public.billing_settings (key, value, is_public)
values
    ('qualified_lead_counting', '{"mode": "first_sql_tag_event"}'::jsonb, false),
    ('billing_period', '{"mode": "subscription_anniversary"}'::jsonb, false),
    ('admin_notification_email', '{"email": "soporte@simpliaconsulting.com"}'::jsonb, false),
    ('iva_rate', '{"rate": 0.15, "included_in_plan_prices": true}'::jsonb, true),
    (
        'onboarding_fee_options',
        '[{"code": "single", "payments": 1, "amount_usd": 800, "plus_iva": true, "label": "1 pago único de $800 + IVA"}, {"code": "two_payments", "payments": 2, "amount_usd": 410, "plus_iva": true, "label": "2 pagos de $410 + IVA (inicio + entrega MVP)"}, {"code": "installments_12", "payments": 12, "amount_usd": 70, "plus_iva": true, "label": "12 cuotas de $70 + IVA al mes"}]'::jsonb,
        true
    )
on conflict (key) do update set
    value = excluded.value,
    is_public = excluded.is_public,
    updated_at = now();
