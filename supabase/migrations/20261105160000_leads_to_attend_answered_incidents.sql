-- «Leads para atender»: un incidente deja de contar en cuanto alguien le responde al cliente.
--
-- La versión anterior (20261105150000) miraba solo si había un turno posterior en qualification_turns. Pero la etapa
-- de datos escribe en qualification_field_turns, y después de reservar el motor no escribe nada, así que un lead al
-- que el asistente ya le había respondido seguía marcado «El asistente no pudo responder» hasta 3 días. Tampoco
-- bastaba con que una persona le contestara desde el panel.
--
-- La señal correcta es la que ve el cliente: salió un mensaje hacia él después del incidente, del asistente o de una
-- persona. El margen de 30 segundos deja fuera el aviso que acompaña al propio incidente, que sale en el mismo instante.
create or replace function public.leads_to_attend(p_organization_id uuid, p_days integer default 30, p_limit integer default 200)
returns table (
    conversation_id text,
    reason text,
    waiting_since timestamptz,
    product text,
    lead_name text,
    contact text,
    missing_fields text[],
    appointment_date date,
    appointment_time time
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_sees_all boolean;
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.is_organization_member(p_organization_id)
        or public.check_is_platform_admin()) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    v_sees_all := coalesce(auth.role(), '') = 'service_role'
        or public.check_is_platform_admin()
        or public.has_organization_role(p_organization_id, array['company_owner', 'company_admin', 'project_admin']::public.app_role[]);

    return query
    with latest as (
        select distinct on (r.conversation_id) r.*
        from public.qualification_requests r
        where r.organization_id = p_organization_id
        order by r.conversation_id, r.opened_at desc
    ),
    incidents as (
        select distinct on (i.conversation_id) i.conversation_id, i.kind, i.created_at
        from public.assistant_incidents i
        where i.organization_id = p_organization_id
          and i.created_at >= now() - interval '3 days'
          and not exists (
              select 1 from cw.messages_v2 m
              where m.organization_id = p_organization_id
                and m.chatwoot_conversation_id = case when i.conversation_id ~ '^[0-9]+$' then i.conversation_id::bigint end
                and m.message_direction = 'outgoing'
                and coalesce(m.is_private, false) = false
                and m.created_at_chatwoot > i.created_at + interval '30 seconds'
          )
        order by i.conversation_id, i.created_at desc
    ),
    enriched as (
        select l.id, l.conversation_id, l.status, l.project_id,
            l.state->>'handoffReason' as handoff_reason,
            l.state->'captures'->>'producto_interes' as product,
            last_turn.action as last_action,
            -- Si el asistente volvió a responder después, ese fallo ya quedó atrás.
            case when inc.created_at >= coalesce(last_turn.created_at, l.opened_at) then inc.kind end as incident_kind,
            greatest(l.opened_at, last_turn.created_at, l.booked_at, inc.created_at,
                (select max(v.received_at) from public.lead_request_values v where v.request_id = l.id)) as waiting_since,
            (select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = l.id and v.field_key = 'full_name') as lead_name,
            coalesce((select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = l.id and v.field_key = 'phone'),
                (select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = l.id and v.field_key = 'email')) as contact,
            appointment.appointment_date, appointment.appointment_time
        from latest l
        left join incidents inc on inc.conversation_id = l.conversation_id
        left join lateral (
            select t.action, t.created_at from public.qualification_turns t
            where t.request_id = l.id order by t.created_at desc, t.id desc limit 1
        ) last_turn on true
        left join lateral (
            select a.appointment_date, a.appointment_time from public.scheduled_appointments a
            where a.bre_project_id = l.project_id and a.conversation_id = l.conversation_id
              and a.status = 'scheduled' and a.appointment_date >= current_date
            order by a.appointment_date, a.appointment_time limit 1
        ) appointment on true
    ),
    classified as (
        select e.*,
            public.qualification_missing_fields(e.id) as missing,
            case
                when e.incident_kind in ('model_failed', 'audio_failed') then 'assistant_failed'
                when e.incident_kind = 'out_of_hours' then 'out_of_hours'
                when e.last_action = 'declined_interest' then null
                when e.status = 'reserved' and e.appointment_date is not null then 'booked'
                when e.status = 'reserved' then null
                when e.last_action = 'postponed' then 'postponed'
                when e.status = 'handoff' and e.handoff_reason = 'human_request' then 'asked_for_person'
                when e.status = 'handoff' then 'handed_off'
                when e.status in ('qualified', 'bypass') then 'data'
                else null
            end as base_reason
        from enriched e
    ),
    rows_found as (
        select c.conversation_id, c.base_reason, c.missing, c.waiting_since, c.product, c.lead_name, c.contact,
            c.appointment_date, c.appointment_time
        from classified c
        where c.base_reason is not null
        union all
        -- Escribió y nunca llegó al motor: fuera de horario desde el primer mensaje, por ejemplo.
        select inc.conversation_id,
            case when inc.kind = 'out_of_hours' then 'out_of_hours' else 'assistant_failed' end,
            '{}'::text[], inc.created_at, null::text, null::text, null::text, null::date, null::time
        from incidents inc
        where not exists (select 1 from latest l where l.conversation_id = inc.conversation_id)
    )
    select f.conversation_id,
        case when f.base_reason = 'data' then
            case when cardinality(f.missing) > 0 then 'data_missing' else 'data_complete' end
        else f.base_reason end,
        f.waiting_since, f.product, f.lead_name, f.contact,
        case when f.base_reason in ('data', 'postponed') then f.missing else '{}'::text[] end,
        f.appointment_date, f.appointment_time
    from rows_found f
    where f.waiting_since >= now() - make_interval(days => greatest(p_days, 1))
      -- Una persona ya lo está atendiendo: está en la Cola de Trabajo Diaria.
      and not exists (
          select 1 from cw.conversations_current_v2 cv
          where cv.organization_id = p_organization_id
            and cv.chatwoot_conversation_id::text = f.conversation_id
            and cv.labels && array['seguimiento_humano', 'cita_agendada_humano', 'venta_exitosa']
      )
      and (v_sees_all
        or exists (
            select 1 from public.lead_assignments a
            where a.organization_id = p_organization_id and a.conversation_id = f.conversation_id
              and a.status = 'open' and a.assigned_user_id = auth.uid()
        )
        or exists (
            select 1 from public.organization_member_products p
            where p.organization_id = p_organization_id and p.user_id = auth.uid()
              and p.product_value = any(string_to_array(f.product, ', '))
        ))
    order by case f.base_reason
            when 'assistant_failed' then 0 when 'asked_for_person' then 1 when 'data' then 2
            when 'handed_off' then 3 when 'out_of_hours' then 4 when 'postponed' then 5 else 6 end,
        f.waiting_since asc
    limit greatest(p_limit, 1);
end;
$$;

revoke all on function public.leads_to_attend(uuid, integer, integer) from public, anon;
grant execute on function public.leads_to_attend(uuid, integer, integer) to authenticated, service_role;
