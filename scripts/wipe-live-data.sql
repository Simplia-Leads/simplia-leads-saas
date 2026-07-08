-- One-off wipe of ALL tenant/test data (run manually, NOT a migration).
-- Executed against "Simplia Leads SaaS Production" on 2026-07-06 before the
-- commercial launch: removes the 'Prueba'/'Testing' organizations, every
-- auth user, all bre/cw operational data, org vault secrets, bre-raw storage
-- objects and the pgmq scrape queue.
--
-- KEEPS: infra vault secrets used by pg_cron (chatwoot_sync_project_url,
-- chatwoot_sync_jwt) — deleting those silently kills the scheduled jobs.
--
-- After running, bootstrap the Simplia platform_admin with
-- scripts/bootstrap-platform-admin.mjs (requires the platform_admin branch
-- of handle_new_user, migration 20260706121000).

begin;

-- 1. Storage: NOT deletable via SQL (storage.protect_delete trigger raises).
--    Empty the 'bre-raw' bucket with the Storage API instead — done by
--    scripts/bootstrap-platform-admin.mjs, or manually in the dashboard.

-- 2. Vault: per-organization secrets only (org:<uuid>:<key> naming)
delete from vault.secrets where name like 'org:%';
delete from public.organization_integration_secrets;

-- 3. bre schema: everything (dynamic so new tables are covered too)
do $$
declare
    r record;
begin
    for r in select tablename from pg_tables where schemaname = 'bre' loop
        execute format('truncate table bre.%I restart identity cascade', r.tablename);
    end loop;
end $$;

-- 3b. pgmq scrape queue (pending + archived messages)
select pgmq.purge_queue('bre_scrape_jobs');
delete from pgmq.a_bre_scrape_jobs;

-- 4. cw schema: everything
do $$
declare
    r record;
begin
    for r in select tablename from pg_tables where schemaname = 'cw' loop
        execute format('truncate table cw.%I restart identity cascade', r.tablename);
    end loop;
end $$;

-- 5. public runtime/tenant data (org children cascade from organizations,
--    but the n8n live tables have no org FK — truncate them explicitly)
truncate table public.n8n_chat_histories restart identity;
truncate table public.n8n_error_logs restart identity;
truncate table public.n8n_followups_sent restart identity;
truncate table public.scheduled_appointments restart identity;
delete from public.integration_project_ids;
delete from public.organizations;

-- 6. auth users last (cascades public.user_profiles)
delete from auth.users;

commit;

-- Verification (all zeros except vault keeps the infra secrets):
-- select
--   (select count(*) from auth.users) as users,
--   (select count(*) from public.organizations) as orgs,
--   (select count(*) from bre.projects) as bre_projects,
--   (select count(*) from cw.conversations_current) as conversations,
--   (select array_agg(name) from vault.secrets) as remaining_vault_secrets;
