-- Chequeo de integridad entre organization_integration_secrets y vault.secrets.
-- Detecta secretos org:<id>:<clave> sin fila de mapeo (huérfanos) y filas cuyo
-- secreto de Vault lleva el nombre de otra organización (desajustes).
-- Lo llama cron-heartbeat-monitor cada día. Solo devuelve nombres e ids, nunca valores.
-- Runbook: docs/operacion/MIGRACION_N8N_RAILWAY_A_PADRE_2026-10-05.md (§4.bis).
create or replace function public.organization_secrets_integrity_problems()
returns table (kind text, organization_id uuid, secret_key text, vault_name text)
language sql
stable
security definer
set search_path = public, vault
as $$
    select 'orphan'::text, null::uuid, null::text, v.name::text
    from vault.secrets v
    where v.name like 'org:%'
      and not exists (select 1 from public.organization_integration_secrets s where s.vault_secret_id = v.id)
    union all
    select 'mismatch'::text, s.organization_id, s.secret_key::text, v.name::text
    from public.organization_integration_secrets s
    join vault.secrets v on v.id = s.vault_secret_id
    where v.name not like 'org:' || s.organization_id::text || ':%';
$$;

revoke execute on function public.organization_secrets_integrity_problems() from public, anon, authenticated;
grant execute on function public.organization_secrets_integrity_problems() to service_role;
