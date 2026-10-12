-- State for each commercial request. This migration is prepared locally only.
create table public.qualification_runtime_rollouts (
    organization_id uuid primary key references public.organizations(id) on delete cascade,
    stage text not null default 'off' check (stage in ('off', 'observe', 'enforce')),
    handoff_team_id bigint check (handoff_team_id > 0),
    updated_at timestamptz not null default now(),
    updated_by uuid references auth.users(id),
    constraint qualification_rollout_handoff_team_required
        check (stage <> 'enforce' or handoff_team_id is not null)
);
alter table public.qualification_runtime_rollouts enable row level security;
grant all on public.qualification_runtime_rollouts to service_role;

create table public.qualification_requests (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    project_id uuid not null references bre.projects(id) on delete cascade,
    conversation_id text not null check (length(trim(conversation_id)) > 0),
    objective text not null check (objective in ('appointments', 'meetings')),
    prompt_version_id uuid not null references bre.prompt_versions(id) on delete cascade,
    tree_snapshot jsonb not null,
    lead_fields_snapshot jsonb not null default '[]'::jsonb,
    state jsonb,
    status text not null default 'active'
        check (status in ('active', 'qualified', 'handoff', 'disqualified', 'bypass', 'reserved')),
    revision integer not null default 0,
    early_capture_started boolean not null default false,
    early_skipped_fields text[] not null default '{}',
    opened_at timestamptz not null default now(),
    closed_at timestamptz,
    booked_at timestamptz,
    booking_external_id text,
    constraint qualification_requests_tree_object check (jsonb_typeof(tree_snapshot) = 'object'),
    constraint qualification_requests_fields_array check (jsonb_typeof(lead_fields_snapshot) = 'array')
);

create unique index qualification_requests_one_open
    on public.qualification_requests(organization_id, conversation_id)
    where closed_at is null;
create index qualification_requests_project_history
    on public.qualification_requests(project_id, opened_at desc);

create table public.qualification_turns (
    id bigint generated always as identity primary key,
    request_id uuid not null references public.qualification_requests(id) on delete cascade,
    inbound_message_id text not null check (length(trim(inbound_message_id)) > 0),
    revision integer not null,
    action text not null,
    node_key_before text,
    node_key_after text,
    selected_option_keys text[] not null default '{}',
    response_value text,
    created_at timestamptz not null default now(),
    unique (request_id, inbound_message_id)
);

create table public.lead_request_values (
    request_id uuid not null references public.qualification_requests(id) on delete cascade,
    field_key text not null,
    field_value jsonb not null,
    source_message_id text,
    source text not null check (source in ('chat', 'secure_link', 'human', 'integration')),
    prompt_version_id uuid not null references bre.prompt_versions(id) on delete cascade,
    received_at timestamptz not null default now(),
    primary key (request_id, field_key)
);

-- A lead field is consumed once per inbound message, under the same request
-- lock as qualification turns. This prevents two concurrent messages from
-- filling successive fields out of order.
create table public.qualification_field_turns (
    request_id uuid not null references public.qualification_requests(id) on delete cascade,
    inbound_message_id text not null,
    field_key text not null,
    skipped boolean not null default false,
    received_at timestamptz not null default now(),
    primary key (request_id, inbound_message_id)
);

create table public.qualification_runtime_alerts (
    id bigint generated always as identity primary key,
    organization_id uuid not null references public.organizations(id) on delete cascade,
    project_id uuid not null references bre.projects(id) on delete cascade,
    conversation_id text not null,
    code text not null,
    created_at timestamptz not null default now()
);

alter table public.qualification_requests enable row level security;
alter table public.qualification_turns enable row level security;
alter table public.lead_request_values enable row level security;
alter table public.qualification_field_turns enable row level security;
alter table public.qualification_runtime_alerts enable row level security;
grant all on public.qualification_requests, public.qualification_turns,
    public.lead_request_values, public.qualification_field_turns,
    public.qualification_runtime_alerts to service_role;
grant usage, select on sequence public.qualification_turns_id_seq,
    public.qualification_runtime_alerts_id_seq to service_role;

-- The advisory lock serializes two simultaneous first messages in one
-- conversation. A fresh request after a confirmed booking gets a new snapshot.
create or replace function public.open_qualification_request(
    p_organization_id uuid,
    p_project_id uuid,
    p_conversation_id text,
    p_new_request boolean default false
) returns jsonb language plpgsql security definer set search_path = public, bre as $$
declare
    v_request public.qualification_requests%rowtype;
    v_version bre.prompt_versions%rowtype;
    v_objective text;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    if not exists (
        select 1 from bre.projects
        where id = p_project_id and organization_id = p_organization_id
    ) then
        raise exception 'Project does not belong to organization' using errcode = '42501';
    end if;
    if trim(coalesce(p_conversation_id, '')) = '' then
        raise exception 'conversation_id is required' using errcode = '22023';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text || ':' || p_conversation_id, 0));
    select * into v_request from public.qualification_requests
    where organization_id = p_organization_id and conversation_id = p_conversation_id and closed_at is null
    for update;
    if found and not p_new_request then
        return jsonb_build_object('status', 'ok', 'request', to_jsonb(v_request));
    end if;
    if found then
        update public.qualification_requests set closed_at = now() where id = v_request.id;
    end if;
    select * into v_version from bre.prompt_versions
    where project_id = p_project_id and status = 'published'
    order by version_number desc limit 1;
    if v_version.id is null or v_version.qualifying_tree_snapshot is null
        or v_version.lead_fields_snapshot is null then
        insert into public.qualification_runtime_alerts
            (organization_id, project_id, conversation_id, code)
        values (p_organization_id, p_project_id, p_conversation_id, 'published_snapshot_missing');
        return jsonb_build_object('status', 'handoff_configuration');
    end if;
    select objective into v_objective from bre.operational_objectives where project_id = p_project_id;
    if v_objective not in ('appointments', 'meetings') then
        raise exception 'Project objective is not configured' using errcode = '22023';
    end if;
    insert into public.qualification_requests (
        organization_id, project_id, conversation_id, objective, prompt_version_id,
        tree_snapshot, lead_fields_snapshot
    ) values (
        p_organization_id, p_project_id, p_conversation_id, v_objective, v_version.id,
        v_version.qualifying_tree_snapshot, v_version.lead_fields_snapshot
    ) returning * into v_request;
    return jsonb_build_object('status', 'ok', 'request', to_jsonb(v_request));
end $$;

revoke all on function public.open_qualification_request(uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.open_qualification_request(uuid, uuid, text, boolean) to service_role;

-- Compare-and-swap plus event insert in one transaction. A repeated webhook
-- returns the previous decision without advancing another node.
create or replace function public.commit_qualification_turn(
    p_request_id uuid,
    p_message_id text,
    p_expected_revision integer,
    p_state jsonb,
    p_action text,
    p_selected_option_keys text[] default '{}',
    p_response_value text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
    v_request public.qualification_requests%rowtype;
    v_prior public.qualification_turns%rowtype;
    v_status text;
    v_node_before text;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    select * into v_request from public.qualification_requests where id = p_request_id for update;
    if not found or v_request.closed_at is not null then
        return jsonb_build_object('status', 'request_closed');
    end if;
    select * into v_prior from public.qualification_turns
    where request_id = p_request_id and inbound_message_id = p_message_id;
    if found then
        return jsonb_build_object('status', 'duplicate', 'action', v_prior.action,
            'revision', v_prior.revision, 'request', to_jsonb(v_request));
    end if;
    if v_request.revision <> p_expected_revision then
        return jsonb_build_object('status', 'conflict', 'revision', v_request.revision);
    end if;
    v_status := coalesce(p_state->>'status', case when p_action = 'bypass' then 'bypass' else 'active' end);
    if v_status not in ('active', 'qualified', 'handoff', 'disqualified', 'bypass') then
        raise exception 'Invalid qualification status' using errcode = '22023';
    end if;
    v_node_before := v_request.state->>'nodeKey';
    update public.qualification_requests
    set state = p_state, status = v_status, revision = revision + 1,
        early_capture_started = early_capture_started or (p_action = 'ask_field' and p_state is null)
    where id = p_request_id returning * into v_request;
    insert into public.qualification_turns (
        request_id, inbound_message_id, revision, action, node_key_before,
        node_key_after, selected_option_keys, response_value
    ) values (
        p_request_id, p_message_id, v_request.revision, p_action,
        v_node_before, p_state->>'nodeKey',
        coalesce(p_selected_option_keys, '{}'), p_response_value
    );
    return jsonb_build_object('status', 'ok', 'action', p_action,
        'revision', v_request.revision, 'request', to_jsonb(v_request));
end $$;

revoke all on function public.commit_qualification_turn(uuid, text, integer, jsonb, text, text[], text) from public, anon, authenticated;
grant execute on function public.commit_qualification_turn(uuid, text, integer, jsonb, text, text[], text) to service_role;

create or replace function public.record_qualification_field_turn(
    p_request_id uuid,
    p_message_id text,
    p_field_key text,
    p_value jsonb,
    p_source text default 'chat'
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
    v_request public.qualification_requests%rowtype;
    v_prior public.qualification_field_turns%rowtype;
    v_field jsonb;
    v_key text;
    v_configured boolean := false;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    if trim(coalesce(p_message_id, '')) = '' or trim(coalesce(p_field_key, '')) = ''
        or p_source not in ('chat', 'secure_link', 'human', 'integration') then
        raise exception 'Invalid field turn' using errcode = '22023';
    end if;
    select * into v_request from public.qualification_requests
        where id = p_request_id for update;
    if not found or v_request.closed_at is not null then
        return jsonb_build_object('status', 'request_closed');
    end if;
    select * into v_prior from public.qualification_field_turns
        where request_id = p_request_id and inbound_message_id = p_message_id;
    if found then
        return jsonb_build_object('status', 'duplicate', 'fieldKey', v_prior.field_key);
    end if;
    if v_request.status not in ('qualified', 'bypass')
        and not (v_request.status = 'active' and v_request.early_capture_started
            and v_request.state is null) then
        return jsonb_build_object('status', 'qualification_incomplete');
    end if;
    for v_field in select value from jsonb_array_elements(v_request.lead_fields_snapshot) loop
        v_key := case when v_field->>'fieldKey' = 'custom'
            then v_field->>'customKey' else v_field->>'fieldKey' end;
        if v_key = p_field_key and coalesce((v_field->>'enabled')::boolean, false)
            and coalesce(v_field->>'valueType', 'text') <> 'file' then
            v_configured := true;
            exit;
        end if;
    end loop;
    if not v_configured then
        return jsonb_build_object('status', 'field_not_configured');
    end if;
    if exists (select 1 from public.lead_request_values
        where request_id = p_request_id and field_key = p_field_key) then
        return jsonb_build_object('status', 'field_already_present');
    end if;
    insert into public.lead_request_values (
        request_id, field_key, field_value, source_message_id, source, prompt_version_id
    ) values (
        p_request_id, p_field_key, p_value, p_message_id, p_source, v_request.prompt_version_id
    );
    insert into public.qualification_field_turns (request_id, inbound_message_id, field_key)
        values (p_request_id, p_message_id, p_field_key);
    return jsonb_build_object('status', 'captured', 'fieldKey', p_field_key);
end $$;

revoke all on function public.record_qualification_field_turn(uuid, text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.record_qualification_field_turn(uuid, text, text, jsonb, text) to service_role;

create or replace function public.skip_qualification_early_field(
    p_request_id uuid, p_message_id text, p_field_key text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
    v_request public.qualification_requests%rowtype;
    v_field jsonb;
    v_key text;
    v_skippable boolean := false;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    select * into v_request from public.qualification_requests
        where id = p_request_id for update;
    if not found or v_request.closed_at is not null or not v_request.early_capture_started
        or v_request.state is not null then
        return jsonb_build_object('status', 'not_early_capture');
    end if;
    if exists (select 1 from public.qualification_field_turns
        where request_id = p_request_id and inbound_message_id = p_message_id) then
        return jsonb_build_object('status', 'duplicate');
    end if;
    for v_field in select value from jsonb_array_elements(v_request.lead_fields_snapshot) loop
        v_key := case when v_field->>'fieldKey' = 'custom'
            then v_field->>'customKey' else v_field->>'fieldKey' end;
        if v_key = p_field_key and coalesce((v_field->>'enabled')::boolean, false)
            and v_field->>'captureTiming' = 'conversation_start'
            and not coalesce((v_field->>'blocksEarlyFlow')::boolean, false) then
            v_skippable := true;
            exit;
        end if;
    end loop;
    if not v_skippable then return jsonb_build_object('status', 'field_not_skippable'); end if;
    update public.qualification_requests
        set early_skipped_fields = array_append(early_skipped_fields, p_field_key)
        where id = p_request_id;
    insert into public.qualification_field_turns (request_id, inbound_message_id, field_key, skipped)
        values (p_request_id, p_message_id, p_field_key, true);
    return jsonb_build_object('status', 'skipped');
end $$;

revoke all on function public.skip_qualification_early_field(uuid, text, text) from public, anon, authenticated;
grant execute on function public.skip_qualification_early_field(uuid, text, text) to service_role;

-- The booking workflow calls this both before showing slots and immediately
-- before creating an external reservation.
create or replace function public.authorize_qualification_booking(p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
    v_request public.qualification_requests%rowtype;
    v_field jsonb;
    v_key text;
    v_missing text[] := '{}';
    v_contactable boolean;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    select * into v_request from public.qualification_requests where id = p_request_id for update;
    if not found or v_request.closed_at is not null then
        return jsonb_build_object('allowed', false, 'reason', 'request_closed');
    end if;
    if v_request.status not in ('qualified', 'bypass') then
        return jsonb_build_object('allowed', false, 'reason', 'qualification_incomplete');
    end if;
    for v_field in select value from jsonb_array_elements(v_request.lead_fields_snapshot) loop
        if coalesce((v_field->>'enabled')::boolean, false)
            and coalesce((v_field->>'required')::boolean, false) then
            v_key := case when v_field->>'fieldKey' = 'custom'
                then v_field->>'customKey' else v_field->>'fieldKey' end;
            if not exists (select 1 from public.lead_request_values
                where request_id = p_request_id and field_key = v_key) then
                v_missing := array_append(v_missing, v_key);
            end if;
        end if;
    end loop;
    select exists (
        select 1 from public.lead_request_values
        where request_id = p_request_id and field_key in ('email', 'phone')
    ) into v_contactable;
    if v_request.objective = 'meetings' then
        if not exists (select 1 from public.lead_request_values
            where request_id = p_request_id and field_key = 'email') then
            v_missing := array_append(v_missing, 'email');
        end if;
        if not exists (select 1 from public.lead_request_values
            where request_id = p_request_id and field_key = 'city') then
            v_missing := array_append(v_missing, 'city');
        end if;
    end if;
    return jsonb_build_object('allowed', cardinality(v_missing) = 0 and v_contactable,
        'missingFields', v_missing, 'contactable', v_contactable,
        'promptVersionId', v_request.prompt_version_id);
end $$;

revoke all on function public.authorize_qualification_booking(uuid) from public, anon, authenticated;
grant execute on function public.authorize_qualification_booking(uuid) to service_role;
