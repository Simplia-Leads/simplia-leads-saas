-- Provision subscription + billing profile during self-registration.
--
-- The register page passes plan/billing fields in raw_user_meta_data; this
-- trigger (SECURITY DEFINER, fired on auth.users insert) provisions the
-- organization, subscription (chosen plan, anniversary renewal in 1 month)
-- and Ecuadorian billing profile atomically: any RAISE here rolls back the
-- whole signup, so no half-provisioned accounts can exist. The client
-- pre-validates RUC/plan with the identical TS algorithm
-- (src/domain/billing/ruc.ts), so the generic GoTrue "Database error saving
-- new user" surface only appears on tampered requests.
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
    ruc_value text;
begin
    -- Platform-admin bootstrap (Auth Admin API only — app_metadata cannot be
    -- set from a client signUp).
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

    org_name := nullif(trim(coalesce(
        new.raw_user_meta_data ->> 'business_name',
        new.raw_user_meta_data ->> 'company_name',
        new.raw_user_meta_data ->> 'organization_name',
        new.raw_user_meta_data ->> 'full_name',
        split_part(coalesce(new.email, 'Nuevo negocio'), '@', 1)
    )), '');

    org_name := coalesce(org_name, 'Nuevo negocio');
    org_slug := concat(public.slugify(org_name), '-', left(new.id::text, 8));

    insert into public.organizations (name, slug, created_by)
    values (org_name, org_slug, new.id)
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

    -- Subscription: requested plan or Starter as the safe fallback.
    select id into plan_id_var
    from public.subscription_plans
    where code = coalesce(nullif(new.raw_user_meta_data ->> 'plan_code', ''), 'starter')
      and is_active
    limit 1;

    if plan_id_var is null then
        select id into plan_id_var
        from public.subscription_plans
        where code = 'starter'
        limit 1;
    end if;

    if plan_id_var is null then
        raise exception 'No hay planes de suscripción configurados.';
    end if;

    insert into public.organization_subscriptions (
        organization_id, plan_id, status, subscribed_at, current_period_start, next_renewal_at, metadata
    )
    values (
        org_id,
        plan_id_var,
        'active',
        now(),
        now(),
        now() + interval '1 month',
        jsonb_strip_nulls(jsonb_build_object(
            'onboarding_fee_option', nullif(new.raw_user_meta_data ->> 'onboarding_fee_option', '')
        ))
    )
    on conflict (organization_id) do nothing;

    -- Billing profile: RUC is mandatory and re-validated server-side.
    ruc_value := trim(coalesce(new.raw_user_meta_data ->> 'ruc', ''));
    if not public.is_valid_ec_ruc(ruc_value) then
        raise exception 'RUC inválido';
    end if;

    insert into public.organization_billing_profiles (
        organization_id, ruc, razon_social, direccion, telefono, billing_email
    )
    values (
        org_id,
        ruc_value,
        coalesce(nullif(trim(new.raw_user_meta_data ->> 'razon_social'), ''), org_name),
        nullif(trim(new.raw_user_meta_data ->> 'direccion'), ''),
        nullif(trim(new.raw_user_meta_data ->> 'telefono'), ''),
        coalesce(nullif(trim(new.raw_user_meta_data ->> 'billing_email'), ''), new.email)
    )
    on conflict (organization_id) do nothing;

    return new;
end;
$$;
