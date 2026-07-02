-- public.has_organization_secret always returned false when called by
-- service_role (e.g. from an Edge Function acting on an already-resolved
-- organization_id): its membership check depends on auth.uid(), which is
-- null for service_role callers. Bypass the membership check for
-- service_role, keep it for authenticated/anon.
create or replace function public.has_organization_secret(
    p_organization_id uuid,
    p_secret_key text
)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
    select exists (
        select 1
        from public.organization_integration_secrets
        where organization_id = p_organization_id
          and secret_key = p_secret_key
          and (
              auth.role() = 'service_role'
              or public.is_organization_member(p_organization_id)
              or public.check_is_platform_admin()
          )
    );
$$;
