-- «Pedir datos antes de pasar al equipo», por salida (Plan 7, 2026-11-19, pedido del dueño sobre PRODESEG).
--
-- Cada salida que pasa al equipo elige si pide datos y cuáles, por separado: una opción («Otro seguro» → solo el
-- nombre), «Si no responde ninguna opción clara» (→ solo el celular) y «Después de su respuesta» de una pregunta
-- de texto libre. La lista guarda las claves de los datos ya definidos en bre.lead_capture_fields (field_key, o
-- custom_key en un dato propio).
--   qualifying_options.handoff_field_keys                 lista de esa opción (NULL = como hasta hoy: los datos
--                                                          generales para el equipo y los extras de la salida)
--   qualifying_questions.fallback_collect_data(_keys)     «Si no responde ninguna opción clara»
--   qualifying_questions.completion_collect_data(_keys)   «Después de su respuesta» (texto libre)
-- El motor copia la lista de la salida a state.handoffFieldKeys al entrar a la etapa de datos, y con ella se
-- decide qué se pide (leadFieldApplies ↔ qualification_field_condition_matches): la lista manda sobre la ruta y
-- sobre general_scope. Sin lista (versiones publicadas antes de esto), todo sigue igual.

set constraints all immediate;

alter table bre.qualifying_options
    add column if not exists handoff_field_keys text[];
alter table bre.qualifying_options
    drop constraint if exists qualifying_options_handoff_field_keys_check;
alter table bre.qualifying_options
    add constraint qualifying_options_handoff_field_keys_check
    check (handoff_field_keys is null or collect_data_before_handoff);

alter table bre.qualifying_questions
    add column if not exists fallback_collect_data boolean not null default false,
    add column if not exists fallback_handoff_field_keys text[],
    add column if not exists completion_collect_data boolean not null default false,
    add column if not exists completion_handoff_field_keys text[];
alter table bre.qualifying_questions
    drop constraint if exists qualifying_questions_fallback_collect_data_check;
alter table bre.qualifying_questions
    add constraint qualifying_questions_fallback_collect_data_check
    check ((not fallback_collect_data or fallback_outcome = 'handoff')
        and (fallback_handoff_field_keys is null or fallback_collect_data));
alter table bre.qualifying_questions
    drop constraint if exists qualifying_questions_completion_collect_data_check;
alter table bre.qualifying_questions
    add constraint qualifying_questions_completion_collect_data_check
    check ((not completion_collect_data or completion_outcome = 'handoff')
        and (completion_handoff_field_keys is null or completion_collect_data));

comment on column bre.qualifying_options.handoff_field_keys is
    'Datos que pide esta opción antes de pasar al equipo (claves de lead_capture_fields). NULL = datos generales para el equipo + extras de la salida (comportamiento anterior al 2026-11-19).';
comment on column bre.qualifying_questions.fallback_collect_data is
    '«Si no responde ninguna opción clara» pasa al equipo después de pedir datos (fallback_handoff_field_keys).';
comment on column bre.qualifying_questions.completion_collect_data is
    'Respuesta libre que pasa al equipo después de pedir datos (completion_handoff_field_keys).';

create or replace function public.qualification_field_condition_matches(p_field jsonb, p_state jsonb)
 returns boolean
 language sql
 stable
 set search_path to 'public'
as $function$
    select case
        -- La salida que pasa al equipo eligió sus datos: su lista manda sobre la ruta y el alcance.
        when coalesce(p_state->'handoffAfterData' = 'true'::jsonb, false)
            and jsonb_typeof(p_state->'handoffFieldKeys') = 'array' then
            (p_state->'handoffFieldKeys') ? (case when p_field->>'fieldKey' = 'custom'
                then coalesce(p_field->>'customKey', '') else coalesce(p_field->>'fieldKey', '') end)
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

create or replace function public.queue_qualification_handoff()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_request public.qualification_requests%rowtype;
begin
    if new.action <> 'handoff' then return new; end if;
    select * into v_request from public.qualification_requests where id = new.request_id;
    insert into public.qualification_handoff_notifications
        (request_id, organization_id, conversation_id, reason)
    values (new.request_id, v_request.organization_id, v_request.conversation_id,
        case
            when v_request.state->>'handoffAfterData' = 'true'
                and coalesce(v_request.state->>'handoffReason', '') = 'no_match'
                then 'No respondió con una opción clara del filtro y dejó sus datos.'
            when v_request.state->>'handoffAfterData' = 'true'
                and coalesce(v_request.state->>'handoffReason', '') <> 'human_request'
                then 'Eligió una respuesta del filtro que pasa al equipo y dejó sus datos.'
            when new.node_key_before is null
                then 'El visitante solicitó atención de una persona del equipo.'
            else 'Una respuesta del filtro requiere seguimiento del equipo.' end)
    on conflict (request_id) do nothing;
    return new;
end $function$;
