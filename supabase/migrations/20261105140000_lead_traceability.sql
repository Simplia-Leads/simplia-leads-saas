-- Trazabilidad del lead en la app (docs/qualification/MAPA_DE_LA_CONVERSACION.md, fase 3).
--
-- Lo que el asistente recopila se pide y se guarda, pero ninguna pantalla lo leía: el negocio tenía que
-- buscarlo en el chat. Las tablas de calificación siguen sin políticas de lectura a propósito, porque
-- guardan el árbol y el prompt de cada versión: estas tres funciones entregan solo lo que se muestra.

-- Datos obligatorios que aún no llegan. Misma regla que authorize_qualification_booking, sin bloquear la fila.
create or replace function public.qualification_missing_fields(p_request_id uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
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
    if v_request.objective = 'meetings' then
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
$$;

revoke all on function public.qualification_missing_fields(uuid) from public, anon, authenticated;
grant execute on function public.qualification_missing_fields(uuid) to service_role;

-- La ficha y el recorrido de un lead. Devuelve las piezas: src/domain/lead/leadCard.ts arma lo que se muestra.
create or replace function public.lead_card(p_organization_id uuid, p_conversation_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_request public.qualification_requests%rowtype;
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.is_organization_member(p_organization_id)
        or public.check_is_platform_admin()) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    select * into v_request from public.qualification_requests
    where organization_id = p_organization_id and conversation_id = p_conversation_id
    order by opened_at desc limit 1;
    if not found then
        return null;
    end if;

    return jsonb_build_object(
        'status', v_request.status,
        'objective', v_request.objective,
        'openedAt', v_request.opened_at,
        'closedAt', v_request.closed_at,
        'bookedAt', v_request.booked_at,
        'state', jsonb_build_object(
            'nodeKey', v_request.state->'nodeKey',
            'path', coalesce(v_request.state->'path', '[]'::jsonb),
            'captures', coalesce(v_request.state->'captures', '{}'::jsonb),
            'handoffReason', v_request.state->'handoffReason'
        ),
        'questions', coalesce((
            select jsonb_agg(jsonb_build_object(
                'nodeKey', q.value->>'nodeKey',
                'question', q.value->>'question',
                'answerKind', q.value->>'answerKind',
                'captureVariable', q.value->>'captureVariable',
                'options', coalesce((
                    select jsonb_agg(jsonb_build_object('optionKey', o.value->>'optionKey', 'label', o.value->>'label'))
                    from jsonb_array_elements(coalesce(q.value->'options', '[]'::jsonb)) o
                ), '[]'::jsonb)
            ))
            from jsonb_array_elements(coalesce(v_request.tree_snapshot->'questions', '[]'::jsonb)) q
        ), '[]'::jsonb),
        'fields', coalesce((
            select jsonb_agg(jsonb_build_object(
                'key', case when f.value->>'fieldKey' = 'custom' then f.value->>'customKey' else f.value->>'fieldKey' end,
                'label', f.value->>'label',
                'required', coalesce((f.value->>'required')::boolean, false),
                'applies', public.qualification_field_condition_matches(f.value, v_request.state)
            ))
            from jsonb_array_elements(v_request.lead_fields_snapshot) f
            where coalesce((f.value->>'enabled')::boolean, false)
        ), '[]'::jsonb),
        'skippedFields', to_jsonb(coalesce(v_request.skipped_fields, '{}') || coalesce(v_request.early_skipped_fields, '{}')),
        'missingFields', to_jsonb(public.qualification_missing_fields(v_request.id)),
        'values', coalesce((
            select jsonb_agg(jsonb_build_object('key', v.field_key, 'value', v.field_value #>> '{}',
                'source', v.source, 'receivedAt', v.received_at) order by v.received_at)
            from public.lead_request_values v
            where v.request_id = v_request.id and v.field_key not like '\_%' and v.field_key <> 'full_name_partial'
        ), '[]'::jsonb),
        -- Toda la conversación: una segunda reserva abre otra solicitud, y el recorrido es uno solo.
        'turns', coalesce((
            select jsonb_agg(jsonb_build_object('action', t.action, 'nodeBefore', t.node_key_before, 'nodeAfter', t.node_key_after,
                'optionKeys', t.selected_option_keys, 'response', t.response_value, 'at', t.created_at) order by t.created_at, t.id)
            from public.qualification_turns t
            join public.qualification_requests r on r.id = t.request_id
            where r.organization_id = p_organization_id and r.conversation_id = p_conversation_id
        ), '[]'::jsonb),
        'notice', (
            select jsonb_build_object('status', n.status, 'createdAt', n.created_at, 'sentAt', n.sent_at)
            from public.qualification_handoff_notifications n
            where n.request_id = v_request.id
        ),
        'appointments', coalesce((
            select jsonb_agg(jsonb_build_object('date', a.appointment_date, 'time', a.appointment_time, 'status', a.status,
                'product', a.product, 'createdAt', a.created_at, 'updatedAt', a.updated_at) order by a.created_at)
            from public.scheduled_appointments a
            where a.bre_project_id = v_request.project_id and a.conversation_id = p_conversation_id
        ), '[]'::jsonb)
    );
end;
$$;

revoke all on function public.lead_card(uuid, text) from public, anon;
grant execute on function public.lead_card(uuid, text) to authenticated, service_role;

-- Los leads que necesitan a una persona. Un asesor solo ve los suyos: asignados, o de los productos que atiende.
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
    enriched as (
        select l.id, l.conversation_id, l.status, l.project_id,
            l.state->>'handoffReason' as handoff_reason,
            l.state->'captures'->>'producto_interes' as product,
            last_turn.action as last_action,
            greatest(l.opened_at, last_turn.created_at, l.booked_at,
                (select max(v.received_at) from public.lead_request_values v where v.request_id = l.id)) as waiting_since,
            (select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = l.id and v.field_key = 'full_name') as lead_name,
            coalesce((select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = l.id and v.field_key = 'phone'),
                (select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = l.id and v.field_key = 'email')) as contact,
            appointment.appointment_date, appointment.appointment_time
        from latest l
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
        where coalesce(last_turn.action, '') <> 'declined_interest'
    ),
    classified as (
        select e.*,
            public.qualification_missing_fields(e.id) as missing,
            case
                when e.status = 'reserved' and e.appointment_date is not null then 'booked'
                when e.status = 'reserved' then null
                when e.last_action = 'postponed' then 'postponed'
                when e.status = 'handoff' and e.handoff_reason = 'human_request' then 'asked_for_person'
                when e.status = 'handoff' then 'handed_off'
                when e.status in ('qualified', 'bypass') then 'data'
                else null
            end as base_reason
        from enriched e
    )
    select c.conversation_id,
        case when c.base_reason = 'data' then
            case when cardinality(c.missing) > 0 then 'data_missing' else 'data_complete' end
        else c.base_reason end,
        c.waiting_since, c.product, c.lead_name, c.contact,
        case when c.base_reason in ('data', 'postponed') then c.missing else '{}'::text[] end,
        c.appointment_date, c.appointment_time
    from classified c
    where c.base_reason is not null
      and c.waiting_since >= now() - make_interval(days => greatest(p_days, 1))
      -- Una persona ya lo está atendiendo: está en la Cola de Trabajo Diaria.
      and not exists (
          select 1 from cw.conversations_current_v2 cv
          where cv.organization_id = p_organization_id
            and cv.chatwoot_conversation_id::text = c.conversation_id
            and cv.labels && array['seguimiento_humano', 'cita_agendada_humano', 'venta_exitosa']
      )
      and (v_sees_all
        or exists (
            select 1 from public.lead_assignments a
            where a.organization_id = p_organization_id and a.conversation_id = c.conversation_id
              and a.status = 'open' and a.assigned_user_id = auth.uid()
        )
        or exists (
            select 1 from public.organization_member_products p
            where p.organization_id = p_organization_id and p.user_id = auth.uid()
              and p.product_value = any(string_to_array(c.product, ', '))
        ))
    order by case c.base_reason
            when 'asked_for_person' then 1 when 'data' then 2 when 'handed_off' then 3 when 'postponed' then 4 else 5 end,
        c.waiting_since asc
    limit greatest(p_limit, 1);
end;
$$;

revoke all on function public.leads_to_attend(uuid, integer, integer) from public, anon;
grant execute on function public.leads_to_attend(uuid, integer, integer) to authenticated, service_role;

-- Dónde se quedan los leads: a cuántos se les hizo cada pregunta, cuántos no respondieron y cuántos derivaron ahí.
create or replace function public.qualification_question_dropoff(p_organization_id uuid, p_days integer default 30)
returns table (node_key text, question text, reached bigint, stuck bigint, handed_off bigint)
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
    with requests as (
        select r.id, r.status, r.state, r.tree_snapshot, r.opened_at, r.closed_at,
            (select max(t.created_at) from public.qualification_turns t where t.request_id = r.id) as last_turn_at
        from public.qualification_requests r
        where r.organization_id = p_organization_id
          and r.opened_at >= now() - make_interval(days => greatest(p_days, 1))
    ),
    visits as (
        select r.id, step.value->>'nodeKey' as node_key from requests r,
            jsonb_array_elements(coalesce(r.state->'path', '[]'::jsonb)) step
        union
        select r.id, r.state->>'nodeKey' from requests r where r.state->>'nodeKey' is not null
        union
        select r.id, r.state->>'handoffNodeKey' from requests r where r.state->>'handoffNodeKey' is not null
    ),
    texts as (
        select distinct on (q.value->>'nodeKey') q.value->>'nodeKey' as node_key, q.value->>'question' as question
        from requests r, jsonb_array_elements(coalesce(r.tree_snapshot->'questions', '[]'::jsonb)) q
        order by q.value->>'nodeKey', r.opened_at desc
    )
    select v.node_key,
        coalesce(max(x.question), v.node_key),
        count(distinct v.id),
        -- Un día sin responder ya no es «está contestando».
        count(distinct r.id) filter (where r.status = 'active' and r.closed_at is null and r.state->>'nodeKey' = v.node_key
            and coalesce(r.last_turn_at, r.opened_at) < now() - interval '1 day'),
        count(distinct r.id) filter (where r.status = 'handoff' and r.state->>'handoffNodeKey' = v.node_key)
    from visits v
    join requests r on r.id = v.id
    left join texts x on x.node_key = v.node_key
    where v.node_key is not null
    group by v.node_key
    order by count(distinct v.id) desc, v.node_key;
end;
$$;

revoke all on function public.qualification_question_dropoff(uuid, integer) from public, anon;
grant execute on function public.qualification_question_dropoff(uuid, integer) to authenticated, service_role;

-- Monitor diario: una pregunta donde la mayoría se queda o deriva. Son datos de cómo está configurado el
-- árbol, no de un fallo: se cuenta sobre 7 días y solo con volumen suficiente para no alertar por ruido.
create or replace function public.conversation_health_findings(p_since timestamp with time zone default (now() - '24:00:00'::interval))
returns table(kind text, organization_id uuid, organization_name text, conversation_id text, detail text)
language sql
stable
security definer
set search_path = public
as $function$
    -- Se le dijo al cliente «ya avisé al equipo» y no había a quién avisar.
    select 'handoff_no_recipient'::text, n.organization_id, o.name, n.conversation_id,
        coalesce(n.last_error, 'Sin destinatario para el aviso.')
    from public.qualification_handoff_notifications n
    join public.organizations o on o.id = n.organization_id
    where n.status = 'no_recipient' and n.created_at >= p_since

    union all
    -- Se retomó porque el cliente seguía interesado y volvió a derivar.
    select 'reopened_then_handoff'::text, r.organization_id, o.name, r.conversation_id,
        'Se retomó ' || (r.state->>'reopenCount') || ' vez/veces y volvió a derivar.'
    from public.qualification_requests r
    join public.organizations o on o.id = r.organization_id
    where r.status = 'handoff' and coalesce((r.state->>'reopenCount')::int, 0) >= 1
      and exists (
          select 1 from public.qualification_turns t
          where t.request_id = r.id and t.action = 'handoff' and t.created_at >= p_since
      )

    union all
    -- La misma pregunta se le hizo tres veces o más al mismo cliente.
    select 'repeated_question'::text, r.organization_id, o.name, r.conversation_id,
        'La pregunta ' || t.node_key_after || ' se hizo ' || count(*) || ' veces.'
    from public.qualification_turns t
    join public.qualification_requests r on r.id = t.request_id
    join public.organizations o on o.id = r.organization_id
    where t.created_at >= p_since and t.action in ('ask', 'clarify', 'resume') and t.node_key_after is not null
    group by r.organization_id, o.name, r.conversation_id, t.node_key_after
    having count(*) >= 3

    union all
    -- Confirmó una cita o reunión al cliente y no hay ninguna fila de esa conversación.
    select distinct 'confirmed_without_booking'::text, m.organization_id, o.name, m.chatwoot_conversation_id::text,
        'Se le confirmó al cliente y no se guardó la reserva.'
    from cw.messages_v2 m
    join public.organizations o on o.id = m.organization_id
    join bre.projects p on p.organization_id = m.organization_id
    where m.created_at >= p_since
      and m.message_direction = 'outgoing'
      and (m.content ilike '%ha sido registrada correctamente%'
        or m.content ilike '%quedó registrada para%'
        or m.content ilike '%ha sido agendada con éxito%')
      and public.organization_plan_tier(m.organization_id) <> 'trial'
      and not exists (
          select 1 from public.scheduled_appointments a
          where a.bre_project_id = p.id and a.conversation_id = m.chatwoot_conversation_id::text
      )

    union all
    -- La mayoría se queda o deriva en esta pregunta.
    select 'question_dropoff'::text, x.organization_id, o.name, '—'::text,
        'En «' || x.node_key || '», ' || x.lost || ' de ' || x.reached || ' se quedaron o pasaron a una persona (7 días).'
    from (
        select r.organization_id, node.node_key,
            count(distinct r.id) as reached,
            count(distinct r.id) filter (where
                (r.status = 'active' and r.closed_at is null and r.state->>'nodeKey' = node.node_key
                    and r.opened_at < now() - interval '1 day')
                or (r.status = 'handoff' and r.state->>'handoffNodeKey' = node.node_key)) as lost
        from public.qualification_requests r
        cross join lateral (
            select step.value->>'nodeKey' as node_key from jsonb_array_elements(coalesce(r.state->'path', '[]'::jsonb)) step
            union select r.state->>'nodeKey'
            union select r.state->>'handoffNodeKey'
        ) node
        where r.opened_at >= now() - interval '7 days' and node.node_key is not null
        group by r.organization_id, node.node_key
    ) x
    join public.organizations o on o.id = x.organization_id
    where x.reached >= 10 and x.lost::numeric / x.reached >= 0.6
$function$;
