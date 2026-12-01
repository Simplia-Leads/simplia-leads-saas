-- «Leads para atender» pasa a Conversaciones y se ve por asesor (2026-12-01, decisión del dueño).
--
-- Dos cambios sobre 20261105160000 (cuyo cuerpo se comprobó idéntico al vivo antes de reemplazarlo):
--   1. Devuelve el asesor asignado (fila `open` de lead_assignments) y la prioridad como número, para que la tabla
--      los muestre y las pastillas «Viendo los leads de…» filtren en la pantalla.
--   2. Deja de restringir a un asesor a sus propios leads. Es la regla que ya rige en Conversaciones desde el
--      2026-11-27: cualquiera puede mirar el lead de otro, y todo lo que haga queda registrado a su nombre
--      (docs/operacion/PERFILES_DE_ASESOR_EN_LA_APP.md). La vista arranca en «Mis leads» para el asesor.
--   3. Devuelve `last_human_reply_at`: la última respuesta de una persona (`lead_human_replies`, lo que se
--      envía desde la app) desde que el lead entró a la lista. Sin esto, un lead ya atendido seguía viéndose
--      igual que uno que nadie tocó hasta que alguien le cambiaba la etapa.
--
-- Cambian las columnas de salida, así que hay que borrar y volver a crear: `create or replace` no puede cambiar el
-- tipo de retorno. El predicado de incidentes respondidos se conserva literal (lo vigila noCustomerLeft.test.mjs).
drop function if exists public.leads_to_attend(uuid, integer, integer);

create or replace function public.leads_to_attend(p_organization_id uuid, p_days integer default 30, p_limit integer default 200)
returns table (
    conversation_id text,
    reason text,
    priority smallint,
    waiting_since timestamptz,
    product text,
    lead_name text,
    contact text,
    missing_fields text[],
    appointment_date date,
    appointment_time time,
    assigned_user_id uuid,
    assigned_user_name text,
    last_human_reply_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.is_organization_member(p_organization_id)
        or public.check_is_platform_admin()) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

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
    ),
    ranked as (
        select f.*,
            -- La prioridad es el mismo orden que ya usaba la lista: primero lo que el cliente está esperando.
            (case f.base_reason
                when 'assistant_failed' then 0 when 'asked_for_person' then 1 when 'data' then 2
                when 'handed_off' then 3 when 'out_of_hours' then 4 when 'postponed' then 5 else 6 end)::smallint as rank
        from rows_found f
        where f.waiting_since >= now() - make_interval(days => greatest(p_days, 1))
          -- Una persona ya lo está atendiendo: está en la Cola de Trabajo Diaria.
          and not exists (
              select 1 from cw.conversations_current_v2 cv
              where cv.organization_id = p_organization_id
                and cv.chatwoot_conversation_id::text = f.conversation_id
                and cv.labels && array['seguimiento_humano', 'cita_agendada_humano', 'venta_exitosa']
          )
    )
    select r.conversation_id,
        case when r.base_reason = 'data' then
            case when cardinality(r.missing) > 0 then 'data_missing' else 'data_complete' end
        else r.base_reason end,
        r.rank,
        r.waiting_since, r.product, r.lead_name, r.contact,
        case when r.base_reason in ('data', 'postponed') then r.missing else '{}'::text[] end,
        r.appointment_date, r.appointment_time,
        la.assigned_user_id,
        coalesce(nullif(btrim(up.display_name), ''), up.email),
        (select max(h.replied_at) from public.lead_human_replies h
          where h.organization_id = p_organization_id
            and h.conversation_id = r.conversation_id
            and h.replied_at >= r.waiting_since)
    from ranked r
    left join public.lead_assignments la
      on la.organization_id = p_organization_id
     and la.conversation_id = r.conversation_id
     and la.status = 'open'
    left join public.user_profiles up on up.id = la.assigned_user_id
    order by r.rank, r.waiting_since asc
    limit greatest(p_limit, 1);
end;
$$;

revoke all on function public.leads_to_attend(uuid, integer, integer) from public, anon;
grant execute on function public.leads_to_attend(uuid, integer, integer) to authenticated, service_role;
