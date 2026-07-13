-- P0 payments/onboarding gate for SimpliaLeads.
--
-- Source-of-truth rules:
-- - Public checkout creates a pre-registration intent, not an active org.
-- - A self-signup can create an organization only with an approved checkout token.
-- - Payment proofs are private storage objects handled through Edge Functions.
-- - PayPhone is provider-ready but not the source of truth.

-- ============================================================
-- 1. Plan/payment knobs
-- ============================================================
alter table public.subscription_plans
    add column if not exists annual_discount_percent numeric(5,2) not null default 0
        check (annual_discount_percent >= 0 and annual_discount_percent <= 100),
    add column if not exists annual_price_usd numeric(10,2)
        check (annual_price_usd is null or annual_price_usd >= 0);

insert into public.billing_settings (key, value, is_public)
values
    (
        'annual_plan_settings',
        '{"enabled": true, "default_discount_percent": 10, "label": "Plan anual con descuento"}'::jsonb,
        true
    ),
    (
        'manual_discounts',
        '{"enabled": true, "mode": "admin_only", "public_coupons": false}'::jsonb,
        false
    ),
    (
        'active_payment_provider',
        '{"active": "manual_bank", "prepared": ["payphone"], "stripe": "out_of_scope"}'::jsonb,
        true
    ),
    (
        'payment_bank_account_public',
        '{
            "bank": "Banco Pichincha",
            "account_type": "Cuenta de ahorro transaccional",
            "account_number": "2209659191",
            "holder": "SIMPLIA SERVICIOS S.A.S.",
            "holder_id": "1793224254001",
            "country_code": "EC",
            "region": "Pichincha / Quito",
            "currency": "USD",
            "email": "pagos@simpliaconsulting.com",
            "instructions": "Realiza la transferencia y sube el comprobante. Simplia validará el pago manualmente antes de habilitar tu cuenta."
        }'::jsonb,
        true
    )
on conflict (key) do update set
    value = excluded.value,
    is_public = excluded.is_public,
    updated_at = now();

update public.subscription_plans
set annual_discount_percent = coalesce(nullif(annual_discount_percent, 0), 10)
where is_active
  and annual_discount_percent = 0;

-- ============================================================
-- 2. Public bank accounts for manual transfer payments
-- ============================================================
create table if not exists public.payment_bank_accounts (
    id uuid primary key default gen_random_uuid(),
    country_code text not null default 'EC',
    region_code text,
    region_label text,
    bank_name text not null,
    account_type text not null,
    account_number text not null,
    holder_name text not null,
    holder_tax_id text,
    currency text not null default 'USD',
    email text,
    instructions text,
    is_active boolean not null default true,
    sort_order integer not null default 100,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (country_code, bank_name, account_number)
);

alter table public.payment_bank_accounts enable row level security;

drop policy if exists payment_bank_accounts_public_active_read on public.payment_bank_accounts;
create policy payment_bank_accounts_public_active_read on public.payment_bank_accounts
    for select to anon, authenticated
    using (is_active or public.check_is_platform_admin());

drop policy if exists payment_bank_accounts_admin_all on public.payment_bank_accounts;
create policy payment_bank_accounts_admin_all on public.payment_bank_accounts
    for all to authenticated
    using (public.check_is_platform_admin())
    with check (public.check_is_platform_admin());

grant select on public.payment_bank_accounts to anon, authenticated;
grant insert, update, delete on public.payment_bank_accounts to authenticated;
grant all on public.payment_bank_accounts to service_role;

drop trigger if exists update_payment_bank_accounts_updated_at on public.payment_bank_accounts;
create trigger update_payment_bank_accounts_updated_at
    before update on public.payment_bank_accounts
    for each row execute function public.update_updated_at();

insert into public.payment_bank_accounts (
    country_code,
    region_code,
    region_label,
    bank_name,
    account_type,
    account_number,
    holder_name,
    holder_tax_id,
    currency,
    email,
    instructions,
    is_active,
    sort_order,
    metadata
)
values (
    'EC',
    'PICHINCHA-QUITO',
    'Pichincha / Quito',
    'Banco Pichincha',
    'Cuenta de ahorro transaccional',
    '2209659191',
    'SIMPLIA SERVICIOS S.A.S.',
    '1793224254001',
    'USD',
    'pagos@simpliaconsulting.com',
    'Realiza la transferencia y sube el comprobante. Simplia validará el pago manualmente antes de habilitar tu cuenta.',
    true,
    10,
    '{"source": "P0 bank seed", "editable_by_admin": true}'::jsonb
)
on conflict (country_code, bank_name, account_number) do update set
    region_code = excluded.region_code,
    region_label = excluded.region_label,
    account_type = excluded.account_type,
    holder_name = excluded.holder_name,
    holder_tax_id = excluded.holder_tax_id,
    currency = excluded.currency,
    email = excluded.email,
    instructions = excluded.instructions,
    is_active = excluded.is_active,
    sort_order = excluded.sort_order,
    metadata = excluded.metadata,
    updated_at = now();

create index if not exists payment_bank_accounts_active_order_idx
    on public.payment_bank_accounts(country_code, is_active, sort_order);

-- ============================================================
-- 3. Discounts (admin/manual in v1, not public coupons)
-- ============================================================
create table if not exists public.billing_discounts (
    id uuid primary key default gen_random_uuid(),
    code text unique,
    label text not null,
    discount_type text not null check (discount_type in ('percent', 'fixed_amount')),
    value numeric(10,2) not null check (value >= 0),
    applies_to text not null default 'initial_total'
        check (applies_to in ('onboarding', 'subscription', 'annual', 'initial_total')),
    starts_at timestamptz,
    ends_at timestamptz,
    max_redemptions integer check (max_redemptions is null or max_redemptions > 0),
    redeemed_count integer not null default 0 check (redeemed_count >= 0),
    is_active boolean not null default true,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.billing_discounts enable row level security;

drop policy if exists billing_discounts_admin_all on public.billing_discounts;
create policy billing_discounts_admin_all on public.billing_discounts
    for all to authenticated
    using (public.check_is_platform_admin())
    with check (public.check_is_platform_admin());

grant select, insert, update, delete on public.billing_discounts to authenticated;
grant all on public.billing_discounts to service_role;

drop trigger if exists update_billing_discounts_updated_at on public.billing_discounts;
create trigger update_billing_discounts_updated_at
    before update on public.billing_discounts
    for each row execute function public.update_updated_at();

-- ============================================================
-- 4. Terms & Conditions
-- ============================================================
create table if not exists public.terms_documents (
    id uuid primary key default gen_random_uuid(),
    code text not null,
    version text not null,
    title text not null,
    content_md text not null,
    status text not null default 'draft' check (status in ('draft', 'active', 'archived')),
    effective_at timestamptz not null default now(),
    created_by uuid references auth.users(id) on delete set null,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (code, version)
);

alter table public.terms_documents enable row level security;

drop policy if exists terms_documents_public_active_read on public.terms_documents;
create policy terms_documents_public_active_read on public.terms_documents
    for select to anon, authenticated
    using (status = 'active' or public.check_is_platform_admin());

drop policy if exists terms_documents_admin_all on public.terms_documents;
create policy terms_documents_admin_all on public.terms_documents
    for all to authenticated
    using (public.check_is_platform_admin())
    with check (public.check_is_platform_admin());

grant select on public.terms_documents to anon, authenticated;
grant insert, update, delete on public.terms_documents to authenticated;
grant all on public.terms_documents to service_role;

drop trigger if exists update_terms_documents_updated_at on public.terms_documents;
create trigger update_terms_documents_updated_at
    before update on public.terms_documents
    for each row execute function public.update_updated_at();

insert into public.terms_documents (code, version, title, content_md, status, metadata)
values (
    'simplialeads-mvp',
    '2026-07-p0',
    'Términos y Condiciones SimpliaLeads MVP',
    '# Términos y Condiciones SimpliaLeads MVP\n\nVersión tentativa para el gate P0 de pago inicial.\n\n1. La creación de cuenta no habilita operación hasta que Simplia apruebe el pago inicial.\n2. El cliente declara que los datos fiscales ingresados son correctos para facturación electrónica.\n3. La transferencia bancaria se valida manualmente contra el movimiento real recibido por Simplia.\n4. La carga de comprobante no equivale a pago aprobado.\n5. Simplia podrá rechazar comprobantes ilegibles, incompletos, duplicados o no conciliados.\n6. Los planes, descuentos y anualidades aplican según la cotización y configuración vigente al momento del checkout.\n7. El uso operativo de onboarding BRE, dashboard, Chatwoot, Meta y reportes queda bloqueado hasta la aprobación del pago y la activación correspondiente.\n\nDocumento editable por Dirección/Operaciones antes de uso legal definitivo.',
    'active',
    '{"source": "P0 implementation", "editable": true}'::jsonb
)
on conflict (code, version) do update set
    title = excluded.title,
    content_md = excluded.content_md,
    status = excluded.status,
    metadata = excluded.metadata,
    updated_at = now();

-- ============================================================
-- 5. Checkout + payment ledger
-- ============================================================
create table if not exists public.checkout_intents (
    id uuid primary key default gen_random_uuid(),
    public_token_hash text not null unique,
    status text not null default 'checkout_created'
        check (status in (
            'checkout_created',
            'terms_accepted',
            'awaiting_payment',
            'proof_uploaded',
            'pending_review',
            'approved',
            'rejected',
            'requires_information',
            'converted',
            'canceled',
            'expired'
        )),
    plan_id uuid not null references public.subscription_plans(id),
    plan_code_snapshot text not null,
    plan_name_snapshot text not null,
    billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly', 'annual')),
    onboarding_fee_option_code text,
    onboarding_fee_snapshot jsonb not null default '{}'::jsonb,
    discount_id uuid references public.billing_discounts(id) on delete set null,
    discount_snapshot jsonb not null default '{}'::jsonb,
    annual_discount_percent numeric(5,2) not null default 0 check (annual_discount_percent >= 0 and annual_discount_percent <= 100),
    business_name text not null check (char_length(trim(business_name)) between 2 and 160),
    ruc text not null check (public.is_valid_ec_ruc(ruc)),
    razon_social text not null check (char_length(trim(razon_social)) between 2 and 200),
    direccion text,
    telefono text,
    admin_email text not null,
    billing_email text,
    currency text not null default 'USD',
    amount_subtotal_usd numeric(10,2) not null default 0 check (amount_subtotal_usd >= 0),
    tax_usd numeric(10,2) not null default 0 check (tax_usd >= 0),
    total_amount_usd numeric(10,2) not null default 0 check (total_amount_usd >= 0),
    converted_auth_user_id uuid references auth.users(id) on delete set null,
    converted_organization_id uuid references public.organizations(id) on delete set null,
    converted_at timestamptz,
    expires_at timestamptz not null default (now() + interval '30 days'),
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.checkout_intents enable row level security;
grant all on public.checkout_intents to service_role;

create index if not exists checkout_intents_status_created_idx
    on public.checkout_intents(status, created_at desc);
create index if not exists checkout_intents_admin_email_idx
    on public.checkout_intents(lower(admin_email));

drop trigger if exists update_checkout_intents_updated_at on public.checkout_intents;
create trigger update_checkout_intents_updated_at
    before update on public.checkout_intents
    for each row execute function public.update_updated_at();

create table if not exists public.terms_acceptances (
    id uuid primary key default gen_random_uuid(),
    checkout_intent_id uuid not null references public.checkout_intents(id) on delete cascade,
    terms_document_id uuid not null references public.terms_documents(id),
    user_id uuid references auth.users(id) on delete set null,
    organization_id uuid references public.organizations(id) on delete set null,
    accepted_at timestamptz not null default now(),
    ip_address text,
    user_agent text,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    unique (checkout_intent_id, terms_document_id)
);

alter table public.terms_acceptances enable row level security;
grant all on public.terms_acceptances to service_role;

create table if not exists public.payment_intents (
    id uuid primary key default gen_random_uuid(),
    checkout_intent_id uuid not null references public.checkout_intents(id) on delete cascade,
    organization_id uuid references public.organizations(id) on delete set null,
    provider text not null default 'manual_bank'
        check (provider in ('manual_bank', 'payphone', 'kushki', 'stripe', 'ppm')),
    status text not null default 'created'
        check (status in (
            'created',
            'awaiting_payment',
            'proof_uploaded',
            'pending_review',
            'approved',
            'rejected',
            'requires_information',
            'canceled',
            'expired'
        )),
    provider_reference text not null unique,
    external_transaction_id text,
    currency text not null default 'USD',
    amount_subtotal_usd numeric(10,2) not null default 0 check (amount_subtotal_usd >= 0),
    tax_usd numeric(10,2) not null default 0 check (tax_usd >= 0),
    total_amount_usd numeric(10,2) not null default 0 check (total_amount_usd >= 0),
    approved_at timestamptz,
    rejected_at timestamptz,
    due_at timestamptz,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.payment_intents enable row level security;
grant all on public.payment_intents to service_role;

create index if not exists payment_intents_checkout_idx on public.payment_intents(checkout_intent_id);
create index if not exists payment_intents_status_idx on public.payment_intents(status, created_at desc);

drop trigger if exists update_payment_intents_updated_at on public.payment_intents;
create trigger update_payment_intents_updated_at
    before update on public.payment_intents
    for each row execute function public.update_updated_at();

create table if not exists public.payment_proofs (
    id uuid primary key default gen_random_uuid(),
    payment_intent_id uuid not null references public.payment_intents(id) on delete cascade,
    checkout_intent_id uuid not null references public.checkout_intents(id) on delete cascade,
    organization_id uuid references public.organizations(id) on delete set null,
    uploaded_by_user_id uuid references auth.users(id) on delete set null,
    storage_bucket text not null default 'payment-proofs',
    storage_path text not null,
    original_file_name text not null,
    content_type text not null,
    file_size_bytes integer not null check (file_size_bytes > 0 and file_size_bytes <= 5242880),
    amount_declared_usd numeric(10,2) check (amount_declared_usd is null or amount_declared_usd >= 0),
    transfer_date date,
    source_bank text,
    transfer_reference text,
    comment text,
    status text not null default 'uploaded' check (status in ('uploaded', 'under_review', 'approved', 'rejected')),
    uploaded_at timestamptz not null default now(),
    metadata jsonb not null default '{}'::jsonb
);

alter table public.payment_proofs enable row level security;
grant all on public.payment_proofs to service_role;

create index if not exists payment_proofs_intent_idx on public.payment_proofs(payment_intent_id, uploaded_at desc);

create table if not exists public.payment_reviews (
    id uuid primary key default gen_random_uuid(),
    payment_intent_id uuid not null references public.payment_intents(id) on delete cascade,
    checkout_intent_id uuid not null references public.checkout_intents(id) on delete cascade,
    reviewed_by uuid references auth.users(id) on delete set null,
    review_status text not null check (review_status in ('approved', 'rejected', 'requires_information')),
    internal_comment text,
    visible_comment text,
    reviewed_at timestamptz not null default now(),
    metadata jsonb not null default '{}'::jsonb
);

alter table public.payment_reviews enable row level security;
grant all on public.payment_reviews to service_role;

create index if not exists payment_reviews_intent_idx on public.payment_reviews(payment_intent_id, reviewed_at desc);

create table if not exists public.provider_webhook_events (
    id uuid primary key default gen_random_uuid(),
    provider text not null check (provider in ('payphone', 'kushki', 'stripe', 'ppm', 'manual_bank')),
    event_id text,
    provider_reference text,
    payment_intent_id uuid references public.payment_intents(id) on delete set null,
    event_type text,
    payload jsonb not null default '{}'::jsonb,
    headers jsonb not null default '{}'::jsonb,
    status text not null default 'received' check (status in ('received', 'processed', 'ignored', 'error')),
    error_message text,
    received_at timestamptz not null default now(),
    processed_at timestamptz,
    unique (provider, event_id)
);

alter table public.provider_webhook_events enable row level security;
grant all on public.provider_webhook_events to service_role;

create table if not exists public.tax_documents (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid references public.organizations(id) on delete set null,
    checkout_intent_id uuid references public.checkout_intents(id) on delete set null,
    payment_intent_id uuid references public.payment_intents(id) on delete set null,
    billing_period_id uuid references public.organization_billing_periods(id) on delete set null,
    document_type text not null default 'invoice'
        check (document_type in ('invoice', 'credit_note', 'debit_note', 'withholding', 'receipt')),
    status text not null default 'pending_issue'
        check (status in ('pending_issue', 'issued', 'sent', 'failed', 'voided')),
    document_number text,
    sri_access_key text,
    sri_authorization_number text,
    issue_date date,
    customer_ruc text,
    customer_name text,
    customer_email text,
    customer_address text,
    concept text not null default 'Pago inicial SimpliaLeads',
    currency text not null default 'USD',
    subtotal_usd numeric(10,2) not null default 0 check (subtotal_usd >= 0),
    tax_usd numeric(10,2) not null default 0 check (tax_usd >= 0),
    total_usd numeric(10,2) not null default 0 check (total_usd >= 0),
    pdf_storage_path text,
    xml_storage_path text,
    external_url text,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.tax_documents enable row level security;

drop policy if exists tax_documents_org_read on public.tax_documents;
create policy tax_documents_org_read on public.tax_documents
    for select to authenticated
    using (
        (organization_id is not null and public.is_organization_member(organization_id))
        or public.check_is_platform_admin()
    );

drop policy if exists tax_documents_admin_all on public.tax_documents;
create policy tax_documents_admin_all on public.tax_documents
    for all to authenticated
    using (public.check_is_platform_admin())
    with check (public.check_is_platform_admin());

grant select on public.tax_documents to authenticated;
grant insert, update, delete on public.tax_documents to authenticated;
grant all on public.tax_documents to service_role;

drop trigger if exists update_tax_documents_updated_at on public.tax_documents;
create trigger update_tax_documents_updated_at
    before update on public.tax_documents
    for each row execute function public.update_updated_at();

-- ============================================================
-- 6. Subscription linkage to checkout
-- ============================================================
alter table public.organization_subscriptions
    add column if not exists billing_cycle text not null default 'monthly'
        check (billing_cycle in ('monthly', 'annual')),
    add column if not exists source_checkout_intent_id uuid references public.checkout_intents(id) on delete set null,
    add column if not exists initial_payment_approved_at timestamptz,
    add column if not exists discount_snapshot jsonb not null default '{}'::jsonb;

update public.organization_subscriptions
set initial_payment_approved_at = coalesce(initial_payment_approved_at, subscribed_at, created_at, now()),
    metadata = coalesce(metadata, '{}'::jsonb) || '{"payment_gate": "legacy_backfill"}'::jsonb
where initial_payment_approved_at is null;

-- ============================================================
-- 7. Private storage bucket for payment proofs
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'payment-proofs',
    'payment-proofs',
    false,
    5242880,
    array['image/png', 'image/jpeg', 'application/pdf']::text[]
)
on conflict (id) do update set
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- No anon/authenticated direct storage policy is created on purpose.
-- The Edge Function writes and signs proof files with service_role.

-- ============================================================
-- 8. Server-side guard helper
-- ============================================================
create or replace function public.has_approved_initial_payment(target_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select (
        auth.role() = 'service_role'
        or public.is_organization_member(target_organization_id)
        or public.check_is_platform_admin()
    ) and (
        exists (
            select 1
            from public.organization_subscriptions s
            where s.organization_id = target_organization_id
              and s.initial_payment_approved_at is not null
              and s.status in ('active', 'past_due')
        )
        or exists (
            select 1
            from public.payment_intents p
            where p.organization_id = target_organization_id
              and p.status = 'approved'
        )
    );
$$;

revoke execute on function public.has_approved_initial_payment(uuid) from public, anon;
grant execute on function public.has_approved_initial_payment(uuid) to authenticated, service_role;

-- ============================================================
-- 9. Period close aware of monthly/annual cycles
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
        on conflict (organization_id, period_start) do nothing;

        update public.organization_subscriptions
        set current_period_start = sub.next_renewal_at,
            next_renewal_at = sub.next_renewal_at + next_interval,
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
-- 10. Self-signup provisioning: require approved checkout token
-- ============================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    org_id uuid;
    org_name text;
    org_slug text;
    invited_org_id uuid;
    invited_role public.app_role;
    plan_id_var uuid;
    checkout_token text;
    checkout_hash text;
    checkout_row public.checkout_intents%rowtype;
    renewal_interval interval;
begin
    -- Platform-admin bootstrap (Auth Admin API only).
    if coalesce(new.raw_app_meta_data ->> 'platform_admin', '') = 'true' then
        insert into public.user_profiles (id, email, display_name, role)
        values (
            new.id,
            coalesce(new.email, ''),
            nullif(new.raw_user_meta_data ->> 'full_name', ''),
            'platform_admin'::public.app_role
        )
        on conflict (id) do update set
            email = excluded.email,
            role = 'platform_admin'::public.app_role,
            updated_at = now();

        return new;
    end if;

    -- Team/invite flow remains available and does not require payment.
    invited_org_id := nullif(new.raw_user_meta_data ->> 'invited_organization_id', '')::uuid;

    if invited_org_id is not null and exists (select 1 from public.organizations where id = invited_org_id) then
        invited_role := coalesce(
            nullif(new.raw_user_meta_data ->> 'invited_role', '')::public.app_role,
            'operator'::public.app_role
        );

        insert into public.user_profiles (id, email, display_name, role, current_organization_id)
        values (
            new.id,
            coalesce(new.email, ''),
            nullif(new.raw_user_meta_data ->> 'full_name', ''),
            invited_role,
            invited_org_id
        )
        on conflict (id) do update set
            email = excluded.email,
            role = excluded.role,
            current_organization_id = excluded.current_organization_id,
            updated_at = now();

        insert into public.organization_members (organization_id, user_id, role, status, invited_by)
        values (
            invited_org_id,
            new.id,
            invited_role,
            'active',
            nullif(new.raw_user_meta_data ->> 'invited_by', '')::uuid
        )
        on conflict (organization_id, user_id) do update set
            role = excluded.role,
            status = 'active',
            updated_at = now();

        update public.organization_invitations
        set status = 'accepted', invited_user_id = new.id, accepted_at = now()
        where organization_id = invited_org_id
          and lower(email) = lower(coalesce(new.email, ''))
          and status = 'pending';

        return new;
    end if;

    checkout_token := trim(coalesce(new.raw_user_meta_data ->> 'checkout_token', ''));
    if checkout_token = '' then
        raise exception 'Debes completar el pago inicial aprobado antes de registrar tu cuenta.';
    end if;

    checkout_hash := encode(extensions.digest(checkout_token, 'sha256'), 'hex');

    select * into checkout_row
    from public.checkout_intents
    where public_token_hash = checkout_hash
    for update;

    if checkout_row.id is null then
        raise exception 'El enlace de registro no existe o no es válido.';
    end if;

    if checkout_row.status <> 'approved' then
        raise exception 'El pago inicial todavía no está aprobado.';
    end if;

    if checkout_row.expires_at <= now() then
        update public.checkout_intents
        set status = 'expired'
        where id = checkout_row.id;
        raise exception 'El enlace de registro expiró. Contacta a Simplia.';
    end if;

    if lower(coalesce(new.email, '')) <> lower(checkout_row.admin_email) then
        raise exception 'El correo de registro debe coincidir con el correo administrativo del checkout aprobado.';
    end if;

    plan_id_var := checkout_row.plan_id;
    if plan_id_var is null then
        raise exception 'El checkout aprobado no tiene plan asociado.';
    end if;

    org_name := checkout_row.business_name;
    org_slug := concat(public.slugify(org_name), '-', left(new.id::text, 8));

    insert into public.organizations (name, slug, created_by, metadata)
    values (
        org_name,
        org_slug,
        new.id,
        jsonb_build_object('source_checkout_intent_id', checkout_row.id)
    )
    returning id into org_id;

    insert into public.user_profiles (
        id,
        email,
        display_name,
        role,
        current_organization_id,
        business_name
    )
    values (
        new.id,
        coalesce(new.email, ''),
        nullif(new.raw_user_meta_data ->> 'full_name', ''),
        'company_admin'::public.app_role,
        org_id,
        org_name
    )
    on conflict (id) do update set
        email = excluded.email,
        current_organization_id = coalesce(public.user_profiles.current_organization_id, excluded.current_organization_id),
        business_name = coalesce(public.user_profiles.business_name, excluded.business_name),
        updated_at = now();

    insert into public.organization_members (organization_id, user_id, role, status)
    values (org_id, new.id, 'company_owner'::public.app_role, 'active')
    on conflict (organization_id, user_id) do nothing;

    renewal_interval := case when checkout_row.billing_cycle = 'annual' then interval '1 year' else interval '1 month' end;

    insert into public.organization_subscriptions (
        organization_id,
        plan_id,
        status,
        subscribed_at,
        current_period_start,
        next_renewal_at,
        billing_cycle,
        source_checkout_intent_id,
        initial_payment_approved_at,
        discount_snapshot,
        metadata
    )
    values (
        org_id,
        plan_id_var,
        'active',
        now(),
        now(),
        now() + renewal_interval,
        checkout_row.billing_cycle,
        checkout_row.id,
        now(),
        checkout_row.discount_snapshot,
        jsonb_strip_nulls(jsonb_build_object(
            'onboarding_fee_option', checkout_row.onboarding_fee_option_code,
            'checkout_total_amount_usd', checkout_row.total_amount_usd,
            'checkout_currency', checkout_row.currency
        ))
    )
    on conflict (organization_id) do nothing;

    insert into public.organization_billing_profiles (
        organization_id, ruc, razon_social, direccion, telefono, billing_email
    )
    values (
        org_id,
        checkout_row.ruc,
        checkout_row.razon_social,
        nullif(trim(coalesce(checkout_row.direccion, '')), ''),
        nullif(trim(coalesce(checkout_row.telefono, '')), ''),
        coalesce(nullif(trim(coalesce(checkout_row.billing_email, '')), ''), new.email)
    )
    on conflict (organization_id) do nothing;

    update public.checkout_intents
    set status = 'converted',
        converted_auth_user_id = new.id,
        converted_organization_id = org_id,
        converted_at = now()
    where id = checkout_row.id;

    update public.payment_intents
    set organization_id = org_id
    where checkout_intent_id = checkout_row.id;

    update public.payment_proofs
    set organization_id = org_id
    where checkout_intent_id = checkout_row.id;

    update public.terms_acceptances
    set user_id = new.id,
        organization_id = org_id
    where checkout_intent_id = checkout_row.id;

    update public.tax_documents
    set organization_id = org_id
    where checkout_intent_id = checkout_row.id
      and organization_id is null;

    return new;
end;
$$;
