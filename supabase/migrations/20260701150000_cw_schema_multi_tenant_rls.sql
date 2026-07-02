-- Multi-tenant retrofit for the `cw` schema.
--
-- Audit finding: every RLS policy actually exposed to `authenticated` on
-- `cw.*` was `using (true)` — any logged-in user of ANY business could
-- read/write every OTHER business's conversations, contacts, messages,
-- reports and metrics. This migration closes that by scoping each table to
-- the Chatwoot account it belongs to, resolved to an organization via
-- `public.organization_chatwoot_accounts`.
--
-- Scope: only tables that currently grant `authenticated` broad access
-- (`authenticated_all` / `authenticated_read_*`) are touched here. Tables
-- where RLS is enabled with zero policies (meta_ads_configs, raw_ingest,
-- the *_attribute_history/archived_legacy_* audit tables, etc.) are already
-- fully locked to `authenticated` today (service_role-only) and are left
-- alone — they are not part of the confirmed exposure.
--
-- `service_role` bypasses RLS by default in Supabase, so the sync/webhook
-- Edge Functions (which run as service_role) are unaffected.

-- ============================================================
-- 1. Shared helper: is the current user allowed to see this Chatwoot account?
-- ============================================================
create or replace function public.is_member_of_chatwoot_account(p_chatwoot_account_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select p_chatwoot_account_id is not null
        and (
            public.check_is_platform_admin()
            or exists (
                select 1
                from public.organization_chatwoot_accounts oca
                where oca.chatwoot_account_id = p_chatwoot_account_id
                  and public.is_organization_member(oca.organization_id)
            )
        );
$$;

grant execute on function public.is_member_of_chatwoot_account(bigint) to authenticated, service_role;

-- ============================================================
-- 2. Add chatwoot_account_id to tables that don't have any account-scoping
--    column yet (nullable: NULL rows are only visible to platform_admin
--    until backfilled).
-- ============================================================
alter table cw.attribute_definitions add column if not exists chatwoot_account_id bigint;
alter table cw.contact_inboxes add column if not exists chatwoot_account_id bigint;
alter table cw.contacts_current add column if not exists chatwoot_account_id bigint;
alter table cw.inboxes add column if not exists chatwoot_account_id bigint;
alter table cw.teams add column if not exists chatwoot_account_id bigint;
alter table cw.sync_cursor add column if not exists chatwoot_account_id bigint;
alter table cw.sync_runs add column if not exists chatwoot_account_id bigint;
alter table cw.daily_metrics add column if not exists chatwoot_account_id bigint;
alter table cw.automated_reports add column if not exists chatwoot_account_id bigint;
alter table cw.automated_report_runs add column if not exists chatwoot_account_id bigint;
alter table cw.import_batches add column if not exists chatwoot_account_id bigint;
alter table cw.import_batch_errors add column if not exists chatwoot_account_id bigint;

create index if not exists attribute_definitions_account_idx on cw.attribute_definitions(chatwoot_account_id);
create index if not exists contact_inboxes_account_idx on cw.contact_inboxes(chatwoot_account_id);
create index if not exists contacts_current_account_idx on cw.contacts_current(chatwoot_account_id);
create index if not exists inboxes_account_idx on cw.inboxes(chatwoot_account_id);
create index if not exists teams_account_idx on cw.teams(chatwoot_account_id);
create index if not exists sync_cursor_account_idx on cw.sync_cursor(chatwoot_account_id);
create index if not exists sync_runs_account_idx on cw.sync_runs(chatwoot_account_id);
create index if not exists daily_metrics_account_idx on cw.daily_metrics(chatwoot_account_id);
create index if not exists automated_reports_account_idx on cw.automated_reports(chatwoot_account_id);
create index if not exists automated_report_runs_account_idx on cw.automated_report_runs(chatwoot_account_id);
create index if not exists import_batches_account_idx on cw.import_batches(chatwoot_account_id);
create index if not exists import_batch_errors_account_idx on cw.import_batch_errors(chatwoot_account_id);

-- ============================================================
-- 3. account_config — has chatwoot_account_id already
-- ============================================================
drop policy if exists authenticated_all on cw.account_config;
create policy tenant_isolation on cw.account_config
    for all to authenticated
    using (public.is_member_of_chatwoot_account(chatwoot_account_id))
    with check (public.is_member_of_chatwoot_account(chatwoot_account_id));

-- ============================================================
-- 4. attribute_definitions — column just added above
-- ============================================================
drop policy if exists authenticated_all on cw.attribute_definitions;
create policy tenant_isolation on cw.attribute_definitions
    for all to authenticated
    using (public.is_member_of_chatwoot_account(chatwoot_account_id))
    with check (public.is_member_of_chatwoot_account(chatwoot_account_id));

-- ============================================================
-- 5. attribute_key_catalog — uses `account_id`, not `chatwoot_account_id`
-- ============================================================
drop policy if exists authenticated_read_attribute_key_catalog on cw.attribute_key_catalog;
create policy tenant_isolation on cw.attribute_key_catalog
    for all to authenticated
    using (public.is_member_of_chatwoot_account(account_id))
    with check (public.is_member_of_chatwoot_account(account_id));
grant insert, update, delete on cw.attribute_key_catalog to authenticated;

-- ============================================================
-- 6. automated_reports / automated_report_runs — column just added above
-- ============================================================
drop policy if exists authenticated_all on cw.automated_reports;
drop policy if exists "authenticated manage automated reports" on cw.automated_reports;
create policy tenant_isolation on cw.automated_reports
    for all to authenticated
    using (public.is_member_of_chatwoot_account(chatwoot_account_id))
    with check (public.is_member_of_chatwoot_account(chatwoot_account_id));

drop policy if exists authenticated_all on cw.automated_report_runs;
drop policy if exists "authenticated read automated report runs" on cw.automated_report_runs;
create policy tenant_isolation on cw.automated_report_runs
    for all to authenticated
    using (public.is_member_of_chatwoot_account(chatwoot_account_id))
    with check (public.is_member_of_chatwoot_account(chatwoot_account_id));

-- ============================================================
-- 7. contact_inboxes / contacts_current — column just added above
-- ============================================================
drop policy if exists authenticated_all on cw.contact_inboxes;
create policy tenant_isolation on cw.contact_inboxes
    for all to authenticated
    using (public.is_member_of_chatwoot_account(chatwoot_account_id))
    with check (public.is_member_of_chatwoot_account(chatwoot_account_id));

drop policy if exists authenticated_all on cw.contacts_current;
create policy tenant_isolation on cw.contacts_current
    for all to authenticated
    using (public.is_member_of_chatwoot_account(chatwoot_account_id))
    with check (public.is_member_of_chatwoot_account(chatwoot_account_id));

-- ============================================================
-- 8. conversation_label_events — no direct account column; scope via its
--    parent conversation (which does have chatwoot_account_id)
-- ============================================================
drop policy if exists authenticated_all on cw.conversation_label_events;
create policy tenant_isolation on cw.conversation_label_events
    for all to authenticated
    using (exists (
        select 1 from cw.conversations_current c
        where c.chatwoot_conversation_id = conversation_label_events.chatwoot_conversation_id
          and public.is_member_of_chatwoot_account(c.chatwoot_account_id)
    ))
    with check (exists (
        select 1 from cw.conversations_current c
        where c.chatwoot_conversation_id = conversation_label_events.chatwoot_conversation_id
          and public.is_member_of_chatwoot_account(c.chatwoot_account_id)
    ));

-- ============================================================
-- 9. conversations_current / messages — have chatwoot_account_id already
-- ============================================================
drop policy if exists authenticated_all on cw.conversations_current;
create policy tenant_isolation on cw.conversations_current
    for all to authenticated
    using (public.is_member_of_chatwoot_account(chatwoot_account_id))
    with check (public.is_member_of_chatwoot_account(chatwoot_account_id));

drop policy if exists authenticated_all on cw.messages;
create policy tenant_isolation on cw.messages
    for all to authenticated
    using (public.is_member_of_chatwoot_account(chatwoot_account_id))
    with check (public.is_member_of_chatwoot_account(chatwoot_account_id));

-- ============================================================
-- 10. daily_metrics — column just added above
-- ============================================================
drop policy if exists authenticated_all on cw.daily_metrics;
create policy tenant_isolation on cw.daily_metrics
    for all to authenticated
    using (public.is_member_of_chatwoot_account(chatwoot_account_id))
    with check (public.is_member_of_chatwoot_account(chatwoot_account_id));

-- ============================================================
-- 11. dashboard_tag_settings — uses `account_id`, not `chatwoot_account_id`
-- ============================================================
drop policy if exists authenticated_all on cw.dashboard_tag_settings;
create policy tenant_isolation on cw.dashboard_tag_settings
    for all to authenticated
    using (public.is_member_of_chatwoot_account(account_id))
    with check (public.is_member_of_chatwoot_account(account_id));

-- ============================================================
-- 12. import_batches / import_batch_errors — column just added above
-- ============================================================
drop policy if exists authenticated_all on cw.import_batches;
create policy tenant_isolation on cw.import_batches
    for all to authenticated
    using (public.is_member_of_chatwoot_account(chatwoot_account_id))
    with check (public.is_member_of_chatwoot_account(chatwoot_account_id));

drop policy if exists authenticated_all on cw.import_batch_errors;
create policy tenant_isolation on cw.import_batch_errors
    for all to authenticated
    using (public.is_member_of_chatwoot_account(chatwoot_account_id))
    with check (public.is_member_of_chatwoot_account(chatwoot_account_id));

-- ============================================================
-- 13. inboxes / teams — column just added above
-- ============================================================
drop policy if exists authenticated_all on cw.inboxes;
create policy tenant_isolation on cw.inboxes
    for all to authenticated
    using (public.is_member_of_chatwoot_account(chatwoot_account_id))
    with check (public.is_member_of_chatwoot_account(chatwoot_account_id));

drop policy if exists authenticated_all on cw.teams;
create policy tenant_isolation on cw.teams
    for all to authenticated
    using (public.is_member_of_chatwoot_account(chatwoot_account_id))
    with check (public.is_member_of_chatwoot_account(chatwoot_account_id));

-- ============================================================
-- 14. label_catalog — has chatwoot_account_id already
-- ============================================================
drop policy if exists authenticated_read_label_catalog on cw.label_catalog;
create policy tenant_isolation on cw.label_catalog
    for all to authenticated
    using (public.is_member_of_chatwoot_account(chatwoot_account_id))
    with check (public.is_member_of_chatwoot_account(chatwoot_account_id));
grant insert, update, delete on cw.label_catalog to authenticated;

-- ============================================================
-- 15. reporting_events — has chatwoot_account_id already
-- ============================================================
drop policy if exists authenticated_all on cw.reporting_events;
create policy tenant_isolation on cw.reporting_events
    for all to authenticated
    using (public.is_member_of_chatwoot_account(chatwoot_account_id))
    with check (public.is_member_of_chatwoot_account(chatwoot_account_id));

-- ============================================================
-- 16. sync_cursor / sync_runs — column just added above
-- ============================================================
drop policy if exists authenticated_all on cw.sync_cursor;
create policy tenant_isolation on cw.sync_cursor
    for all to authenticated
    using (public.is_member_of_chatwoot_account(chatwoot_account_id))
    with check (public.is_member_of_chatwoot_account(chatwoot_account_id));

drop policy if exists authenticated_all on cw.sync_runs;
create policy tenant_isolation on cw.sync_runs
    for all to authenticated
    using (public.is_member_of_chatwoot_account(chatwoot_account_id))
    with check (public.is_member_of_chatwoot_account(chatwoot_account_id));

comment on function public.is_member_of_chatwoot_account(bigint) is
    'Tenant-scoping helper for cw.* RLS: true if the current user (or a platform_admin) belongs to the organization that owns this Chatwoot account.';
