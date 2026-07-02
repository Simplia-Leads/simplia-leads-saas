create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

do $$
begin
    create type public.app_role as enum ('platform_admin', 'company_admin', 'operator');
exception
    when duplicate_object then null;
end $$;

create table if not exists public.dashboard_tag_settings (
    id uuid primary key default gen_random_uuid(),
    account_id bigint unique,
    settings jsonb not null default '{}'::jsonb,
    updated_at timestamptz default now()
);

create table if not exists public.user_profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    email text not null,
    display_name text,
    role public.app_role not null default 'operator'::public.app_role,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create or replace function public.update_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.user_profiles (id, email, role)
    values (new.id, new.email, 'operator'::public.app_role)
    on conflict (id) do nothing;

    return new;
end;
$$;

create or replace function public.check_is_platform_admin()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
    return exists (
        select 1
        from public.user_profiles
        where id = auth.uid()
          and role = 'platform_admin'::public.app_role
    );
end;
$$;

drop trigger if exists update_user_profiles_updated_at on public.user_profiles;
create trigger update_user_profiles_updated_at
before update on public.user_profiles
for each row
execute function public.update_updated_at();

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row
execute function public.handle_new_user();

alter table public.dashboard_tag_settings enable row level security;
alter table public.user_profiles enable row level security;

drop policy if exists authenticated_dashboard_settings on public.dashboard_tag_settings;
create policy authenticated_dashboard_settings
on public.dashboard_tag_settings
for all
to authenticated
using (true)
with check (true);

drop policy if exists read_self on public.user_profiles;
create policy read_self
on public.user_profiles
for select
to authenticated
using (auth.uid() = id);

drop policy if exists admin_all on public.user_profiles;
create policy admin_all
on public.user_profiles
for all
to authenticated
using (public.check_is_platform_admin());

revoke all on public.dashboard_tag_settings from anon;
revoke all on public.user_profiles from anon;
grant select, insert, update, delete on public.dashboard_tag_settings to authenticated, service_role;
grant select, insert, update, delete on public.user_profiles to authenticated, service_role;
grant execute on function public.handle_new_user() to service_role;
grant execute on function public.check_is_platform_admin() to authenticated, service_role;

create schema if not exists cw;

create table if not exists cw.account_config (
    id uuid primary key default gen_random_uuid(),
    company_name text not null,
    chatwoot_base_url text not null,
    chatwoot_account_id bigint not null unique,
    timezone text not null default 'America/Guayaquil',
    notes text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists cw.sync_cursor (
    cursor_name text primary key,
    last_since_ts timestamptz,
    last_until_ts timestamptz,
    cursor_payload jsonb not null default '{}'::jsonb,
    updated_at timestamptz not null default now()
);

create table if not exists cw.sync_runs (
    id bigserial primary key,
    sync_type text not null,
    started_at timestamptz not null default now(),
    finished_at timestamptz,
    status text not null default 'running'
        check (status in ('running', 'success', 'partial', 'error')),
    stats jsonb not null default '{}'::jsonb,
    error_message text,
    created_at timestamptz not null default now()
);

create table if not exists cw.raw_ingest (
    id bigserial primary key,
    source_type text not null check (source_type in ('api', 'webhook', 'manual', 'repair')),
    endpoint_name text not null,
    event_name text,
    entity_type text,
    chatwoot_entity_id bigint,
    payload jsonb not null,
    fetched_at timestamptz not null default now(),
    processed boolean not null default false,
    processing_error text
);

create table if not exists cw.inboxes (
    chatwoot_inbox_id bigint primary key,
    name text,
    website_url text,
    channel_type text,
    avatar_url text,
    widget_color text,
    website_token text,
    enable_auto_assignment boolean,
    web_widget_script text,
    welcome_title text,
    welcome_tagline text,
    greeting_enabled boolean,
    raw_payload jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists cw.teams (
    chatwoot_team_id bigint primary key,
    name text,
    description text,
    allow_auto_assign boolean,
    is_member boolean,
    raw_payload jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists cw.attribute_definitions (
    id bigserial primary key,
    chatwoot_attribute_id bigint not null unique,
    attribute_scope text not null check (attribute_scope in ('contact', 'conversation', 'unknown')),
    attribute_key text not null,
    attribute_display_name text,
    attribute_display_type text,
    attribute_description text,
    regex_pattern text,
    regex_cue text,
    attribute_values jsonb,
    attribute_model text,
    default_value jsonb,
    created_at_chatwoot timestamptz,
    updated_at_chatwoot timestamptz,
    raw_payload jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists cw.contacts_current (
    chatwoot_contact_id bigint primary key,
    lead_identity_key text,
    identifier text,
    name text,
    phone_number text,
    email text,
    blocked boolean,
    thumbnail text,
    availability_status text,
    additional_attributes jsonb not null default '{}'::jsonb,
    custom_attributes jsonb not null default '{}'::jsonb,
    created_at_chatwoot timestamptz,
    last_activity_at_chatwoot timestamptz,
    first_seen_at timestamptz not null default now(),
    last_seen_at timestamptz not null default now(),
    raw_payload jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists cw.contact_inboxes (
    id bigserial primary key,
    chatwoot_contact_id bigint not null references cw.contacts_current(chatwoot_contact_id) on delete cascade,
    chatwoot_inbox_id bigint,
    source_id text,
    inbox_name text,
    channel_type text,
    provider text,
    raw_payload jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists cw.conversations_current (
    chatwoot_conversation_id bigint primary key,
    chatwoot_contact_id bigint references cw.contacts_current(chatwoot_contact_id) on delete set null,
    chatwoot_account_id bigint,
    chatwoot_inbox_id bigint,
    chatwoot_team_id bigint,
    assignee_id bigint,
    uuid text,
    status text,
    priority text,
    can_reply boolean,
    muted boolean,
    snoozed_until timestamptz,
    unread_count integer,
    labels text[] not null default '{}'::text[],
    business_stage_current text,
    additional_attributes jsonb not null default '{}'::jsonb,
    custom_attributes jsonb not null default '{}'::jsonb,
    conversation_custom_attributes jsonb not null default '{}'::jsonb,
    contact_custom_attributes jsonb not null default '{}'::jsonb,
    meta jsonb not null default '{}'::jsonb,
    applied_sla jsonb not null default '{}'::jsonb,
    sla_events jsonb not null default '[]'::jsonb,
    inbox_name text,
    channel_type text,
    provider text,
    conversation_url text,
    timestamp_text text,
    first_reply_created_at_chatwoot timestamptz,
    agent_last_seen_at_chatwoot timestamptz,
    assignee_last_seen_at_chatwoot timestamptz,
    contact_last_seen_at_chatwoot timestamptz,
    waiting_since_chatwoot timestamptz,
    last_activity_at_chatwoot timestamptz,
    created_at_chatwoot timestamptz,
    updated_at_chatwoot timestamptz,
    last_non_activity_message_id bigint,
    last_non_activity_message_preview text,
    first_message_at timestamptz,
    last_message_at timestamptz,
    last_incoming_message_at timestamptz,
    last_outgoing_message_at timestamptz,
    total_messages integer not null default 0,
    nombre_completo text,
    fecha_visita text,
    hora_visita text,
    agencia text,
    celular text,
    correo text,
    campana text,
    ciudad text,
    edad text,
    canal text,
    agente boolean,
    score_interes numeric,
    monto_operacion text,
    fecha_monto_operacion timestamptz,
    perfil_url text,
    raw_payload jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists cw.contact_attribute_history (
    id bigserial primary key,
    chatwoot_contact_id bigint not null references cw.contacts_current(chatwoot_contact_id) on delete cascade,
    attribute_key text not null,
    old_value jsonb,
    new_value jsonb,
    changed_at timestamptz not null default now(),
    change_source text not null default 'sync' check (change_source in ('sync', 'webhook', 'repair', 'manual')),
    created_at timestamptz not null default now(),
    event_key text
);

create table if not exists cw.conversation_attribute_history (
    id bigserial primary key,
    chatwoot_conversation_id bigint not null references cw.conversations_current(chatwoot_conversation_id) on delete cascade,
    attribute_key text not null,
    old_value jsonb,
    new_value jsonb,
    changed_at timestamptz not null default now(),
    change_source text not null default 'sync' check (change_source in ('sync', 'webhook', 'repair', 'manual')),
    created_at timestamptz not null default now(),
    event_key text
);

create table if not exists cw.conversation_label_history (
    id bigserial primary key,
    chatwoot_conversation_id bigint not null references cw.conversations_current(chatwoot_conversation_id) on delete cascade,
    label text not null,
    action text not null check (action in ('added', 'removed')),
    changed_at timestamptz not null default now(),
    change_source text not null default 'sync' check (change_source in ('sync', 'webhook', 'repair', 'manual')),
    created_at timestamptz not null default now()
);

create table if not exists cw.business_stage_history (
    id bigserial primary key,
    chatwoot_conversation_id bigint not null references cw.conversations_current(chatwoot_conversation_id) on delete cascade,
    old_stage text,
    new_stage text,
    changed_at timestamptz not null default now(),
    change_reason text,
    change_source text not null default 'sync'
        check (change_source in ('sync', 'webhook', 'repair', 'manual', 'bot')),
    created_at timestamptz not null default now()
);

create table if not exists cw.messages (
    chatwoot_message_id bigint primary key,
    chatwoot_conversation_id bigint not null references cw.conversations_current(chatwoot_conversation_id) on delete cascade,
    chatwoot_contact_id bigint,
    chatwoot_account_id bigint,
    chatwoot_inbox_id bigint,
    sender_id bigint,
    sender_type text,
    message_type text,
    message_direction text not null default 'unknown'
        check (message_direction in ('incoming', 'outgoing', 'activity', 'note', 'unknown')),
    content text,
    content_type text,
    content_attributes jsonb not null default '{}'::jsonb,
    additional_attributes jsonb not null default '{}'::jsonb,
    external_source_ids jsonb not null default '{}'::jsonb,
    attachments jsonb not null default '[]'::jsonb,
    sender jsonb not null default '{}'::jsonb,
    sentiment jsonb not null default '{}'::jsonb,
    processed_message_content text,
    source_id text,
    status text,
    is_private boolean not null default false,
    created_at_chatwoot timestamptz,
    updated_at_chatwoot timestamptz,
    raw_payload jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create table if not exists cw.reporting_events (
    chatwoot_reporting_event_id bigint primary key,
    name text,
    value numeric,
    value_in_business_hours numeric,
    event_start_time timestamptz,
    event_end_time timestamptz,
    chatwoot_account_id bigint,
    chatwoot_conversation_id bigint,
    chatwoot_inbox_id bigint,
    chatwoot_user_id bigint,
    created_at_chatwoot timestamptz,
    updated_at_chatwoot timestamptz,
    raw_payload jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create table if not exists cw.daily_metrics (
    id bigserial primary key,
    metric_date date not null,
    metric_scope text not null
        check (metric_scope in ('summary', 'activities', 'unique', 'stage', 'label', 'channel', 'inbox', 'team', 'sla', 'custom')),
    metric_name text not null,
    metric_value numeric not null,
    dimensions jsonb not null default '{}'::jsonb,
    calculated_at timestamptz not null default now(),
    dim_hash text generated always as (md5((dimensions)::text)) stored
);

create table if not exists cw.automated_reports (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    frequency text not null default 'weekly',
    schedule_days text[] not null default '{}'::text[],
    schedule_month_day integer,
    schedule_time time not null default '08:00:00',
    recipients text not null,
    is_active boolean default true,
    last_run_at timestamptz,
    report_scope text not null default 'tab' check (report_scope in ('tab', 'critical_profile')),
    tab_ids text[] not null default '{}'::text[],
    critical_profile_key text,
    file_formats text[] not null default array['excel']::text[],
    date_range_mode text not null default 'closed_period' check (date_range_mode in ('closed_period', 'current_filters')),
    filters jsonb not null default '{}'::jsonb,
    created_by uuid references auth.users(id) on delete set null,
    created_by_email text,
    last_status text,
    last_error text,
    created_at timestamptz default now(),
    updated_at timestamptz default now()
);

create table if not exists cw.dashboard_tag_settings (
    id uuid primary key default gen_random_uuid(),
    account_id bigint unique,
    settings jsonb not null default '{}'::jsonb,
    updated_at timestamptz default now()
);

create table if not exists cw.conversation_label_events (
    id bigint generated by default as identity primary key,
    chatwoot_conversation_id bigint not null,
    previous_labels text[] not null default '{}'::text[],
    next_labels text[] not null default '{}'::text[],
    added_labels text[] not null default '{}'::text[],
    removed_labels text[] not null default '{}'::text[],
    event_source text not null default 'sync_diff'
        check (event_source in ('dashboard', 'webhook', 'sync_diff', 'repair')),
    occurred_at timestamptz not null default now(),
    detected_at timestamptz not null default now(),
    raw_payload jsonb not null default '{}'::jsonb,
    event_key text unique,
    created_at timestamptz not null default now()
);

create table if not exists cw.automated_report_runs (
    id uuid primary key default gen_random_uuid(),
    automated_report_id uuid references cw.automated_reports(id) on delete set null,
    status text not null default 'running' check (status in ('running', 'success', 'error', 'skipped')),
    recipients text,
    file_formats text[] not null default '{}'::text[],
    report_scope text,
    tab_ids text[] not null default '{}'::text[],
    critical_profile_key text,
    scheduled_for timestamptz,
    started_at timestamptz not null default now(),
    finished_at timestamptz,
    error_message text,
    metadata jsonb not null default '{}'::jsonb
);

create index if not exists idx_cw_conversations_created_at on cw.conversations_current (created_at_chatwoot desc);
create index if not exists idx_cw_conversations_last_activity on cw.conversations_current (last_activity_at_chatwoot desc);
create index if not exists idx_cw_conversations_labels_gin on cw.conversations_current using gin (labels);
create index if not exists idx_cw_conversations_attrs_gin on cw.conversations_current using gin (custom_attributes);
create index if not exists idx_cw_messages_created_at on cw.messages (created_at_chatwoot desc);
create index if not exists idx_cw_messages_conversation on cw.messages (chatwoot_conversation_id, created_at_chatwoot);
create unique index if not exists idx_cw_daily_metrics_unique on cw.daily_metrics (metric_date, metric_scope, metric_name, dim_hash);
create index if not exists automated_reports_active_schedule_idx on cw.automated_reports (is_active, frequency, schedule_time);
create index if not exists automated_report_runs_report_started_idx on cw.automated_report_runs (automated_report_id, started_at desc);

alter table cw.account_config enable row level security;
alter table cw.sync_cursor enable row level security;
alter table cw.sync_runs enable row level security;
alter table cw.raw_ingest enable row level security;
alter table cw.inboxes enable row level security;
alter table cw.teams enable row level security;
alter table cw.attribute_definitions enable row level security;
alter table cw.contacts_current enable row level security;
alter table cw.contact_inboxes enable row level security;
alter table cw.conversations_current enable row level security;
alter table cw.contact_attribute_history enable row level security;
alter table cw.conversation_attribute_history enable row level security;
alter table cw.conversation_label_history enable row level security;
alter table cw.business_stage_history enable row level security;
alter table cw.messages enable row level security;
alter table cw.reporting_events enable row level security;
alter table cw.daily_metrics enable row level security;
alter table cw.automated_reports enable row level security;
alter table cw.dashboard_tag_settings enable row level security;
alter table cw.conversation_label_events enable row level security;
alter table cw.automated_report_runs enable row level security;

grant usage on schema cw to authenticated, service_role;
grant select, insert, update, delete on all tables in schema cw to authenticated;
grant all on all tables in schema cw to service_role;
grant usage, select on all sequences in schema cw to authenticated, service_role;

do $$
declare
    table_name text;
begin
    foreach table_name in array array[
        'account_config','sync_cursor','sync_runs','inboxes','teams','attribute_definitions',
        'contacts_current','contact_inboxes','conversations_current','messages','reporting_events',
        'daily_metrics','automated_reports','dashboard_tag_settings','conversation_label_events',
        'automated_report_runs'
    ] loop
        if not exists (
            select 1
            from pg_policies
            where schemaname = 'cw'
              and tablename = table_name
              and policyname = 'authenticated_all'
        ) then
            execute format(
                'create policy authenticated_all on cw.%I for all to authenticated using (true) with check (true)',
                table_name
            );
        end if;
    end loop;
end $$;
