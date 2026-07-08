-- Historical mirrors of the "live" n8n runtime tables in public: n8n stays
-- the hot copy the bot workflow reads/writes; these cw tables are the
-- durable daily archive, so a public/Chatwoot outage loses at most one
-- business's one day of data. Populated by archive-onboarding-live-data,
-- once per business per day, at that business's own local end-of-day.
--
-- Same id (uuid) as the source row on purpose: makes the archive insert
-- idempotent via `on conflict (id) do nothing` regardless of how many
-- times a given row gets copied.

create table if not exists cw.n8n_error_logs (
    id uuid primary key,
    organization_id uuid references public.organizations(id) on delete cascade,
    bre_project_id uuid references bre.projects(id) on delete set null,
    workflow_name text,
    node_name text,
    conversation_id text,
    error_message text not null,
    error_payload jsonb not null default '{}'::jsonb,
    severity text not null default 'error' check (severity in ('debug', 'info', 'warning', 'error', 'critical')),
    created_at timestamptz not null,
    archived_at timestamptz not null default now()
);

create table if not exists cw.n8n_chat_histories (
    id uuid primary key,
    organization_id uuid references public.organizations(id) on delete cascade,
    bre_project_id uuid references bre.projects(id) on delete set null,
    conversation_id text not null,
    contact_id text,
    role text not null check (role in ('user', 'assistant', 'system', 'tool')),
    content text not null,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null,
    archived_at timestamptz not null default now()
);

create table if not exists cw.n8n_followups_sent (
    id uuid primary key,
    organization_id uuid references public.organizations(id) on delete cascade,
    bre_project_id uuid references bre.projects(id) on delete set null,
    conversation_id text not null,
    contact_id text,
    followup_key text not null,
    channel text,
    sent_at timestamptz not null,
    metadata jsonb not null default '{}'::jsonb,
    archived_at timestamptz not null default now()
);

create table if not exists cw.scheduled_appointments (
    id uuid primary key,
    organization_id uuid references public.organizations(id) on delete cascade,
    bre_project_id uuid references bre.projects(id) on delete set null,
    conversation_id text,
    contact_id text,
    full_name text,
    phone text,
    email text,
    location_name text,
    appointment_date date not null,
    appointment_time time not null,
    appointment_timezone text,
    business_timezone text,
    requester_timezone text,
    status text not null default 'scheduled' check (status in ('scheduled', 'cancelled', 'rescheduled', 'completed', 'no_show')),
    source_channel text,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    archived_at timestamptz not null default now()
);

create index if not exists cw_n8n_error_logs_org_created_idx on cw.n8n_error_logs(organization_id, created_at desc);
create index if not exists cw_n8n_chat_histories_conversation_idx on cw.n8n_chat_histories(conversation_id, created_at);
create index if not exists cw_n8n_followups_sent_conversation_idx on cw.n8n_followups_sent(conversation_id, sent_at desc);
create index if not exists cw_scheduled_appointments_project_date_idx on cw.scheduled_appointments(bre_project_id, appointment_date, appointment_time);

alter table cw.n8n_error_logs enable row level security;
alter table cw.n8n_chat_histories enable row level security;
alter table cw.n8n_followups_sent enable row level security;
alter table cw.scheduled_appointments enable row level security;

do $$
declare
    table_name text;
begin
    foreach table_name in array array[
        'n8n_error_logs',
        'n8n_chat_histories',
        'n8n_followups_sent',
        'scheduled_appointments'
    ] loop
        execute format('grant select, insert, update, delete on cw.%I to authenticated, service_role', table_name);

        if not exists (
            select 1
            from pg_policies
            where schemaname = 'cw'
              and tablename = table_name
              and policyname = 'organization_member_access'
        ) then
            execute format(
                'create policy organization_member_access on cw.%I for select to authenticated using (organization_id is null or public.is_organization_member(organization_id) or public.check_is_platform_admin())',
                table_name
            );
        end if;
    end loop;
end $$;

-- Tracks, per organization and per source table, how far the daily archive
-- has already copied (created_at watermark) — so a run only ever copies
-- rows newer than the last successful run, service_role only.
create table if not exists cw.archive_watermarks (
    organization_id uuid not null references public.organizations(id) on delete cascade,
    source_table text not null,
    last_archived_at timestamptz not null default '1970-01-01T00:00:00Z',
    updated_at timestamptz not null default now(),
    primary key (organization_id, source_table)
);

alter table cw.archive_watermarks enable row level security;
grant select, insert, update, delete on cw.archive_watermarks to service_role;

drop trigger if exists update_archive_watermarks_updated_at on cw.archive_watermarks;
create trigger update_archive_watermarks_updated_at
before update on cw.archive_watermarks
for each row execute function public.update_updated_at();

comment on table cw.n8n_error_logs is 'Daily historical archive of public.n8n_error_logs, one business at a time at their own local end-of-day.';
comment on table cw.n8n_chat_histories is 'Daily historical archive of public.n8n_chat_histories.';
comment on table cw.n8n_followups_sent is 'Daily historical archive of public.n8n_followups_sent.';
comment on table cw.scheduled_appointments is 'Daily historical archive of public.scheduled_appointments.';
comment on table cw.archive_watermarks is 'Per-organization, per-source-table watermark for archive-onboarding-live-data.';
