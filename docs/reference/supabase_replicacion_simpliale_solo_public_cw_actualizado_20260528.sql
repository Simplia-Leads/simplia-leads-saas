-- Documento generado para replicar Supabase SimpliaLeads.
-- Ejecutar por bloques en Supabase SQL Editor.
-- Reemplazar <PROJECT_REF>, <SUPABASE_SERVICE_ROLE_KEY_O_JWT_VALIDO> y correos/secretos.
-- Fecha: 2026-05-18.


-- ========================================================================
-- INICIO BLOQUE 01: public minimo autorizado + seguridad
-- DONDE SE EJECUTA: Supabase > SQL Editor
-- INSTRUCCION: copiar desde INICIO BLOQUE 01 hasta FIN BLOQUE 01, pegar en SQL Editor y ejecutar.
-- ========================================================================

-- =============================================================
-- BLOQUE A - PUBLIC MINIMO PERMITIDO
-- Incluye:
-- - public.dashboard_tag_settings
-- - public.user_profiles
-- No crea otras tablas public. Tablas de n8n, citas, logs,
-- formularios u operaciones especiales se crean aparte segun
-- las reglas de negocio de cada compania.
-- =============================================================

create extension if not exists pgcrypto with schema extensions;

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

-- ========================================================================
-- FIN BLOQUE 01: public minimo autorizado + seguridad
-- ========================================================================


-- ========================================================================
-- INICIO BLOQUE 02: schema cw base completo
-- DONDE SE EJECUTA: Supabase > SQL Editor
-- INSTRUCCION: copiar desde INICIO BLOQUE 02 hasta FIN BLOQUE 02, pegar en SQL Editor y ejecutar.
-- ========================================================================

-- =============================================================
-- BASE DESDE CERO - SCHEMA CW PARA SIMPLIALEADS
-- Ejecutar en Supabase SQL Editor antes de desplegar funciones.
-- Sustituir valores entre <...> por los datos del nuevo proyecto.
-- =============================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;
create extension if not exists pg_cron with schema pg_catalog;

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

-- Politicas base. Para datos sensibles, endurecer por tenant antes de multiempresa real.
do $$
declare
    t text;
begin
    foreach t in array array[
        'account_config','sync_cursor','sync_runs','inboxes','teams','attribute_definitions',
        'contacts_current','contact_inboxes','conversations_current','messages','reporting_events',
        'daily_metrics','automated_reports','dashboard_tag_settings','conversation_label_events'
    ] loop
        if not exists (
            select 1 from pg_policies
            where schemaname = 'cw' and tablename = t and policyname = 'authenticated_all'
        ) then
            execute format(
                'create policy authenticated_all on cw.%I for all to authenticated using (true) with check (true)',
                t
            );
        end if;
    end loop;
end $$;

-- ========================================================================
-- FIN BLOQUE 02: schema cw base completo
-- ========================================================================


-- ========================================================================
-- INICIO BLOQUE 03: funciones, indices y triggers cw iniciales
-- DONDE SE EJECUTA: Supabase > SQL Editor
-- INSTRUCCION: copiar desde INICIO BLOQUE 03 hasta FIN BLOQUE 03, pegar en SQL Editor y ejecutar.
-- ========================================================================

-- =============================================================
-- BLOQUE B - FUNCIONES, INDICES Y TRIGGERS CW QUE VENIAN DE LA
-- MIGRACION INICIAL REMOTA
-- =============================================================

create or replace function cw.set_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

create or replace function cw.capture_contact_attribute_history()
returns trigger
language plpgsql
as $$
declare
    k text;
    old_j jsonb;
    new_j jsonb;
begin
    new_j := coalesce(new.custom_attributes, '{}'::jsonb);

    if tg_op = 'INSERT' then
        for k in select jsonb_object_keys(new_j)
        loop
            insert into cw.contact_attribute_history (
                chatwoot_contact_id, attribute_key, old_value, new_value, changed_at, change_source
            )
            values (
                new.chatwoot_contact_id,
                k,
                null,
                new_j -> k,
                coalesce(new.last_activity_at_chatwoot, new.created_at_chatwoot, now()),
                'sync'
            );
        end loop;

        return new;
    end if;

    old_j := coalesce(old.custom_attributes, '{}'::jsonb);

    if old_j is distinct from new_j then
        for k in
            select key
            from (
                select jsonb_object_keys(old_j) as key
                union
                select jsonb_object_keys(new_j) as key
            ) s
        loop
            if (old_j -> k) is distinct from (new_j -> k) then
                insert into cw.contact_attribute_history (
                    chatwoot_contact_id, attribute_key, old_value, new_value, changed_at, change_source
                )
                values (
                    new.chatwoot_contact_id,
                    k,
                    old_j -> k,
                    new_j -> k,
                    now(),
                    'sync'
                );
            end if;
        end loop;
    end if;

    return new;
end;
$$;

create or replace function cw.capture_conversation_history()
returns trigger
language plpgsql
as $$
declare
    k text;
    lbl text;
    old_j jsonb;
    new_j jsonb;
    old_labels text[];
    new_labels text[];
begin
    new_j := coalesce(new.custom_attributes, '{}'::jsonb);
    new_labels := coalesce(new.labels, '{}'::text[]);

    if tg_op = 'INSERT' then
        if new.business_stage_current is not null then
            insert into cw.business_stage_history (
                chatwoot_conversation_id, old_stage, new_stage, changed_at, change_reason, change_source
            )
            values (
                new.chatwoot_conversation_id,
                null,
                new.business_stage_current,
                coalesce(new.updated_at_chatwoot, new.created_at_chatwoot, now()),
                'initial sync',
                'sync'
            );
        end if;

        foreach lbl in array new_labels
        loop
            insert into cw.conversation_label_history (
                chatwoot_conversation_id, label, action, changed_at, change_source
            )
            values (
                new.chatwoot_conversation_id,
                lbl,
                'added',
                coalesce(new.updated_at_chatwoot, new.created_at_chatwoot, now()),
                'sync'
            );
        end loop;

        for k in select jsonb_object_keys(new_j)
        loop
            insert into cw.conversation_attribute_history (
                chatwoot_conversation_id, attribute_key, old_value, new_value, changed_at, change_source
            )
            values (
                new.chatwoot_conversation_id,
                k,
                null,
                new_j -> k,
                coalesce(new.updated_at_chatwoot, new.created_at_chatwoot, now()),
                'sync'
            );
        end loop;

        return new;
    end if;

    if old.business_stage_current is distinct from new.business_stage_current then
        insert into cw.business_stage_history (
            chatwoot_conversation_id, old_stage, new_stage, changed_at, change_reason, change_source
        )
        values (
            new.chatwoot_conversation_id,
            old.business_stage_current,
            new.business_stage_current,
            now(),
            'stage changed on sync',
            'sync'
        );
    end if;

    old_labels := coalesce(old.labels, '{}'::text[]);

    for lbl in (
        select unnest(new_labels)
        except
        select unnest(old_labels)
    )
    loop
        insert into cw.conversation_label_history (
            chatwoot_conversation_id, label, action, changed_at, change_source
        )
        values (
            new.chatwoot_conversation_id,
            lbl,
            'added',
            now(),
            'sync'
        );
    end loop;

    for lbl in (
        select unnest(old_labels)
        except
        select unnest(new_labels)
    )
    loop
        insert into cw.conversation_label_history (
            chatwoot_conversation_id, label, action, changed_at, change_source
        )
        values (
            new.chatwoot_conversation_id,
            lbl,
            'removed',
            now(),
            'sync'
        );
    end loop;

    old_j := coalesce(old.custom_attributes, '{}'::jsonb);

    if old_j is distinct from new_j then
        for k in
            select key
            from (
                select jsonb_object_keys(old_j) as key
                union
                select jsonb_object_keys(new_j) as key
            ) s
        loop
            if (old_j -> k) is distinct from (new_j -> k) then
                insert into cw.conversation_attribute_history (
                    chatwoot_conversation_id, attribute_key, old_value, new_value, changed_at, change_source
                )
                values (
                    new.chatwoot_conversation_id,
                    k,
                    old_j -> k,
                    new_j -> k,
                    now(),
                    'sync'
                );
            end if;
        end loop;
    end if;

    return new;
end;
$$;

create unique index if not exists attribute_definitions_attribute_scope_attribute_key_key
    on cw.attribute_definitions (attribute_scope, attribute_key);

create unique index if not exists contact_inboxes_chatwoot_contact_id_chatwoot_inbox_id_sourc_key
    on cw.contact_inboxes (chatwoot_contact_id, chatwoot_inbox_id, source_id);

create index if not exists idx_contacts_current_lead_identity
    on cw.contacts_current (lead_identity_key);
create index if not exists idx_contacts_current_last_seen
    on cw.contacts_current (last_seen_at desc);
create index if not exists idx_contacts_current_custom_attrs_gin
    on cw.contacts_current using gin (custom_attributes);
create index if not exists idx_contacts_current_additional_attrs_gin
    on cw.contacts_current using gin (additional_attributes);

create index if not exists idx_conversations_current_contact
    on cw.conversations_current (chatwoot_contact_id);
create index if not exists idx_conversations_current_status
    on cw.conversations_current (status);
create index if not exists idx_conversations_current_stage
    on cw.conversations_current (business_stage_current);
create index if not exists idx_conversations_current_last_activity
    on cw.conversations_current (last_activity_at_chatwoot desc);
create index if not exists idx_conversations_current_labels_gin
    on cw.conversations_current using gin (labels);
create index if not exists idx_conversations_current_custom_attrs_gin
    on cw.conversations_current using gin (custom_attributes);

create index if not exists idx_messages_conversation_date
    on cw.messages (chatwoot_conversation_id, created_at_chatwoot desc);
create index if not exists idx_messages_contact_date
    on cw.messages (chatwoot_contact_id, created_at_chatwoot desc);
create index if not exists idx_messages_content_attrs_gin
    on cw.messages using gin (content_attributes);

create index if not exists idx_contact_attribute_history_lookup
    on cw.contact_attribute_history (chatwoot_contact_id, attribute_key, changed_at desc);
create unique index if not exists contact_attribute_history_event_key_idx
    on cw.contact_attribute_history (event_key)
    where event_key is not null;

create index if not exists idx_conversation_attribute_history_lookup
    on cw.conversation_attribute_history (chatwoot_conversation_id, attribute_key, changed_at desc);
create unique index if not exists conversation_attribute_history_event_key_idx
    on cw.conversation_attribute_history (event_key)
    where event_key is not null;

create index if not exists idx_conversation_label_history_lookup
    on cw.conversation_label_history (chatwoot_conversation_id, label, changed_at desc);
create index if not exists idx_business_stage_history_lookup
    on cw.business_stage_history (chatwoot_conversation_id, changed_at desc);
create index if not exists idx_raw_ingest_lookup
    on cw.raw_ingest (entity_type, chatwoot_entity_id, fetched_at desc);
create index if not exists idx_raw_ingest_payload_gin
    on cw.raw_ingest using gin (payload);
create index if not exists idx_reporting_events_lookup
    on cw.reporting_events (chatwoot_conversation_id, name, created_at_chatwoot desc);
create index if not exists idx_reporting_events_date
    on cw.reporting_events (event_start_time, event_end_time);
create index if not exists idx_daily_metrics_lookup
    on cw.daily_metrics (metric_date desc, metric_scope, metric_name);

drop trigger if exists trg_account_config_updated_at on cw.account_config;
create trigger trg_account_config_updated_at
before update on cw.account_config
for each row execute function cw.set_updated_at();

drop trigger if exists trg_sync_cursor_updated_at on cw.sync_cursor;
create trigger trg_sync_cursor_updated_at
before update on cw.sync_cursor
for each row execute function cw.set_updated_at();

drop trigger if exists trg_inboxes_updated_at on cw.inboxes;
create trigger trg_inboxes_updated_at
before update on cw.inboxes
for each row execute function cw.set_updated_at();

drop trigger if exists trg_teams_updated_at on cw.teams;
create trigger trg_teams_updated_at
before update on cw.teams
for each row execute function cw.set_updated_at();

drop trigger if exists trg_attribute_definitions_updated_at on cw.attribute_definitions;
create trigger trg_attribute_definitions_updated_at
before update on cw.attribute_definitions
for each row execute function cw.set_updated_at();

drop trigger if exists trg_contacts_current_updated_at on cw.contacts_current;
create trigger trg_contacts_current_updated_at
before update on cw.contacts_current
for each row execute function cw.set_updated_at();

drop trigger if exists trg_contact_inboxes_updated_at on cw.contact_inboxes;
create trigger trg_contact_inboxes_updated_at
before update on cw.contact_inboxes
for each row execute function cw.set_updated_at();

drop trigger if exists trg_conversations_current_updated_at on cw.conversations_current;
create trigger trg_conversations_current_updated_at
before update on cw.conversations_current
for each row execute function cw.set_updated_at();

drop trigger if exists trg_capture_contact_attribute_history on cw.contacts_current;
create trigger trg_capture_contact_attribute_history
after insert or update of custom_attributes on cw.contacts_current
for each row execute function cw.capture_contact_attribute_history();

drop trigger if exists trg_capture_conversation_history on cw.conversations_current;
create trigger trg_capture_conversation_history
after insert or update of custom_attributes, labels, business_stage_current on cw.conversations_current
for each row execute function cw.capture_conversation_history();

-- ========================================================================
-- FIN BLOQUE 03: funciones, indices y triggers cw iniciales
-- ========================================================================


-- ========================================================================
-- INICIO BLOQUE 04: vault para cron
-- DONDE SE EJECUTA: Supabase > SQL Editor
-- INSTRUCCION: copiar desde INICIO BLOQUE 04 hasta FIN BLOQUE 04, pegar en SQL Editor y ejecutar.
-- ========================================================================

-- =============================================================
-- BLOQUE C - VAULT PARA PG_CRON
-- Reemplaza los placeholders antes de ejecutar este bloque.
-- chatwoot_sync_jwt puede ser la service role key guardada en Vault,
-- porque se usa solo dentro de la base para invocar Edge Functions.
-- =============================================================

do $$
begin
    if not exists (select 1 from vault.secrets where name = 'chatwoot_sync_project_url') then
        perform vault.create_secret(
            'https://<PROJECT_REF>.supabase.co',
            'chatwoot_sync_project_url',
            'Supabase project URL used by pg_cron to invoke Edge Functions'
        );
    end if;

    if not exists (select 1 from vault.secrets where name = 'chatwoot_sync_jwt') then
        perform vault.create_secret(
            '<SUPABASE_SERVICE_ROLE_KEY_O_JWT_VALIDO>',
            'chatwoot_sync_jwt',
            'JWT used by pg_cron to invoke Edge Functions'
        );
    end if;
end $$;

-- ========================================================================
-- FIN BLOQUE 04: vault para cron
-- ========================================================================


-- ========================================================================
-- INICIO BLOQUE 05: migraciones locales cw
-- DONDE SE EJECUTA: Supabase > SQL Editor
-- INSTRUCCION: copiar desde INICIO BLOQUE 05 hasta FIN BLOQUE 05, pegar en SQL Editor y ejecutar.
-- ========================================================================

-- =============================================================
-- MIGRACION LOCAL: 20260421134500_create_conversation_label_events.sql
-- =============================================================

create schema if not exists cw;

create table if not exists cw.conversation_label_events (
    id bigint generated by default as identity primary key,
    chatwoot_conversation_id bigint not null,
    previous_labels text[] not null default '{}'::text[],
    next_labels text[] not null default '{}'::text[],
    added_labels text[] not null default '{}'::text[],
    removed_labels text[] not null default '{}'::text[],
    event_source text not null default 'sync_diff',
    occurred_at timestamp with time zone not null default now(),
    detected_at timestamp with time zone not null default now(),
    raw_payload jsonb not null default '{}'::jsonb,
    event_key text unique,
    created_at timestamp with time zone not null default now(),
    constraint conversation_label_events_source_check
        check (event_source = any (array['dashboard', 'webhook', 'sync_diff', 'repair']))
);

create index if not exists conversation_label_events_conversation_idx
    on cw.conversation_label_events (chatwoot_conversation_id);

create index if not exists conversation_label_events_occurred_idx
    on cw.conversation_label_events (occurred_at);

create index if not exists conversation_label_events_added_gin_idx
    on cw.conversation_label_events using gin (added_labels);

create index if not exists conversation_label_events_removed_gin_idx
    on cw.conversation_label_events using gin (removed_labels);


-- =============================================================
-- MIGRACION LOCAL: 20260426190000_harden_chatwoot_snapshots_and_sync.sql
-- =============================================================

-- Chatwoot current-state snapshots and reliable daily sync.
-- Additive only: keeps historical data and recalculates denormalized fields
-- from conversation attrs first, contact attrs second, legacy snapshot last.

alter table cw.conversations_current
    add column if not exists conversation_custom_attributes jsonb not null default '{}'::jsonb,
    add column if not exists contact_custom_attributes jsonb not null default '{}'::jsonb;

with prepared as (
    select
        chatwoot_conversation_id,
        case
            when jsonb_typeof(contact_custom_attributes) = 'object' and contact_custom_attributes <> '{}'::jsonb then contact_custom_attributes
            when jsonb_typeof(raw_payload #> '{meta,sender,custom_attributes}') = 'object' then raw_payload #> '{meta,sender,custom_attributes}'
            when jsonb_typeof(meta #> '{sender,custom_attributes}') = 'object' then meta #> '{sender,custom_attributes}'
            else '{}'::jsonb
        end as next_contact_attrs,
        case
            when jsonb_typeof(conversation_custom_attributes) = 'object' and conversation_custom_attributes <> '{}'::jsonb then conversation_custom_attributes
            when jsonb_typeof(raw_payload -> 'custom_attributes') = 'object' then raw_payload -> 'custom_attributes'
            else '{}'::jsonb
        end as next_conversation_attrs,
        case
            when jsonb_typeof(custom_attributes) = 'object' then custom_attributes
            else '{}'::jsonb
        end as legacy_snapshot
    from cw.conversations_current
),
resolved as (
    select
        chatwoot_conversation_id,
        next_contact_attrs,
        next_conversation_attrs,
        legacy_snapshot || next_contact_attrs || next_conversation_attrs as resolved_attrs
    from prepared
)
update cw.conversations_current c
set
    contact_custom_attributes = r.next_contact_attrs,
    conversation_custom_attributes = r.next_conversation_attrs,
    custom_attributes = r.resolved_attrs,
    nombre_completo = nullif(r.resolved_attrs ->> 'nombre_completo', ''),
    fecha_visita = nullif(r.resolved_attrs ->> 'fecha_visita', ''),
    hora_visita = nullif(r.resolved_attrs ->> 'hora_visita', ''),
    agencia = nullif(r.resolved_attrs ->> 'agencia', ''),
    celular = nullif(r.resolved_attrs ->> 'celular', ''),
    correo = nullif(r.resolved_attrs ->> 'correo', ''),
    campana = nullif(r.resolved_attrs ->> 'campana', ''),
    ciudad = nullif(r.resolved_attrs ->> 'ciudad', ''),
    edad = nullif(r.resolved_attrs ->> 'edad', ''),
    canal = nullif(r.resolved_attrs ->> 'canal', ''),
    agente = case
        when lower(coalesce(r.resolved_attrs ->> 'agente', '')) in ('true', '1', 'yes', 'si', 'sí') then true
        when lower(coalesce(r.resolved_attrs ->> 'agente', '')) in ('false', '0', 'no') then false
        else c.agente
    end,
    score_interes = case
        when nullif(r.resolved_attrs ->> 'score_interes', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
            then (r.resolved_attrs ->> 'score_interes')::numeric
        else c.score_interes
    end,
    monto_operacion = coalesce(nullif(r.resolved_attrs ->> 'monto_operacion', ''), c.monto_operacion),
    fecha_monto_operacion = case
        when nullif(r.resolved_attrs ->> 'fecha_monto_operacion', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
            then (r.resolved_attrs ->> 'fecha_monto_operacion')::timestamptz
        else c.fecha_monto_operacion
    end,
    updated_at = now()
from resolved r
where c.chatwoot_conversation_id = r.chatwoot_conversation_id;

create index if not exists idx_cw_conversations_current_created_at_chatwoot
    on cw.conversations_current (created_at_chatwoot desc);

create index if not exists idx_cw_conversations_current_last_activity_at_chatwoot
    on cw.conversations_current (last_activity_at_chatwoot desc);

create index if not exists idx_cw_conversations_current_updated_at_chatwoot
    on cw.conversations_current (updated_at_chatwoot desc);

create index if not exists idx_cw_conversations_current_fecha_monto_operacion
    on cw.conversations_current (fecha_monto_operacion desc);

create index if not exists idx_cw_conversations_current_labels_gin
    on cw.conversations_current using gin (labels);

create index if not exists idx_cw_conversations_current_custom_attrs_gin
    on cw.conversations_current using gin (custom_attributes);

create index if not exists idx_cw_conversations_current_conversation_attrs_gin
    on cw.conversations_current using gin (conversation_custom_attributes);

create index if not exists idx_cw_conversations_current_contact_attrs_gin
    on cw.conversations_current using gin (contact_custom_attributes);

create index if not exists idx_cw_conversations_current_resolved_monto
    on cw.conversations_current ((custom_attributes ->> 'monto_operacion'));

create index if not exists idx_cw_messages_created_at_chatwoot
    on cw.messages (created_at_chatwoot desc);

create or replace view cw.sync_health as
with latest_run as (
    select *
    from cw.sync_runs
    order by started_at desc
    limit 1
),
latest_net as (
    select
        id,
        status_code,
        content,
        timed_out,
        error_msg,
        created
    from net._http_response
    order by created desc
    limit 1
),
active_job as (
    select
        jobid,
        schedule,
        active
    from cron.job
    where jobname = 'sync-chatwoot-diario'
    order by jobid desc
    limit 1
)
select
    lr.id as latest_sync_run_id,
    lr.sync_type,
    lr.status as latest_sync_status,
    lr.started_at,
    lr.finished_at,
    extract(epoch from (coalesce(lr.finished_at, now()) - lr.started_at))::integer as duration_seconds,
    lr.stats,
    lr.error_message,
    nullif(lr.stats ->> 'pages', '')::integer as pages_count,
    nullif(lr.stats ->> 'conversations', '')::integer as conversations_count,
    nullif(lr.stats ->> 'contacts', '')::integer as contacts_count,
    nullif(lr.stats ->> 'messages', '')::integer as messages_count,
    ln.id as latest_pg_net_request_id,
    ln.status_code as latest_pg_net_status_code,
    left(ln.content, 700) as latest_pg_net_content,
    ln.timed_out as latest_pg_net_timed_out,
    ln.error_msg as latest_pg_net_error,
    ln.created as latest_pg_net_created_at,
    aj.jobid as cron_job_id,
    aj.schedule as cron_schedule,
    aj.active as cron_active
from (select 1) anchor
left join latest_run lr on true
left join latest_net ln on true
left join active_job aj on true;

do $$
declare
    table_name text;
    dashboard_tables text[] := array[
        'account_config',
        'sync_cursor',
        'sync_runs',
        'inboxes',
        'teams',
        'attribute_definitions',
        'contacts_current',
        'contact_inboxes',
        'conversations_current',
        'messages',
        'reporting_events',
        'daily_metrics',
        'automated_reports',
        'dashboard_tag_settings',
        'conversation_label_events'
    ];
    protected_tables text[] := array[
        'raw_ingest',
        'contact_attribute_history',
        'conversation_attribute_history',
        'conversation_label_history',
        'business_stage_history'
    ];
begin
    foreach table_name in array dashboard_tables loop
        execute format('alter table cw.%I enable row level security', table_name);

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

    foreach table_name in array protected_tables loop
        execute format('alter table cw.%I enable row level security', table_name);
    end loop;
end $$;

revoke all on all tables in schema cw from anon;
grant usage on schema cw to authenticated;
grant select, insert, update, delete on all tables in schema cw to authenticated;
grant usage, select on all sequences in schema cw to authenticated;
grant select on cw.sync_health to authenticated;

do $$
declare
    existing_command text;
    existing_bearer text;
begin
    select command
    into existing_command
    from cron.job
    where jobname = 'sync-chatwoot-diario'
    order by jobid desc
    limit 1;

    existing_bearer := substring(coalesce(existing_command, '') from 'Bearer[[:space:]]+([A-Za-z0-9_.-]+)');

    if not exists (select 1 from vault.secrets where name = 'chatwoot_sync_project_url') then
        perform vault.create_secret(
            'https://<PROJECT_REF>.supabase.co',
            'chatwoot_sync_project_url',
            'Supabase project URL used by pg_cron to invoke chatwoot-sync'
        );
    end if;

    if existing_bearer is not null
       and not exists (select 1 from vault.secrets where name = 'chatwoot_sync_jwt') then
        perform vault.create_secret(
            existing_bearer,
            'chatwoot_sync_jwt',
            'JWT used by pg_cron to invoke chatwoot-sync'
        );
    end if;
end $$;

do $$
declare
    job record;
begin
    for job in
        select jobid
        from cron.job
        where jobname = 'sync-chatwoot-diario'
    loop
        perform cron.unschedule(job.jobid);
    end loop;
end $$;

select cron.schedule(
    'sync-chatwoot-diario',
    '1 5 * * *',
    $$
    select
        net.http_post(
            url := (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_project_url') || '/functions/v1/chatwoot-sync',
            headers := jsonb_build_object(
                'Content-Type', 'application/json',
                'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_jwt')
            ),
            body := '{"mode":"full","window_hours":72,"sync_messages":"recent"}'::jsonb,
            timeout_milliseconds := 60000
        ) as request_id;
    $$
)
where not exists (
    select 1
    from cron.job
    where jobname = 'sync-chatwoot-diario'
);


-- =============================================================
-- MIGRACION LOCAL: 20260426202500_grant_cw_to_service_role.sql
-- =============================================================

-- Edge Functions use the Supabase service role key. RLS bypass still requires
-- table privileges on non-public schemas, so grant cw access to service_role
-- without reopening anon access.

grant usage on schema cw to service_role;
grant select, insert, update, delete on all tables in schema cw to service_role;
grant usage, select on all sequences in schema cw to service_role;


-- =============================================================
-- MIGRACION LOCAL: 20260427165000_reporting_exports_and_scheduled_runs.sql
-- =============================================================

alter table cw.automated_reports
    add column if not exists report_scope text not null default 'tab',
    add column if not exists tab_ids text[] not null default '{}'::text[],
    add column if not exists critical_profile_key text,
    add column if not exists file_formats text[] not null default array['excel']::text[],
    add column if not exists date_range_mode text not null default 'closed_period',
    add column if not exists filters jsonb not null default '{}'::jsonb,
    add column if not exists created_by uuid references auth.users(id) on delete set null,
    add column if not exists created_by_email text,
    add column if not exists last_status text,
    add column if not exists last_error text;

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'automated_reports_scope_check'
          and conrelid = 'cw.automated_reports'::regclass
    ) then
        alter table cw.automated_reports
            add constraint automated_reports_scope_check
            check (report_scope in ('tab', 'critical_profile')) not valid;
    end if;
end $$;

alter table cw.automated_reports
    validate constraint automated_reports_scope_check;

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'automated_reports_date_range_mode_check'
          and conrelid = 'cw.automated_reports'::regclass
    ) then
        alter table cw.automated_reports
            add constraint automated_reports_date_range_mode_check
            check (date_range_mode in ('closed_period', 'current_filters')) not valid;
    end if;
end $$;

alter table cw.automated_reports
    validate constraint automated_reports_date_range_mode_check;

create index if not exists automated_reports_active_schedule_idx
    on cw.automated_reports (is_active, frequency, schedule_time);

create index if not exists automated_reports_scope_idx
    on cw.automated_reports (report_scope, critical_profile_key);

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

create index if not exists automated_report_runs_report_started_idx
    on cw.automated_report_runs (automated_report_id, started_at desc);

create index if not exists automated_report_runs_status_started_idx
    on cw.automated_report_runs (status, started_at desc);

alter table cw.automated_reports enable row level security;
alter table cw.automated_report_runs enable row level security;

drop policy if exists "authenticated manage automated reports" on cw.automated_reports;
create policy "authenticated manage automated reports"
    on cw.automated_reports
    for all
    to authenticated
    using (true)
    with check (true);

drop policy if exists "authenticated read automated report runs" on cw.automated_report_runs;
create policy "authenticated read automated report runs"
    on cw.automated_report_runs
    for select
    to authenticated
    using (true);

grant usage on schema cw to authenticated, service_role;
grant select, insert, update, delete on cw.automated_reports to authenticated, service_role;
grant select on cw.automated_report_runs to authenticated;
grant all on cw.automated_report_runs to service_role;

do $$
declare
    job record;
begin
    for job in
        select jobid
        from cron.job
        where jobname = 'send-scheduled-reports'
    loop
        perform cron.unschedule(job.jobid);
    end loop;
end $$;

select cron.schedule(
    'send-scheduled-reports',
    '*/5 * * * *',
    $$
    select
        net.http_post(
            url := (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_project_url') || '/functions/v1/send-scheduled-reports',
            headers := jsonb_build_object(
                'Content-Type', 'application/json',
                'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_jwt')
            ),
            body := jsonb_build_object('source', 'pg_cron'),
            timeout_milliseconds := 60000
        ) as request_id;
    $$
);


-- =============================================================
-- MIGRACION LOCAL: 20260427220500_backfill_chatwoot_inbox_channel.sql
-- =============================================================

-- Backfill denormalized channel labels from the authoritative Chatwoot inbox.
-- This keeps contact/conversation custom attribute snapshots intact and only fixes
-- the resolved snapshot used by dashboard KPIs, tables and automated reports.

with channel_sources as (
    select
        c.chatwoot_conversation_id,
        c.custom_attributes,
        lower(coalesce(c.raw_payload ->> 'channel_type', '')) as raw_channel_type,
        lower(coalesce(i.channel_type, '')) as inbox_channel_type,
        lower(concat_ws(
            ' ',
            c.raw_payload ->> 'channel_type',
            c.raw_payload ->> 'channel_name',
            c.raw_payload ->> 'source',
            c.raw_payload ->> 'provider',
            c.raw_payload #>> '{additional_attributes,channel}',
            c.raw_payload #>> '{additional_attributes,social_channel}',
            c.raw_payload #>> '{meta,sender,additional_attributes,channel}',
            c.raw_payload #>> '{meta,sender,additional_attributes,social_channel}',
            c.raw_payload #>> '{meta,sender,additional_attributes,provider}',
            c.raw_payload #>> '{meta,sender,additional_attributes,platform}',
            c.raw_payload #>> '{inbox,name}',
            c.raw_payload #>> '{inbox,channel_type}',
            c.raw_payload #>> '{inbox,website_url}',
            i.name,
            i.channel_type,
            i.website_url,
            c.conversation_custom_attributes ->> 'canal',
            c.contact_custom_attributes ->> 'canal',
            c.custom_attributes ->> 'canal',
            c.canal
        )) as fallback_hints
    from cw.conversations_current c
    left join cw.inboxes i
        on i.chatwoot_inbox_id = c.chatwoot_inbox_id
),
resolved as (
    select
        chatwoot_conversation_id,
        custom_attributes,
        case
            when raw_channel_type like '%whatsapp%' or inbox_channel_type like '%whatsapp%' then 'WhatsApp'
            when raw_channel_type like '%instagram%' or inbox_channel_type like '%instagram%' then 'Instagram'
            when raw_channel_type like '%facebook%' or raw_channel_type like '%messenger%'
                or inbox_channel_type like '%facebook%' or inbox_channel_type like '%messenger%' then 'Facebook'
            when raw_channel_type like '%telegram%' or inbox_channel_type like '%telegram%' then 'Telegram'
            when raw_channel_type like '%tiktok%' or inbox_channel_type like '%tiktok%' then 'TikTok'
            when raw_channel_type like '%webwidget%' or raw_channel_type like '%web_widget%' or raw_channel_type like '%website%'
                or inbox_channel_type like '%webwidget%' or inbox_channel_type like '%web_widget%' or inbox_channel_type like '%website%' then 'Sitio web'
            when fallback_hints like '%whatsapp%' or fallback_hints like '%wa.me%' then 'WhatsApp'
            when fallback_hints like '%instagram%' then 'Instagram'
            when fallback_hints like '%facebook%' or fallback_hints like '%messenger%' then 'Facebook'
            when fallback_hints like '%telegram%' or fallback_hints like '%t.me%' then 'Telegram'
            when fallback_hints like '%tiktok%' or fallback_hints like '%tik tok%' then 'TikTok'
            when fallback_hints like '%webwidget%' or fallback_hints like '%web_widget%'
                or fallback_hints like '%web widget%' or fallback_hints like '%website%'
                or fallback_hints like '%web site%' or fallback_hints like '%sitio web%'
                or fallback_hints like '%pagina web%' or fallback_hints like '%livechat%'
                or fallback_hints like '%live chat%' then 'Sitio web'
            else null
        end as resolved_channel
    from channel_sources
)
update cw.conversations_current c
set
    canal = r.resolved_channel,
    custom_attributes = jsonb_set(
        case
            when jsonb_typeof(coalesce(c.custom_attributes, '{}'::jsonb)) = 'object'
                then coalesce(c.custom_attributes, '{}'::jsonb)
            else '{}'::jsonb
        end,
        '{canal}',
        to_jsonb(r.resolved_channel),
        true
    ),
    updated_at = now()
from resolved r
where c.chatwoot_conversation_id = r.chatwoot_conversation_id
  and r.resolved_channel is not null
  and (
      c.canal is distinct from r.resolved_channel
      or lower(coalesce(c.custom_attributes ->> 'canal', '')) in ('', 'otro', 'other', 'unknown', 'sin canal', 'n/a', 'na')
  );


-- =============================================================
-- MIGRACION LOCAL: 20260427225200_enforce_chatwoot_inbox_channel.sql
-- =============================================================

-- Keep the resolved dashboard channel coherent even if an older writer omits it.
-- Chatwoot inbox metadata is the authoritative source for the transport channel.

create or replace function cw.resolve_chatwoot_channel_label(
    p_raw_payload jsonb,
    p_custom_attributes jsonb,
    p_contact_custom_attributes jsonb,
    p_conversation_custom_attributes jsonb,
    p_current_canal text,
    p_inbox_id bigint
)
returns text
language plpgsql
stable
as $$
declare
    v_inbox record;
    v_raw_channel_type text := lower(coalesce(p_raw_payload ->> 'channel_type', ''));
    v_inbox_channel_type text := '';
    v_hints text;
    v_clean_current text := nullif(btrim(coalesce(p_current_canal, '')), '');
    v_clean_attr text := nullif(btrim(coalesce(
        p_conversation_custom_attributes ->> 'canal',
        p_contact_custom_attributes ->> 'canal',
        p_custom_attributes ->> 'canal',
        ''
    )), '');
begin
    select i.name, i.channel_type, i.website_url, i.website_token
      into v_inbox
      from cw.inboxes i
     where i.chatwoot_inbox_id = p_inbox_id
     limit 1;

    v_inbox_channel_type := lower(coalesce(v_inbox.channel_type, ''));

    v_hints := lower(concat_ws(
        ' ',
        p_raw_payload ->> 'channel_type',
        p_raw_payload ->> 'channel_name',
        p_raw_payload ->> 'source',
        p_raw_payload ->> 'provider',
        p_raw_payload #>> '{additional_attributes,channel}',
        p_raw_payload #>> '{additional_attributes,social_channel}',
        p_raw_payload #>> '{meta,sender,additional_attributes,channel}',
        p_raw_payload #>> '{meta,sender,additional_attributes,social_channel}',
        p_raw_payload #>> '{meta,sender,additional_attributes,provider}',
        p_raw_payload #>> '{meta,sender,additional_attributes,platform}',
        p_raw_payload #>> '{inbox,name}',
        p_raw_payload #>> '{inbox,channel_type}',
        p_raw_payload #>> '{inbox,website_url}',
        v_inbox.name,
        v_inbox.channel_type,
        v_inbox.website_url,
        v_inbox.website_token,
        v_clean_attr,
        v_clean_current
    ));

    return case
        when v_raw_channel_type like '%whatsapp%' or v_inbox_channel_type like '%whatsapp%' then 'WhatsApp'
        when v_raw_channel_type like '%instagram%' or v_inbox_channel_type like '%instagram%' then 'Instagram'
        when v_raw_channel_type like '%facebook%' or v_raw_channel_type like '%messenger%'
            or v_inbox_channel_type like '%facebook%' or v_inbox_channel_type like '%messenger%' then 'Facebook'
        when v_raw_channel_type like '%telegram%' or v_inbox_channel_type like '%telegram%' then 'Telegram'
        when v_raw_channel_type like '%tiktok%' or v_inbox_channel_type like '%tiktok%' then 'TikTok'
        when v_raw_channel_type like '%webwidget%' or v_raw_channel_type like '%web_widget%' or v_raw_channel_type like '%website%'
            or v_inbox_channel_type like '%webwidget%' or v_inbox_channel_type like '%web_widget%' or v_inbox_channel_type like '%website%' then 'Sitio web'
        when v_hints like '%whatsapp%' or v_hints like '%wa.me%' then 'WhatsApp'
        when v_hints like '%instagram%' then 'Instagram'
        when v_hints like '%facebook%' or v_hints like '%messenger%' then 'Facebook'
        when v_hints like '%telegram%' or v_hints like '%t.me%' then 'Telegram'
        when v_hints like '%tiktok%' or v_hints like '%tik tok%' then 'TikTok'
        when v_hints like '%webwidget%' or v_hints like '%web_widget%'
            or v_hints like '%web widget%' or v_hints like '%website%'
            or v_hints like '%web site%' or v_hints like '%sitio web%'
            or v_hints like '%pagina web%' or v_hints like '%livechat%'
            or v_hints like '%live chat%' then 'Sitio web'
        when lower(coalesce(v_clean_current, '')) not in ('', 'otro', 'other', 'unknown', 'sin canal', 'n/a', 'na') then v_clean_current
        when lower(coalesce(v_clean_attr, '')) not in ('', 'otro', 'other', 'unknown', 'sin canal', 'n/a', 'na') then v_clean_attr
        else null
    end;
end;
$$;

create or replace function cw.set_resolved_chatwoot_channel()
returns trigger
language plpgsql
as $$
declare
    v_resolved_channel text;
begin
    v_resolved_channel := cw.resolve_chatwoot_channel_label(
        coalesce(new.raw_payload, '{}'::jsonb),
        coalesce(new.custom_attributes, '{}'::jsonb),
        coalesce(new.contact_custom_attributes, '{}'::jsonb),
        coalesce(new.conversation_custom_attributes, '{}'::jsonb),
        new.canal,
        new.chatwoot_inbox_id
    );

    if v_resolved_channel is not null then
        new.canal := v_resolved_channel;
        new.custom_attributes := jsonb_set(
            case
                when jsonb_typeof(coalesce(new.custom_attributes, '{}'::jsonb)) = 'object'
                    then coalesce(new.custom_attributes, '{}'::jsonb)
                else '{}'::jsonb
            end,
            '{canal}',
            to_jsonb(v_resolved_channel),
            true
        );
    end if;

    return new;
end;
$$;

drop trigger if exists conversations_current_resolve_channel_biu on cw.conversations_current;

create trigger conversations_current_resolve_channel_biu
before insert or update of
    chatwoot_inbox_id,
    raw_payload,
    canal,
    custom_attributes,
    contact_custom_attributes,
    conversation_custom_attributes
on cw.conversations_current
for each row
execute function cw.set_resolved_chatwoot_channel();


-- =============================================================
-- MIGRACION LOCAL: 20260429123000_commercial_current_state_audit.sql
-- =============================================================

-- Separate current commercial accounting from historical commercial audit.

alter table cw.conversation_attribute_history
    add column if not exists event_key text;

alter table cw.contact_attribute_history
    add column if not exists event_key text;

update cw.conversation_attribute_history
set event_key = concat_ws(':', 'conversation_attr', id::text)
where event_key is null;

update cw.contact_attribute_history
set event_key = concat_ws(':', 'contact_attr', id::text)
where event_key is null;

create unique index if not exists conversation_attribute_history_event_key_idx
    on cw.conversation_attribute_history (event_key)
    where event_key is not null;

create unique index if not exists contact_attribute_history_event_key_idx
    on cw.contact_attribute_history (event_key)
    where event_key is not null;

with resolved as (
    select
        chatwoot_conversation_id,
        coalesce(contact_custom_attributes, '{}'::jsonb)
            || coalesce(conversation_custom_attributes, '{}'::jsonb) as attrs
    from cw.conversations_current
)
update cw.conversations_current c
set
    custom_attributes = r.attrs,
    nombre_completo = nullif(r.attrs ->> 'nombre_completo', ''),
    fecha_visita = nullif(r.attrs ->> 'fecha_visita', ''),
    hora_visita = nullif(r.attrs ->> 'hora_visita', ''),
    agencia = nullif(r.attrs ->> 'agencia', ''),
    celular = nullif(r.attrs ->> 'celular', ''),
    correo = nullif(r.attrs ->> 'correo', ''),
    campana = nullif(r.attrs ->> 'campana', ''),
    ciudad = nullif(r.attrs ->> 'ciudad', ''),
    edad = nullif(r.attrs ->> 'edad', ''),
    canal = coalesce(nullif(r.attrs ->> 'canal', ''), c.canal),
    business_stage_current = nullif(r.attrs ->> 'business_stage', ''),
    agente = case
        when lower(coalesce(r.attrs ->> 'agente', '')) in ('true', '1', 'yes', 'si', 'sí') then true
        when lower(coalesce(r.attrs ->> 'agente', '')) in ('false', '0', 'no') then false
        else null
    end,
    score_interes = case
        when nullif(r.attrs ->> 'score_interes', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
            then (r.attrs ->> 'score_interes')::numeric
        else null
    end,
    monto_operacion = nullif(r.attrs ->> 'monto_operacion', ''),
    fecha_monto_operacion = case
        when nullif(r.attrs ->> 'fecha_monto_operacion', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
            then (r.attrs ->> 'fecha_monto_operacion')::timestamptz
        else null
    end,
    updated_at = now()
from resolved r
where c.chatwoot_conversation_id = r.chatwoot_conversation_id;

create or replace view cw.commercial_audit_events as
with tracked_attribute_events as (
    select
        concat('conversation_attr:', h.id::text) as event_key,
        h.id,
        h.chatwoot_conversation_id,
        case
            when h.attribute_key = 'monto_operacion'
                 and h.old_value is not null
                 and (h.new_value is null or h.new_value::text in ('null', '""'))
                then 'monto_eliminado'
            when h.attribute_key = 'monto_operacion'
                then 'monto_actualizado'
            else 'atributo_comercial_actualizado'
        end as event_type,
        h.attribute_key as field_name,
        h.attribute_key,
        h.old_value as previous_value,
        h.new_value as current_value,
        h.old_value as historical_value,
        h.changed_at,
        h.created_at as detected_at,
        h.change_source,
        case
            when h.attribute_key = 'monto_operacion'
                 and h.old_value is not null
                 and (h.new_value is null or h.new_value::text in ('null', '""'))
                then 'monto_eliminado'
            when h.attribute_key = 'monto_operacion'
                then 'monto_actualizado'
            else 'dato_comercial_actualizado'
        end as business_impact,
        jsonb_build_object('source_table', 'conversation_attribute_history') as raw_payload
    from cw.conversation_attribute_history h
    where h.attribute_key in (
        'monto_operacion',
        'fecha_monto_operacion',
        'score_interes',
        'score',
        'lead_score',
        'puntaje',
        'responsable',
        'campana',
        'utm_campaign',
        'business_stage'
    )
),
tracked_contact_attribute_events as (
    select
        concat('contact_attr:', h.id::text, ':', c.chatwoot_conversation_id::text) as event_key,
        h.id,
        c.chatwoot_conversation_id,
        'atributo_comercial_contacto_actualizado' as event_type,
        h.attribute_key as field_name,
        h.attribute_key,
        h.old_value as previous_value,
        h.new_value as current_value,
        h.old_value as historical_value,
        h.changed_at,
        h.created_at as detected_at,
        h.change_source,
        'dato_comercial_actualizado' as business_impact,
        jsonb_build_object('source_table', 'contact_attribute_history') as raw_payload
    from cw.contact_attribute_history h
    join cw.conversations_current c
      on c.chatwoot_contact_id = h.chatwoot_contact_id
    where h.attribute_key in (
        'monto_operacion',
        'fecha_monto_operacion',
        'score_interes',
        'score',
        'lead_score',
        'puntaje',
        'responsable',
        'campana',
        'utm_campaign'
    )
),
tracked_label_events as (
    select
        concat('label_event:', e.id::text) as event_key,
        e.id,
        e.chatwoot_conversation_id,
        case
            when not (coalesce(c.labels, '{}'::text[]) && array['venta_exitosa', 'venta']::text[])
                 and (
                    coalesce(e.previous_labels, '{}'::text[]) && array['venta_exitosa', 'venta']::text[]
                    or coalesce(e.next_labels, '{}'::text[]) && array['venta_exitosa', 'venta']::text[]
                    or coalesce(e.added_labels, '{}'::text[]) && array['venta_exitosa', 'venta']::text[]
                    or coalesce(e.removed_labels, '{}'::text[]) && array['venta_exitosa', 'venta']::text[]
                 )
                then 'venta_historica_no_vigente'
            else 'evento_etiqueta_venta'
        end as event_type,
        'labels'::text as field_name,
        'labels'::text as attribute_key,
        to_jsonb(e.previous_labels) as previous_value,
        to_jsonb(e.next_labels) as current_value,
        to_jsonb(e.previous_labels) as historical_value,
        e.occurred_at as changed_at,
        e.detected_at,
        e.event_source as change_source,
        case
            when not (coalesce(c.labels, '{}'::text[]) && array['venta_exitosa', 'venta']::text[])
                 and (
                    coalesce(e.previous_labels, '{}'::text[]) && array['venta_exitosa', 'venta']::text[]
                    or coalesce(e.next_labels, '{}'::text[]) && array['venta_exitosa', 'venta']::text[]
                    or coalesce(e.added_labels, '{}'::text[]) && array['venta_exitosa', 'venta']::text[]
                    or coalesce(e.removed_labels, '{}'::text[]) && array['venta_exitosa', 'venta']::text[]
                 )
                then 'venta_historica_no_vigente'
            else 'evento_etiqueta_venta'
        end as business_impact,
        coalesce(e.raw_payload, '{}'::jsonb)
            || jsonb_build_object('source_table', 'conversation_label_events') as raw_payload
    from cw.conversation_label_events e
    left join cw.conversations_current c
      on c.chatwoot_conversation_id = e.chatwoot_conversation_id
    where
        coalesce(e.previous_labels, '{}'::text[]) && array['venta_exitosa', 'venta']::text[]
        or coalesce(e.next_labels, '{}'::text[]) && array['venta_exitosa', 'venta']::text[]
        or coalesce(e.added_labels, '{}'::text[]) && array['venta_exitosa', 'venta']::text[]
        or coalesce(e.removed_labels, '{}'::text[]) && array['venta_exitosa', 'venta']::text[]
)
select * from tracked_attribute_events
union all
select * from tracked_contact_attribute_events
union all
select * from tracked_label_events;

grant select on cw.commercial_audit_events to authenticated;
grant select on cw.commercial_audit_events to service_role;


-- =============================================================
-- MIGRACION LOCAL: 20260504190000_flexible_lead_import.sql
-- =============================================================

create schema if not exists cw;

create table if not exists cw.import_batches (
    id uuid primary key default gen_random_uuid(),
    file_name text not null,
    file_type text not null,
    source_system text not null default 'excel',
    row_count integer not null default 0,
    valid_count integer not null default 0,
    skipped_count integer not null default 0,
    create_count integer not null default 0,
    update_count integer not null default 0,
    status text not null default 'running'
        check (status = any (array['running', 'success', 'partial', 'error']::text[])),
    mapping jsonb not null default '{}'::jsonb,
    stats jsonb not null default '{}'::jsonb,
    error_message text,
    imported_by uuid references auth.users(id),
    imported_by_email text,
    started_at timestamp with time zone not null default now(),
    finished_at timestamp with time zone,
    created_at timestamp with time zone not null default now()
);

create table if not exists cw.import_batch_errors (
    id bigint generated by default as identity primary key,
    import_batch_id uuid references cw.import_batches(id) on delete cascade,
    row_number integer not null,
    severity text not null default 'error'
        check (severity = any (array['error', 'warning']::text[])),
    field_name text,
    reason text not null,
    raw_row jsonb not null default '{}'::jsonb,
    created_at timestamp with time zone not null default now()
);

alter table cw.conversations_current
    add column if not exists source_system text,
    add column if not exists external_lead_id text,
    add column if not exists import_batch_id uuid references cw.import_batches(id),
    add column if not exists imported_at timestamp with time zone,
    add column if not exists imported_by uuid references auth.users(id);

create index if not exists idx_cw_import_batches_started_at
    on cw.import_batches (started_at desc);

create index if not exists idx_cw_import_batch_errors_batch
    on cw.import_batch_errors (import_batch_id);

create index if not exists idx_cw_conversations_current_import_batch
    on cw.conversations_current (import_batch_id);

create unique index if not exists idx_cw_conversations_current_import_identity
    on cw.conversations_current (source_system, external_lead_id)
    where source_system is not null and external_lead_id is not null;

alter table cw.conversation_label_events
    drop constraint if exists conversation_label_events_source_check;

alter table cw.conversation_label_events
    add constraint conversation_label_events_source_check
    check (event_source = any (array['dashboard', 'webhook', 'sync_diff', 'repair', 'manual_import']::text[]));

alter table cw.import_batches enable row level security;
alter table cw.import_batch_errors enable row level security;

drop policy if exists authenticated_all on cw.import_batches;
create policy authenticated_all
    on cw.import_batches
    for all
    to authenticated
    using (true)
    with check (true);

drop policy if exists authenticated_all on cw.import_batch_errors;
create policy authenticated_all
    on cw.import_batch_errors
    for all
    to authenticated
    using (true)
    with check (true);

grant all on cw.import_batches to authenticated;
grant all on cw.import_batch_errors to authenticated;
grant usage, select on sequence cw.import_batch_errors_id_seq to authenticated;

-- ========================================================================
-- FIN BLOQUE 05: migraciones locales cw
-- ========================================================================


-- ========================================================================
-- INICIO BLOQUE 06: configuracion inicial del dashboard
-- DONDE SE EJECUTA: Supabase > SQL Editor
-- INSTRUCCION: copiar desde INICIO BLOQUE 06 hasta FIN BLOQUE 06, pegar en SQL Editor y ejecutar.
-- ========================================================================

-- =============================================================
-- BLOQUE D - CONFIGURACION INICIAL DEL DASHBOARD
-- Cambia companyContext y las etiquetas para el nuevo chatbot.
-- Importante: los nombres deben coincidir exactamente con las etiquetas
-- y atributos reales de Chatwoot. Si Chatwoot usa espacios o tildes,
-- cambia aqui el valor por el nombre exacto.
-- =============================================================

insert into cw.dashboard_tag_settings (account_id, settings, updated_at)
values (0, '{
  "sqlTags": [
    "bienvenida",
    "solicita_informacion",
    "lead_calificado"
  ],
  "saleTags": [
    "venta_exitosa"
  ],
  "scoreLowTags": [],
  "scoreHighTags": [],
  "companyContext": "<CONTEXTO_DE_LA_EMPRESA_NUEVO_CHATBOT>",
  "appointmentTags": [
    "cita_agendada",
    "cita_agendada_humano"
  ],
  "scoreMediumTags": [],
  "scoreThresholds": {
    "hotMin": 70,
    "warmMin": 45
  },
  "unqualifiedTags": [
    "desinteresado",
    "descartado"
  ],
  "excelExportFields": [
    "ID",
    "Nombre",
    "Telefono",
    "Canal",
    "Estados",
    "Correo",
    "Monto",
    "Fecha Monto",
    "Agencia",
    "Check-in",
    "Check-out",
    "URL Red Social",
    "Enlace de conversación",
    "Fecha Ingreso",
    "Ultima Interaccion"
  ],
  "scoreAttributeKey": "score_interes",
  "humanSaleFieldKeys": [
    "monto_operacion",
    "fecha_monto_operacion",
    "responsable",
    "producto"
  ],
  "reportColumnFields": {
    "chats": [
      "ID",
      "Nombre",
      "Telefono",
      "Canal",
      "Ultimo Mensaje",
      "Estados",
      "Enlace de conversación",
      "Ultima Interaccion"
    ],
    "funnel": [
      "ID",
      "Nombre",
      "Canal",
      "Estados",
      "Etapa",
      "Monto",
      "Fecha Monto",
      "Fecha Ingreso",
      "Ultima Interaccion"
    ],
    "trends": [
      "ID",
      "Nombre",
      "Canal",
      "Campana",
      "Ciudad",
      "Estados",
      "Etapa",
      "Monto",
      "Fecha Ingreso"
    ],
    "scoring": [
      "ID",
      "Nombre",
      "Canal",
      "Telefono",
      "Estados",
      "Ultimo Mensaje",
      "URL Red Social",
      "Nivel",
      "Puntaje",
      "Campana",
      "Fecha Ingreso",
      "Ultima Interaccion"
    ],
    "followup": [
      "ID",
      "Nombre",
      "Telefono",
      "Canal",
      "Estados",
      "Etapa",
      "Agencia",
      "Fecha Monto",
      "Monto",
      "Ultimo Mensaje",
      "Enlace de conversación"
    ],
    "overview": [
      "ID",
      "Nombre",
      "Telefono",
      "Canal",
      "Estados",
      "Etapa",
      "Correo",
      "Monto",
      "Fecha Monto",
      "Agencia",
      "Campana",
      "Responsable",
      "URL Red Social",
      "Enlace de conversación",
      "Fecha Ingreso",
      "Ultima Interaccion"
    ],
    "operational": [
      "ID",
      "Nombre",
      "Canal",
      "Responsable",
      "Estado",
      "Ultimo Mensaje",
      "Fecha Ingreso",
      "Ultima Interaccion",
      "Origen Dato"
    ],
    "performance": [
      "ID",
      "Nombre",
      "Canal",
      "Responsable",
      "Estados",
      "Etapa",
      "Monto",
      "Fecha Monto",
      "Ultima Interaccion"
    ]
  },
  "humanSalesQueueTags": [
    "cita_agendada",
    "cita_agendada_humano"
  ],
  "humanSaleTargetLabel": "venta_exitosa",
  "criticalReportProfiles": {
    "management": {
      "tabIds": [
        "overview",
        "funnel",
        "performance",
        "trends"
      ],
      "isActive": true,
      "fileFormats": [
        "pdf"
      ]
    },
    "daily_operations": {
      "tabIds": [
        "operational",
        "followup",
        "scoring",
        "chats"
      ],
      "isActive": true,
      "fileFormats": [
        "excel",
        "csv"
      ]
    },
    "team_performance": {
      "tabIds": [
        "operational",
        "performance",
        "followup",
        "funnel"
      ],
      "isActive": true,
      "fileFormats": [
        "pdf",
        "excel"
      ]
    },
    "marketing_quality": {
      "tabIds": [
        "trends",
        "funnel",
        "scoring",
        "overview"
      ],
      "isActive": true,
      "fileFormats": [
        "excel"
      ]
    }
  },
  "humanFollowupQueueTags": [
    "seguimiento_humano"
  ],
  "scoreAppointmentLabels": [
    "cita_agendada",
    "cita_agendada_humano"
  ],
  "humanAppointmentFieldKeys": [
    "fecha_visita",
    "hora_visita",
    "responsable"
  ],
  "humanAppointmentTargetLabel": "cita_agendada_humano"
}'::jsonb, now())
on conflict (account_id)
do update set settings = excluded.settings, updated_at = now();

insert into public.dashboard_tag_settings (account_id, settings, updated_at)
values (0, '{
  "sqlTags": [
    "bienvenida",
    "solicita_informacion",
    "lead_calificado"
  ],
  "saleTags": [
    "venta_exitosa"
  ],
  "appointmentTags": [
    "cita_agendada",
    "cita_agendada_humano"
  ],
  "unqualifiedTags": [
    "desinteresado",
    "descartado"
  ]
}'::jsonb, now())
on conflict (account_id)
do update set settings = excluded.settings, updated_at = now();

-- ========================================================================
-- FIN BLOQUE 06: configuracion inicial del dashboard
-- ========================================================================


-- ========================================================================
-- INICIO BLOQUE 07: roles de usuarios
-- DONDE SE EJECUTA: Supabase > SQL Editor despues de crear usuarios en Authentication
-- INSTRUCCION: copiar desde INICIO BLOQUE 07 hasta FIN BLOQUE 07, pegar en SQL Editor y ejecutar.
-- ========================================================================

-- =============================================================
-- BLOQUE E - ROLES DE USUARIO
-- Primero crea usuarios en Authentication > Users.
-- Luego ejecuta estos ejemplos cambiando los correos.
-- No copies UUIDs del proyecto anterior.
-- =============================================================

update public.user_profiles
set role = 'platform_admin'::public.app_role
where email = '<EMAIL_ADMIN_PLATAFORMA>';

update public.user_profiles
set role = 'company_admin'::public.app_role
where email = '<EMAIL_ADMIN_EMPRESA>';

update public.user_profiles
set role = 'operator'::public.app_role
where email = '<EMAIL_OPERADOR>';

-- ========================================================================
-- FIN BLOQUE 07: roles de usuarios
-- ========================================================================


-- ========================================================================
-- INICIO BLOQUE 08: validaciones finales
-- DONDE SE EJECUTA: Supabase > SQL Editor
-- INSTRUCCION: copiar desde INICIO BLOQUE 08 hasta FIN BLOQUE 08, pegar en SQL Editor y ejecutar.
-- ========================================================================

-- =============================================================
-- BLOQUE F - VALIDACION POSTERIOR
-- =============================================================

select table_schema, table_name
from information_schema.tables
where (table_schema = 'cw')
   or (table_schema = 'public' and table_name in (
       'dashboard_tag_settings',
       'user_profiles'
   ))
order by table_schema, table_name;

select schemaname, tablename, rowsecurity
from pg_tables
where (schemaname = 'cw')
   or (schemaname = 'public' and tablename in (
       'dashboard_tag_settings',
       'user_profiles'
   ))
order by schemaname, tablename;

select extname
from pg_extension
where extname in ('pgcrypto', 'pg_net', 'pg_cron', 'supabase_vault')
order by extname;

select jobid, jobname, schedule, active
from cron.job
where jobname in ('sync-chatwoot-diario', 'send-scheduled-reports')
order by jobname;

select name, created_at, updated_at
from vault.secrets
where name in ('chatwoot_sync_project_url', 'chatwoot_sync_jwt')
order by name;

-- ========================================================================
-- FIN BLOQUE 08: validaciones finales
-- ========================================================================

-- ========================================================================
-- INICIO BLOQUE 12: addendum 2026-06-04 labels vivos, pruning y discovery
-- DONDE SE EJECUTA: Supabase > SQL Editor
-- INSTRUCCION: ejecutar despues de los bloques 01-11. Es idempotente.
-- OBJETIVO: que el dashboard use etiquetas reales de Chatwoot, limpie
-- etiquetas eliminadas y refresque discovery para otro negocio.
-- ========================================================================

create or replace function cw.prune_dashboard_settings_labels(target_account_id bigint default 0)
returns jsonb
language plpgsql
security definer
set search_path = cw, pg_catalog
as $$
declare
    current_settings jsonb;
    pruned_settings jsonb;
    label_list text[];
    key_name text;
    label_array_keys text[] := array[
        'sqlTags',
        'appointmentTags',
        'saleTags',
        'unqualifiedTags',
        'scoreHighTags',
        'scoreMediumTags',
        'scoreLowTags',
        'humanFollowupQueueTags',
        'humanSalesQueueTags',
        'scoreAppointmentLabels'
    ];
    auto_label_array_keys text[] := array[
        'sqlTags',
        'appointmentTags',
        'saleTags',
        'unqualifiedTags',
        'humanFollowupQueueTags'
    ];
begin
    select settings
    into current_settings
    from cw.dashboard_tag_settings
    where account_id = target_account_id;

    select coalesce(array_agg(title order by title), array[]::text[])
    into label_list
    from cw.label_catalog
    where account_id = target_account_id;

    pruned_settings := coalesce(current_settings, '{}'::jsonb)
        || jsonb_build_object(
            'availableLabels', to_jsonb(label_list),
            'discoveredLabels', to_jsonb(label_list)
        );

    foreach key_name in array label_array_keys loop
        pruned_settings := jsonb_set(
            pruned_settings,
            array[key_name],
            (
                select coalesce(jsonb_agg(item_label order by item_label), '[]'::jsonb)
                from (
                    select distinct item_label
                    from jsonb_array_elements_text(
                        case
                            when jsonb_typeof(pruned_settings -> key_name) = 'array'
                                then pruned_settings -> key_name
                            else '[]'::jsonb
                        end
                    ) as labels(item_label)
                    where item_label = any(label_list)
                ) kept
            ),
            true
        );
    end loop;

    if not (coalesce(pruned_settings ->> 'humanAppointmentTargetLabel', '') = any(label_list)) then
        pruned_settings := jsonb_set(pruned_settings, '{humanAppointmentTargetLabel}', to_jsonb(''::text), true);
    end if;

    if not (coalesce(pruned_settings ->> 'humanSaleTargetLabel', '') = any(label_list)) then
        pruned_settings := jsonb_set(pruned_settings, '{humanSaleTargetLabel}', to_jsonb(''::text), true);
    end if;

    if jsonb_typeof(pruned_settings -> 'autoTagGroups') = 'object' then
        foreach key_name in array auto_label_array_keys loop
            pruned_settings := jsonb_set(
                pruned_settings,
                array['autoTagGroups', key_name],
                (
                    select coalesce(jsonb_agg(item_label order by item_label), '[]'::jsonb)
                    from (
                        select distinct item_label
                        from jsonb_array_elements_text(
                            case
                                when jsonb_typeof(pruned_settings #> array['autoTagGroups', key_name]) = 'array'
                                    then pruned_settings #> array['autoTagGroups', key_name]
                                else '[]'::jsonb
                            end
                        ) as labels(item_label)
                        where item_label = any(label_list)
                    ) kept
                ),
                true
            );
        end loop;
    end if;

    insert into cw.dashboard_tag_settings (account_id, settings, updated_at)
    values (target_account_id, pruned_settings, now())
    on conflict (account_id)
    do update set settings = excluded.settings, updated_at = now();

    return jsonb_build_object(
        'account_id', target_account_id,
        'labels', label_list,
        'settings', pruned_settings,
        'updated_at', now()
    );
end;
$$;

revoke all on function cw.prune_dashboard_settings_labels(bigint) from anon, authenticated;
grant execute on function cw.prune_dashboard_settings_labels(bigint) to service_role;

create or replace function cw.prune_deleted_label_references(target_account_id bigint default 0)
returns jsonb
language plpgsql
security definer
set search_path = cw, pg_catalog
as $$
declare
    active_labels text[];
    conversations_updated integer := 0;
    events_updated integer := 0;
    events_deleted integer := 0;
begin
    select coalesce(array_agg(title order by title), array[]::text[])
    into active_labels
    from cw.label_catalog
    where account_id = target_account_id;

    with pruned as (
        select
            c.chatwoot_conversation_id,
            coalesce((
                select array_agg(label order by label)
                from (
                    select distinct label
                    from unnest(coalesce(c.labels, array[]::text[])) as labels(label)
                    where label = any(active_labels)
                ) kept
            ), array[]::text[]) as labels
        from cw.conversations_current c
        where exists (
            select 1
            from unnest(coalesce(c.labels, array[]::text[])) as labels(label)
            where not (label = any(active_labels))
        )
    )
    update cw.conversations_current c
    set labels = pruned.labels,
        updated_at = now()
    from pruned
    where c.chatwoot_conversation_id = pruned.chatwoot_conversation_id;

    get diagnostics conversations_updated = row_count;

    with pruned as (
        select
            e.id,
            coalesce((
                select array_agg(label order by label)
                from (
                    select distinct label
                    from unnest(coalesce(e.previous_labels, array[]::text[])) as labels(label)
                    where label = any(active_labels)
                ) kept
            ), array[]::text[]) as previous_labels,
            coalesce((
                select array_agg(label order by label)
                from (
                    select distinct label
                    from unnest(coalesce(e.next_labels, array[]::text[])) as labels(label)
                    where label = any(active_labels)
                ) kept
            ), array[]::text[]) as next_labels,
            coalesce((
                select array_agg(label order by label)
                from (
                    select distinct label
                    from unnest(coalesce(e.added_labels, array[]::text[])) as labels(label)
                    where label = any(active_labels)
                ) kept
            ), array[]::text[]) as added_labels,
            coalesce((
                select array_agg(label order by label)
                from (
                    select distinct label
                    from unnest(coalesce(e.removed_labels, array[]::text[])) as labels(label)
                    where label = any(active_labels)
                ) kept
            ), array[]::text[]) as removed_labels
        from cw.conversation_label_events e
        where exists (
            select 1
            from unnest(
                coalesce(e.previous_labels, array[]::text[]) ||
                coalesce(e.next_labels, array[]::text[]) ||
                coalesce(e.added_labels, array[]::text[]) ||
                coalesce(e.removed_labels, array[]::text[])
            ) as labels(label)
            where not (label = any(active_labels))
        )
    )
    update cw.conversation_label_events e
    set previous_labels = pruned.previous_labels,
        next_labels = pruned.next_labels,
        added_labels = pruned.added_labels,
        removed_labels = pruned.removed_labels
    from pruned
    where e.id = pruned.id;

    get diagnostics events_updated = row_count;

    delete from cw.conversation_label_events
    where coalesce(array_length(previous_labels, 1), 0) = 0
      and coalesce(array_length(next_labels, 1), 0) = 0
      and coalesce(array_length(added_labels, 1), 0) = 0
      and coalesce(array_length(removed_labels, 1), 0) = 0;

    get diagnostics events_deleted = row_count;

    return jsonb_build_object(
        'account_id', target_account_id,
        'active_labels', active_labels,
        'conversations_updated', conversations_updated,
        'events_updated', events_updated,
        'events_deleted', events_deleted
    );
end;
$$;

revoke all on function cw.prune_deleted_label_references(bigint) from anon, authenticated;
grant execute on function cw.prune_deleted_label_references(bigint) to service_role;

create or replace function cw.refresh_dashboard_discovery(target_account_id bigint default 0)
returns jsonb
language plpgsql
set search_path = cw, pg_catalog, public
as $$
declare
    current_settings jsonb := '{}'::jsonb;
    refreshed_settings jsonb := '{}'::jsonb;
    label_list text[] := '{}'::text[];
    all_attribute_keys text[] := '{}'::text[];
    contact_attribute_keys text[] := '{}'::text[];
    conversation_attribute_keys text[] := '{}'::text[];
    resolved_attribute_keys text[] := '{}'::text[];
    auto_sql_tags text[] := '{}'::text[];
    auto_appointment_tags text[] := '{}'::text[];
    auto_sale_tags text[] := '{}'::text[];
    auto_unqualified_tags text[] := '{}'::text[];
    auto_followup_tags text[] := '{}'::text[];
    auto_appointment_field_keys text[] := '{}'::text[];
    auto_sale_field_keys text[] := '{}'::text[];
    suggested_score_key text := '';
begin
    select coalesce(settings, '{}'::jsonb)
    into current_settings
    from cw.dashboard_tag_settings
    where account_id = target_account_id;

    current_settings := coalesce(current_settings, '{}'::jsonb);

    select coalesce(array_agg(label order by lower(label)), '{}'::text[])
    into label_list
    from (
        select distinct btrim(title) as label
        from cw.label_catalog
        where account_id = target_account_id
          and btrim(coalesce(title, '')) <> ''
    ) labels;

    with keys(attribute_scope, attribute_key, source_name) as (
        select attribute_scope, attribute_key, 'attribute_definitions'
        from cw.attribute_definitions
        where btrim(coalesce(attribute_key, '')) <> ''
        union all
        select 'contact', jsonb_object_keys(custom_attributes), 'contacts_current.custom_attributes'
        from cw.contacts_current
        where jsonb_typeof(custom_attributes) = 'object'
        union all
        select 'contact', jsonb_object_keys(contact_custom_attributes), 'conversations_current.contact_custom_attributes'
        from cw.conversations_current
        where jsonb_typeof(contact_custom_attributes) = 'object'
        union all
        select 'conversation', jsonb_object_keys(conversation_custom_attributes), 'conversations_current.conversation_custom_attributes'
        from cw.conversations_current
        where jsonb_typeof(conversation_custom_attributes) = 'object'
        union all
        select 'resolved', jsonb_object_keys(custom_attributes), 'conversations_current.custom_attributes'
        from cw.conversations_current
        where jsonb_typeof(custom_attributes) = 'object'
    ),
    cleaned as (
        select
            case
                when attribute_scope in ('contact', 'conversation', 'resolved') then attribute_scope
                else 'unknown'
            end as attribute_scope,
            btrim(attribute_key) as attribute_key,
            source_name
        from keys
        where btrim(coalesce(attribute_key, '')) <> ''
    ),
    grouped as (
        select
            attribute_scope,
            attribute_key,
            array_agg(distinct source_name order by source_name) as source_names,
            count(*)::bigint as rows_seen
        from cleaned
        group by attribute_scope, attribute_key
    )
    insert into cw.attribute_key_catalog (
        account_id,
        attribute_scope,
        attribute_key,
        source_names,
        rows_seen,
        last_seen_at,
        updated_at
    )
    select
        target_account_id,
        attribute_scope,
        attribute_key,
        source_names,
        rows_seen,
        now(),
        now()
    from grouped
    on conflict (account_id, attribute_scope, normalized_key)
    do update set
        attribute_key = excluded.attribute_key,
        source_names = cw.merge_text_arrays(cw.attribute_key_catalog.source_names, excluded.source_names),
        rows_seen = excluded.rows_seen,
        last_seen_at = now(),
        updated_at = now();

    select coalesce(array_agg(attribute_key order by lower(attribute_key)), '{}'::text[])
    into contact_attribute_keys
    from (
        select distinct attribute_key
        from cw.attribute_key_catalog
        where account_id = target_account_id
          and attribute_scope = 'contact'
    ) keys;

    select coalesce(array_agg(attribute_key order by lower(attribute_key)), '{}'::text[])
    into conversation_attribute_keys
    from (
        select distinct attribute_key
        from cw.attribute_key_catalog
        where account_id = target_account_id
          and attribute_scope = 'conversation'
    ) keys;

    select coalesce(array_agg(attribute_key order by lower(attribute_key)), '{}'::text[])
    into resolved_attribute_keys
    from (
        select distinct attribute_key
        from cw.attribute_key_catalog
        where account_id = target_account_id
          and attribute_scope = 'resolved'
    ) keys;

    all_attribute_keys := cw.merge_text_arrays(
        cw.merge_text_arrays(contact_attribute_keys, conversation_attribute_keys),
        resolved_attribute_keys
    );

    with labels as (
        select label, cw.catalog_text_key(label) as key
        from unnest(label_list) as label
    )
    select
        coalesce(array_agg(label order by lower(label)) filter (
            where key ~ '(^|_)(interesado|interes|lead_calificado|calificado|qualified|sql|solicita|informacion|cotizacion|cotiza|prospecto|bienvenida)(_|$)'
        ), '{}'::text[]),
        coalesce(array_agg(label order by lower(label)) filter (
            where key ~ '(^|_)(cita|agendada|agendado|agenda|appointment|booking|reserva|reservado|visita|demo|reunion)(_|$)'
        ), '{}'::text[]),
        coalesce(array_agg(label order by lower(label)) filter (
            where key ~ '(^|_)(venta|vendido|vendida|sale|sold|won|ganada|ganado|cerrado|compra|comprado|pagado|facturado)(_|$)'
              and key !~ '(^|_)(no_venta|sin_venta|perdida|lost)(_|$)'
        ), '{}'::text[]),
        coalesce(array_agg(label order by lower(label)) filter (
            where key ~ '(^|_)(desinteresado|descartado|no_calificado|no_aplica|unqualified|rechazo|rechazado|perdido|perdida|lost|spam|invalido|invalid)(_|$)'
        ), '{}'::text[]),
        coalesce(array_agg(label order by lower(label)) filter (
            where key ~ '(^|_)(seguimiento|followup|follow_up|follow|pendiente)(_|$)'
        ), '{}'::text[])
    into
        auto_sql_tags,
        auto_appointment_tags,
        auto_sale_tags,
        auto_unqualified_tags,
        auto_followup_tags
    from labels;

    with attrs as (
        select attribute_key, cw.catalog_text_key(attribute_key) as key
        from unnest(all_attribute_keys) as attribute_key
    )
    select
        coalesce(array_agg(attribute_key order by lower(attribute_key)) filter (
            where key ~ '(^|_)(fecha_visita|hora_visita|fecha_cita|hora_cita|cita|visita|appointment|responsable|asesor|agente)(_|$)'
        ), '{}'::text[]),
        coalesce(array_agg(attribute_key order by lower(attribute_key)) filter (
            where key ~ '(^|_)(monto|monto_operacion|fecha_monto|venta|operacion|producto|servicio|responsable|asesor|agente)(_|$)'
        ), '{}'::text[])
    into auto_appointment_field_keys, auto_sale_field_keys
    from attrs;

    select attribute_key
    into suggested_score_key
    from unnest(all_attribute_keys) as attribute_key
    where cw.catalog_text_key(attribute_key) in ('score_interes', 'score', 'lead_score', 'puntaje')
    order by case cw.catalog_text_key(attribute_key)
        when 'score_interes' then 1
        when 'lead_score' then 2
        when 'score' then 3
        when 'puntaje' then 4
        else 5
    end
    limit 1;

    refreshed_settings := current_settings || jsonb_build_object(
        'autoDiscoveryEnabled', true,
        'lastAutoDiscoveryAt', to_jsonb(now()),
        'availableLabels', to_jsonb(label_list),
        'discoveredLabels', to_jsonb(label_list),
        'availableAttributeKeys', to_jsonb(all_attribute_keys),
        'discoveredAttributeKeys', to_jsonb(all_attribute_keys),
        'contactAttributeKeys', to_jsonb(contact_attribute_keys),
        'conversationAttributeKeys', to_jsonb(conversation_attribute_keys),
        'resolvedAttributeKeys', to_jsonb(resolved_attribute_keys),
        'autoTagGroups', jsonb_build_object(
            'sqlTags', to_jsonb(auto_sql_tags),
            'appointmentTags', to_jsonb(auto_appointment_tags),
            'saleTags', to_jsonb(auto_sale_tags),
            'unqualifiedTags', to_jsonb(auto_unqualified_tags),
            'humanFollowupQueueTags', to_jsonb(auto_followup_tags),
            'humanAppointmentFieldKeys', to_jsonb(auto_appointment_field_keys),
            'humanSaleFieldKeys', to_jsonb(auto_sale_field_keys),
            'scoreAttributeKey', to_jsonb(coalesce(suggested_score_key, ''))
        )
    );

    insert into cw.dashboard_tag_settings (account_id, settings, updated_at)
    values (target_account_id, refreshed_settings, now())
    on conflict (account_id)
    do update set settings = excluded.settings, updated_at = now();

    return jsonb_build_object(
        'account_id', target_account_id,
        'labels', label_list,
        'attribute_keys', all_attribute_keys,
        'autoTagGroups', refreshed_settings->'autoTagGroups',
        'updated_at', now()
    );
end;
$$;

revoke all on function cw.refresh_dashboard_discovery(bigint) from anon, authenticated;
grant execute on function cw.refresh_dashboard_discovery(bigint) to service_role;

select cw.refresh_dashboard_discovery(0);
select cw.prune_dashboard_settings_labels(0);
select cw.prune_deleted_label_references(0);

-- ========================================================================
-- FIN BLOQUE 12: addendum 2026-06-04 labels vivos, pruning y discovery
-- ========================================================================

-- ========================================================================
-- INICIO BLOQUE 13: limpieza opcional de conversaciones Chatwoot legacy
-- DONDE SE EJECUTA: Supabase > SQL Editor
-- INSTRUCCION: ejecutar solo si el proyecto fue clonado desde otra empresa
-- o si existen conversaciones con account_id de otro Chatwoot.
-- REEMPLAZAR antes de ejecutar:
--   <CHATWOOT_ACCOUNT_ID_ACTUAL> por el account_id real del negocio.
-- ========================================================================

begin;

drop table if exists _legacy_chatwoot_conversations;

create temporary table _legacy_chatwoot_conversations as
select c.chatwoot_conversation_id
from cw.conversations_current c
cross join lateral (
    select coalesce(
        c.chatwoot_account_id,
        case
            when c.raw_payload ->> 'account_id' ~ '^[0-9]+$'
            then (c.raw_payload ->> 'account_id')::bigint
        end
    ) as account_id
) account_scope
where account_scope.account_id is not null
  and account_scope.account_id <> <CHATWOOT_ACCOUNT_ID_ACTUAL>;

create table if not exists cw.archived_legacy_chatwoot_conversations as
select now()::timestamptz as archived_at,
       'legacy_chatwoot_account_mismatch'::text as archive_reason,
       c.*
from cw.conversations_current c
where false;

create table if not exists cw.archived_legacy_chatwoot_messages as
select now()::timestamptz as archived_at,
       'legacy_chatwoot_account_mismatch'::text as archive_reason,
       m.*
from cw.messages m
where false;

create table if not exists cw.archived_legacy_chatwoot_label_events as
select now()::timestamptz as archived_at,
       'legacy_chatwoot_account_mismatch'::text as archive_reason,
       e.*
from cw.conversation_label_events e
where false;

create table if not exists cw.archived_legacy_chatwoot_label_history as
select now()::timestamptz as archived_at,
       'legacy_chatwoot_account_mismatch'::text as archive_reason,
       h.*
from cw.conversation_label_history h
where false;

create table if not exists cw.archived_legacy_chatwoot_attribute_history as
select now()::timestamptz as archived_at,
       'legacy_chatwoot_account_mismatch'::text as archive_reason,
       h.*
from cw.conversation_attribute_history h
where false;

create table if not exists cw.archived_legacy_chatwoot_stage_history as
select now()::timestamptz as archived_at,
       'legacy_chatwoot_account_mismatch'::text as archive_reason,
       h.*
from cw.business_stage_history h
where false;

insert into cw.archived_legacy_chatwoot_conversations
select now(), 'legacy_chatwoot_account_mismatch', c.*
from cw.conversations_current c
join _legacy_chatwoot_conversations legacy using (chatwoot_conversation_id)
where not exists (
    select 1 from cw.archived_legacy_chatwoot_conversations archived
    where archived.chatwoot_conversation_id = c.chatwoot_conversation_id
);

insert into cw.archived_legacy_chatwoot_messages
select now(), 'legacy_chatwoot_account_mismatch', m.*
from cw.messages m
join _legacy_chatwoot_conversations legacy using (chatwoot_conversation_id)
where not exists (
    select 1 from cw.archived_legacy_chatwoot_messages archived
    where archived.chatwoot_conversation_id = m.chatwoot_conversation_id
      and archived.chatwoot_message_id is not distinct from m.chatwoot_message_id
);

insert into cw.archived_legacy_chatwoot_label_events
select now(), 'legacy_chatwoot_account_mismatch', e.*
from cw.conversation_label_events e
join _legacy_chatwoot_conversations legacy using (chatwoot_conversation_id)
where not exists (
    select 1 from cw.archived_legacy_chatwoot_label_events archived
    where archived.id = e.id
);

insert into cw.archived_legacy_chatwoot_label_history
select now(), 'legacy_chatwoot_account_mismatch', h.*
from cw.conversation_label_history h
join _legacy_chatwoot_conversations legacy using (chatwoot_conversation_id)
where not exists (
    select 1 from cw.archived_legacy_chatwoot_label_history archived
    where archived.id = h.id
);

insert into cw.archived_legacy_chatwoot_attribute_history
select now(), 'legacy_chatwoot_account_mismatch', h.*
from cw.conversation_attribute_history h
join _legacy_chatwoot_conversations legacy using (chatwoot_conversation_id)
where not exists (
    select 1 from cw.archived_legacy_chatwoot_attribute_history archived
    where archived.id = h.id
);

insert into cw.archived_legacy_chatwoot_stage_history
select now(), 'legacy_chatwoot_account_mismatch', h.*
from cw.business_stage_history h
join _legacy_chatwoot_conversations legacy using (chatwoot_conversation_id)
where not exists (
    select 1 from cw.archived_legacy_chatwoot_stage_history archived
    where archived.id = h.id
);

delete from cw.conversation_label_events e
using _legacy_chatwoot_conversations legacy
where e.chatwoot_conversation_id = legacy.chatwoot_conversation_id;

delete from cw.conversations_current c
using _legacy_chatwoot_conversations legacy
where c.chatwoot_conversation_id = legacy.chatwoot_conversation_id;

alter table cw.archived_legacy_chatwoot_conversations enable row level security;
alter table cw.archived_legacy_chatwoot_messages enable row level security;
alter table cw.archived_legacy_chatwoot_label_events enable row level security;
alter table cw.archived_legacy_chatwoot_label_history enable row level security;
alter table cw.archived_legacy_chatwoot_attribute_history enable row level security;
alter table cw.archived_legacy_chatwoot_stage_history enable row level security;

revoke all on table
    cw.archived_legacy_chatwoot_conversations,
    cw.archived_legacy_chatwoot_messages,
    cw.archived_legacy_chatwoot_label_events,
    cw.archived_legacy_chatwoot_label_history,
    cw.archived_legacy_chatwoot_attribute_history,
    cw.archived_legacy_chatwoot_stage_history
from anon, authenticated;

commit;

-- ========================================================================
-- FIN BLOQUE 13: limpieza opcional de conversaciones Chatwoot legacy
-- ========================================================================

-- ========================================================================
-- INICIO BLOQUE 14: validaciones finales addendum 2026-06-04
-- DONDE SE EJECUTA: Supabase > SQL Editor
-- INSTRUCCION: reemplazar <CHATWOOT_ACCOUNT_ID_ACTUAL> antes de ejecutar.
-- ========================================================================

select jobid, jobname, schedule, active,
       position('/functions/v1/chatwoot-sync' in command) > 0 as invokes_chatwoot_sync,
       position('mode' in command) > 0 as sends_body,
       position('window_hours' in command) > 0 as sends_window
from cron.job
where jobname = 'sync-chatwoot-diario';

select id, sync_type, status, started_at, finished_at,
       stats ->> 'mode' as mode,
       stats ->> 'conversations' as conversations,
       stats ->> 'messages' as messages,
       stats ->> 'labels' as labels,
       left(coalesce(error_message, ''), 240) as error_message
from cw.sync_runs
order by started_at desc nulls last, id desc
limit 8;

select cursor_name, last_since_ts, last_until_ts, updated_at, cursor_payload
from cw.sync_cursor
order by updated_at desc;

select
    (select count(*) from cw.inboxes) as inboxes,
    (select count(*) from cw.label_catalog) as labels,
    (select count(*) from cw.attribute_definitions) as attribute_definitions,
    (select count(*) from cw.contacts_current) as contacts,
    (select count(*) from cw.conversations_current where chatwoot_account_id = <CHATWOOT_ACCOUNT_ID_ACTUAL>) as current_chatwoot_conversations,
    (select count(*) from cw.messages where chatwoot_account_id = <CHATWOOT_ACCOUNT_ID_ACTUAL>) as current_chatwoot_messages,
    (select count(*) from cw.conversations_current where source_system = 'n8n_chat_histories') as historical_n8n_conversations,
    (select count(*) from cw.messages m join cw.conversations_current c using (chatwoot_conversation_id) where c.source_system = 'n8n_chat_histories') as historical_n8n_messages,
    (select count(*)
     from cw.conversations_current c
     where coalesce(
        c.chatwoot_account_id,
        case
            when c.raw_payload ->> 'account_id' ~ '^[0-9]+$'
            then (c.raw_payload ->> 'account_id')::bigint
        end
     ) is not null
       and coalesce(
        c.chatwoot_account_id,
        case
            when c.raw_payload ->> 'account_id' ~ '^[0-9]+$'
            then (c.raw_payload ->> 'account_id')::bigint
        end
       ) <> <CHATWOOT_ACCOUNT_ID_ACTUAL>) as active_legacy_conversations;

with active_labels as (
    select title
    from cw.label_catalog
    where account_id = 0
),
conversation_stale as (
    select distinct label
    from cw.conversations_current c,
         unnest(coalesce(c.labels, array[]::text[])) as labels(label)
    where not exists (select 1 from active_labels a where a.title = label)
),
event_stale as (
    select distinct label
    from cw.conversation_label_events e,
         unnest(
            coalesce(e.previous_labels, array[]::text[]) ||
            coalesce(e.next_labels, array[]::text[]) ||
            coalesce(e.added_labels, array[]::text[]) ||
            coalesce(e.removed_labels, array[]::text[])
         ) as labels(label)
    where not exists (select 1 from active_labels a where a.title = label)
)
select
    (select count(*) from conversation_stale) as stale_conversation_labels,
    (select count(*) from event_stale) as stale_event_labels;

-- ========================================================================
-- FIN BLOQUE 14: validaciones finales addendum 2026-06-04
-- ========================================================================

-- ========================================================================
-- INICIO BLOQUE 15: runbook de Edge Functions y secrets por negocio
-- ESTE BLOQUE ES DOCUMENTAL; NO EJECUTAR COMO SQL.
-- ========================================================================
--
-- Secrets minimos por negocio:
--   SUPABASE_URL
--   SUPABASE_SERVICE_ROLE_KEY
--   VITE_CHATWOOT_BASE_URL / CHATWOOT_BASE_URL
--   VITE_CHATWOOT_ACCOUNT_ID / CHATWOOT_ACCOUNT_ID
--   VITE_CHATWOOT_API_TOKEN / CHATWOOT_API_TOKEN
--   CHATWOOT_WEBHOOK_SECRET
--   OPENAI_API_KEY
--   OPENAI_REPORT_MODEL
--   OPENAI_REPORT_REASONING_EFFORT
--   RESEND_API_KEY
--   RESEND_FROM_EMAIL
--   ZAPAWAY_API_KEY o proveedor WhatsApp equivalente, si aplica.
--
-- Deploy:
--   npx supabase functions deploy chatwoot-sync chatwoot-repair-conversations generate-ai-report meta-campaign-insights send-scheduled-reports --project-ref <PROJECT_REF> --use-api --jobs 2
--   npx supabase functions deploy chatwoot-label-webhook --project-ref <PROJECT_REF> --use-api --no-verify-jwt
--
-- Webhook Chatwoot:
--   https://<PROJECT_REF>.supabase.co/functions/v1/chatwoot-label-webhook?secret=<CHATWOOT_WEBHOOK_SECRET>
--
-- Sync manual:
--   POST https://<PROJECT_REF>.supabase.co/functions/v1/chatwoot-sync
--   Body: {"mode":"full","window_hours":72,"sync_messages":"recent","dashboard_account_id":0}
--
-- Criterio de cierre:
--   chatwoot-sync ACTIVE, cron active, sync_runs success, labels sin stale,
--   active_legacy_conversations = 0 y npm run check aprobado.
--
-- ========================================================================
-- FIN BLOQUE 15: runbook de Edge Functions y secrets por negocio
-- ========================================================================

-- ========================================================================
-- INICIO BLOQUE 16: Meta Ads configurable por negocio
-- DONDE SE EJECUTA: Supabase > SQL Editor
-- INSTRUCCION: ejecutar despues del esquema base de cw y antes de usar
-- Tendencias > Meta Ads > Configurar campanas.
-- OBJETIVO: guardar configuracion Meta Ads server-side sin exponer el
-- Bearer Token al frontend. No insertar tokens reales en este SQL.
-- ========================================================================

create schema if not exists cw;
create extension if not exists pgcrypto with schema extensions;

create table if not exists cw.meta_ads_configs (
    id uuid primary key default gen_random_uuid(),
    account_id bigint not null default 0,
    ad_account_id text not null,
    access_token text not null,
    token_last_four text not null default '',
    graph_api_version text not null default 'v20.0',
    enabled boolean not null default true,
    configured_by uuid,
    configured_at timestamptz not null default now(),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (account_id)
);

create index if not exists meta_ads_configs_account_enabled_idx
    on cw.meta_ads_configs (account_id, enabled);

alter table cw.meta_ads_configs enable row level security;

revoke all on cw.meta_ads_configs from anon, authenticated;

grant usage on schema cw to service_role;
grant select, insert, update, delete on cw.meta_ads_configs to service_role;

-- Validacion de seguridad esperada:
--   relrowsecurity = true
--   sin grants para anon/authenticated
--   grants de lectura/escritura solo para service_role/postgres.
select c.relname,
       c.relrowsecurity,
       coalesce(
           jsonb_agg(
               jsonb_build_object('grantee', g.grantee, 'privilege', g.privilege_type)
               order by g.grantee, g.privilege_type
           ) filter (where g.grantee is not null),
           '[]'::jsonb
       ) as grants
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join information_schema.role_table_grants g
       on g.table_schema = n.nspname
      and g.table_name = c.relname
where n.nspname = 'cw'
  and c.relname = 'meta_ads_configs'
group by c.relname, c.relrowsecurity;

-- Runbook de configuracion:
-- 1. Desplegar Edge Function:
--    npx supabase functions deploy meta-campaign-insights --project-ref <PROJECT_REF> --use-api
-- 2. Ingresar al dashboard con rol platform_admin o company_admin.
-- 3. Abrir Tendencias > Meta Ads > Configurar campanas.
-- 4. Guardar Meta Ad Account ID, Bearer Token y Graph API Version opcional.
-- 5. Pulsar Actualizar para cargar campaigns e insights.
--
-- La funcion meta-campaign-insights soporta:
--   action = get_config     -> devuelve configured, adAccountId, tokenLast4 y graphApiVersion.
--   action = save_config    -> guarda/rota token, solo para platform_admin/company_admin.
--   action omitida/fetch    -> trae campaigns e insights usando cw.meta_ads_configs.
--
-- Fallback legacy opcional por Supabase Secrets:
--   META_AD_ACCOUNT_ID
--   META_SYSTEM_USER_TOKEN
--   META_GRAPH_API_VERSION
--   META_CACHE_TTL_SECONDS
-- Estos secretos solo se usan si cw.meta_ads_configs aun no tiene fila activa.

-- Validacion posterior a configurar desde el dashboard:
select account_id,
       ad_account_id,
       token_last_four,
       graph_api_version,
       enabled,
       configured_at,
       updated_at
from cw.meta_ads_configs
order by updated_at desc;

select ad_account_id,
       date_start,
       date_stop,
       status,
       started_at,
       finished_at,
       campaign_rows,
       insight_rows,
       returned_rows,
       left(coalesce(error_message, ''), 240) as error_message
from cw.meta_ads_sync_runs
order by started_at desc
limit 10;

-- ========================================================================
-- FIN BLOQUE 16: Meta Ads configurable por negocio
-- ========================================================================

-- ========================================================================
-- INICIO BLOQUE 17: Meta CAPI para citas y ventas
-- DONDE SE EJECUTA: Supabase > SQL Editor
-- INSTRUCCION: ejecutar despues del esquema base de cw y antes de usar
-- Seguimiento > Configurar flujo humano > Configurar API CAPI.
-- OBJETIVO: guardar configuracion Meta Conversions API server-side,
-- enviar eventos de cita/venta desde el dashboard y auditar intentos.
-- No insertar tokens reales en este SQL.
-- ========================================================================

create schema if not exists cw;
create extension if not exists pgcrypto with schema extensions;

create table if not exists cw.meta_capi_configs (
    id uuid primary key default gen_random_uuid(),
    account_id bigint not null default 0,
    graph_version text not null default 'v20.0',
    dataset_id text not null,
    access_token text not null,
    token_last_four text not null default '',
    event_source_url text not null,
    event_name text not null default 'Schedule',
    source text not null default 'chatwoot',
    system_name text not null default 'Simplia Leads',
    appointment_status text not null default 'scheduled',
    action_source text not null default 'website',
    default_channel text not null default 'whatsapp',
    client_user_agent text not null default 'Mozilla/5.0',
    test_event_code text not null default '',
    enabled boolean not null default true,
    configured_by uuid,
    configured_at timestamptz not null default now(),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (account_id)
);

create index if not exists meta_capi_configs_account_enabled_idx
    on cw.meta_capi_configs (account_id, enabled);

create table if not exists cw.meta_capi_events (
    id uuid primary key default gen_random_uuid(),
    account_id bigint not null default 0,
    event_kind text not null default 'appointment'
        check (event_kind in ('appointment', 'sale', 'test')),
    conversation_id text,
    meeting_id text,
    event_name text,
    event_id text,
    status text not null default 'pending'
        check (status in ('pending', 'success', 'error', 'skipped')),
    test_mode boolean not null default false,
    request_payload jsonb not null default '{}'::jsonb,
    response_payload jsonb not null default '{}'::jsonb,
    error_message text,
    sent_at timestamptz,
    created_at timestamptz not null default now()
);

create index if not exists meta_capi_events_account_created_idx
    on cw.meta_capi_events (account_id, created_at desc);

create index if not exists meta_capi_events_conversation_idx
    on cw.meta_capi_events (conversation_id, created_at desc);

create index if not exists meta_capi_events_status_idx
    on cw.meta_capi_events (status, created_at desc);

create or replace function cw.touch_meta_capi_configs_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists trg_meta_capi_configs_updated_at on cw.meta_capi_configs;
create trigger trg_meta_capi_configs_updated_at
    before update on cw.meta_capi_configs
    for each row
    execute function cw.touch_meta_capi_configs_updated_at();

alter table cw.meta_capi_configs enable row level security;
alter table cw.meta_capi_events enable row level security;

revoke all on cw.meta_capi_configs from anon, authenticated;
revoke all on cw.meta_capi_events from anon, authenticated;

grant usage on schema cw to service_role;
grant select, insert, update, delete on cw.meta_capi_configs to service_role;
grant select, insert, update, delete on cw.meta_capi_events to service_role;

-- Seguridad esperada:
--   1) El access_token completo solo vive en cw.meta_capi_configs.
--   2) El frontend solo recibe token_last_four.
--   3) request_payload en cw.meta_capi_events contiene user_data hasheado,
--      no email/telefono/nombre original ni access_token.
--   4) anon/authenticated no tienen grants directos sobre estas tablas.

-- Runbook de configuracion:
-- 1. Desplegar Edge Function:
--    npx supabase functions deploy meta-capi --project-ref <PROJECT_REF> --use-api
-- 2. Iniciar sesion en el dashboard con rol platform_admin.
-- 3. Abrir Seguimiento > Configurar flujo humano > Configurar API CAPI.
-- 4. Guardar:
--    graph_version      ejemplo: v20.0
--    dataset_id         ID del dataset/pixel de Meta
--    access_token       token CAPI; nunca en frontend
--    event_source_url   URL del negocio
--    system_name        nombre del sistema, ejemplo Monte Web
--    test_event_code    opcional; activa modo test si tiene valor
--    event_name/source/appointment_status/action_source/default_channel/client_user_agent
-- 5. Pulsar Probar test con datos dummy y revisar Meta Events Manager.
-- 6. Para produccion, dejar test_event_code vacio si no se quiere modo test.

-- La funcion meta-capi soporta:
--   action = get_config   -> solo platform_admin; devuelve configuracion publica.
--   action = save_config  -> solo platform_admin; guarda/rota token server-side.
--   action = test_event   -> solo platform_admin; envia datos dummy en modo test.
--   action = send_event   -> platform_admin/company_admin/operator; usado por
--                            Cita agendada y Venta exitosa.
--
-- Disparos desde dashboard:
--   Seguimiento > Cola de Trabajo Diaria > Cita agendada:
--     event_kind = appointment
--     appointment_date = campo Fecha de visita
--     appointment_time = campo Hora de visita
--     channel = canal resuelto del lead
--
--   Seguimiento > Citas Agendadas > Venta exitosa:
--     event_kind = sale
--     appointment_date = campo Fecha en que se registro el monto
--     appointment_time = hora actual America/Guayaquil al confirmar venta
--     channel = canal resuelto del lead

-- Validacion de seguridad:
select c.relname,
       c.relrowsecurity,
       coalesce(
           jsonb_agg(
               jsonb_build_object('grantee', g.grantee, 'privilege', g.privilege_type)
               order by g.grantee, g.privilege_type
           ) filter (where g.grantee is not null),
           '[]'::jsonb
       ) as grants
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join information_schema.role_table_grants g
       on g.table_schema = n.nspname
      and g.table_name = c.relname
where n.nspname = 'cw'
  and c.relname in ('meta_capi_configs', 'meta_capi_events')
group by c.relname, c.relrowsecurity
order by c.relname;

-- Validacion posterior a configurar desde el dashboard:
select account_id,
       graph_version,
       dataset_id,
       token_last_four,
       event_source_url,
       event_name,
       source,
       system_name,
       appointment_status,
       action_source,
       default_channel,
       client_user_agent,
       test_event_code <> '' as test_mode_configured,
       enabled,
       configured_at,
       updated_at
from cw.meta_capi_configs
order by updated_at desc;

-- Validacion de eventos enviados/omitidos:
select event_kind,
       status,
       test_mode,
       count(*) as total,
       max(created_at) as last_event_at
from cw.meta_capi_events
group by event_kind, status, test_mode
order by last_event_at desc nulls last;

select event_kind,
       conversation_id,
       meeting_id,
       event_name,
       event_id,
       status,
       test_mode,
       left(coalesce(error_message, ''), 240) as error_message,
       created_at,
       sent_at
from cw.meta_capi_events
order by created_at desc
limit 20;

-- ========================================================================
-- FIN BLOQUE 17: Meta CAPI para citas y ventas
-- ========================================================================

-- ========================================================================
-- INICIO BLOQUE 18: Registro manual de prospectos + permisos RLS/Data API
--
-- DONDE SE EJECUTA: Supabase > SQL Editor, despues de crear schema cw y antes de pruebas finales.
-- OBJETIVO:
--   1) Documentar y preparar Registro Manual de Prospectos/Venta Exitosa.
--   2) Dejar Data API y RLS listos para que el dashboard pueda leer/escribir en cw.
--   3) Registrar los permisos necesarios para las tablas historicas y eventos comerciales.
--   4) Mantener el runbook replicable por negocio sin depender de valores hardcodeados.
-- ========================================================================

-- ------------------------------------------------------------------------
-- 18.1 Resumen operativo de objetos esperados
-- ------------------------------------------------------------------------
-- Al terminar la replicacion, el schema cw debe tener 39 objetos consultables:
--   - 37 tablas base
--   - 2 vistas
--
-- Validacion:
select table_schema,
       table_type,
       count(*) as total
from information_schema.tables
where table_schema = 'cw'
group by table_schema, table_type
order by table_type;

-- Resultado esperado:
--   BASE TABLE = 37
--   VIEW       = 2

-- ------------------------------------------------------------------------
-- 18.2 Exponer cw en Supabase Data API
-- ------------------------------------------------------------------------
-- Si el dashboard usa supabase.schema('cw'), cw debe estar expuesto en:
-- Supabase Dashboard > Integrations/Data API > Exposed schemas.
-- Tambien puede configurarse por SQL:
alter role authenticator set pgrst.db_schemas = 'public,graphql_public,cw';
grant usage on schema cw to anon, authenticated, service_role;
grant select, insert, update on all tables in schema cw to anon, authenticated;
grant select, insert, update, delete on all tables in schema cw to service_role;
grant usage, select on all sequences in schema cw to anon, authenticated, service_role;
notify pgrst, 'reload config';
notify pgrst, 'reload schema';

-- Validacion REST esperada:
--   PGRST106 "Invalid schema: cw" ya no debe aparecer.
--   Si aparece 401/42501, revisar grants y politicas RLS.

-- ------------------------------------------------------------------------
-- 18.3 Edge Function Custom Secrets por negocio
-- ------------------------------------------------------------------------
-- Crear manualmente en Supabase Dashboard > Edge Functions > Secrets.
-- Son 12 custom secrets operativos. Supabase ademas crea secrets automaticos
-- como SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY.
--   VITE_CHATWOOT_BASE_URL=<VITE_CHATWOOT_BASE_URL_VALUE>  -- Compatibilidad con funciones/scripts que reutilizan nombres VITE. Debe coincidir con el .env del frontend.
--   VITE_CHATWOOT_ACCOUNT_ID=<VITE_CHATWOOT_ACCOUNT_ID_VALUE>  -- ID de la cuenta Chatwoot del negocio. Ejemplo Quski Oro: 172141.
--   VITE_CHATWOOT_API_TOKEN=<VITE_CHATWOOT_API_TOKEN_VALUE>  -- Token API de Chatwoot. Se obtiene en Chatwoot con permisos de cuenta/agente administrador.
--   CHATWOOT_BASE_URL=<CHATWOOT_BASE_URL_VALUE>  -- Base URL server-side para Edge Functions chatwoot-sync, repair y webhook.
--   CHATWOOT_ACCOUNT_ID=<CHATWOOT_ACCOUNT_ID_VALUE>  -- Account ID usado por las Edge Functions para leer conversaciones, labels, inboxes y contactos.
--   CHATWOOT_API_TOKEN=<CHATWOOT_API_TOKEN_VALUE>  -- Token server-side para Chatwoot. No debe exponerse en capturas ni frontend público.
--   CHATWOOT_WEBHOOK_SECRET=<CHATWOOT_WEBHOOK_SECRET_VALUE>  -- Se copia desde el modal de creación/edición del webhook en Chatwoot y se pega igual en Edge Function Secrets.
--   OPENAI_API_KEY=<OPENAI_API_KEY_VALUE>  -- Usado por generate-ai-report y cualquier flujo IA de reportes.
--   OPENAI_REPORT_MODEL=<OPENAI_REPORT_MODEL_VALUE>  -- Modelo recomendado para reportes IA. Cambiar solo si el runbook del negocio lo autoriza.
--   OPENAI_REPORT_REASONING_EFFORT=<OPENAI_REPORT_REASONING_EFFORT_VALUE>  -- Parámetro operativo de esfuerzo de razonamiento para reportes.
--   RESEND_API_KEY=<RESEND_API_KEY_VALUE>  -- Usado por send-scheduled-reports para envío de correos.
--   RESEND_FROM_EMAIL=<RESEND_FROM_EMAIL_VALUE>  -- Remitente validado en Resend. Ejemplo: Quski Oro <reportes@simpliaconsulting.com>.
--
-- Importante:
--   - CHATWOOT_WEBHOOK_SECRET se genera/copia desde Chatwoot al crear el webhook.
--   - El secret debe pegarse identico en Supabase Edge Function Secrets.
--   - El token de Chatwoot/Zapier/automatizador se solicita solo cuando se requiere
--     que un tercero cree webhooks o ejecute acciones autenticadas. No pertenece al
--     frontend publico y no debe reemplazar CHATWOOT_WEBHOOK_SECRET.

-- ------------------------------------------------------------------------
-- 18.4 Vault secrets para cron/pg_net
-- ------------------------------------------------------------------------
-- Estos NO son Edge Function Secrets. Viven en Vault y los usa Postgres/cron.
--   chatwoot_sync_project_url = https://<PROJECT_REF>.supabase.co
--   chatwoot_sync_jwt         = <SUPABASE_SERVICE_ROLE_KEY_O_JWT_VALIDO>
--
-- Si ya existen, actualizarlos desde Vault o recrearlos con el valor correcto.
-- Validacion:
select name,
       description,
       created_at,
       updated_at
from vault.secrets
where name in ('chatwoot_sync_project_url', 'chatwoot_sync_jwt')
order by name;

-- ------------------------------------------------------------------------
-- 18.5 Chatwoot webhook para sync en vivo
-- ------------------------------------------------------------------------
-- Crear en Chatwoot > Ajustes > Integraciones > Webhook:
--   Name: Supabase Sync
--   URL : https://<PROJECT_REF>.supabase.co/functions/v1/chatwoot-label-webhook
--   Secret: <CHATWOOT_WEBHOOK_SECRET>
-- Eventos recomendados:
--   conversation_created
--   conversation_updated
--   conversation_status_changed
--   message_created
--   message_updated
--   contact_created
--   contact_updated
--
-- La Edge Function chatwoot-label-webhook debe estar desplegada sin JWT:
--   npx supabase functions deploy chatwoot-label-webhook --project-ref <PROJECT_REF> --use-api --no-verify-jwt

-- ------------------------------------------------------------------------
-- 18.6 Politicas especificas para Registro Manual de Prospectos
-- ------------------------------------------------------------------------
-- 1. Permitir al Trigger registrar cambios en contact_attribute_history.
ALTER TABLE cw.contact_attribute_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir insercion en contact_attribute_history" ON cw.contact_attribute_history;
CREATE POLICY "Permitir insercion en contact_attribute_history"
ON cw.contact_attribute_history
FOR INSERT
TO anon, authenticated
WITH CHECK (true);

-- 2. Permitir registrar el monto contable en conversation_attribute_history.
ALTER TABLE cw.conversation_attribute_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir insercion en conversation_attribute_history" ON cw.conversation_attribute_history;
CREATE POLICY "Permitir insercion en conversation_attribute_history"
ON cw.conversation_attribute_history
FOR INSERT
TO anon, authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir actualizacion en conversation_attribute_history" ON cw.conversation_attribute_history;
CREATE POLICY "Permitir actualizacion en conversation_attribute_history"
ON cw.conversation_attribute_history
FOR UPDATE
TO anon, authenticated
USING (true);

-- 3. Permitir registrar el evento de etiqueta venta_exitosa en conversation_label_events.
ALTER TABLE cw.conversation_label_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir insercion en conversation_label_events" ON cw.conversation_label_events;
CREATE POLICY "Permitir insercion en conversation_label_events"
ON cw.conversation_label_events
FOR INSERT
TO anon, authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir actualizacion en conversation_label_events" ON cw.conversation_label_events;
CREATE POLICY "Permitir actualizacion en conversation_label_events"
ON cw.conversation_label_events
FOR UPDATE
TO anon, authenticated
USING (true);

-- ------------------------------------------------------------------------
-- 18.7 Query universal de respaldo para schema cw
-- ------------------------------------------------------------------------
-- Esta query garantiza SELECT/INSERT/UPDATE en todas las tablas base de cw
-- para anon/authenticated. Usarla solo en dashboards internos donde el modelo
-- operativo permite escritura cliente controlada por la app. En SaaS multiempresa
-- o ambientes publicos, reemplazar por politicas por tenant/usuario.
DO $$
DECLARE
    nombre_tabla text;
BEGIN
    FOR nombre_tabla IN
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'cw' AND table_type = 'BASE TABLE'
    LOOP
        EXECUTE format('ALTER TABLE cw.%I ENABLE ROW LEVEL SECURITY;', nombre_tabla);

        BEGIN
            EXECUTE format('CREATE POLICY %I ON cw.%I FOR INSERT TO anon, authenticated WITH CHECK (true);', 'univ_insert_' || nombre_tabla, nombre_tabla);
        EXCEPTION WHEN duplicate_object THEN null; END;

        BEGIN
            EXECUTE format('CREATE POLICY %I ON cw.%I FOR UPDATE TO anon, authenticated USING (true);', 'univ_update_' || nombre_tabla, nombre_tabla);
        EXCEPTION WHEN duplicate_object THEN null; END;

        BEGIN
            EXECUTE format('CREATE POLICY %I ON cw.%I FOR SELECT TO anon, authenticated USING (true);', 'univ_select_' || nombre_tabla, nombre_tabla);
        EXCEPTION WHEN duplicate_object THEN null; END;
    END LOOP;
END $$;

-- ------------------------------------------------------------------------
-- 18.8 Validaciones finales de permisos
-- ------------------------------------------------------------------------
select schemaname,
       tablename,
       policyname,
       permissive,
       roles,
       cmd
from pg_policies
where schemaname = 'cw'
  and (
      policyname like 'univ_%'
      or tablename in (
          'contact_attribute_history',
          'conversation_attribute_history',
          'conversation_label_events',
          'contacts_current',
          'conversations_current'
      )
  )
order by tablename, policyname;

select grantee,
       table_schema,
       table_name,
       privilege_type
from information_schema.role_table_grants
where table_schema = 'cw'
  and grantee in ('anon', 'authenticated', 'service_role')
order by table_name, grantee, privilege_type;

-- ------------------------------------------------------------------------
-- 18.9 Validacion funcional del registro manual
-- ------------------------------------------------------------------------
-- 1) En dashboard, abrir Conversaciones o Seguimiento.
-- 2) Clic en "Registrar Venta Manual".
-- 3) Registrar un prospecto de prueba rastreable:
--      nombre_completo: PROSPECTO TESTING IA
--      celular: 0999999999
--      monto_operacion: 777.77
--      fecha_monto_operacion: fecha actual America/Guayaquil
--      agencia/responsable: valores de prueba
-- 4) Confirmar que se insertan filas en:
--      cw.contacts_current
--      cw.conversations_current
--      cw.conversation_label_events
--      cw.conversation_attribute_history
-- 5) Confirmar que el dashboard refresca y suma la venta_exitosa.

select chatwoot_conversation_id,
       nombre_completo,
       celular,
       canal,
       labels,
       monto_operacion,
       fecha_monto_operacion,
       imported_at,
       imported_by
from cw.conversations_current
where nombre_completo ilike '%PROSPECTO TESTING IA%'
order by imported_at desc nulls last;

-- Rollback de prueba controlada:
-- delete from cw.conversation_attribute_history
-- where chatwoot_conversation_id in (
--     select chatwoot_conversation_id from cw.conversations_current
--     where nombre_completo ilike '%PROSPECTO TESTING IA%'
-- );
-- delete from cw.conversation_label_events
-- where chatwoot_conversation_id in (
--     select chatwoot_conversation_id from cw.conversations_current
--     where nombre_completo ilike '%PROSPECTO TESTING IA%'
-- );
-- delete from cw.conversations_current
-- where nombre_completo ilike '%PROSPECTO TESTING IA%';
-- delete from cw.contacts_current
-- where name ilike '%PROSPECTO TESTING IA%';

-- ========================================================================
-- FIN BLOQUE 18: Registro manual de prospectos + permisos RLS/Data API
-- ========================================================================

