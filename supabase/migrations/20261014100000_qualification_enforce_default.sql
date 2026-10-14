-- 2026-10-14: the qualification engine runs for every business.
-- qualification-runtime-api and n8n's "Resolve Business" now treat a missing
-- row as 'enforce'. A business without a published prompt version (with tree
-- and lead-field snapshots) keeps the regular assistant until it publishes one:
-- the runtime answers stage 'off' instead of a handoff. An explicit 'off' or
-- 'observe' row remains the per-business rollback switch.
-- See docs/qualification/CONVERSACIONES_Y_DERIVACIONES_2026-10-13.md.
alter table public.qualification_runtime_rollouts alter column stage set default 'enforce';

update public.qualification_runtime_rollouts
set stage = 'enforce', updated_at = now()
where stage <> 'enforce';
