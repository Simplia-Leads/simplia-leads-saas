-- Onboarding de prueba: Simplia financia temporalmente la clave del bot y el
-- cliente puede dejar Telegram / sitio web preparados antes de que exista su
-- cuenta de Chatwoot. Al convertir a pago, la clave propia del negocio pasa a
-- ser obligatoria.

create table if not exists public.organization_openai_bot_key_state (
    organization_id uuid primary key references public.organizations(id) on delete cascade,
    key_source text not null check (key_source in ('simplia_trial', 'customer')),
    updated_at timestamptz not null default now(),
    updated_by uuid references auth.users(id) on delete set null
);

alter table public.organization_openai_bot_key_state enable row level security;
grant select, insert, update, delete on public.organization_openai_bot_key_state to service_role;

drop trigger if exists update_organization_openai_bot_key_state_updated_at
    on public.organization_openai_bot_key_state;
create trigger update_organization_openai_bot_key_state_updated_at
before update on public.organization_openai_bot_key_state
for each row execute function public.update_updated_at();

create table if not exists public.organization_onboarding_channels (
    organization_id uuid primary key references public.organizations(id) on delete cascade,
    telegram_requested boolean not null default false,
    telegram_name text,
    telegram_inbox_id bigint,
    website_requested boolean not null default false,
    website_name text,
    website_url text,
    website_welcome_title text,
    website_welcome_tagline text,
    website_widget_color text,
    website_inbox_id bigint,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.organization_onboarding_channels enable row level security;
grant select, insert, update, delete on public.organization_onboarding_channels to service_role;

drop trigger if exists update_organization_onboarding_channels_updated_at
    on public.organization_onboarding_channels;
create trigger update_organization_onboarding_channels_updated_at
before update on public.organization_onboarding_channels
for each row execute function public.update_updated_at();

alter table public.organization_integration_secrets
    drop constraint if exists organization_integration_secrets_secret_key_check;

alter table public.organization_integration_secrets
    add constraint organization_integration_secrets_secret_key_check
    check (secret_key = any (array[
        'chatwoot_api_token', 'chatwoot_account_id', 'chatwoot_webhook_secret', 'chatwoot_bot_webhook_secret',
        'chatwoot_admin_password', 'chatwoot_platform_api_key',
        'openai_api_key', 'openai_api_key_app', 'openai_api_key_bot',
        'google_calendar_client_id', 'google_calendar_client_secret', 'google_oauth_refresh_token',
        'microsoft_client_id', 'microsoft_client_secret', 'microsoft_tenant_id', 'microsoft_oauth_refresh_token',
        'meta_ads_access_token', 'meta_capi_access_token',
        'payphone_link_token', 'payphone_link_store_id',
        'onboarding_telegram_bot_token'
    ]));

-- Compatibilidad: las claves existentes, anteriores a esta tabla de
-- procedencia, se consideran del cliente. Solo una fila explícita
-- simplia_trial activa el reemplazo obligatorio tras el pago.
create or replace function public.customer_openai_bot_key_required(p_organization_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
    select case
        when not (
            auth.role() = 'service_role'
            or public.is_organization_member(p_organization_id)
            or public.check_is_platform_admin()
        ) then false
        else exists (
            select 1
            from public.organization_openai_bot_key_state s
            join public.organization_subscriptions sub
              on sub.organization_id = s.organization_id
             and sub.status in ('active', 'past_due')
            where s.organization_id = p_organization_id
              and s.key_source = 'simplia_trial'
        )
    end;
$$;

revoke all on function public.customer_openai_bot_key_required(uuid) from public, anon;
grant execute on function public.customer_openai_bot_key_required(uuid) to authenticated, service_role;

comment on table public.organization_openai_bot_key_state is
    'Procedencia de la clave OpenAI del bot: temporal de Simplia durante trial o propia del cliente.';
comment on table public.organization_onboarding_channels is
    'Configuración opcional de Telegram y widget web capturada antes de provisionar Chatwoot.';
