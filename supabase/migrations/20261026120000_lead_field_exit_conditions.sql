-- Datos del lead por RUTA (2026-10-26).
--
-- Hasta ahora un dato condicionado dependía del VALOR que una opción guarda
-- («producto_interes = Seguro Vehicular»): solo funcionaba si la opción tenía
-- captura, no distinguía dos ramas que comparten pregunta y se rompía al editar
-- el texto. `condition_exit_refs` apunta a la SALIDA real del árbol por sus
-- claves estables (node_key / option_key) y el runtime la compara con el camino
-- que registra (`state.path`). La condición antigua sigue vigente y se evalúa
-- igual: los snapshots publicados y las solicitudes abiertas la usan.
--
-- `qualifying_config.archived_flow` guarda el árbol y las condiciones de los
-- datos de ruta cuando el negocio DESACTIVA las preguntas, para poder
-- restaurarlos. Nadie más la lee: el prompt, el runtime y n8n siguen viendo
-- exactamente lo mismo que antes (filas borradas = sin árbol).

alter table bre.lead_capture_fields
    add column if not exists condition_exit_refs jsonb not null default '[]'::jsonb;

alter table bre.lead_capture_fields
    drop constraint if exists lead_capture_fields_condition_exit_refs_check,
    add constraint lead_capture_fields_condition_exit_refs_check check (
        jsonb_typeof(condition_exit_refs) = 'array'
        and (jsonb_array_length(condition_exit_refs) = 0
            or (condition_capture_variable is null and capture_timing = 'when_scheduling'))
    );

comment on column bre.lead_capture_fields.condition_exit_refs is
    'Pedir solo si el camino del lead pasó por una de estas salidas: [{questionKey, exit: option|completion|fallback, optionKey}]. Excluyente con condition_capture_variable.';

alter table bre.qualifying_config
    add column if not exists archived_flow jsonb;

comment on column bre.qualifying_config.archived_flow is
    'Árbol + condiciones de datos de ruta guardados al desactivar las preguntas filtro. Solo lo usa el editor para ofrecer «Restaurar».';

-- Misma firma y mismos llamadores (record_qualification_field_turn,
-- skip_qualification_lead_field, authorize_qualification_booking). La rama
-- legacy queda idéntica a 20261022140000; solo se antepone la de salidas.
create or replace function public.qualification_field_condition_matches(
    p_field jsonb, p_state jsonb
) returns boolean language sql stable set search_path = public as $$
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
