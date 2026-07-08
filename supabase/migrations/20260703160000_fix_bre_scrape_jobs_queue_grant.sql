-- 20260612163904_onboarding_bre_base_context.sql grants service_role access to
-- "all tables in schema pgmq" before creating the bre_scrape_jobs queue, so
-- pgmq.q_bre_scrape_jobs (created later via pgmq.create()) never received the
-- grant. Fix it explicitly, and cover any future pgmq objects the same way.
grant select, insert, update, delete on pgmq.q_bre_scrape_jobs to service_role;
grant select, insert, update, delete on all tables in schema pgmq to service_role;
