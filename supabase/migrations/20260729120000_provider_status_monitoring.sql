-- SL-PMO-008 / Control operativo de proveedores.
-- Estado global de terceros: no pertenece a una organización y nunca se expone
-- por PostgREST. Toda lectura/escritura pasa por provider-status-api.

create table if not exists public.provider_status_sources (
    id uuid primary key default gen_random_uuid(),
    provider_key text not null unique,
    display_name text not null,
    status_page_url text not null,
    json_url text not null,
    is_enabled boolean not null default true,
    email_notifications_enabled boolean not null default true,
    aggregate_status text not null default 'unknown'
        check (aggregate_status in ('operational', 'degraded', 'downtime', 'maintenance', 'unknown')),
    source_updated_at timestamptz,
    last_checked_at timestamptz,
    last_success_at timestamptz,
    last_failure_at timestamptz,
    consecutive_failures integer not null default 0 check (consecutive_failures >= 0),
    failure_alert_open boolean not null default false,
    last_error text,
    initialized_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.provider_status_notification_recipients (
    id uuid primary key default gen_random_uuid(),
    source_id uuid not null references public.provider_status_sources(id) on delete cascade,
    email text not null,
    is_active boolean not null default true,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (source_id, email),
    check (email = lower(trim(email))),
    check (email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')
);

create table if not exists public.provider_status_components (
    id uuid primary key default gen_random_uuid(),
    source_id uuid not null references public.provider_status_sources(id) on delete cascade,
    external_id text not null,
    section_external_id text,
    section_name text,
    section_position integer not null default 0,
    public_name text not null,
    position integer not null default 0,
    availability numeric(7,4),
    current_status text not null default 'unknown'
        check (current_status in ('operational', 'degraded', 'downtime', 'maintenance', 'unknown')),
    source_payload jsonb not null default '{}'::jsonb,
    first_seen_at timestamptz not null default now(),
    last_seen_at timestamptz not null default now(),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (source_id, external_id)
);

create table if not exists public.provider_status_incidents (
    id uuid primary key default gen_random_uuid(),
    source_id uuid not null references public.provider_status_sources(id) on delete cascade,
    external_id text not null,
    title text not null,
    report_type text,
    status text not null
        check (status in ('degraded', 'downtime', 'maintenance', 'resolved')),
    starts_at timestamptz,
    ends_at timestamptz,
    source_url text,
    affected_components jsonb not null default '[]'::jsonb,
    acknowledged_at timestamptz,
    acknowledged_by uuid references auth.users(id) on delete set null,
    assigned_to uuid references auth.users(id) on delete set null,
    internal_note text,
    first_seen_at timestamptz not null default now(),
    last_seen_at timestamptz not null default now(),
    resolved_at timestamptz,
    source_payload jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (source_id, external_id)
);

-- Inmutable por versión: Better Stack puede conservar el mismo id externo y
-- editar el contenido. El hash crea una nueva versión sin perder la anterior.
create table if not exists public.provider_status_updates (
    id uuid primary key default gen_random_uuid(),
    incident_id uuid not null references public.provider_status_incidents(id) on delete cascade,
    external_id text not null,
    content_hash text not null,
    message text not null,
    published_at timestamptz not null,
    affected_components jsonb not null default '[]'::jsonb,
    source_payload jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    unique (incident_id, external_id, content_hash)
);

create table if not exists public.provider_status_sync_runs (
    id uuid primary key default gen_random_uuid(),
    source_id uuid references public.provider_status_sources(id) on delete set null,
    trigger_type text not null default 'cron'
        check (trigger_type in ('cron', 'manual')),
    status text not null default 'running'
        check (status in ('running', 'success', 'error')),
    started_at timestamptz not null default now(),
    finished_at timestamptz,
    http_status integer,
    error_message text,
    counters jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create table if not exists public.provider_status_notification_deliveries (
    id uuid primary key default gen_random_uuid(),
    source_id uuid references public.provider_status_sources(id) on delete set null,
    incident_id uuid references public.provider_status_incidents(id) on delete set null,
    update_id uuid references public.provider_status_updates(id) on delete set null,
    event_key text not null unique,
    event_type text not null
        check (event_type in ('bootstrap_active', 'incident_new', 'incident_update', 'incident_resolved', 'monitor_failure', 'monitor_recovered', 'test')),
    status text not null default 'pending'
        check (status in ('pending', 'sending', 'sent', 'failed', 'suppressed')),
    recipients text[] not null default '{}'::text[],
    payload jsonb not null default '{}'::jsonb,
    attempts integer not null default 0 check (attempts >= 0),
    resend_email_id text,
    last_error text,
    created_at timestamptz not null default now(),
    sent_at timestamptz,
    updated_at timestamptz not null default now()
);

create table if not exists public.customer_service_notices (
    id uuid primary key default gen_random_uuid(),
    incident_id uuid references public.provider_status_incidents(id) on delete set null,
    title text not null check (char_length(trim(title)) between 3 and 160),
    message text not null check (char_length(trim(message)) between 10 and 4000),
    notice_type text not null default 'incident' check (notice_type in ('incident', 'resolution')),
    scope text not null check (scope in ('all', 'selected')),
    status text not null default 'active' check (status in ('active', 'closed')),
    published_at timestamptz not null default now(),
    published_by uuid not null references auth.users(id) on delete restrict,
    closed_at timestamptz,
    closed_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.customer_service_notice_targets (
    notice_id uuid not null references public.customer_service_notices(id) on delete cascade,
    organization_id uuid not null references public.organizations(id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (notice_id, organization_id)
);

create index if not exists provider_status_components_source_order_idx
    on public.provider_status_components (source_id, section_position, position);
create index if not exists provider_status_incidents_source_status_idx
    on public.provider_status_incidents (source_id, status, starts_at desc);
create index if not exists provider_status_updates_incident_published_idx
    on public.provider_status_updates (incident_id, published_at desc);
create index if not exists provider_status_sync_runs_source_started_idx
    on public.provider_status_sync_runs (source_id, started_at desc);
create index if not exists provider_status_deliveries_retry_idx
    on public.provider_status_notification_deliveries (status, attempts, created_at);
create index if not exists customer_service_notices_active_idx
    on public.customer_service_notices (status, published_at desc);
create index if not exists customer_service_notice_targets_org_idx
    on public.customer_service_notice_targets (organization_id, notice_id);

drop trigger if exists update_provider_status_sources_updated_at on public.provider_status_sources;
create trigger update_provider_status_sources_updated_at
before update on public.provider_status_sources
for each row execute function public.update_updated_at();

drop trigger if exists update_provider_status_recipients_updated_at on public.provider_status_notification_recipients;
create trigger update_provider_status_recipients_updated_at
before update on public.provider_status_notification_recipients
for each row execute function public.update_updated_at();

drop trigger if exists update_provider_status_components_updated_at on public.provider_status_components;
create trigger update_provider_status_components_updated_at
before update on public.provider_status_components
for each row execute function public.update_updated_at();

drop trigger if exists update_provider_status_incidents_updated_at on public.provider_status_incidents;
create trigger update_provider_status_incidents_updated_at
before update on public.provider_status_incidents
for each row execute function public.update_updated_at();

drop trigger if exists update_provider_status_deliveries_updated_at on public.provider_status_notification_deliveries;
create trigger update_provider_status_deliveries_updated_at
before update on public.provider_status_notification_deliveries
for each row execute function public.update_updated_at();

drop trigger if exists update_customer_service_notices_updated_at on public.customer_service_notices;
create trigger update_customer_service_notices_updated_at
before update on public.customer_service_notices
for each row execute function public.update_updated_at();

insert into public.provider_status_sources (
    provider_key,
    display_name,
    status_page_url,
    json_url
)
values (
    'chatwoot',
    'Chatwoot',
    'https://status.chatwoot.com',
    'https://status.chatwoot.com/index.json'
)
on conflict (provider_key) do update
set display_name = excluded.display_name,
    status_page_url = excluded.status_page_url,
    json_url = excluded.json_url;

insert into public.provider_status_notification_recipients (source_id, email)
select id, 'justin.gomezcoello@simpliaconsulting.com'
from public.provider_status_sources
where provider_key = 'chatwoot'
on conflict (source_id, email) do nothing;

-- La retención se ejecuta en cada sincronización. La función también queda
-- disponible para operación manual desde service_role.
create or replace function public.cleanup_provider_status_sync_runs()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    deleted_count integer;
begin
    delete from public.provider_status_sync_runs
    where created_at < now() - interval '90 days';
    get diagnostics deleted_count = row_count;
    return deleted_count;
end;
$$;

revoke all on function public.cleanup_provider_status_sync_runs() from public, anon, authenticated;
grant execute on function public.cleanup_provider_status_sync_runs() to service_role;

alter table public.provider_status_sources enable row level security;
alter table public.provider_status_notification_recipients enable row level security;
alter table public.provider_status_components enable row level security;
alter table public.provider_status_incidents enable row level security;
alter table public.provider_status_updates enable row level security;
alter table public.provider_status_sync_runs enable row level security;
alter table public.provider_status_notification_deliveries enable row level security;
alter table public.customer_service_notices enable row level security;
alter table public.customer_service_notice_targets enable row level security;

revoke all on table public.provider_status_sources from anon, authenticated;
revoke all on table public.provider_status_notification_recipients from anon, authenticated;
revoke all on table public.provider_status_components from anon, authenticated;
revoke all on table public.provider_status_incidents from anon, authenticated;
revoke all on table public.provider_status_updates from anon, authenticated;
revoke all on table public.provider_status_sync_runs from anon, authenticated;
revoke all on table public.provider_status_notification_deliveries from anon, authenticated;
revoke all on table public.customer_service_notices from anon, authenticated;
revoke all on table public.customer_service_notice_targets from anon, authenticated;

grant all on table public.provider_status_sources to service_role;
grant all on table public.provider_status_notification_recipients to service_role;
grant all on table public.provider_status_components to service_role;
grant all on table public.provider_status_incidents to service_role;
grant all on table public.provider_status_updates to service_role;
grant all on table public.provider_status_sync_runs to service_role;
grant all on table public.provider_status_notification_deliveries to service_role;
grant all on table public.customer_service_notices to service_role;
grant all on table public.customer_service_notice_targets to service_role;

comment on table public.provider_status_sources is
    'Configuración y estado vigente de proveedores globales; acceso exclusivo por provider-status-api.';
comment on table public.provider_status_sync_runs is
    'Evidencia end-to-end del monitor. Un cron HTTP exitoso no sustituye esta tabla.';
comment on table public.customer_service_notices is
    'Avisos manuales redactados por Simplia; nunca copia automática del comunicado del proveedor.';
