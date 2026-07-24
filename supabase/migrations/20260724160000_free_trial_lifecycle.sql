-- Free-trial acquisition lifecycle.
-- Additive/backward-compatible: existing prepaid checkouts keep their current
-- registration path; only signups carrying trial_registration_token use this flow.

-- ---------------------------------------------------------------------------
-- 1. Config and public banking data
-- ---------------------------------------------------------------------------
insert into public.billing_settings (key, value, is_public)
values (
    'free_trial',
    '{
      "enabled": false,
      "legal_version_approved": false,
      "onboarding_hours": 168,
      "trial_hours": 120,
      "payment_grace_hours": 25,
      "unconfirmed_registration_hours": 24,
      "cleanup_audit_only": true,
      "onboarding_reminder_hours": [72, 24],
      "trial_reminder_hours": [48, 24, 0],
      "grace_reminder_hours": [6]
    }'::jsonb,
    true
)
on conflict (key) do update
set value = public.billing_settings.value || excluded.value,
    is_public = true,
    updated_at = now();

alter table public.payment_bank_accounts
    add column if not exists phone text;

update public.payment_bank_accounts
set is_active = false,
    updated_at = now()
where not (
    bank_name = 'Produbanco'
    and account_number = '27059090729'
);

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
    phone,
    instructions,
    is_active,
    sort_order,
    metadata
)
values (
    'EC',
    null,
    null,
    'Produbanco',
    'Cuenta Pro Pyme',
    '27059090729',
    'SIMPLIA SERVICIOS S.A.S.',
    '1793224254001',
    'USD',
    'gerencia@simpliaconsulting.com',
    '0981494424',
    'Realiza la transferencia y sube el comprobante. Simplia validará el pago antes de activar tu plan.',
    true,
    1,
    '{"source":"free_trial_conversion","editable_by_admin":true}'::jsonb
)
on conflict (country_code, bank_name, account_number) do update
set account_type = excluded.account_type,
    holder_name = excluded.holder_name,
    holder_tax_id = excluded.holder_tax_id,
    currency = excluded.currency,
    email = excluded.email,
    phone = excluded.phone,
    instructions = excluded.instructions,
    is_active = true,
    sort_order = excluded.sort_order,
    metadata = excluded.metadata,
    updated_at = now();

insert into public.billing_settings (key, value, is_public)
values (
    'payment_bank_account_public',
    '{
    "bank": "Produbanco",
    "account_type": "Cuenta Pro Pyme",
    "account_number": "27059090729",
    "holder": "SIMPLIA SERVICIOS S.A.S.",
    "account_holder": "SIMPLIA SERVICIOS S.A.S.",
    "holder_id": "1793224254001",
    "tax_id": "1793224254001",
    "country_code": "EC",
    "currency": "USD",
    "email": "gerencia@simpliaconsulting.com",
    "phone": "0981494424",
    "instructions": "Realiza la transferencia y sube el comprobante. Simplia validará el pago antes de activar tu plan."
}'::jsonb,
    true
)
on conflict (key) do update
set value = excluded.value,
    is_public = true,
    updated_at = now();

-- ---------------------------------------------------------------------------
-- 2. Trial registration, legal evidence and anti-abuse registry
-- ---------------------------------------------------------------------------
create table if not exists public.trial_registration_requests (
    id uuid primary key default gen_random_uuid(),
    token_hash text not null unique,
    business_name text not null check (char_length(trim(business_name)) between 2 and 160),
    ruc text not null check (public.is_valid_ec_ruc(ruc)),
    admin_email text not null,
    ruc_fingerprint text not null,
    email_fingerprint text not null,
    terms_document_id uuid references public.terms_documents(id),
    status text not null default 'pending'
        check (status in ('pending', 'consumed', 'expired', 'revoked')),
    expires_at timestamptz not null,
    consumed_auth_user_id uuid references auth.users(id) on delete set null,
    consumed_organization_id uuid references public.organizations(id) on delete set null,
    consumed_at timestamptz,
    ip_address text,
    user_agent text,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.trial_registration_requests enable row level security;
grant all on public.trial_registration_requests to service_role;

create index if not exists trial_registration_requests_pending_idx
    on public.trial_registration_requests(status, expires_at);
create index if not exists trial_registration_requests_ruc_fp_idx
    on public.trial_registration_requests(ruc_fingerprint, created_at desc);

drop trigger if exists update_trial_registration_requests_updated_at on public.trial_registration_requests;
create trigger update_trial_registration_requests_updated_at
    before update on public.trial_registration_requests
    for each row execute function public.update_updated_at();

create table if not exists public.trial_identity_registry (
    id uuid primary key default gen_random_uuid(),
    ruc_fingerprint text not null unique,
    email_fingerprint text not null,
    state text not null default 'reserved'
        check (state in ('reserved', 'consumed', 'blocked', 'admin_reactivated')),
    organization_id uuid references public.organizations(id) on delete set null,
    first_reserved_at timestamptz not null default now(),
    trial_started_at timestamptz,
    last_outcome text,
    admin_override_at timestamptz,
    admin_override_by uuid references auth.users(id) on delete set null,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.trial_identity_registry enable row level security;
grant all on public.trial_identity_registry to service_role;

create index if not exists trial_identity_registry_email_idx
    on public.trial_identity_registry(email_fingerprint);

drop trigger if exists update_trial_identity_registry_updated_at on public.trial_identity_registry;
create trigger update_trial_identity_registry_updated_at
    before update on public.trial_identity_registry
    for each row execute function public.update_updated_at();

create or replace function public.is_registered_auth_email(p_email text)
returns boolean
language sql
security definer
set search_path = public, auth
as $function$
    select case
        when auth.role() = 'service_role' then exists (
            select 1
            from auth.users
            where lower(email) = lower(trim(p_email))
        )
        else false
    end;
$function$;

revoke execute on function public.is_registered_auth_email(text) from public, anon, authenticated;
grant execute on function public.is_registered_auth_email(text) to service_role;

create table if not exists public.legal_acceptances (
    id uuid primary key default gen_random_uuid(),
    terms_document_id uuid not null references public.terms_documents(id),
    user_id uuid references auth.users(id) on delete set null,
    organization_id uuid references public.organizations(id) on delete set null,
    source text not null check (source in ('trial_signup', 'checkout', 'account')),
    source_reference text,
    purpose text not null,
    accepted_at timestamptz not null default now(),
    ip_address text,
    user_agent text,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

alter table public.legal_acceptances enable row level security;
grant all on public.legal_acceptances to service_role;

create index if not exists legal_acceptances_org_idx
    on public.legal_acceptances(organization_id, accepted_at desc);

-- A dedicated version avoids changing the legal document used by legacy
-- prepaid checkouts. Legal review remains a production rollout gate.
insert into public.terms_documents (
    code, version, title, content_md, status, effective_at, metadata
)
values (
    'SL-LEGAL-TRIAL',
    '1.0',
    'Términos de la prueba gratuita SimpliaLeads',
    E'# Prueba gratuita SimpliaLeads\n\n'
    || E'1. El registro reserva una única prueba gratuita por RUC.\n'
    || E'2. El negocio dispone de 7 días para completar su onboarding. El tiempo de espera atribuible a la activación técnica de Simplia no consume ese plazo.\n'
    || E'3. La prueba dura 120 horas desde que el dashboard queda técnicamente activo.\n'
    || E'4. No se solicita tarjeta para iniciar. El negocio puede elegir y pagar un plan en cualquier momento.\n'
    || E'5. Al vencer la prueba, el dashboard se bloquea y existe una ventana de 25 horas para iniciar el pago. Un comprobante enviado a revisión pausa la eliminación.\n'
    || E'6. Si no existe pago o revisión vigente, Simplia eliminará la cuenta operativa y conservará únicamente identificadores pseudonimizados para impedir pruebas repetidas y los registros exigidos por obligaciones legales.\n'
    || E'7. Los datos se tratarán para prestar la prueba, activar integraciones, prevenir abuso, gestionar soporte y, si el negocio contrata, facturar el servicio.\n',
    'active',
    now(),
    '{"document_code":"SL-LEGAL-TRIAL","requires_legal_approval":true}'::jsonb
)
on conflict (code, version) do update
set title = excluded.title,
    content_md = excluded.content_md,
    status = excluded.status,
    effective_at = excluded.effective_at,
    metadata = excluded.metadata,
    updated_at = now();

-- ---------------------------------------------------------------------------
-- 3. Organization lifecycle and conversion checkout linkage
-- ---------------------------------------------------------------------------
create table if not exists public.organization_trials (
    organization_id uuid primary key references public.organizations(id) on delete cascade,
    registration_request_id uuid unique references public.trial_registration_requests(id) on delete set null,
    ruc text not null check (public.is_valid_ec_ruc(ruc)),
    ruc_fingerprint text not null,
    email_fingerprint text not null,
    status text not null default 'onboarding'
        check (status in (
            'onboarding',
            'activation_pending',
            'trial_active',
            'payment_due',
            'payment_review',
            'converted',
            'expired',
            'cleanup_pending'
        )),
    onboarding_started_at timestamptz,
    onboarding_due_at timestamptz,
    activation_requested_at timestamptz,
    trial_started_at timestamptz,
    trial_ends_at timestamptz,
    payment_grace_ends_at timestamptz,
    converted_at timestamptz,
    cleanup_started_at timestamptz,
    extended_at timestamptz,
    extended_by uuid references auth.users(id) on delete set null,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.organization_trials enable row level security;

drop policy if exists organization_trials_member_read on public.organization_trials;
create policy organization_trials_member_read on public.organization_trials
    for select to authenticated
    using (public.is_organization_member(organization_id) or public.check_is_platform_admin());

grant select on public.organization_trials to authenticated;
grant all on public.organization_trials to service_role;

create index if not exists organization_trials_status_due_idx
    on public.organization_trials(status, onboarding_due_at, payment_grace_ends_at);

drop trigger if exists update_organization_trials_updated_at on public.organization_trials;
create trigger update_organization_trials_updated_at
    before update on public.organization_trials
    for each row execute function public.update_updated_at();

create or replace function public.enforce_trial_customer_conversion()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
    if exists (
        select 1
        from public.organization_trials t
        where t.organization_id = new.organization_id
          and t.status <> 'converted'
    ) then
        raise exception 'Una prueba no convertida no puede tener suscripción ni perfil fiscal.';
    end if;
    return new;
end;
$function$;

drop trigger if exists organization_subscriptions_require_trial_conversion
    on public.organization_subscriptions;
create constraint trigger organization_subscriptions_require_trial_conversion
    after insert or update on public.organization_subscriptions
    deferrable initially deferred
    for each row execute function public.enforce_trial_customer_conversion();

drop trigger if exists organization_billing_profiles_require_trial_conversion
    on public.organization_billing_profiles;
create constraint trigger organization_billing_profiles_require_trial_conversion
    after insert or update on public.organization_billing_profiles
    deferrable initially deferred
    for each row execute function public.enforce_trial_customer_conversion();

revoke execute on function public.enforce_trial_customer_conversion()
    from public, anon, authenticated;
grant execute on function public.enforce_trial_customer_conversion()
    to service_role;

create table if not exists public.trial_cleanup_events (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid,
    ruc_fingerprint text not null,
    email_fingerprint text not null,
    outcome text not null,
    details jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

alter table public.trial_cleanup_events enable row level security;
grant all on public.trial_cleanup_events to service_role;

create table if not exists public.trial_lifecycle_events (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid references public.organizations(id) on delete set null,
    checkout_intent_id uuid references public.checkout_intents(id) on delete set null,
    identity_fingerprint text,
    event_name text not null,
    occurred_at timestamptz not null default now(),
    details jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

alter table public.trial_lifecycle_events enable row level security;
grant all on public.trial_lifecycle_events to service_role;
create index if not exists trial_lifecycle_events_name_date_idx
    on public.trial_lifecycle_events(event_name, occurred_at desc);
create index if not exists trial_lifecycle_events_org_date_idx
    on public.trial_lifecycle_events(organization_id, occurred_at desc);

alter table public.checkout_intents
    add column if not exists checkout_kind text not null default 'legacy_prepaid_signup'
        check (checkout_kind in ('legacy_prepaid_signup', 'trial_conversion')),
    add column if not exists organization_id uuid references public.organizations(id) on delete set null;

create index if not exists checkout_intents_trial_org_idx
    on public.checkout_intents(organization_id, created_at desc)
    where checkout_kind = 'trial_conversion';

-- ---------------------------------------------------------------------------
-- 4. Central server-side access state
-- ---------------------------------------------------------------------------
create or replace function public.get_my_access_state()
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
    v_user_id uuid := auth.uid();
    v_org_id uuid;
    v_email text;
    v_org_name text;
    v_sub public.organization_subscriptions%rowtype;
    v_trial public.organization_trials%rowtype;
    v_confirmed_at timestamptz;
    v_onboarding_hours integer := 168;
    v_payment_grace_hours integer := 25;
    v_payment_review boolean := false;
    v_resolved_status text;
    v_access_allowed boolean := false;
    v_cleanup_eligible boolean := false;
    v_now timestamptz := now();
begin
    if v_user_id is null then
        raise exception 'No autenticado.';
    end if;

    select up.current_organization_id, au.email, au.email_confirmed_at
    into v_org_id, v_email, v_confirmed_at
    from public.user_profiles up
    join auth.users au on au.id = up.id
    where up.id = v_user_id;

    if v_org_id is null then
        return jsonb_build_object(
            'status', 'canceled',
            'accessAllowed', false,
            'organizationId', null,
            'adminEmail', coalesce(v_email, '')
        );
    end if;

    if not public.is_organization_member(v_org_id) and not public.check_is_platform_admin() then
        raise exception 'No perteneces a esta organización.';
    end if;

    select name into v_org_name from public.organizations where id = v_org_id;

    select * into v_sub
    from public.organization_subscriptions
    where organization_id = v_org_id;

    if v_sub.id is not null then
        v_resolved_status := v_sub.status;
        v_access_allowed := v_sub.status in ('active', 'past_due');
        return jsonb_build_object(
            'status', v_resolved_status,
            'accessAllowed', v_access_allowed,
            'organizationId', v_org_id,
            'businessName', v_org_name,
            'adminEmail', coalesce(v_email, ''),
            'subscriptionStatus', v_sub.status,
            'onboardingDueAt', null,
            'trialStartedAt', null,
            'trialEndsAt', null,
            'paymentGraceEndsAt', null,
            'cleanupEligible', false
        );
    end if;

    select * into v_trial
    from public.organization_trials
    where organization_id = v_org_id
    for update;

    if v_trial.organization_id is null then
        return jsonb_build_object(
            'status', 'canceled',
            'accessAllowed', false,
            'organizationId', v_org_id,
            'businessName', v_org_name,
            'adminEmail', coalesce(v_email, ''),
            'cleanupEligible', false
        );
    end if;

    select coalesce((value ->> 'onboarding_hours')::integer, 168),
           coalesce((value ->> 'payment_grace_hours')::integer, 25)
    into v_onboarding_hours, v_payment_grace_hours
    from public.billing_settings
    where key = 'free_trial';

    if v_trial.onboarding_started_at is null and v_confirmed_at is not null then
        update public.organization_trials
        set onboarding_started_at = v_confirmed_at,
            onboarding_due_at = v_confirmed_at + make_interval(hours => v_onboarding_hours)
        where organization_id = v_org_id
        returning * into v_trial;

        insert into public.trial_lifecycle_events (
            organization_id, identity_fingerprint, event_name, occurred_at, details
        )
        select
            v_org_id,
            v_trial.ruc_fingerprint,
            'onboarding_started',
            v_confirmed_at,
            jsonb_build_object('onboarding_due_at', v_trial.onboarding_due_at)
        where not exists (
            select 1 from public.trial_lifecycle_events
            where organization_id = v_org_id and event_name = 'onboarding_started'
        );
    end if;

    select exists (
        select 1
        from public.checkout_intents c
        join public.payment_intents p on p.checkout_intent_id = c.id
        where c.organization_id = v_org_id
          and c.checkout_kind = 'trial_conversion'
          and p.status = 'pending_review'
    ) into v_payment_review;

    if v_trial.trial_started_at is not null and v_trial.trial_ends_at > v_now then
        v_resolved_status := 'trial_active';
        v_access_allowed := true;
    elsif v_payment_review then
        v_resolved_status := 'payment_review';
        v_access_allowed := false;
    elsif v_trial.trial_started_at is not null then
        v_resolved_status := 'payment_due';
        v_access_allowed := false;
        v_cleanup_eligible := v_trial.payment_grace_ends_at is not null
            and v_trial.payment_grace_ends_at <= v_now;
    elsif v_trial.activation_requested_at is not null then
        v_resolved_status := 'activation_pending';
        v_access_allowed := true;
    elsif v_trial.onboarding_due_at is not null and v_trial.onboarding_due_at <= v_now then
        v_resolved_status := 'onboarding';
        v_access_allowed := false;
        v_cleanup_eligible := true;
    else
        v_resolved_status := 'onboarding';
        v_access_allowed := true;
    end if;

    update public.organization_trials
    set status = case
        when v_resolved_status = 'payment_review' then 'payment_review'
        when v_resolved_status = 'trial_active' then 'trial_active'
        when v_resolved_status = 'payment_due' and v_cleanup_eligible then 'expired'
        when v_resolved_status = 'payment_due' then 'payment_due'
        when v_resolved_status = 'activation_pending' then 'activation_pending'
        else 'onboarding'
    end
    where organization_id = v_org_id
      and status not in ('converted', 'cleanup_pending');

    return jsonb_build_object(
        'status', v_resolved_status,
        'accessAllowed', v_access_allowed,
        'organizationId', v_org_id,
        'businessName', v_org_name,
        'ruc', v_trial.ruc,
        'adminEmail', coalesce(v_email, ''),
        'subscriptionStatus', null,
        'onboardingStartedAt', v_trial.onboarding_started_at,
        'onboardingDueAt', v_trial.onboarding_due_at,
        'activationRequestedAt', v_trial.activation_requested_at,
        'trialStartedAt', v_trial.trial_started_at,
        'trialEndsAt', v_trial.trial_ends_at,
        'paymentGraceEndsAt', coalesce(
            v_trial.payment_grace_ends_at,
            case
                when v_trial.trial_started_at is not null
                    then v_trial.trial_ends_at + make_interval(hours => v_payment_grace_hours)
                else null
            end
        ),
        'paymentUnderReview', v_payment_review,
        'cleanupEligible', v_cleanup_eligible
    );
end;
$function$;

revoke execute on function public.get_my_access_state() from public, anon;
grant execute on function public.get_my_access_state() to authenticated, service_role;

create or replace function public.organization_has_operational_access(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $function$
    select p_organization_id is not null
       and (
            exists (
                select 1
                from public.organization_subscriptions s
                where s.organization_id = p_organization_id
                  and s.status in ('active', 'past_due')
            )
            or exists (
                select 1
                from public.organization_trials t
                where t.organization_id = p_organization_id
                  and t.status not in ('converted', 'cleanup_pending')
                  and t.trial_started_at is not null
                  and t.trial_ends_at > now()
            )
       );
$function$;

revoke execute on function public.organization_has_operational_access(uuid)
    from public, anon, authenticated;
grant execute on function public.organization_has_operational_access(uuid)
    to service_role;

-- cw.* policies all pass through this helper. Membership alone is not enough
-- for a suspended customer or an expired trial; platform-admin view-as keeps
-- its exact-account override for support operations.
create or replace function public.is_member_of_chatwoot_account(p_chatwoot_account_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $function$
    select p_chatwoot_account_id is not null
        and (
            case
                when public.check_is_platform_admin()
                     and nullif(current_setting('request.headers', true)::jsonb ->> 'x-admin-view-account', '') is not null
                then p_chatwoot_account_id = (current_setting('request.headers', true)::jsonb ->> 'x-admin-view-account')::bigint
                else
                    public.check_is_platform_admin()
                    or exists (
                        select 1
                        from public.organization_chatwoot_accounts oca
                        where oca.chatwoot_account_id = p_chatwoot_account_id
                          and public.is_organization_member(oca.organization_id)
                          and public.organization_has_operational_access(oca.organization_id)
                    )
            end
        );
$function$;

revoke execute on function public.is_member_of_chatwoot_account(bigint)
    from public, anon;
grant execute on function public.is_member_of_chatwoot_account(bigint)
    to authenticated, service_role;

comment on function public.is_member_of_chatwoot_account(bigint) is
    'Tenant and lifecycle choke point for cw.* RLS. Members need active/past_due paid access or an unexpired trial; platform-admin view-as remains scoped to the exact requested Chatwoot account.';

create or replace function public.mark_trial_activation_requested(p_organization_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
    v_trial public.organization_trials%rowtype;
begin
    if auth.role() <> 'service_role' and not public.is_organization_member(p_organization_id) then
        raise exception 'No autorizado.';
    end if;

    select * into v_trial
    from public.organization_trials
    where organization_id = p_organization_id
    for update;

    if v_trial.organization_id is null then
        return jsonb_build_object('isTrial', false);
    end if;
    if v_trial.onboarding_due_at is not null
       and v_trial.onboarding_due_at <= now()
       and v_trial.activation_requested_at is null then
        raise exception 'El plazo de onboarding venció. Contacta a Simplia.';
    end if;

    update public.organization_trials
    set status = 'activation_pending',
        activation_requested_at = coalesce(activation_requested_at, now())
    where organization_id = p_organization_id
    returning * into v_trial;

    insert into public.trial_lifecycle_events (
        organization_id, identity_fingerprint, event_name, occurred_at
    )
    select
        p_organization_id,
        v_trial.ruc_fingerprint,
        'activation_requested',
        v_trial.activation_requested_at
    where not exists (
        select 1 from public.trial_lifecycle_events
        where organization_id = p_organization_id and event_name = 'activation_requested'
    );

    return jsonb_build_object(
        'isTrial', true,
        'activationRequestedAt', v_trial.activation_requested_at
    );
end;
$function$;

revoke execute on function public.mark_trial_activation_requested(uuid) from public, anon, authenticated;
grant execute on function public.mark_trial_activation_requested(uuid) to service_role;

create or replace function public.start_organization_trial(p_organization_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
    v_trial public.organization_trials%rowtype;
    v_trial_hours integer := 120;
    v_grace_hours integer := 25;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Solo service_role puede iniciar una prueba.';
    end if;

    select * into v_trial
    from public.organization_trials
    where organization_id = p_organization_id
    for update;

    if v_trial.organization_id is null then
        return jsonb_build_object('isTrial', false);
    end if;
    if v_trial.status = 'converted' then
        return jsonb_build_object('isTrial', true, 'converted', true);
    end if;
    if v_trial.activation_requested_at is null then
        raise exception 'El negocio todavía no solicitó activación.';
    end if;

    select coalesce((value ->> 'trial_hours')::integer, 120),
           coalesce((value ->> 'payment_grace_hours')::integer, 25)
    into v_trial_hours, v_grace_hours
    from public.billing_settings
    where key = 'free_trial';

    update public.organization_trials
    set status = 'trial_active',
        trial_started_at = coalesce(trial_started_at, now()),
        trial_ends_at = coalesce(trial_ends_at, now() + make_interval(hours => v_trial_hours)),
        payment_grace_ends_at = coalesce(
            payment_grace_ends_at,
            now() + make_interval(hours => v_trial_hours + v_grace_hours)
        )
    where organization_id = p_organization_id
    returning * into v_trial;

    update public.trial_identity_registry
    set state = 'consumed',
        organization_id = p_organization_id,
        trial_started_at = coalesce(trial_started_at, v_trial.trial_started_at),
        last_outcome = 'trial_started'
    where ruc_fingerprint = v_trial.ruc_fingerprint;

    insert into public.trial_lifecycle_events (
        organization_id, identity_fingerprint, event_name, occurred_at, details
    )
    select
        p_organization_id,
        v_trial.ruc_fingerprint,
        'trial_started',
        v_trial.trial_started_at,
        jsonb_build_object(
            'trial_ends_at', v_trial.trial_ends_at,
            'payment_grace_ends_at', v_trial.payment_grace_ends_at
        )
    where not exists (
        select 1 from public.trial_lifecycle_events
        where organization_id = p_organization_id and event_name = 'trial_started'
    );

    return jsonb_build_object(
        'isTrial', true,
        'trialStartedAt', v_trial.trial_started_at,
        'trialEndsAt', v_trial.trial_ends_at,
        'paymentGraceEndsAt', v_trial.payment_grace_ends_at
    );
end;
$function$;

revoke execute on function public.start_organization_trial(uuid) from public, anon, authenticated;
grant execute on function public.start_organization_trial(uuid) to service_role;

create or replace function public.extend_trial_payment_grace(
    p_organization_id uuid,
    p_reason text default 'payment_retry'
)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $function$
declare
    v_hours integer := 25;
    v_until timestamptz;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Solo service_role puede extender la gracia.';
    end if;
    select coalesce((value ->> 'payment_grace_hours')::integer, 25)
    into v_hours from public.billing_settings where key = 'free_trial';

    update public.organization_trials
    set status = 'payment_due',
        payment_grace_ends_at = greatest(
            now(),
            coalesce(trial_ends_at, now())
        ) + make_interval(hours => v_hours),
        metadata = metadata || jsonb_build_object(
            'last_grace_extension_reason', coalesce(p_reason, 'payment_retry'),
            'last_grace_extension_at', now()
        )
    where organization_id = p_organization_id
      and status <> 'converted'
    returning payment_grace_ends_at into v_until;
    return v_until;
end;
$function$;

revoke execute on function public.extend_trial_payment_grace(uuid, text) from public, anon, authenticated;
grant execute on function public.extend_trial_payment_grace(uuid, text) to service_role;

create or replace function public.submit_trial_payment_for_review(
    p_checkout_id uuid,
    p_payment_intent_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
declare
    v_checkout public.checkout_intents%rowtype;
    v_trial public.organization_trials%rowtype;
    v_payment public.payment_intents%rowtype;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Solo service_role puede proteger una revisión.';
    end if;

    select * into v_checkout
    from public.checkout_intents
    where id = p_checkout_id
      and checkout_kind = 'trial_conversion';
    if v_checkout.id is null or v_checkout.organization_id is null then
        raise exception 'El checkout de conversión no existe.';
    end if;

    select * into v_trial
    from public.organization_trials
    where organization_id = v_checkout.organization_id
    for update;
    if v_trial.organization_id is null
       or v_trial.status in ('converted', 'cleanup_pending') then
        raise exception 'La prueba ya no admite enviar un pago a revisión.';
    end if;

    select * into v_payment
    from public.payment_intents
    where id = p_payment_intent_id
      and checkout_intent_id = p_checkout_id
    for update;
    if v_payment.id is null or v_payment.status <> 'proof_uploaded' then
        raise exception 'El pago no tiene un comprobante listo para revisión.';
    end if;

    update public.payment_proofs
    set status = 'under_review',
        organization_id = v_checkout.organization_id
    where payment_intent_id = v_payment.id
      and status = 'uploaded';
    update public.payment_intents
    set status = 'pending_review',
        organization_id = v_checkout.organization_id
    where id = v_payment.id;
    update public.checkout_intents
    set status = 'pending_review'
    where id = v_checkout.id;
    update public.organization_trials
    set status = 'payment_review'
    where organization_id = v_checkout.organization_id;

    insert into public.trial_lifecycle_events (
        organization_id, checkout_intent_id, identity_fingerprint, event_name, details
    )
    values (
        v_checkout.organization_id,
        v_checkout.id,
        v_trial.ruc_fingerprint,
        'payment_submitted_for_review',
        jsonb_build_object('payment_provider', v_payment.provider)
    );
    return true;
end;
$function$;

revoke execute on function public.submit_trial_payment_for_review(uuid, uuid)
    from public, anon, authenticated;
grant execute on function public.submit_trial_payment_for_review(uuid, uuid)
    to service_role;

-- ---------------------------------------------------------------------------
-- 5. Atomic conversion: approved trial checkout -> paid customer
-- ---------------------------------------------------------------------------
create or replace function public.convert_trial_checkout_after_payment(p_checkout_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
    v_checkout public.checkout_intents%rowtype;
    v_payment public.payment_intents%rowtype;
    v_trial public.organization_trials%rowtype;
    v_owner_user_id uuid;
    v_renewal_interval interval;
    v_approved_at timestamptz;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Solo service_role puede convertir una prueba.';
    end if;

    select * into v_checkout
    from public.checkout_intents
    where id = p_checkout_id
    for update;

    if v_checkout.id is null
       or v_checkout.checkout_kind <> 'trial_conversion'
       or v_checkout.organization_id is null then
        raise exception 'El checkout no es una conversión de prueba válida.';
    end if;

    select * into v_payment
    from public.payment_intents
    where checkout_intent_id = v_checkout.id
      and status = 'approved'
    order by approved_at desc nulls last, created_at desc
    limit 1;

    if v_payment.id is null then
        raise exception 'La conversión requiere un pago aprobado.';
    end if;

    select * into v_trial
    from public.organization_trials
    where organization_id = v_checkout.organization_id
    for update;

    if v_trial.organization_id is null then
        raise exception 'La organización no tiene una prueba asociada.';
    end if;

    if exists (
        select 1 from public.organization_subscriptions
        where organization_id = v_checkout.organization_id
    ) then
        if v_trial.status <> 'converted' then
            raise exception 'Estado inconsistente: existe una suscripción sin conversión de prueba.';
        end if;
        return jsonb_build_object(
            'converted', true,
            'organizationId', v_checkout.organization_id,
            'idempotent', true
        );
    end if;

    select om.user_id into v_owner_user_id
    from public.organization_members om
    where om.organization_id = v_checkout.organization_id
      and om.status = 'active'
    order by case when om.role = 'company_owner' then 0 else 1 end, om.created_at
    limit 1;

    v_approved_at := coalesce(v_payment.approved_at, now());
    v_renewal_interval := case
        when v_checkout.billing_cycle = 'annual' then interval '1 year'
        else interval '1 month'
    end;

    insert into public.organization_billing_profiles (
        organization_id, ruc, razon_social, direccion, telefono, billing_email
    )
    values (
        v_checkout.organization_id,
        v_checkout.ruc,
        v_checkout.razon_social,
        nullif(trim(coalesce(v_checkout.direccion, '')), ''),
        nullif(trim(coalesce(v_checkout.telefono, '')), ''),
        coalesce(nullif(trim(coalesce(v_checkout.billing_email, '')), ''), v_checkout.admin_email)
    )
    on conflict (organization_id) do update
    set ruc = excluded.ruc,
        razon_social = excluded.razon_social,
        direccion = excluded.direccion,
        telefono = excluded.telefono,
        billing_email = excluded.billing_email,
        updated_at = now();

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
        v_checkout.organization_id,
        v_checkout.plan_id,
        'active',
        v_approved_at,
        v_approved_at,
        v_approved_at + v_renewal_interval,
        v_checkout.billing_cycle,
        v_checkout.id,
        v_approved_at,
        v_checkout.discount_snapshot,
        jsonb_strip_nulls(jsonb_build_object(
            'acquisition', 'free_trial',
            'trial_started_at', v_trial.trial_started_at,
            'trial_ends_at', v_trial.trial_ends_at,
            'onboarding_fee_option', v_checkout.onboarding_fee_option_code,
            'checkout_total_amount_usd', v_checkout.total_amount_usd,
            'checkout_currency', v_checkout.currency
        ))
    );

    update public.organization_trials
    set status = 'converted',
        converted_at = v_approved_at
    where organization_id = v_checkout.organization_id;

    update public.checkout_intents
    set status = 'converted',
        converted_auth_user_id = v_owner_user_id,
        converted_organization_id = v_checkout.organization_id,
        converted_at = v_approved_at
    where id = v_checkout.id;

    update public.payment_intents
    set organization_id = v_checkout.organization_id
    where checkout_intent_id = v_checkout.id;

    update public.payment_proofs
    set organization_id = v_checkout.organization_id
    where checkout_intent_id = v_checkout.id;

    update public.terms_acceptances
    set user_id = coalesce(user_id, v_owner_user_id),
        organization_id = v_checkout.organization_id
    where checkout_intent_id = v_checkout.id;

    update public.tax_documents
    set organization_id = v_checkout.organization_id
    where checkout_intent_id = v_checkout.id;

    update public.trial_identity_registry
    set state = 'consumed',
        organization_id = v_checkout.organization_id,
        last_outcome = 'converted_to_paid'
    where ruc_fingerprint = v_trial.ruc_fingerprint;

    insert into public.trial_lifecycle_events (
        organization_id,
        checkout_intent_id,
        identity_fingerprint,
        event_name,
        occurred_at,
        details
    )
    values (
        v_checkout.organization_id,
        v_checkout.id,
        v_trial.ruc_fingerprint,
        'converted_to_paid',
        v_approved_at,
        jsonb_build_object(
            'payment_provider', v_payment.provider,
            'billing_cycle', v_checkout.billing_cycle,
            'plan_code', v_checkout.plan_code_snapshot
        )
    );

    return jsonb_build_object(
        'converted', true,
        'organizationId', v_checkout.organization_id,
        'approvedAt', v_approved_at
    );
end;
$function$;

revoke execute on function public.convert_trial_checkout_after_payment(uuid) from public, anon, authenticated;
grant execute on function public.convert_trial_checkout_after_payment(uuid) to service_role;

create or replace function public.approve_trial_conversion_payment(
    p_payment_intent_id uuid,
    p_source text default 'manual_review',
    p_reviewer_user_id uuid default null,
    p_visible_comment text default null,
    p_internal_comment text default null,
    p_provider_patch jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
    v_payment public.payment_intents%rowtype;
    v_checkout public.checkout_intents%rowtype;
    v_trial_lock public.organization_trials%rowtype;
    v_conversion jsonb;
    v_approved_at timestamptz;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Solo service_role puede aprobar una conversión.';
    end if;

    select * into v_payment
    from public.payment_intents
    where id = p_payment_intent_id;

    if v_payment.id is null then
        raise exception 'El pago no existe.';
    end if;

    select * into v_checkout
    from public.checkout_intents
    where id = v_payment.checkout_intent_id;

    if v_checkout.id is null
       or v_checkout.checkout_kind <> 'trial_conversion'
       or v_checkout.organization_id is null then
        raise exception 'El pago no corresponde a una conversión de prueba.';
    end if;

    -- Same first lock as cleanup/payment-review. Whichever transaction wins
    -- decides safely whether the account converts or is purged.
    select * into v_trial_lock
    from public.organization_trials
    where organization_id = v_checkout.organization_id
    for update;
    if v_trial_lock.organization_id is null or v_trial_lock.status = 'cleanup_pending' then
        raise exception 'La prueba ya entró en limpieza y no admite este pago.';
    end if;
    if v_trial_lock.status = 'converted' then
        if v_payment.status = 'approved'
           and exists (
               select 1
               from public.organization_subscriptions s
               where s.organization_id = v_checkout.organization_id
                 and s.source_checkout_intent_id = v_checkout.id
           ) then
            return jsonb_build_object(
                'converted', true,
                'organizationId', v_checkout.organization_id,
                'paymentIntentId', v_payment.id,
                'approvedAt', v_payment.approved_at,
                'idempotent', true
            );
        end if;
        raise exception 'La prueba ya fue convertida con otro pago.';
    end if;

    select * into v_checkout
    from public.checkout_intents
    where id = v_checkout.id
    for update;
    select * into v_payment
    from public.payment_intents
    where id = p_payment_intent_id
    for update;

    v_approved_at := coalesce(v_payment.approved_at, now());

    update public.payment_intents
    set status = 'approved',
        approved_at = v_approved_at,
        rejected_at = null,
        organization_id = v_checkout.organization_id,
        external_transaction_id = coalesce(
            nullif(p_provider_patch ->> 'external_transaction_id', ''),
            external_transaction_id
        ),
        metadata = case
            when p_provider_patch ? 'metadata'
                then coalesce(p_provider_patch -> 'metadata', '{}'::jsonb)
            else metadata
        end
    where id = v_payment.id;

    update public.checkout_intents
    set status = 'approved'
    where id = v_checkout.id;

    if not exists (
        select 1 from public.payment_reviews
        where payment_intent_id = v_payment.id
          and review_status = 'approved'
    ) then
        insert into public.payment_reviews (
            payment_intent_id,
            checkout_intent_id,
            reviewed_by,
            review_status,
            internal_comment,
            visible_comment,
            metadata
        )
        values (
            v_payment.id,
            v_checkout.id,
            p_reviewer_user_id,
            'approved',
            nullif(p_internal_comment, ''),
            nullif(p_visible_comment, ''),
            jsonb_build_object('source', coalesce(p_source, 'manual_review'))
        );
    end if;

    update public.payment_proofs
    set status = 'approved',
        organization_id = v_checkout.organization_id
    where payment_intent_id = v_payment.id;

    if not exists (
        select 1 from public.tax_documents
        where payment_intent_id = v_payment.id
    ) then
        insert into public.tax_documents (
            checkout_intent_id,
            payment_intent_id,
            organization_id,
            status,
            customer_ruc,
            customer_name,
            customer_email,
            customer_address,
            concept,
            subtotal_usd,
            tax_usd,
            total_usd,
            metadata
        )
        values (
            v_checkout.id,
            v_payment.id,
            v_checkout.organization_id,
            'pending_issue',
            v_checkout.ruc,
            v_checkout.razon_social,
            coalesce(v_checkout.billing_email, v_checkout.admin_email),
            v_checkout.direccion,
            'Pago inicial SimpliaLeads - Plan ' || v_checkout.plan_name_snapshot,
            v_payment.amount_subtotal_usd,
            v_payment.tax_usd,
            v_payment.total_amount_usd,
            jsonb_build_object('source', coalesce(p_source, 'manual_review'))
        );
    end if;

    v_conversion := public.convert_trial_checkout_after_payment(v_checkout.id);
    return v_conversion || jsonb_build_object(
        'paymentIntentId', v_payment.id,
        'approvedAt', v_approved_at
    );
end;
$function$;

revoke execute on function public.approve_trial_conversion_payment(
    uuid, text, uuid, text, text, jsonb
) from public, anon, authenticated;
grant execute on function public.approve_trial_conversion_payment(
    uuid, text, uuid, text, text, jsonb
) to service_role;

-- ---------------------------------------------------------------------------
-- 6. Cleanup candidate selection. External/storage cleanup is performed by
--    cleanup-expired-trials before calling purge_organization_data.
-- ---------------------------------------------------------------------------
create or replace function public.list_trial_cleanup_candidates()
returns table (
    organization_id uuid,
    ruc_fingerprint text,
    email_fingerprint text,
    reason text
)
language plpgsql
security definer
set search_path = public, auth
as $function$
declare
    v_onboarding_hours integer := 168;
    v_unconfirmed_hours integer := 24;
begin
    select
        coalesce((value ->> 'onboarding_hours')::integer, 168),
        coalesce((value ->> 'unconfirmed_registration_hours')::integer, 24)
    into v_onboarding_hours, v_unconfirmed_hours
    from public.billing_settings
    where key = 'free_trial';

    -- Auth creates the temporary organization before email confirmation. Start
    -- the seven-day clock from GoTrue's confirmation timestamp even if the
    -- person never opens the application after confirming.
    with initialized as (
        update public.organization_trials t
        set onboarding_started_at = au.email_confirmed_at,
            onboarding_due_at = au.email_confirmed_at
                + make_interval(hours => v_onboarding_hours)
        from public.organizations o
        join auth.users au on au.id = o.created_by
        where o.id = t.organization_id
          and t.onboarding_started_at is null
          and au.email_confirmed_at is not null
        returning
            t.organization_id,
            t.ruc_fingerprint,
            t.onboarding_started_at,
            t.onboarding_due_at
    )
    insert into public.trial_lifecycle_events (
        organization_id,
        identity_fingerprint,
        event_name,
        occurred_at,
        details
    )
    select
        i.organization_id,
        i.ruc_fingerprint,
        'onboarding_started',
        i.onboarding_started_at,
        jsonb_build_object('onboarding_due_at', i.onboarding_due_at)
    from initialized i
    where not exists (
        select 1
        from public.trial_lifecycle_events e
        where e.organization_id = i.organization_id
          and e.event_name = 'onboarding_started'
    );

    return query
    select
        t.organization_id,
        t.ruc_fingerprint,
        t.email_fingerprint,
        case
            when t.onboarding_started_at is null then 'registration_unconfirmed'
            when t.trial_started_at is null then 'onboarding_abandoned'
            else 'trial_unpaid'
        end
    from public.organization_trials t
    where t.status <> 'converted'
      and (
        t.status <> 'cleanup_pending'
        or t.cleanup_started_at <= now() - interval '15 minutes'
      )
      and (
        (
          t.onboarding_started_at is null
          and t.activation_requested_at is null
          and t.created_at + make_interval(hours => v_unconfirmed_hours) <= now()
        )
        or (
          t.onboarding_started_at is not null
          and t.trial_started_at is null
          and t.activation_requested_at is null
          and t.onboarding_due_at is not null
          and t.onboarding_due_at <= now()
        )
        or (
          t.trial_started_at is not null
          and t.payment_grace_ends_at is not null
          and t.payment_grace_ends_at <= now()
        )
      )
      and not exists (
        select 1
        from public.checkout_intents ci
        join public.payment_intents pi on pi.checkout_intent_id = ci.id
        where ci.organization_id = t.organization_id
          and ci.checkout_kind = 'trial_conversion'
          and pi.status in ('approved', 'pending_review')
      );
end;
$function$;

revoke execute on function public.list_trial_cleanup_candidates() from public, anon, authenticated;
grant execute on function public.list_trial_cleanup_candidates() to service_role;

create or replace function public.mark_trial_cleanup_pending(
    p_organization_id uuid,
    p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
declare
    v_updated integer;
    v_trial public.organization_trials%rowtype;
    v_confirmed_at timestamptz;
    v_onboarding_hours integer := 168;
    v_unconfirmed_hours integer := 24;
    v_eligible boolean := false;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Solo service_role puede iniciar el purgado.';
    end if;
    select * into v_trial
    from public.organization_trials
    where organization_id = p_organization_id
    for update;

    if v_trial.organization_id is null or v_trial.status = 'converted' then
        return false;
    end if;

    select
        coalesce((value ->> 'onboarding_hours')::integer, 168),
        coalesce((value ->> 'unconfirmed_registration_hours')::integer, 24)
    into v_onboarding_hours, v_unconfirmed_hours
    from public.billing_settings
    where key = 'free_trial';

    if v_trial.onboarding_started_at is null then
        select au.email_confirmed_at
        into v_confirmed_at
        from public.organizations o
        join auth.users au on au.id = o.created_by
        where o.id = p_organization_id;

        if v_confirmed_at is not null then
            update public.organization_trials
            set onboarding_started_at = v_confirmed_at,
                onboarding_due_at = v_confirmed_at
                    + make_interval(hours => v_onboarding_hours)
            where organization_id = p_organization_id
            returning * into v_trial;
        end if;
    end if;

    v_eligible := coalesce(p_reason, '') = 'admin_purge'
        or v_trial.status = 'cleanup_pending'
        or (
            v_trial.onboarding_started_at is null
            and v_trial.activation_requested_at is null
            and v_trial.created_at + make_interval(hours => v_unconfirmed_hours) <= now()
        )
        or (
            v_trial.trial_started_at is not null
            and v_trial.payment_grace_ends_at is not null
            and v_trial.payment_grace_ends_at <= now()
        )
        or (
            v_trial.trial_started_at is null
            and v_trial.activation_requested_at is null
            and v_trial.onboarding_due_at is not null
            and v_trial.onboarding_due_at <= now()
        );
    if not v_eligible then
        return false;
    end if;

    if exists (
        select 1
        from public.checkout_intents ci
        join public.payment_intents pi on pi.checkout_intent_id = ci.id
        where ci.organization_id = p_organization_id
          and ci.checkout_kind = 'trial_conversion'
          and pi.status in ('approved', 'pending_review')
    ) then
        return false;
    end if;

    update public.organization_trials
    set status = 'cleanup_pending',
        cleanup_started_at = coalesce(cleanup_started_at, now()),
        metadata = metadata || jsonb_build_object('cleanup_reason', p_reason)
    where organization_id = p_organization_id
      and status <> 'converted';
    get diagnostics v_updated = row_count;
    return v_updated = 1;
end;
$function$;

revoke execute on function public.mark_trial_cleanup_pending(uuid, text) from public, anon, authenticated;
grant execute on function public.mark_trial_cleanup_pending(uuid, text) to service_role;

-- New n8n writes must always be attributable to both the tenant and its BRE
-- project. NOT VALID keeps pre-existing legacy orphans from blocking the
-- additive migration; the cleanup audit can remediate them before VALIDATE.
do $constraints$
declare
    v_table text;
    v_constraint text;
begin
    foreach v_table in array array[
        'n8n_error_logs',
        'n8n_chat_histories',
        'n8n_followups_sent',
        'scheduled_appointments'
    ] loop
        v_constraint := v_table || '_tenant_linkage_required';
        if not exists (
            select 1
            from pg_constraint
            where conrelid = format('public.%I', v_table)::regclass
              and conname = v_constraint
        ) then
            execute format(
                'alter table public.%I add constraint %I check (organization_id is not null and bre_project_id is not null) not valid',
                v_table,
                v_constraint
            );
        end if;
    end loop;
end;
$constraints$;

-- Replace the generic tenant purge so live n8n data is removed before BRE
-- projects cascade and attempt to null their linkage.
create or replace function public.purge_organization_data(p_organization_id uuid)
returns text[]
language plpgsql
security definer
set search_path = public, cw, bre
as $function$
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

    delete from public.n8n_error_logs
    where organization_id = p_organization_id
       or bre_project_id in (select id from bre.projects where organization_id = p_organization_id);
    delete from public.n8n_chat_histories
    where organization_id = p_organization_id
       or bre_project_id in (select id from bre.projects where organization_id = p_organization_id);
    delete from public.n8n_followups_sent
    where organization_id = p_organization_id
       or bre_project_id in (select id from bre.projects where organization_id = p_organization_id);
    delete from public.scheduled_appointments
    where organization_id = p_organization_id
       or bre_project_id in (select id from bre.projects where organization_id = p_organization_id);

    if acc is not null then
    for r in
        select distinct c.table_name, c.column_name
        from information_schema.columns c
        join information_schema.tables t
          on t.table_schema = c.table_schema
         and t.table_name = c.table_name
        where c.table_schema = 'cw'
          and t.table_type = 'BASE TABLE'
          and c.column_name in ('chatwoot_account_id', 'account_id')
        loop
            execute format('delete from cw.%I where %I = $1', r.table_name, r.column_name) using acc;
        end loop;
    end if;

    for r in
        select distinct c.table_name
        from information_schema.columns c
        join information_schema.tables t
          on t.table_schema = c.table_schema
         and t.table_name = c.table_name
        where c.table_schema = 'cw'
          and t.table_type = 'BASE TABLE'
          and c.column_name = 'organization_id'
    loop
        execute format('delete from cw.%I where organization_id = $1', r.table_name) using p_organization_id;
    end loop;

    delete from vault.secrets where name like 'org:' || p_organization_id::text || ':%';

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

    delete from public.organizations where id = p_organization_id;
    return storage_paths;
end;
$function$;

revoke execute on function public.purge_organization_data(uuid) from public, anon, authenticated;
grant execute on function public.purge_organization_data(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 7. Self-signup provisioning: trial-token branch + untouched legacy branches
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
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
    trial_token text;
    trial_hash text;
    trial_request public.trial_registration_requests%rowtype;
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

    -- Team/invite flow remains available and does not require payment/trial.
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

    -- New free-trial acquisition branch.
    trial_token := trim(coalesce(new.raw_user_meta_data ->> 'trial_registration_token', ''));
    if trial_token <> '' then
        trial_hash := encode(extensions.digest(trial_token, 'sha256'), 'hex');
        select * into trial_request
        from public.trial_registration_requests
        where token_hash = trial_hash
        for update;

        if trial_request.id is null
           or trial_request.status <> 'pending'
           or trial_request.expires_at <= now() then
            raise exception 'La solicitud de prueba expiró o ya fue utilizada.';
        end if;
        if lower(coalesce(new.email, '')) <> lower(trial_request.admin_email) then
            raise exception 'El correo debe coincidir con la solicitud de prueba.';
        end if;

        org_name := trial_request.business_name;
        org_slug := concat(public.slugify(org_name), '-', left(new.id::text, 8));

        insert into public.organizations (name, slug, created_by, metadata)
        values (
            org_name,
            org_slug,
            new.id,
            jsonb_build_object(
                'acquisition', 'free_trial',
                'trial_registration_request_id', trial_request.id
            )
        )
        returning id into org_id;

        insert into public.user_profiles (
            id, email, display_name, role, current_organization_id, business_name
        )
        values (
            new.id,
            coalesce(new.email, ''),
            nullif(new.raw_user_meta_data ->> 'full_name', ''),
            'company_admin'::public.app_role,
            org_id,
            org_name
        );

        insert into public.organization_members (organization_id, user_id, role, status)
        values (org_id, new.id, 'company_owner'::public.app_role, 'active');

        insert into public.organization_trials (
            organization_id,
            registration_request_id,
            ruc,
            ruc_fingerprint,
            email_fingerprint,
            status
        )
        values (
            org_id,
            trial_request.id,
            trial_request.ruc,
            trial_request.ruc_fingerprint,
            trial_request.email_fingerprint,
            'onboarding'
        );

        update public.trial_registration_requests
        set status = 'consumed',
            consumed_auth_user_id = new.id,
            consumed_organization_id = org_id,
            consumed_at = now()
        where id = trial_request.id;

        update public.trial_identity_registry
        set state = 'reserved',
            organization_id = org_id,
            last_outcome = 'account_created'
        where ruc_fingerprint = trial_request.ruc_fingerprint;

        if trial_request.terms_document_id is not null then
            insert into public.legal_acceptances (
                terms_document_id,
                user_id,
                organization_id,
                source,
                source_reference,
                purpose,
                ip_address,
                user_agent,
                metadata
            )
            values (
                trial_request.terms_document_id,
                new.id,
                org_id,
                'trial_signup',
                trial_request.id::text,
                'free_trial_and_anti_abuse',
                trial_request.ip_address,
                trial_request.user_agent,
                '{"captured_before_auth_confirmation":true}'::jsonb
            );
        end if;

        update auth.users
        set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb)
            - 'trial_registration_token'
        where id = new.id;

        insert into public.trial_lifecycle_events (
            organization_id, identity_fingerprint, event_name, details
        )
        values (
            org_id,
            trial_request.ruc_fingerprint,
            'trial_account_created',
            jsonb_build_object('registration_request_id', trial_request.id)
        );
        return new;
    end if;

    -- Existing prepaid self-signup branch.
    checkout_token := trim(coalesce(new.raw_user_meta_data ->> 'checkout_token', ''));
    if checkout_token = '' then
        raise exception 'Debes iniciar una prueba gratuita o completar un pago aprobado antes de registrar tu cuenta.';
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
        update public.checkout_intents set status = 'expired' where id = checkout_row.id;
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
        id, email, display_name, role, current_organization_id, business_name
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

    update public.payment_intents set organization_id = org_id where checkout_intent_id = checkout_row.id;
    update public.payment_proofs set organization_id = org_id where checkout_intent_id = checkout_row.id;
    update public.terms_acceptances
    set user_id = new.id, organization_id = org_id
    where checkout_intent_id = checkout_row.id;
    update public.tax_documents
    set organization_id = org_id
    where checkout_intent_id = checkout_row.id and organization_id is null;
    update public.checkout_access_tokens
    set used_at = coalesce(used_at, now()),
        metadata = metadata || jsonb_build_object('converted_auth_user_id', new.id)
    where checkout_intent_id = checkout_row.id and used_at is null;
    return new;
end;
$function$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.handle_new_user() to service_role;
