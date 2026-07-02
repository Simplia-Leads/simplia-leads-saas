-- Per-organization encrypted integration secrets, backed by Supabase Vault.
-- Values never touch a plaintext column: this table only stores the vault
-- secret id; the encrypted payload lives in vault.secrets.
create table if not exists public.organization_integration_secrets (
    organization_id uuid not null references public.organizations(id) on delete cascade,
    secret_key text not null check (secret_key in (
        'chatwoot_api_token',
        'chatwoot_account_id',
        'chatwoot_webhook_secret',
        'openai_api_key'
    )),
    vault_secret_id uuid not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (organization_id, secret_key)
);

create index if not exists organization_integration_secrets_org_idx
    on public.organization_integration_secrets(organization_id);

alter table public.organization_integration_secrets enable row level security;
-- Intentionally no policies for `authenticated`/`anon`: only service_role
-- (which bypasses RLS) or the security-definer functions below may reach
-- these rows or the underlying vault secret.
grant select, insert, update, delete on public.organization_integration_secrets to service_role;

drop trigger if exists update_organization_integration_secrets_updated_at on public.organization_integration_secrets;
create trigger update_organization_integration_secrets_updated_at
before update on public.organization_integration_secrets
for each row execute function public.update_updated_at();

create or replace function public.set_organization_secret(
    p_organization_id uuid,
    p_secret_key text,
    p_secret_value text
)
returns void
language plpgsql
security definer
set search_path = public, vault
as $$
declare
    existing_vault_id uuid;
    new_vault_id uuid;
begin
    select vault_secret_id into existing_vault_id
    from public.organization_integration_secrets
    where organization_id = p_organization_id
      and secret_key = p_secret_key;

    if existing_vault_id is not null then
        perform vault.update_secret(existing_vault_id, p_secret_value);
    else
        new_vault_id := vault.create_secret(
            p_secret_value,
            concat('org:', p_organization_id, ':', p_secret_key)
        );

        insert into public.organization_integration_secrets (organization_id, secret_key, vault_secret_id)
        values (p_organization_id, p_secret_key, new_vault_id);
    end if;
end;
$$;

create or replace function public.get_organization_secret(
    p_organization_id uuid,
    p_secret_key text
)
returns text
language sql
security definer
stable
set search_path = public, vault
as $$
    select vs.decrypted_secret
    from public.organization_integration_secrets ois
    join vault.decrypted_secrets vs on vs.id = ois.vault_secret_id
    where ois.organization_id = p_organization_id
      and ois.secret_key = p_secret_key;
$$;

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
          and (public.is_organization_member(p_organization_id) or public.check_is_platform_admin())
    );
$$;

-- Only server-side callers (Edge Functions using the service_role key) may
-- read or write secret values.
revoke all on function public.set_organization_secret(uuid, text, text) from public, authenticated, anon;
revoke all on function public.get_organization_secret(uuid, text) from public, authenticated, anon;
grant execute on function public.set_organization_secret(uuid, text, text) to service_role;
grant execute on function public.get_organization_secret(uuid, text) to service_role;

-- Safe for the frontend: lets the UI show "already configured" without ever
-- exposing the secret, gated by organization membership.
revoke all on function public.has_organization_secret(uuid, text) from public;
grant execute on function public.has_organization_secret(uuid, text) to authenticated, service_role;

comment on table public.organization_integration_secrets is 'Maps per-organization integration secret keys to their Supabase Vault entry. Values are only readable via public.get_organization_secret (service_role only).';
