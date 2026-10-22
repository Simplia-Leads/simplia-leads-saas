-- Lead data may depend on a value captured by the qualifying tree. The rule is
-- copied into every published prompt snapshot so runtime remains versioned.
alter table bre.lead_capture_fields
    add column if not exists condition_capture_variable text,
    add column if not exists condition_values jsonb not null default '[]'::jsonb;

alter table bre.lead_capture_fields
    drop constraint if exists lead_capture_fields_condition_variable_check,
    add constraint lead_capture_fields_condition_variable_check check (
        condition_capture_variable is null or condition_capture_variable in (
            'producto_interes', 'necesidad_principal', 'volumen_o_frecuencia',
            'rango_inversion', 'lead_clasificacion'
        )
    ),
    drop constraint if exists lead_capture_fields_condition_values_check,
    add constraint lead_capture_fields_condition_values_check check (
        jsonb_typeof(condition_values) = 'array'
        and ((condition_capture_variable is null and jsonb_array_length(condition_values) = 0)
            or (condition_capture_variable is not null and jsonb_array_length(condition_values) > 0))
    ),
    drop constraint if exists lead_capture_fields_condition_timing_check,
    add constraint lead_capture_fields_condition_timing_check check (
        condition_capture_variable is null or capture_timing = 'when_scheduling'
    );

create or replace function public.qualification_field_condition_matches(
    p_field jsonb, p_state jsonb
) returns boolean language sql stable set search_path = public as $$
    select case
        when nullif(trim(p_field->>'conditionCaptureVariable'), '') is null then true
        when jsonb_typeof(p_field->'conditionValues') <> 'array' then false
        else exists (
            select 1
            from jsonb_array_elements_text(p_field->'conditionValues') expected
            where lower(trim(expected)) = any (
                regexp_split_to_array(
                    lower(coalesce(p_state->'captures'->>(p_field->>'conditionCaptureVariable'), '')),
                    '\s*,\s*'
                )
            )
        )
    end
$$;
revoke all on function public.qualification_field_condition_matches(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.qualification_field_condition_matches(jsonb, jsonb) to service_role;

create or replace function public.record_qualification_field_turn(
    p_request_id uuid, p_message_id text, p_field_key text, p_value jsonb,
    p_source text default 'chat'
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
    v_request public.qualification_requests%rowtype;
    v_prior public.qualification_field_turns%rowtype;
    v_field jsonb; v_key text; v_configured boolean := false;
begin
    if auth.role() <> 'service_role' then raise exception 'Service role required' using errcode = '42501'; end if;
    if trim(coalesce(p_message_id, '')) = '' or trim(coalesce(p_field_key, '')) = ''
        or p_source not in ('chat', 'secure_link', 'human', 'integration') then
        raise exception 'Invalid field turn' using errcode = '22023';
    end if;
    select * into v_request from public.qualification_requests where id = p_request_id for update;
    if not found or v_request.closed_at is not null then return jsonb_build_object('status', 'request_closed'); end if;
    select * into v_prior from public.qualification_field_turns
        where request_id = p_request_id and inbound_message_id = p_message_id;
    if found then return jsonb_build_object('status', 'duplicate', 'fieldKey', v_prior.field_key); end if;
    if v_request.status not in ('qualified', 'bypass')
        and not (v_request.status = 'active' and v_request.early_capture_started and v_request.state is null) then
        return jsonb_build_object('status', 'qualification_incomplete');
    end if;
    for v_field in select value from jsonb_array_elements(v_request.lead_fields_snapshot) loop
        v_key := case when v_field->>'fieldKey' = 'custom' then v_field->>'customKey' else v_field->>'fieldKey' end;
        if v_key = p_field_key and coalesce((v_field->>'enabled')::boolean, false)
            and coalesce(v_field->>'valueType', 'text') <> 'file'
            and public.qualification_field_condition_matches(v_field, v_request.state) then
            v_configured := true; exit;
        end if;
    end loop;
    if not v_configured then return jsonb_build_object('status', 'field_not_configured'); end if;
    if exists (select 1 from public.lead_request_values where request_id = p_request_id and field_key = p_field_key) then
        return jsonb_build_object('status', 'field_already_present');
    end if;
    insert into public.lead_request_values (request_id, field_key, field_value, source_message_id, source, prompt_version_id)
        values (p_request_id, p_field_key, p_value, p_message_id, p_source, v_request.prompt_version_id);
    insert into public.qualification_field_turns (request_id, inbound_message_id, field_key)
        values (p_request_id, p_message_id, p_field_key);
    return jsonb_build_object('status', 'captured', 'fieldKey', p_field_key);
end $$;
revoke all on function public.record_qualification_field_turn(uuid, text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.record_qualification_field_turn(uuid, text, text, jsonb, text) to service_role;

create or replace function public.skip_qualification_lead_field(
    p_request_id uuid, p_message_id text, p_field_key text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
    v_request public.qualification_requests%rowtype;
    v_field jsonb; v_key text; v_skippable boolean := false;
begin
    if auth.role() <> 'service_role' then raise exception 'Service role required' using errcode = '42501'; end if;
    if nullif(trim(p_message_id), '') is null or nullif(trim(p_field_key), '') is null then
        raise exception 'Invalid field turn' using errcode = '22023';
    end if;
    select * into v_request from public.qualification_requests where id = p_request_id for update;
    if not found or v_request.closed_at is not null or v_request.status not in ('qualified', 'bypass') then
        return jsonb_build_object('status', 'qualification_incomplete');
    end if;
    if exists (select 1 from public.qualification_field_turns where request_id = p_request_id and inbound_message_id = p_message_id) then
        return jsonb_build_object('status', 'duplicate');
    end if;
    for v_field in select value from jsonb_array_elements(v_request.lead_fields_snapshot) loop
        v_key := case when v_field->>'fieldKey' = 'custom' then v_field->>'customKey' else v_field->>'fieldKey' end;
        if v_key = p_field_key and coalesce((v_field->>'enabled')::boolean, false)
            and not coalesce((v_field->>'required')::boolean, false)
            and coalesce(v_field->>'captureTiming', 'when_scheduling') = 'when_scheduling'
            and public.qualification_field_condition_matches(v_field, v_request.state) then
            v_skippable := true; exit;
        end if;
    end loop;
    if not v_skippable then return jsonb_build_object('status', 'field_not_skippable'); end if;
    if exists (select 1 from public.lead_request_values where request_id = p_request_id and field_key = p_field_key) then
        return jsonb_build_object('status', 'field_already_present');
    end if;
    update public.qualification_requests set skipped_fields = array_append(skipped_fields, p_field_key)
        where id = p_request_id and not (p_field_key = any(skipped_fields));
    insert into public.qualification_field_turns (request_id, inbound_message_id, field_key, skipped)
        values (p_request_id, p_message_id, p_field_key, true);
    return jsonb_build_object('status', 'skipped', 'fieldKey', p_field_key);
end $$;
revoke all on function public.skip_qualification_lead_field(uuid, text, text) from public, anon, authenticated;
grant execute on function public.skip_qualification_lead_field(uuid, text, text) to service_role;

create or replace function public.authorize_qualification_booking(p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
    v_request public.qualification_requests%rowtype;
    v_field jsonb; v_key text; v_missing text[] := '{}'; v_contactable boolean;
begin
    if auth.role() <> 'service_role' then raise exception 'Service role required' using errcode = '42501'; end if;
    select * into v_request from public.qualification_requests where id = p_request_id for update;
    if not found or v_request.closed_at is not null then return jsonb_build_object('allowed', false, 'reason', 'request_closed'); end if;
    if v_request.status not in ('qualified', 'bypass') then return jsonb_build_object('allowed', false, 'reason', 'qualification_incomplete'); end if;
    for v_field in select value from jsonb_array_elements(v_request.lead_fields_snapshot) loop
        if coalesce((v_field->>'enabled')::boolean, false)
            and coalesce((v_field->>'required')::boolean, false)
            and public.qualification_field_condition_matches(v_field, v_request.state) then
            v_key := case when v_field->>'fieldKey' = 'custom' then v_field->>'customKey' else v_field->>'fieldKey' end;
            if not exists (select 1 from public.lead_request_values where request_id = p_request_id and field_key = v_key) then
                v_missing := array_append(v_missing, v_key);
            end if;
        end if;
    end loop;
    select exists (select 1 from public.lead_request_values where request_id = p_request_id and field_key in ('email', 'phone')) into v_contactable;
    if v_request.objective = 'meetings' then
        if not exists (select 1 from public.lead_request_values where request_id = p_request_id and field_key = 'email') then v_missing := array_append(v_missing, 'email'); end if;
        if not exists (select 1 from public.lead_request_values where request_id = p_request_id and field_key = 'city') then v_missing := array_append(v_missing, 'city'); end if;
    end if;
    return jsonb_build_object('allowed', cardinality(v_missing) = 0 and v_contactable,
        'missingFields', v_missing, 'contactable', v_contactable, 'promptVersionId', v_request.prompt_version_id);
end $$;
revoke all on function public.authorize_qualification_booking(uuid) from public, anon, authenticated;
grant execute on function public.authorize_qualification_booking(uuid) to service_role;
