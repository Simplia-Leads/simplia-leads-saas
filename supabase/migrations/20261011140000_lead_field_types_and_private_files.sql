alter table bre.lead_capture_fields
    add column if not exists value_type text not null default 'text',
    add column if not exists choice_options jsonb not null default '[]'::jsonb,
    add column if not exists is_sensitive boolean not null default false;

alter table bre.lead_capture_fields
    add constraint lead_capture_fields_value_type_check
    check (value_type in ('text', 'number', 'choice', 'date', 'file')),
    add constraint lead_capture_fields_choice_options_check
    check (jsonb_typeof(choice_options) = 'array');

-- Files remain inaccessible to authenticated clients until an upload endpoint
-- issues a short-lived signed URL for this request and field.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lead-request-private', 'lead-request-private', false, 10485760,
    array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create table public.lead_request_files (
    id uuid primary key default gen_random_uuid(),
    request_id uuid not null references public.qualification_requests(id) on delete cascade,
    field_key text not null,
    storage_path text not null unique,
    original_name text not null,
    content_type text not null check (content_type in (
        'application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
    size_bytes integer not null check (size_bytes > 0 and size_bytes <= 10485760),
    source text not null check (source in ('chat', 'secure_link')),
    status text not null default 'quarantine'
        check (status in ('quarantine', 'approved', 'rejected')),
    checksum_sha256 text,
    created_at timestamptz not null default now(),
    reviewed_at timestamptz,
    deleted_at timestamptz
);

create index lead_request_files_retention
    on public.lead_request_files(request_id, created_at) where deleted_at is null;
alter table public.lead_request_files enable row level security;
grant all on public.lead_request_files to service_role;

create or replace function public.enforce_lead_request_file_limit()
returns trigger language plpgsql set search_path = public as $$
begin
    perform pg_advisory_xact_lock(hashtextextended(new.request_id::text || ':' || new.field_key, 0));
    if (select count(*) from public.lead_request_files f
        where f.request_id = new.request_id and f.field_key = new.field_key
          and f.status <> 'rejected' and f.deleted_at is null) >= 3 then
        raise exception 'Maximum three files per field' using errcode = '23514';
    end if;
    return new;
end $$;

create trigger lead_request_file_limit
before insert on public.lead_request_files
for each row execute function public.enforce_lead_request_file_limit();

create table public.lead_file_deletion_queue (
    storage_path text primary key,
    queued_at timestamptz not null default now(),
    deleted_at timestamptz
);
alter table public.lead_file_deletion_queue enable row level security;
grant all on public.lead_file_deletion_queue to service_role;

create or replace function public.queue_deleted_lead_file()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    insert into public.lead_file_deletion_queue(storage_path)
    values (old.storage_path) on conflict do nothing;
    return old;
end $$;
create trigger lead_file_delete_queue
before delete on public.lead_request_files
for each row execute function public.queue_deleted_lead_file();

create or replace function public.queue_expired_lead_files()
returns integer language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    insert into public.lead_file_deletion_queue(storage_path)
    select f.storage_path from public.lead_request_files f
    join public.qualification_requests r on r.id = f.request_id
    where r.closed_at < now() - interval '90 days' and f.deleted_at is null
    on conflict do nothing;
    get diagnostics v_count = row_count;
    return v_count;
end $$;
revoke all on function public.queue_expired_lead_files() from public, anon, authenticated;
grant execute on function public.queue_expired_lead_files() to service_role;

create or replace function public.review_lead_request_file(
    p_file_id uuid, p_status text, p_checksum_sha256 text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
    v_file public.lead_request_files%rowtype;
    v_request public.qualification_requests%rowtype;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    if p_status not in ('approved', 'rejected') or p_checksum_sha256 !~ '^[a-f0-9]{64}$' then
        raise exception 'Invalid review result' using errcode = '22023';
    end if;
    select * into v_file from public.lead_request_files where id = p_file_id for update;
    if not found then return jsonb_build_object('reviewed', false, 'reason', 'not_found'); end if;
    if v_file.status <> 'quarantine' then
        return jsonb_build_object('reviewed', false, 'reason', 'already_reviewed');
    end if;
    select * into v_request from public.qualification_requests where id = v_file.request_id;
    update public.lead_request_files
    set status = p_status, checksum_sha256 = p_checksum_sha256, reviewed_at = now()
    where id = p_file_id;
    if p_status = 'approved' then
        insert into public.lead_request_values (
            request_id, field_key, field_value, source, prompt_version_id
        ) values (
            v_file.request_id, v_file.field_key,
            (select coalesce(jsonb_agg(jsonb_build_object('fileId', f.id, 'name', f.original_name)
                order by f.created_at), '[]'::jsonb)
             from public.lead_request_files f
             where f.request_id = v_file.request_id and f.field_key = v_file.field_key
               and f.status = 'approved' and f.deleted_at is null),
            v_file.source, v_request.prompt_version_id
        ) on conflict (request_id, field_key) do update set
            field_value = excluded.field_value, received_at = now();
    end if;
    return jsonb_build_object('reviewed', true, 'status', p_status);
end $$;
revoke all on function public.review_lead_request_file(uuid, text, text) from public, anon, authenticated;
grant execute on function public.review_lead_request_file(uuid, text, text) to service_role;

-- No storage.objects policy for anon/authenticated: only the service-role
-- upload controller may write/read, and it must validate the request owner.
