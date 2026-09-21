-- Microsoft 365 como proveedor alterno de correo/calendario del bot.
-- Amplía el vault por organización y agrega los interruptores activos por
-- superficie (correo vs calendario), manteniendo Google como default para no
-- cambiar el comportamiento de negocios existentes.

alter table public.organization_integration_secrets
    drop constraint if exists organization_integration_secrets_secret_key_check;

alter table public.organization_integration_secrets
    add constraint organization_integration_secrets_secret_key_check
    check (secret_key = any (array[
        'chatwoot_api_token', 'chatwoot_account_id', 'chatwoot_webhook_secret',
        'openai_api_key', 'openai_api_key_app', 'openai_api_key_bot',
        'google_calendar_client_id', 'google_calendar_client_secret', 'google_oauth_refresh_token',
        'microsoft_client_id', 'microsoft_client_secret', 'microsoft_tenant_id', 'microsoft_oauth_refresh_token',
        'meta_ads_access_token', 'meta_capi_access_token',
        'payphone_link_token', 'payphone_link_store_id'
    ]));

create table if not exists public.organization_integration_providers (
    organization_id uuid primary key references public.organizations(id) on delete cascade,
    email_provider text not null default 'google' check (email_provider in ('google', 'microsoft')),
    calendar_provider text not null default 'google' check (calendar_provider in ('google', 'microsoft')),
    updated_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

drop trigger if exists update_organization_integration_providers_updated_at
    on public.organization_integration_providers;
create trigger update_organization_integration_providers_updated_at
before update on public.organization_integration_providers
for each row execute function public.update_updated_at();

alter table public.organization_integration_providers enable row level security;

drop policy if exists organization_integration_providers_member_read
    on public.organization_integration_providers;
create policy organization_integration_providers_member_read
on public.organization_integration_providers
for select
to authenticated
using (public.is_organization_member(organization_id) or public.check_is_platform_admin());

drop policy if exists organization_integration_providers_admin_insert
    on public.organization_integration_providers;
create policy organization_integration_providers_admin_insert
on public.organization_integration_providers
for insert
to authenticated
with check (
    public.has_organization_role(organization_id, array['company_owner', 'company_admin']::public.app_role[])
    or public.check_is_platform_admin()
);

drop policy if exists organization_integration_providers_admin_update
    on public.organization_integration_providers;
create policy organization_integration_providers_admin_update
on public.organization_integration_providers
for update
to authenticated
using (
    public.has_organization_role(organization_id, array['company_owner', 'company_admin']::public.app_role[])
    or public.check_is_platform_admin()
)
with check (
    public.has_organization_role(organization_id, array['company_owner', 'company_admin']::public.app_role[])
    or public.check_is_platform_admin()
);

grant select, insert, update on public.organization_integration_providers to authenticated;
grant all on public.organization_integration_providers to service_role;

comment on table public.organization_integration_providers is
    'Proveedor activo por organización para correo del bot y calendario/reuniones. Google es default por compatibilidad.';
