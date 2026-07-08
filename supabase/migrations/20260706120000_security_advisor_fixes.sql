-- Security advisor remediation (Supabase database linter, 2026-07-06).
--
-- 1. cw.commercial_audit_events was a SECURITY DEFINER view granted to
--    `authenticated`: any logged-in user of ANY business could read every
--    other business's commercial audit events (cross-tenant leak). Flip it
--    to security_invoker and give its two policy-less source tables the
--    same tenant-scoped RLS the rest of cw.* got in 20260701150000.
-- 2. cw.sync_health is an ops-only view that exposes net._http_response and
--    cron.job; no frontend code reads it, so drop client access entirely.
-- 3. Pin search_path on the utility/trigger functions flagged as mutable.
-- 4. Strip the default PUBLIC EXECUTE grant from SECURITY DEFINER functions
--    that must never be callable through PostgREST rpc. Membership helpers
--    keep `authenticated` EXECUTE because RLS policies evaluate them as the
--    querying role (and AuthContext calls has_organization_secret via rpc).

-- ============================================================
-- 1. cw.commercial_audit_events → invoker + RLS on source tables
-- ============================================================
alter view cw.commercial_audit_events set (security_invoker = on);

-- Both history tables have RLS enabled with zero policies (service_role
-- only until now). The view needs tenant-scoped SELECT for authenticated,
-- same join pattern as cw.conversation_label_events in 20260701150000.
drop policy if exists tenant_isolation on cw.conversation_attribute_history;
create policy tenant_isolation on cw.conversation_attribute_history
    for select to authenticated
    using (exists (
        select 1 from cw.conversations_current c
        where c.chatwoot_conversation_id = conversation_attribute_history.chatwoot_conversation_id
          and public.is_member_of_chatwoot_account(c.chatwoot_account_id)
    ));

drop policy if exists tenant_isolation on cw.contact_attribute_history;
create policy tenant_isolation on cw.contact_attribute_history
    for select to authenticated
    using (exists (
        select 1 from cw.contacts_current c
        where c.chatwoot_contact_id = contact_attribute_history.chatwoot_contact_id
          and public.is_member_of_chatwoot_account(c.chatwoot_account_id)
    ));

-- ============================================================
-- 2. cw.sync_health → ops/service_role only
-- ============================================================
revoke select on cw.sync_health from authenticated, anon;

-- ============================================================
-- 3. Pin search_path (none of these are SECURITY DEFINER; all bodies are
--    schema-qualified, verified before pinning)
-- ============================================================
alter function public.update_updated_at() set search_path = public;
alter function public.slugify(text) set search_path = public;
alter function cw.touch_meta_capi_configs_updated_at() set search_path = cw, public;
alter function cw.resolve_chatwoot_channel_label(jsonb, jsonb, jsonb, jsonb, text, bigint) set search_path = cw, public;
alter function cw.set_resolved_chatwoot_channel() set search_path = cw, public;

-- ============================================================
-- 4. EXECUTE grants on SECURITY DEFINER functions
-- ============================================================
-- Trigger-only functions: nobody calls these directly.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function bre.set_project_organization_id() from public, anon, authenticated;

-- Event-trigger function that exists only in the live database (created
-- out-of-band, not in any repo migration) — guard so db push works on
-- fresh databases too.
do $$
begin
    if to_regprocedure('public.rls_auto_enable()') is not null then
        revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
    end if;
end;
$$;

-- Maintenance functions: 20260603193313 revoked anon/authenticated but the
-- implicit PUBLIC grant survived.
revoke execute on function cw.prune_dashboard_settings_labels(bigint) from public;
revoke execute on function cw.prune_deleted_label_references(bigint) from public;

-- Membership/RLS helpers: revoke PUBLIC + anon, re-grant explicitly so the
-- final state is deterministic. `authenticated` MUST keep EXECUTE — these
-- run inside RLS policies as the querying role.
revoke execute on function public.check_is_platform_admin() from public, anon;
revoke execute on function public.is_organization_member(uuid) from public, anon;
revoke execute on function public.has_organization_role(uuid, public.app_role[]) from public, anon;
revoke execute on function public.is_member_of_chatwoot_account(bigint) from public, anon;
revoke execute on function public.has_organization_secret(uuid, text) from public, anon;
revoke execute on function public.current_organization_id() from public, anon;

grant execute on function public.check_is_platform_admin() to authenticated, service_role;
grant execute on function public.is_organization_member(uuid) to authenticated, service_role;
grant execute on function public.has_organization_role(uuid, public.app_role[]) to authenticated, service_role;
grant execute on function public.is_member_of_chatwoot_account(bigint) to authenticated, service_role;
grant execute on function public.has_organization_secret(uuid, text) to authenticated, service_role;
grant execute on function public.current_organization_id() to authenticated, service_role;
