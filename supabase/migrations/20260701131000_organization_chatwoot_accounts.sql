-- Plain (non-secret) mapping from a Chatwoot account id to the organization
-- that owns it. Account ids are not sensitive, so they live outside the
-- vault: the webhook handler needs to resolve "which org does this Chatwoot
-- account belong to" on every inbound call without paying for a decrypt.
create table if not exists public.organization_chatwoot_accounts (
    organization_id uuid not null references public.organizations(id) on delete cascade,
    chatwoot_account_id bigint not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (organization_id),
    unique (chatwoot_account_id)
);

alter table public.organization_chatwoot_accounts enable row level security;

drop policy if exists organization_chatwoot_accounts_member_read on public.organization_chatwoot_accounts;
create policy organization_chatwoot_accounts_member_read
on public.organization_chatwoot_accounts
for select
to authenticated
using (public.is_organization_member(organization_id) or public.check_is_platform_admin());

grant select on public.organization_chatwoot_accounts to authenticated;
grant select, insert, update, delete on public.organization_chatwoot_accounts to service_role;

drop trigger if exists update_organization_chatwoot_accounts_updated_at on public.organization_chatwoot_accounts;
create trigger update_organization_chatwoot_accounts_updated_at
before update on public.organization_chatwoot_accounts
for each row execute function public.update_updated_at();

-- Resolves the organization that owns a given Chatwoot account id, for use
-- by server-side webhook/sync handlers (service_role only).
create or replace function public.organization_id_for_chatwoot_account(p_chatwoot_account_id bigint)
returns uuid
language sql
security definer
stable
set search_path = public
as $$
    select organization_id
    from public.organization_chatwoot_accounts
    where chatwoot_account_id = p_chatwoot_account_id;
$$;

revoke all on function public.organization_id_for_chatwoot_account(bigint) from public, authenticated, anon;
grant execute on function public.organization_id_for_chatwoot_account(bigint) to service_role;

comment on table public.organization_chatwoot_accounts is 'Maps a Chatwoot account_id to the owning organization. Populated when a company_admin validates their Chatwoot credentials.';
