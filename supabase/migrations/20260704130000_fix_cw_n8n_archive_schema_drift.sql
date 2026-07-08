-- 20260704120000 assumed public.n8n_chat_histories/scheduled_appointments
-- matched the shape written in 20260630120000's own CREATE TABLE IF NOT
-- EXISTS. They didn't: both already existed live with a different shape
-- before that migration ran (n8n_chat_histories in particular looks like
-- n8n's own Postgres Chat Memory node schema — id bigint identity,
-- session_id, message jsonb — plus the organization/bre columns bolted on),
-- so the CREATE TABLE IF NOT EXISTS was a no-op and the "if not exists"
-- assumption baked into the cw mirror was wrong. Both cw mirror tables are
-- still empty (no successful archive run has happened yet) — drop and
-- recreate them to match the real, live public schema exactly instead of
-- trying to reconcile column-by-column.

drop table if exists cw.n8n_chat_histories;
drop table if exists cw.scheduled_appointments;

create table cw.n8n_chat_histories (
    id bigint primary key,
    organization_id uuid references public.organizations(id) on delete cascade,
    bre_project_id uuid references bre.projects(id) on delete set null,
    conversation_id text,
    contact_id text,
    role text check (role in ('user', 'assistant', 'system', 'tool')),
    content text,
    metadata jsonb not null default '{}'::jsonb,
    session_id character varying,
    message jsonb,
    pipeline_stage text default 'UNKNOWN',
    full_name text,
    email text,
    phone text,
    channel text,
    profile_url text,
    created_at timestamptz not null,
    archived_at timestamptz not null default now()
);

create table cw.scheduled_appointments (
    id uuid primary key,
    organization_id uuid references public.organizations(id) on delete cascade,
    bre_project_id uuid references bre.projects(id) on delete set null,
    conversation_id text,
    contact_id text,
    full_name text,
    phone text,
    email text,
    agency text,
    appointment_date date not null,
    appointment_time time not null,
    appointment_timezone text,
    business_timezone text,
    requester_timezone text,
    status text not null default 'scheduled' check (status in ('scheduled', 'cancelled', 'rescheduled', 'completed', 'no_show')),
    source_channel text,
    metadata jsonb not null default '{}'::jsonb,
    meeting_link text,
    product text,
    reminder_5h_sent_at timestamptz,
    reminder_5h_status text default 'pending',
    pre_meeting_email_sent_at timestamptz,
    pre_meeting_email_status text default 'pending',
    meeting_id text,
    identification text,
    age integer,
    city text,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    archived_at timestamptz not null default now()
);

create index cw_n8n_chat_histories_conversation_idx on cw.n8n_chat_histories(conversation_id, created_at);
create index cw_scheduled_appointments_project_date_idx on cw.scheduled_appointments(bre_project_id, appointment_date, appointment_time);

alter table cw.n8n_chat_histories enable row level security;
alter table cw.scheduled_appointments enable row level security;

grant select, insert, update, delete on cw.n8n_chat_histories to authenticated, service_role;
grant select, insert, update, delete on cw.scheduled_appointments to authenticated, service_role;

create policy organization_member_access on cw.n8n_chat_histories
for select to authenticated
using (organization_id is null or public.is_organization_member(organization_id) or public.check_is_platform_admin());

create policy organization_member_access on cw.scheduled_appointments
for select to authenticated
using (organization_id is null or public.is_organization_member(organization_id) or public.check_is_platform_admin());

comment on table cw.n8n_chat_histories is 'Daily historical archive of public.n8n_chat_histories (schema mirrors the live table, including n8n''s own Postgres Chat Memory columns).';
comment on table cw.scheduled_appointments is 'Daily historical archive of public.scheduled_appointments (schema mirrors the live table).';
