-- «Pedir datos antes de pasar al equipo» (Plan 6, parte E, 2026-11-18).
--
-- Una opción de una pregunta filtro que «pasa al equipo humano» puede pedir antes los datos generales y
-- los ligados a esa salida (bre.lead_capture_fields.condition_exit_refs). El motor deja la solicitud en la
-- etapa de datos con `state.handoffAfterData = true` y, con los datos completos, deriva en vez de ofrecer
-- horarios. Decisión del dueño: NO se cobra como SQL salvo que el cliente pida una persona. Por eso:
--   - qualification-runtime-api no registra `qualified_branch` mientras dure esa marca;
--   - n8n etiqueta `tiene_dudas` y no `interesado` (HANDOFF_AFTER_DATA_2026_11_18).

alter table bre.qualifying_options
    add column if not exists collect_data_before_handoff boolean not null default false;

alter table bre.qualifying_options
    drop constraint if exists qualifying_options_collect_data_before_handoff_check,
    add constraint qualifying_options_collect_data_before_handoff_check
        check (not collect_data_before_handoff or outcome = 'handoff');

comment on column bre.qualifying_options.collect_data_before_handoff is
    'Solo con outcome handoff: antes de pasar al equipo se piden los datos generales y los de esta salida.';

-- El motivo del aviso al equipo salía de node_key_before: nulo en la etapa de datos, así que esta
-- derivación se anunciaba como «solicitó atención de una persona», y no es así. Pedir una persona en esa
-- etapa sigue diciéndolo: el motor quita la marca en esa decisión.
create or replace function public.queue_qualification_handoff()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_request public.qualification_requests%rowtype;
begin
    if new.action <> 'handoff' then return new; end if;
    select * into v_request from public.qualification_requests where id = new.request_id;
    insert into public.qualification_handoff_notifications
        (request_id, organization_id, conversation_id, reason)
    values (new.request_id, v_request.organization_id, v_request.conversation_id,
        case
            when v_request.state->>'handoffAfterData' = 'true'
                and coalesce(v_request.state->>'handoffReason', '') <> 'human_request'
                then 'Eligió una respuesta del filtro que pasa al equipo y dejó sus datos.'
            when new.node_key_before is null
                then 'El visitante solicitó atención de una persona del equipo.'
            else 'Una respuesta del filtro requiere seguimiento del equipo.' end)
    on conflict (request_id) do nothing;
    return new;
end $$;
