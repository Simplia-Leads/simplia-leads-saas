-- The function retained PostgreSQL's implicit PUBLIC execute privilege, which
-- also made it callable by anon despite the role-specific revoke.
revoke execute on function public.organization_plan_tier(uuid) from public, anon;
grant execute on function public.organization_plan_tier(uuid) to authenticated, service_role;
