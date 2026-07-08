-- Platform-admin bootstrap branch for handle_new_user.
--
-- Users created through the Auth Admin API with app_metadata
-- { "platform_admin": true } get only a user_profiles row with role
-- platform_admin — no organization, no membership. app_metadata can only be
-- set server-side (service_role), so this branch cannot be reached from a
-- client signUp (which controls raw_user_meta_data only).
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
begin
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

    return new;
end;
$$;
