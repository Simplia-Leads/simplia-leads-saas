create or replace function public.slugify(value text)
returns text
language sql
immutable
as $$
    select trim(both '-' from regexp_replace(lower(coalesce(value, '')), '[^a-z0-9]+', '-', 'g'));
$$;

create table if not exists public.organizations (
    id uuid primary key default gen_random_uuid(),
    name text not null check (char_length(trim(name)) between 2 and 160),
    slug text unique,
    status text not null default 'active' check (status in ('active', 'suspended', 'archived')),
    created_by uuid references auth.users(id) on delete set null,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.organization_members (
    organization_id uuid not null references public.organizations(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    role public.app_role not null default 'operator'::public.app_role,
    status text not null default 'active' check (status in ('active', 'invited', 'disabled')),
    invited_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (organization_id, user_id),
    constraint organization_members_role_check check (role in (
        'company_owner',
        'company_admin',
        'project_admin',
        'marketing',
        'operator',
        'viewer'
    ))
);

create table if not exists public.organization_invitations (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    email text not null,
    role public.app_role not null default 'operator'::public.app_role,
    status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'expired')),
    invited_by uuid references auth.users(id) on delete set null,
    invited_user_id uuid references auth.users(id) on delete set null,
    token_hash text,
    expires_at timestamptz,
    accepted_at timestamptz,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (organization_id, email, status)
);

alter table public.user_profiles
    add column if not exists current_organization_id uuid references public.organizations(id) on delete set null,
    add column if not exists business_name text,
    add column if not exists onboarding_metadata jsonb not null default '{}'::jsonb;

create index if not exists organizations_created_by_idx on public.organizations(created_by);
create index if not exists organization_members_user_idx on public.organization_members(user_id, organization_id);
create index if not exists organization_invitations_email_idx on public.organization_invitations(lower(email), status);
create index if not exists user_profiles_current_organization_idx on public.user_profiles(current_organization_id);

drop trigger if exists update_organizations_updated_at on public.organizations;
create trigger update_organizations_updated_at
before update on public.organizations
for each row execute function public.update_updated_at();

drop trigger if exists update_organization_members_updated_at on public.organization_members;
create trigger update_organization_members_updated_at
before update on public.organization_members
for each row execute function public.update_updated_at();

drop trigger if exists update_organization_invitations_updated_at on public.organization_invitations;
create trigger update_organization_invitations_updated_at
before update on public.organization_invitations
for each row execute function public.update_updated_at();

create or replace function public.current_organization_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
    select current_organization_id
    from public.user_profiles
    where id = auth.uid();
$$;

create or replace function public.is_organization_member(target_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.organization_members
        where organization_id = target_organization_id
          and user_id = auth.uid()
          and status = 'active'
    );
$$;

create or replace function public.has_organization_role(target_organization_id uuid, allowed_roles public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select public.check_is_platform_admin()
        or exists (
            select 1
            from public.organization_members
            where organization_id = target_organization_id
              and user_id = auth.uid()
              and status = 'active'
              and role = any(allowed_roles)
        );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    org_id uuid;
    org_name text;
    org_slug text;
begin
    org_name := nullif(trim(coalesce(
        new.raw_user_meta_data ->> 'business_name',
        new.raw_user_meta_data ->> 'company_name',
        new.raw_user_meta_data ->> 'organization_name',
        new.raw_user_meta_data ->> 'full_name',
        split_part(coalesce(new.email, 'Nuevo negocio'), '@', 1)
    )), '');

    org_name := coalesce(org_name, 'Nuevo negocio');
    org_slug := concat(public.slugify(org_name), '-', left(new.id::text, 8));

    insert into public.organizations (name, slug, created_by)
    values (org_name, org_slug, new.id)
    returning id into org_id;

    insert into public.user_profiles (
        id,
        email,
        display_name,
        role,
        current_organization_id,
        business_name
    )
    values (
        new.id,
        coalesce(new.email, ''),
        nullif(new.raw_user_meta_data ->> 'full_name', ''),
        'company_admin'::public.app_role,
        org_id,
        org_name
    )
    on conflict (id) do update set
        email = excluded.email,
        current_organization_id = coalesce(public.user_profiles.current_organization_id, excluded.current_organization_id),
        business_name = coalesce(public.user_profiles.business_name, excluded.business_name),
        updated_at = now();

    insert into public.organization_members (organization_id, user_id, role, status)
    values (org_id, new.id, 'company_owner'::public.app_role, 'active')
    on conflict (organization_id, user_id) do nothing;

    return new;
end;
$$;

create or replace function public.check_is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.user_profiles
        where id = auth.uid()
          and role = 'platform_admin'::public.app_role
    );
$$;

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.organization_invitations enable row level security;

drop policy if exists organizations_member_read on public.organizations;
create policy organizations_member_read
on public.organizations
for select
to authenticated
using (public.is_organization_member(id) or public.check_is_platform_admin());

drop policy if exists organizations_admin_write on public.organizations;
create policy organizations_admin_write
on public.organizations
for update
to authenticated
using (public.has_organization_role(id, array['company_owner', 'company_admin']::public.app_role[]))
with check (public.has_organization_role(id, array['company_owner', 'company_admin']::public.app_role[]));

drop policy if exists organization_members_member_read on public.organization_members;
create policy organization_members_member_read
on public.organization_members
for select
to authenticated
using (public.is_organization_member(organization_id) or public.check_is_platform_admin());

drop policy if exists organization_members_owner_manage on public.organization_members;
create policy organization_members_owner_manage
on public.organization_members
for all
to authenticated
using (public.has_organization_role(organization_id, array['company_owner', 'company_admin']::public.app_role[]))
with check (public.has_organization_role(organization_id, array['company_owner', 'company_admin']::public.app_role[]));

drop policy if exists organization_invitations_admin_manage on public.organization_invitations;
create policy organization_invitations_admin_manage
on public.organization_invitations
for all
to authenticated
using (public.has_organization_role(organization_id, array['company_owner', 'company_admin']::public.app_role[]))
with check (public.has_organization_role(organization_id, array['company_owner', 'company_admin']::public.app_role[]));

drop policy if exists read_self on public.user_profiles;
create policy read_self
on public.user_profiles
for select
to authenticated
using (
    auth.uid() = id
    or public.check_is_platform_admin()
    or (
        current_organization_id is not null
        and public.has_organization_role(current_organization_id, array['company_owner', 'company_admin']::public.app_role[])
    )
);

drop policy if exists update_self_profile on public.user_profiles;
create policy update_self_profile
on public.user_profiles
for update
to authenticated
using (auth.uid() = id or public.check_is_platform_admin())
with check (auth.uid() = id or public.check_is_platform_admin());

grant select, insert, update, delete on public.organizations to authenticated, service_role;
grant select, insert, update, delete on public.organization_members to authenticated, service_role;
grant select, insert, update, delete on public.organization_invitations to authenticated, service_role;
grant execute on function public.current_organization_id() to authenticated, service_role;
grant execute on function public.is_organization_member(uuid) to authenticated, service_role;
grant execute on function public.has_organization_role(uuid, public.app_role[]) to authenticated, service_role;

alter table bre.projects
    add column if not exists organization_id uuid references public.organizations(id) on delete cascade;

create index if not exists bre_projects_organization_idx on bre.projects(organization_id, updated_at desc);

create or replace function bre.set_project_organization_id()
returns trigger
language plpgsql
security definer
set search_path = public, bre
as $$
declare
    resolved_organization_id uuid;
begin
    if new.organization_id is null then
        select current_organization_id
        into resolved_organization_id
        from public.user_profiles
        where id = new.created_by;

        if resolved_organization_id is null then
            raise exception 'No active organization exists for this user.';
        end if;

        new.organization_id := resolved_organization_id;
    end if;

    return new;
end;
$$;

drop trigger if exists bre_projects_set_organization_id on bre.projects;
create trigger bre_projects_set_organization_id
before insert on bre.projects
for each row execute function bre.set_project_organization_id();

alter table bre.locations
    add column if not exists appointment_timezone text;

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'locations_appointment_timezone_check'
          and conrelid = 'bre.locations'::regclass
    ) then
        alter table bre.locations
            add constraint locations_appointment_timezone_check
            check (appointment_timezone is null or char_length(trim(appointment_timezone)) > 0);
    end if;
end $$;

create table if not exists public.integration_project_ids (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    bre_project_id uuid references bre.projects(id) on delete cascade,
    integration text not null default 'n8n',
    external_project_id text not null,
    business_name text,
    status text not null default 'active' check (status in ('active', 'paused', 'archived')),
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (organization_id, integration, external_project_id)
);

create table if not exists public.n8n_error_logs (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid references public.organizations(id) on delete cascade,
    bre_project_id uuid references bre.projects(id) on delete set null,
    workflow_name text,
    node_name text,
    conversation_id text,
    error_message text not null,
    error_payload jsonb not null default '{}'::jsonb,
    severity text not null default 'error' check (severity in ('debug', 'info', 'warning', 'error', 'critical')),
    created_at timestamptz not null default now()
);

create table if not exists public.n8n_chat_histories (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid references public.organizations(id) on delete cascade,
    bre_project_id uuid references bre.projects(id) on delete set null,
    conversation_id text not null,
    contact_id text,
    role text not null check (role in ('user', 'assistant', 'system', 'tool')),
    content text not null,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create table if not exists public.n8n_followups_sent (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid references public.organizations(id) on delete cascade,
    bre_project_id uuid references bre.projects(id) on delete set null,
    conversation_id text not null,
    contact_id text,
    followup_key text not null,
    channel text,
    sent_at timestamptz not null default now(),
    metadata jsonb not null default '{}'::jsonb,
    unique (organization_id, bre_project_id, conversation_id, followup_key)
);

create table if not exists public.scheduled_appointments (
    id uuid primary key default gen_random_uuid(),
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
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists integration_project_ids_org_idx on public.integration_project_ids(organization_id, status);
create index if not exists n8n_error_logs_org_created_idx on public.n8n_error_logs(organization_id, created_at desc);
create index if not exists n8n_chat_histories_conversation_idx on public.n8n_chat_histories(conversation_id, created_at);
create index if not exists n8n_followups_sent_conversation_idx on public.n8n_followups_sent(conversation_id, sent_at desc);
create index if not exists scheduled_appointments_project_date_idx on public.scheduled_appointments(bre_project_id, appointment_date, appointment_time);
create index if not exists scheduled_appointments_conversation_idx on public.scheduled_appointments(conversation_id, appointment_date desc);

drop trigger if exists integration_project_ids_updated_at on public.integration_project_ids;
create trigger integration_project_ids_updated_at
before update on public.integration_project_ids
for each row execute function public.update_updated_at();

drop trigger if exists scheduled_appointments_updated_at on public.scheduled_appointments;
create trigger scheduled_appointments_updated_at
before update on public.scheduled_appointments
for each row execute function public.update_updated_at();

alter table public.integration_project_ids enable row level security;
alter table public.n8n_error_logs enable row level security;
alter table public.n8n_chat_histories enable row level security;
alter table public.n8n_followups_sent enable row level security;
alter table public.scheduled_appointments enable row level security;

do $$
declare
    table_name text;
begin
    foreach table_name in array array[
        'integration_project_ids',
        'n8n_error_logs',
        'n8n_chat_histories',
        'n8n_followups_sent',
        'scheduled_appointments'
    ] loop
        execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', table_name);

        if not exists (
            select 1
            from pg_policies
            where schemaname = 'public'
              and tablename = table_name
              and policyname = 'organization_member_access'
        ) then
            execute format(
                'create policy organization_member_access on public.%I for all to authenticated using (organization_id is null or public.is_organization_member(organization_id) or public.check_is_platform_admin()) with check (organization_id is null or public.is_organization_member(organization_id) or public.check_is_platform_admin())',
                table_name
            );
        end if;
    end loop;
end $$;

comment on table public.organizations is 'SaaS tenant. A business/company owns users, integrations and BRE projects.';
comment on table public.organization_members is 'Membership and role of each authenticated user inside a business/company.';
comment on table public.integration_project_ids is 'Canonical replacement for project_ids_test. Maps external project identifiers by organization and BRE project.';
comment on table public.n8n_error_logs is 'Canonical replacement for N8N_error_Logs_test.';
comment on table public.n8n_chat_histories is 'Canonical replacement for n8n_chat_histories_test.';
comment on table public.n8n_followups_sent is 'Canonical replacement for n8n_followups_sent_test.';
comment on table public.scheduled_appointments is 'Canonical replacement for scheduled_appointments_test. Stores appointments/meetings with business and requester timezones when applicable.';
