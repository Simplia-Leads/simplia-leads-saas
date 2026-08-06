-- PR-2 (contract) of the ruc -> tax_id rename. Apply ONLY after
-- 20260807120000/130000/140000/160000 have been live in production for at
-- least 24h and verified via the manual E2E script in docs/business/
-- SL-PMO-012_Antiabuso_Prueba_Gratuita_Sin_Identificacion_Fiscal_v1.0.md.
--
-- THIS MIGRATION IS IRREVERSIBLE (drops columns with real data). Take a
-- manual backup / confirm the PITR window immediately before running it, and
-- never run it on a Friday. See docs/billing/FACTURACION_AL_CLIENTE.md and
-- the design doc's "expand/contract" section for the full rationale.
--
-- Do not open this file to fill in a TODO — it is COMPLETE and reviewed. Its
-- only precondition is "PR-1 has been live and stable for 24h+".

-- ============================================================
-- 1. Drop the coexistence triggers/functions (20260807120000).
-- ============================================================
drop trigger if exists sync_tax_id_organization_billing_profiles on public.organization_billing_profiles;
drop trigger if exists sync_tax_id_checkout_intents on public.checkout_intents;
drop trigger if exists sync_customer_tax_id_tax_documents on public.tax_documents;
drop function if exists public.sync_tax_id_legacy_ruc();
drop function if exists public.sync_customer_tax_id_legacy_ruc();

-- ============================================================
-- 2. Drop the legacy columns and make tax_id mandatory. Format validation
--    already moved to is_valid_tax_id (20260807120000) — NOT NULL is kept
--    (an invoice must always have a customer identity), only the old
--    is_valid_ec_ruc CHECK was replaced.
-- ============================================================
alter table public.organization_billing_profiles drop column if exists ruc;
alter table public.organization_billing_profiles alter column tax_id set not null;

alter table public.checkout_intents drop column if exists ruc;
alter table public.checkout_intents alter column tax_id set not null;

alter table public.tax_documents drop column if exists customer_ruc;

alter table public.trial_registration_requests drop column if exists ruc;
alter table public.trial_registration_requests drop column if exists ruc_fingerprint;

alter table public.organization_trials drop column if exists ruc;
alter table public.organization_trials drop column if exists ruc_fingerprint;

alter table public.trial_identity_registry drop column if exists ruc_fingerprint;

alter table public.trial_cleanup_events drop column if exists ruc_fingerprint;

-- ============================================================
-- 3. Redefine every function that referenced a dropped column. Bodies are
--    IDENTICAL to their last definition except for the substitutions noted
--    inline (ruc/ruc_fingerprint -> tax_id/tax_id_country/email_fingerprint).
--
--    Pre-flight audit performed against the LIVE database on 2026-08-06 via
--    pg_get_functiondef() over every public.* function (excluding
--    aggregates), grepping for bare `ruc` and `ruc_fingerprint` tokens. Two
--    functions were missing from the original redefinition list below and
--    are added here — both are triggers, not RPCs called from application
--    code, which is why they were easy to miss by reading only the
--    Edge Function call sites:
--      - handle_new_user(): the auth.users AFTER INSERT trigger. Runs on
--        EVERY signup (free trial AND paid conversion). Without this fix,
--        applying this migration would have broken every new registration
--        on the platform starting the instant it landed.
--      - audit_organization_billing_profile_change(): AFTER UPDATE trigger
--        on organization_billing_profiles. PL/pgSQL does not validate OLD/
--        NEW field references at CREATE time (they're resolved against the
--        live table shape at execution time), so this would have silently
--        started failing on the next billing-profile edit — including the
--        UPSERT inside convert_trial_checkout_after_payment() above.
-- ============================================================

-- handle_new_user(): free-trial branch stops writing organization_trials.ruc
-- /.ruc_fingerprint (dropped) and reads trial_registration_requests without
-- its own dropped ruc/ruc_fingerprint columns; the identity_registry lookup
-- and the lifecycle-event fingerprint key on email_fingerprint instead.
-- Prepaid branch seeds organization_billing_profiles with tax_id/
-- tax_id_country instead of the dropped ruc.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'public'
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
            email_fingerprint,
            status
        )
        values (
            org_id,
            trial_request.id,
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
        where email_fingerprint = trial_request.email_fingerprint;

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
            trial_request.email_fingerprint,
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
        organization_id, tax_id, tax_id_country, razon_social, direccion, telefono, billing_email
    )
    values (
        org_id,
        checkout_row.tax_id,
        checkout_row.tax_id_country,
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

-- audit_organization_billing_profile_change(): AFTER UPDATE trigger on
-- organization_billing_profiles. Watches tax_id + tax_id_country (both
-- fields of the identity that used to be the single `ruc` column) instead of
-- just ruc — a country-only change is now also audited, which the old
-- single-column version could never have captured anyway.
create or replace function public.audit_organization_billing_profile_change()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
    if old.tax_id is distinct from new.tax_id
        or old.tax_id_country is distinct from new.tax_id_country
        or old.razon_social is distinct from new.razon_social
        or old.direccion is distinct from new.direccion
        or old.telefono is distinct from new.telefono
        or old.billing_email is distinct from new.billing_email then
        insert into public.organization_billing_profile_audit (
            organization_id,
            changed_by,
            previous_values,
            new_values
        ) values (
            new.organization_id,
            auth.uid(),
            jsonb_build_object(
                'tax_id', old.tax_id,
                'tax_id_country', old.tax_id_country,
                'razon_social', old.razon_social,
                'direccion', old.direccion,
                'telefono', old.telefono,
                'billing_email', old.billing_email
            ),
            jsonb_build_object(
                'tax_id', new.tax_id,
                'tax_id_country', new.tax_id_country,
                'razon_social', new.razon_social,
                'direccion', new.direccion,
                'telefono', new.telefono,
                'billing_email', new.billing_email
            )
        );
    end if;
    return new;
end;
$function$;

-- get_my_access_state(): drops the 'ruc' key from the JSON payload (Checkout
-- Page no longer prefills a tax id from it — see CheckoutPage.tsx) and keys
-- the onboarding_started event on email_fingerprint.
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
            v_trial.email_fingerprint,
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

-- mark_trial_activation_requested(): identity_fingerprint now from email_fingerprint.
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
        v_trial.email_fingerprint,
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

-- start_organization_trial(): registry lookup/update now by email_fingerprint.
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
    where email_fingerprint = v_trial.email_fingerprint;

    insert into public.trial_lifecycle_events (
        organization_id, identity_fingerprint, event_name, occurred_at, details
    )
    select
        p_organization_id,
        v_trial.email_fingerprint,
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

-- submit_trial_payment_for_review(): identity_fingerprint from email_fingerprint.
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
        v_trial.email_fingerprint,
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

-- convert_trial_checkout_after_payment(): organization_billing_profiles now
-- gets tax_id/tax_id_country from the checkout row; identity registry keyed
-- on email_fingerprint.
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
        organization_id, tax_id, tax_id_country, razon_social, direccion, telefono, billing_email
    )
    values (
        v_checkout.organization_id,
        v_checkout.tax_id,
        v_checkout.tax_id_country,
        v_checkout.razon_social,
        nullif(trim(coalesce(v_checkout.direccion, '')), ''),
        nullif(trim(coalesce(v_checkout.telefono, '')), ''),
        coalesce(nullif(trim(coalesce(v_checkout.billing_email, '')), ''), v_checkout.admin_email)
    )
    on conflict (organization_id) do update
    set tax_id = excluded.tax_id,
        tax_id_country = excluded.tax_id_country,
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
    where email_fingerprint = v_trial.email_fingerprint;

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
        v_trial.email_fingerprint,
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

-- approve_trial_conversion_payment(): tax_documents insert now uses
-- customer_tax_id/customer_tax_id_country instead of customer_ruc.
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
            customer_tax_id,
            customer_tax_id_country,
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
            v_checkout.tax_id,
            v_checkout.tax_id_country,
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

-- list_trial_cleanup_candidates(): return signature drops ruc_fingerprint.
-- Postgres refuses `create or replace` when the OUT-parameter row type of a
-- RETURNS TABLE function changes shape (42P13) — an explicit drop is
-- required first. cleanup-expired-trials/index.ts was updated in this same
-- change set to stop reading candidate.ruc_fingerprint from the RPC result.
drop function if exists public.list_trial_cleanup_candidates();
create or replace function public.list_trial_cleanup_candidates()
returns table (
    organization_id uuid,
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
            t.email_fingerprint,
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
        i.email_fingerprint,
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

-- mark_trial_cleanup_pending(): unchanged logic, no ruc/ruc_fingerprint
-- references existed in its body — redefinition not needed. (Left
-- undisturbed on purpose; listed here so the next reader doesn't go looking
-- for it.)

-- create_invoice_for_billing_period() / approve_recurring_billing_payment():
-- redefined again (they were already redefined once in 20260807140000 with a
-- `coalesce(profile_row.tax_id, profile_row.ruc)` fallback for the PR-1
-- coexistence window) — that fallback now references a DROPPED column and
-- must go, or both functions break the next time they run.
create or replace function public.create_invoice_for_billing_period(p_period_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    period_row public.organization_billing_periods%rowtype;
    profile_row public.organization_billing_profiles%rowtype;
    seller jsonb;
    existing_id uuid;
    new_id uuid;
    v_country text;
    v_subtotal numeric(10,2);
    v_tax numeric(10,2);
begin
    if auth.role() <> 'service_role' then
        raise exception 'Solo service_role puede generar comprobantes de cobro.';
    end if;

    select id into existing_id
    from public.tax_documents
    where billing_period_id = p_period_id;
    if existing_id is not null then
        return existing_id;
    end if;

    select * into period_row
    from public.organization_billing_periods
    where id = p_period_id;
    if period_row.id is null then
        raise exception 'El período % no existe.', p_period_id;
    end if;

    select * into profile_row
    from public.organization_billing_profiles
    where organization_id = period_row.organization_id;
    if profile_row.organization_id is null then
        raise exception 'La organización % no tiene perfil de facturación; no se puede generar el comprobante.', period_row.organization_id;
    end if;

    select value into seller from public.billing_settings where key = 'invoice_seller';

    v_country := upper(coalesce(nullif(trim(profile_row.tax_id_country), ''), 'EC'));
    if v_country = 'EC' then
        v_subtotal := round(period_row.total_amount_usd / 1.15, 2);
        v_tax := round(period_row.total_amount_usd - v_subtotal, 2);
    else
        v_subtotal := period_row.total_amount_usd;
        v_tax := 0;
    end if;

    insert into public.tax_documents (
        organization_id, billing_period_id, document_type, status,
        customer_tax_id, customer_tax_id_country, customer_name, customer_email, customer_address,
        concept, subtotal_usd, tax_usd, total_usd,
        due_date, period_start, period_end, seller_snapshot, metadata
    )
    values (
        period_row.organization_id, period_row.id, 'invoice', 'pending_issue',
        profile_row.tax_id, v_country,
        profile_row.razon_social, profile_row.billing_email, profile_row.direccion,
        format('Mensualidad SimpliaLeads - Plan %s', period_row.plan_code),
        v_subtotal, v_tax, period_row.total_amount_usd,
        period_row.period_end::date + 7, period_row.period_start::date, period_row.period_end::date,
        coalesce(seller, '{}'::jsonb),
        jsonb_build_object('source', 'create_invoice_for_billing_period')
    )
    on conflict (billing_period_id) where billing_period_id is not null do nothing
    returning id into new_id;

    if new_id is null then
        select id into new_id from public.tax_documents where billing_period_id = p_period_id;
    end if;

    return new_id;
end;
$$;

revoke execute on function public.create_invoice_for_billing_period(uuid) from public, anon, authenticated;
grant execute on function public.create_invoice_for_billing_period(uuid) to service_role;

create or replace function public.approve_recurring_billing_payment(
    p_payment_intent_id uuid,
    p_reviewer_user_id uuid default null,
    p_internal_comment text default null,
    p_source text default 'recurring_manual'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    payment_row public.payment_intents%rowtype;
    period_row public.organization_billing_periods%rowtype;
    subscription_row public.organization_subscriptions%rowtype;
    billing_profile_row public.organization_billing_profiles%rowtype;
    already_approved boolean := false;
    was_dunning_suspended boolean := false;
begin
    select * into payment_row
    from public.payment_intents
    where id = p_payment_intent_id
    for update;
    if payment_row.id is null or payment_row.billing_period_id is null then
        raise exception 'El intento no pertenece a un período recurrente.';
    end if;

    select * into period_row
    from public.organization_billing_periods
    where id = payment_row.billing_period_id
    for update;
    if period_row.id is null then
        raise exception 'El período recurrente no existe.';
    end if;

    select * into subscription_row
    from public.organization_subscriptions
    where organization_id = period_row.organization_id
    for update;
    was_dunning_suspended := coalesce(
        subscription_row.status = 'suspended'
        and coalesce((subscription_row.metadata ->> 'billing_dunning')::boolean, false),
        false
    );

    already_approved := payment_row.status = 'approved' or period_row.payment_status = 'paid';
    if not already_approved then
        if payment_row.status <> 'pending_review'
           and not (
               payment_row.provider = 'payphone'
               and payment_row.metadata ->> 'verified_by' = 'server'
           ) then
            raise exception 'El pago no está listo para aprobación.';
        end if;

        update public.payment_intents
        set status = 'approved',
            approved_at = coalesce(approved_at, now()),
            updated_at = now()
        where id = payment_row.id;

        update public.payment_proofs
        set status = 'approved'
        where payment_intent_id = payment_row.id
          and status = 'under_review';

        update public.organization_billing_periods
        set payment_status = 'paid',
            paid_at = coalesce(paid_at, now()),
            paid_by = coalesce(paid_by, p_reviewer_user_id),
            payment_note = coalesce(nullif(trim(p_internal_comment), ''), 'Pago recurrente aprobado por Simplia.')
        where id = period_row.id;

        if not exists (
            select 1 from public.payment_reviews
            where payment_intent_id = payment_row.id
              and review_status = 'approved'
        ) then
            insert into public.payment_reviews (
                payment_intent_id, checkout_intent_id, reviewed_by,
                review_status, internal_comment, visible_comment, metadata
            )
            values (
                payment_row.id, null, p_reviewer_user_id,
                'approved', nullif(trim(p_internal_comment), ''), null,
                jsonb_build_object('source', p_source)
            );
        end if;

        update public.billing_dunning_holds
        set status = 'released',
            released_at = now(),
            released_by = p_reviewer_user_id,
            release_reason = 'Pago aprobado.'
        where billing_period_id = period_row.id
          and status = 'active';

        update public.billing_notification_deliveries
        set status = 'suppressed',
            locked_at = null,
            next_attempt_at = null,
            last_error = 'Suprimido porque el pago fue aprobado.'
        where billing_period_id = period_row.id
          and status in ('queued', 'processing', 'failed');

        update public.billing_charge_attempts
        set result = 'canceled',
            executed_at = coalesce(executed_at, now()),
            error_message = 'Pago confirmado por otra vía.'
        where billing_period_id = period_row.id
          and result in ('scheduled', 'processing');

        select * into billing_profile_row
        from public.organization_billing_profiles
        where organization_id = period_row.organization_id;

        if exists (select 1 from public.tax_documents where billing_period_id = period_row.id) then
            update public.tax_documents
            set payment_intent_id = coalesce(payment_intent_id, payment_row.id),
                metadata = metadata || jsonb_build_object('approved_source', p_source)
            where billing_period_id = period_row.id;
        elsif not exists (
            select 1 from public.tax_documents where payment_intent_id = payment_row.id
        ) then
            insert into public.tax_documents (
                billing_period_id, payment_intent_id, organization_id, status,
                customer_tax_id, customer_tax_id_country, customer_name, customer_email, customer_address,
                concept, subtotal_usd, tax_usd, total_usd, metadata
            )
            values (
                period_row.id, payment_row.id, period_row.organization_id, 'pending_issue',
                billing_profile_row.tax_id,
                upper(coalesce(nullif(trim(billing_profile_row.tax_id_country), ''), 'EC')),
                billing_profile_row.razon_social,
                billing_profile_row.billing_email, billing_profile_row.direccion,
                format('Mensualidad SimpliaLeads - Plan %s', period_row.plan_code),
                payment_row.amount_subtotal_usd, payment_row.tax_usd,
                payment_row.total_amount_usd,
                jsonb_build_object('source', p_source)
            );
        end if;
    end if;

    return jsonb_build_object(
        'ok', true,
        'paymentIntentId', payment_row.id,
        'billingPeriodId', period_row.id,
        'organizationId', period_row.organization_id,
        'alreadyApproved', already_approved,
        'wasDunningSuspended', was_dunning_suspended
    );
end;
$$;

revoke execute on function public.approve_recurring_billing_payment(uuid, uuid, text, text)
    from public, anon, authenticated;
grant execute on function public.approve_recurring_billing_payment(uuid, uuid, text, text)
    to service_role;

-- ============================================================
-- 4. Anonymization job (20260713170000_checkout_access_tokens_and_retention.sql).
--    Real name confirmed against the LIVE database on 2026-08-06 via
--    pg_get_functiondef: public.cleanup_stale_checkout_requests() (there is
--    no separate "anonymize_*" function — this is the one and only job that
--    scrubs stale checkout_intents PII, on a 90-day retention cutoff). Its
--    only ruc reference is the literal `ruc = '0999999999001'` inside the
--    final checkout_intents anonymization UPDATE. Body is otherwise BYTE
--    IDENTICAL to the live definition — only that one line changes, from a
--    hardcoded EC ruc to tax_id/tax_id_country.
-- ============================================================
create or replace function public.cleanup_stale_checkout_requests()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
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
        tax_id = '0999999999001',
        tax_id_country = 'EC',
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
$function$;
