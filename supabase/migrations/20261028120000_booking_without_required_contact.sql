-- Un dato de contacto opcional ya no bloquea la reserva (2026-10-28).
--
-- Visto en el QA por el widget (Coriesgos: nombre + teléfono, teléfono OPCIONAL, sin campo de correo):
-- el cliente daba solo su nombre, el asistente confirmaba la cita y la reserva NO se guardaba, porque
-- `authorize_qualification_booking` exigía además `v_contactable` (al menos un correo o teléfono recibido).
-- Es la misma regla «al menos un medio de contacto» que ya se quitó de `leadFieldProgress` en
-- `qualification-runtime-api`; en la base quedaba como segundo candado y dejaba al cliente con una
-- confirmación sin reserva.
--
-- Decisión de producto: lo opcional no bloquea. `allowed` pasa a ser solo «no falta ningún campo
-- obligatorio». `contactable` se sigue devolviendo (informativo). Para reuniones, correo y ciudad siguen
-- siendo obligatorios (los exige esta misma función), igual que antes.
create or replace function public.authorize_qualification_booking(p_request_id uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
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
    return jsonb_build_object('allowed', cardinality(v_missing) = 0,
        'missingFields', v_missing, 'contactable', v_contactable, 'promptVersionId', v_request.prompt_version_id);
end $function$;
