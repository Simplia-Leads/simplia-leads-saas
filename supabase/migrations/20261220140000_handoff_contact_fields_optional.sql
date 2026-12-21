-- Correo y ciudad no frenan el paso al equipo (decisión del dueño, 2026-12-21).
--
-- En reuniones esos dos datos se guardan con `required: true` porque la invitación los necesita. En una salida que pasa
-- al equipo no hay invitación: se piden una vez y, si el cliente no los da, se omiten. Antes esta función los
-- rechazaba con `field_not_skippable` y el cliente quedaba trabado. Hacia la reunión siguen siendo obligatorios.
-- Misma regla que `leadFieldIsRequired` (src/domain/bre/leadFieldConditions.ts y su copia de Deno).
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
            and (not coalesce((v_field->>'required')::boolean, false)
                or (v_request.objective = 'meetings' and v_key in ('email', 'city')
                    and coalesce(v_request.state->>'handoffAfterData', '') = 'true'))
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
