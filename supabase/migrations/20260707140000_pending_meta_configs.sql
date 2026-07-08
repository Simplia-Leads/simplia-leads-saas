-- The business fills its Meta credentials during onboarding BEFORE its
-- Chatwoot account exists (Chatwoot is created later by Simplia from /admin),
-- but cw.meta_ads_configs / cw.meta_capi_configs are keyed by Chatwoot
-- account_id. This per-organization staging row holds the client's Meta
-- config until activation: admin_save_chatwoot_credentials copies it into
-- the real cw.* tables the moment the account id finally exists.
create table if not exists public.organization_pending_meta_configs (
    organization_id uuid primary key references public.organizations(id) on delete cascade,
    ad_account_id text not null default '',
    access_token text not null default '',
    dataset_id text not null default '',
    event_source_url text not null default '',
    system_name text not null default '',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.organization_pending_meta_configs enable row level security;

-- access_token lives here in plaintext (like the cw.* config tables), so no
-- anon/authenticated access at all: reads and writes go exclusively through
-- organization-integrations-api with service_role.
revoke all on public.organization_pending_meta_configs from anon, authenticated;
grant all on public.organization_pending_meta_configs to service_role;

drop trigger if exists update_organization_pending_meta_configs_updated_at on public.organization_pending_meta_configs;
create trigger update_organization_pending_meta_configs_updated_at
    before update on public.organization_pending_meta_configs
    for each row execute function public.update_updated_at();

-- Las notificaciones de "onboarding listo para configuración" van por ahora
-- al buzón operativo de Simplia.
update public.billing_settings
set value = '{"email": "simplia.social@gmail.com"}'::jsonb,
    updated_at = now()
where key = 'admin_notification_email';
