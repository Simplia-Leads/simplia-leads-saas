-- The frontend resolves plan tier only after authentication; anonymous callers
-- do not need this SECURITY DEFINER contract.
revoke execute on function public.organization_plan_tier(uuid) from public, anon;
grant execute on function public.organization_plan_tier(uuid) to authenticated, service_role;
