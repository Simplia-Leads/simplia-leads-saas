-- «Datos generales para pasar al equipo» (Plan 7, paso 3, 2026-11-19).
--
-- Una opción con «Pedir datos antes de pasar al equipo» (collect_data_before_handoff) pedía los mismos datos
-- generales que la agenda. El dueño pidió que sea una selección propia: los datos se definen una sola vez y cada
-- dato general dice dónde se pide:
--   all      en la agenda y antes de pasar al equipo (valor de siempre: sin tocar nada, todo sigue igual);
--   booking  solo en la agenda;
--   handoff  solo antes de pasar al equipo.
-- Solo cuenta en un dato sin condición de ruta que se pide al agendar: los de ruta se piden por su ruta y los del
-- inicio de la conversación se piden a todos. En reuniones, correo y ciudad pueden quedar fuera del equipo
-- (booking), nunca fuera de la agenda; esa regla vive en validateLeadFieldsPayload, porque el objetivo está en
-- otra tabla.
--
-- La etapa la dice qualification_requests.state->'handoffAfterData' (true solo mientras la opción que deriva pide
-- los datos). Se compara como jsonb, sin ::boolean, igual que `=== true` en TypeScript: un valor desconocido
-- cuenta como 'all'. Espejo: leadFieldApplies (_shared/lead-field-conditions.ts ↔ src/domain/bre/leadFieldConditions.ts).

set constraints all immediate;

alter table bre.lead_capture_fields
    add column if not exists general_scope text not null default 'all';

alter table bre.lead_capture_fields
    drop constraint if exists lead_capture_fields_general_scope_check;
alter table bre.lead_capture_fields
    add constraint lead_capture_fields_general_scope_check check (
        general_scope in ('all', 'booking', 'handoff')
        and (general_scope = 'all' or (
            capture_timing = 'when_scheduling'
            and condition_capture_variable is null
            and jsonb_array_length(condition_exit_refs) = 0
        ))
    );

comment on column bre.lead_capture_fields.general_scope is
    'Dónde se pide un dato general (sin ruta): all = agenda y antes de pasar al equipo; booking = solo agenda; handoff = solo antes de pasar al equipo (collect_data_before_handoff). Plan 7, 2026-11-19.';

create or replace function public.qualification_field_condition_matches(p_field jsonb, p_state jsonb)
 returns boolean
 language sql
 stable
 set search_path to 'public'
as $function$
    select case
        when jsonb_typeof(p_field->'conditionExitRefs') = 'array'
            and jsonb_array_length(p_field->'conditionExitRefs') > 0 then exists (
            select 1
            from jsonb_array_elements(p_field->'conditionExitRefs') ref
            cross join jsonb_array_elements(
                case when jsonb_typeof(p_state->'path') = 'array' then p_state->'path' else '[]'::jsonb end
            ) step
            where step->>'nodeKey' = ref->>'questionKey'
              and coalesce(step->>'exit', 'option') = coalesce(ref->>'exit', 'option')
              and (coalesce(ref->>'exit', 'option') <> 'option'
                or (jsonb_typeof(step->'optionKeys') = 'array' and step->'optionKeys' ? (ref->>'optionKey')))
        )
        -- Dato general: la etapa decide (agenda o antes de pasar al equipo).
        when nullif(trim(p_field->>'conditionCaptureVariable'), '') is null then
            case coalesce(p_field->>'generalScope', 'all')
                when 'booking' then not coalesce(p_state->'handoffAfterData' = 'true'::jsonb, false)
                when 'handoff' then coalesce(p_state->'handoffAfterData' = 'true'::jsonb, false)
                else true
            end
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
$function$;

create or replace function public.qualification_missing_fields(p_request_id uuid)
 returns text[]
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
    v_request public.qualification_requests%rowtype;
    v_field jsonb;
    v_key text;
    v_missing text[] := '{}';
begin
    select * into v_request from public.qualification_requests where id = p_request_id;
    if not found then
        return v_missing;
    end if;
    for v_field in select value from jsonb_array_elements(v_request.lead_fields_snapshot) loop
        if coalesce((v_field->>'enabled')::boolean, false)
            and coalesce((v_field->>'required')::boolean, false)
            and public.qualification_field_condition_matches(v_field, v_request.state) then
            v_key := case when v_field->>'fieldKey' = 'custom' then v_field->>'customKey' else v_field->>'fieldKey' end;
            if not exists (select 1 from public.lead_request_values where request_id = p_request_id and field_key = v_key)
                and not v_key = any(coalesce(v_request.skipped_fields, '{}')) then
                v_missing := array_append(v_missing, coalesce(nullif(v_field->>'label', ''), v_key));
            end if;
        end if;
    end loop;
    -- Correo y ciudad se exigen para enviar la invitación. Antes de pasar al equipo no hay invitación: ahí solo
    -- cuenta lo que el negocio eligió (el bucle de arriba ya respeta general_scope).
    if v_request.objective = 'meetings'
        and not coalesce(v_request.state->'handoffAfterData' = 'true'::jsonb, false) then
        if not exists (select 1 from public.lead_request_values where request_id = p_request_id and field_key = 'email')
            and not exists (select 1 from jsonb_array_elements(v_request.lead_fields_snapshot) f
                where f.value->>'fieldKey' = 'email' and coalesce((f.value->>'required')::boolean, false)) then
            v_missing := array_append(v_missing, 'Correo');
        end if;
        if not exists (select 1 from public.lead_request_values where request_id = p_request_id and field_key = 'city')
            and not exists (select 1 from jsonb_array_elements(v_request.lead_fields_snapshot) f
                where f.value->>'fieldKey' = 'city' and coalesce((f.value->>'required')::boolean, false)) then
            v_missing := array_append(v_missing, 'Ciudad');
        end if;
    end if;
    return v_missing;
end;
$function$;
