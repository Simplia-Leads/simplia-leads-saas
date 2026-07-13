-- Checkout access recovery without creating customer accounts.
-- The customer exists as a temporary checkout request until an approved payment
-- is converted into a real Supabase Auth user + organization.

alter table public.checkout_intents
    drop column if exists public_access_token;

create table if not exists public.checkout_access_tokens (
    id uuid primary key default gen_random_uuid(),
    checkout_intent_id uuid not null references public.checkout_intents(id) on delete cascade,
    token_hash text not null unique,
    purpose text not null check (purpose in ('status', 'registration')),
    expires_at timestamptz not null,
    used_at timestamptz,
    created_at timestamptz not null default now(),
    metadata jsonb not null default '{}'::jsonb
);

alter table public.checkout_access_tokens enable row level security;
grant all on public.checkout_access_tokens to service_role;

create index if not exists checkout_access_tokens_checkout_idx
    on public.checkout_access_tokens(checkout_intent_id, created_at desc);
create index if not exists checkout_access_tokens_active_idx
    on public.checkout_access_tokens(token_hash, expires_at)
    where used_at is null;

comment on table public.checkout_access_tokens is
    'Hashed magic links for pre-account checkout status and registration recovery.';

create or replace function public.checkout_id_from_public_token(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_token_hash text;
    resolved_checkout_id uuid;
begin
    v_token_hash := encode(extensions.digest(trim(coalesce(p_token, '')), 'sha256'), 'hex');

    select id into resolved_checkout_id
    from public.checkout_intents
    where public_token_hash = v_token_hash;

    if resolved_checkout_id is not null then
        return resolved_checkout_id;
    end if;

    select checkout_intent_id into resolved_checkout_id
    from public.checkout_access_tokens
    where token_hash = v_token_hash
      and expires_at > now()
      and purpose in ('status', 'registration')
    order by created_at desc
    limit 1;

    return resolved_checkout_id;
end;
$$;

revoke execute on function public.checkout_id_from_public_token(text) from public, anon, authenticated;
grant execute on function public.checkout_id_from_public_token(text) to service_role;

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
    checkout_id uuid;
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

    checkout_id := public.checkout_id_from_public_token(checkout_token);

    select * into checkout_row
    from public.checkout_intents
    where id = checkout_id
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

    update public.checkout_access_tokens
    set used_at = coalesce(used_at, now()),
        metadata = metadata || jsonb_build_object('converted_auth_user_id', new.id)
    where checkout_intent_id = checkout_row.id
      and used_at is null;

    return new;
end;
$$;

create or replace function public.cleanup_stale_checkout_requests()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    retention_cutoff timestamptz := now() - interval '90 days';
    expired_count integer := 0;
    token_count integer := 0;
    proof_count integer := 0;
    object_count integer := 0;
    acceptance_count integer := 0;
    review_count integer := 0;
    checkout_count integer := 0;
begin
    update public.checkout_intents
    set status = 'expired'
    where expires_at <= now()
      and status in ('checkout_created', 'terms_accepted', 'awaiting_payment', 'proof_uploaded', 'pending_review', 'rejected', 'requires_information');
    get diagnostics expired_count = row_count;

    create temporary table if not exists stale_checkout_requests_to_clean (
        id uuid primary key
    ) on commit drop;

    truncate table stale_checkout_requests_to_clean;

    insert into stale_checkout_requests_to_clean (id)
    select id
    from public.checkout_intents
    where status in ('rejected', 'expired', 'canceled')
      and converted_at is null
      and updated_at < retention_cutoff
      and metadata ->> 'pii_anonymized_at' is null;

    delete from public.checkout_access_tokens t
    using stale_checkout_requests_to_clean s
    where t.checkout_intent_id = s.id;
    get diagnostics token_count = row_count;

    delete from storage.objects o
    using public.payment_proofs p, stale_checkout_requests_to_clean s
    where p.checkout_intent_id = s.id
      and o.bucket_id = p.storage_bucket
      and o.name = p.storage_path;
    get diagnostics object_count = row_count;

    delete from public.payment_proofs p
    using stale_checkout_requests_to_clean s
    where p.checkout_intent_id = s.id;
    get diagnostics proof_count = row_count;

    update public.terms_acceptances ta
    set ip_address = null,
        user_agent = null,
        metadata = metadata || jsonb_build_object('pii_anonymized_at', now())
    from stale_checkout_requests_to_clean s
    where ta.checkout_intent_id = s.id;
    get diagnostics acceptance_count = row_count;

    update public.payment_reviews pr
    set visible_comment = null,
        internal_comment = null
    from stale_checkout_requests_to_clean s
    where pr.checkout_intent_id = s.id;
    get diagnostics review_count = row_count;

    update public.checkout_intents ci
    set business_name = 'Solicitud anonimizada',
        razon_social = 'Solicitud anonimizada',
        ruc = '0999999999001',
        direccion = null,
        telefono = null,
        admin_email = concat('anon+', left(ci.id::text, 8), '@simplia.invalid'),
        billing_email = null,
        metadata = ci.metadata || jsonb_build_object('pii_anonymized_at', now(), 'retention_days', 90)
    from stale_checkout_requests_to_clean s
    where ci.id = s.id;
    get diagnostics checkout_count = row_count;

    return jsonb_build_object(
        'expired_count', expired_count,
        'deleted_access_tokens', token_count,
        'deleted_storage_objects', object_count,
        'deleted_payment_proofs', proof_count,
        'anonymized_terms_acceptances', acceptance_count,
        'anonymized_payment_reviews', review_count,
        'anonymized_checkouts', checkout_count
    );
end;
$$;

revoke execute on function public.cleanup_stale_checkout_requests() from public, anon, authenticated;
grant execute on function public.cleanup_stale_checkout_requests() to service_role;

do $$
begin
    perform cron.unschedule('cleanup-stale-checkout-requests');
exception
    when others then null;
end $$;

select cron.schedule(
    'cleanup-stale-checkout-requests',
    '17 6 * * *',
    $$select public.cleanup_stale_checkout_requests();$$
);
