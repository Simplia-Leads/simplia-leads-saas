-- Meta tokens al Vault — Release 1 (SL-PMO-009 C07), puramente aditivo y
-- reversible. Hoy cw.meta_ads_configs.access_token / cw.meta_capi_configs.
-- access_token viven en texto plano (protegidos por RLS + revoke de
-- anon/authenticated, nunca viajan al frontend, pero sin el mismo estándar
-- que ya tienen chatwoot_api_token/google_calendar_client_secret en el Vault
-- de Supabase, y sin forma de revocarlos).
--
-- Esta migración:
--   1. Amplía el whitelist de secret_key (olvidarlo aquí ya causó una falla
--      silenciosa real — ver 20260727160500_allow_google_oauth_refresh_token_secret.sql).
--   2. Crea delete_organization_secret (no existía; hace falta para "revocar").
--   3. Hace nullable access_token en ambas tablas SIN vaciarlo — el backfill
--      real al Vault lo hace el edge function en su primera lectura
--      (auto-curación, ver _shared/meta-secrets.ts), no esta migración.
--
-- Release 2 (vaciar el texto plano) NO va en esta migración: requiere primero
-- editar a mano el nodo "Resolve Business" de los workflows n8n de citas y
-- reuniones, que hoy leen mcc.access_token/mac.access_token directo por
-- Postgres (ver N8N_WORKFLOW.md).

alter table public.organization_integration_secrets
    drop constraint if exists organization_integration_secrets_secret_key_check;
alter table public.organization_integration_secrets
    add constraint organization_integration_secrets_secret_key_check
    check (secret_key = any (array[
        'chatwoot_api_token', 'chatwoot_account_id', 'chatwoot_webhook_secret', 'openai_api_key',
        'google_calendar_client_id', 'google_calendar_client_secret', 'google_oauth_refresh_token',
        'meta_ads_access_token', 'meta_capi_access_token'
    ]));

create or replace function public.delete_organization_secret(p_organization_id uuid, p_secret_key text)
returns void
language plpgsql
security definer
set search_path = public, vault
as $$
declare
    v_vault_id uuid;
begin
    delete from public.organization_integration_secrets
    where organization_id = p_organization_id
      and secret_key = p_secret_key
    returning vault_secret_id into v_vault_id;

    if v_vault_id is not null then
        delete from vault.secrets where id = v_vault_id;
    end if;
end;
$$;

revoke execute on function public.delete_organization_secret(uuid, text) from public, anon, authenticated;
grant execute on function public.delete_organization_secret(uuid, text) to service_role;

alter table cw.meta_ads_configs alter column access_token drop not null;
alter table cw.meta_capi_configs alter column access_token drop not null;
