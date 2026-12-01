-- Conversaciones por rol y «Historial de leads» (decisión del dueño, 2026-12-01, fase A).
--
-- El modelo que pidió el dueño:
--   * El administrador ve el Listado de conversaciones (todo), «Leads por atender» de todos o de un asesor, y el
--     «Historial de leads». Desde el Listado puede mandar un lead a un asesor (assign_lead_to_member).
--   * El asesor (operator) solo ve SUS «Leads por atender» y SU «Historial de leads». Deja de ver los de otros
--     asesores: el 2026-11-27 se había decidido lo contrario y el dueño lo revirtió.
--   * Un lead sale de «Leads por atender» de tres maneras: cita agendada por una persona, venta exitosa, o
--     «Enviar al historial». Las tres quedan en lead_attend_outcomes y cierran la asignación, que es lo que libera
--     al asesor en el reparto (hasta hoy una derivación nunca se cerraba: el asesor quedaba «cargado» para siempre).
--
-- Cambios:
--   1. public.lead_attend_outcomes: solo inserción, evidencia de gestión (no se purga por antigüedad).
--   2. public.close_lead_to_history(): registra la salida y cierra la asignación (solo service_role; la llaman
--      chatwoot-proxy al registrar una cita o una venta, y send_lead_to_history).
--   3. public.send_lead_to_history(): «Enviar al historial» desde el navegador.
--   4. public.assign_lead_to_member(): el administrador manda un lead a un asesor.
--   5. public.leads_to_attend() v3: suma las asignaciones abiertas que el motor no lista (lo que manda un
--      administrador, traspasos, claims), excluye lo que ya salió, y al operador le devuelve solo lo suyo.
--      Cuerpo base: 20261201100000 (comprobado idéntico al vivo, md5 59f4c5f7…, antes de reemplazarlo). El
--      predicado de incidentes respondidos se conserva literal (lo vigila noCustomerLeft.test.mjs).
--   6. public.lead_history(): el Historial de leads, con el mismo alcance por rol.

-- 1 ---------------------------------------------------------------------------------------------------------
create table if not exists public.lead_attend_outcomes (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    conversation_id text not null check (conversation_id ~ '^-?[0-9]+$'),
    outcome text not null check (outcome in ('appointment', 'sale', 'sent_to_history')),
    -- A quién se le cuenta (el miembro; si Simplia registró a su nombre, ese miembro).
    credited_user_id uuid references auth.users(id) on delete set null,
    -- Quién pulsó de verdad, y a nombre de quién si fue Simplia («Entrar como administrador»).
    actor_user_id uuid references auth.users(id) on delete set null,
    on_behalf_of_user_id uuid references auth.users(id) on delete set null,
    -- De quién era el lead en ese momento (lead_assignments, fila abierta).
    assigned_user_id uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now()
);

create index if not exists lead_attend_outcomes_conversation_idx
    on public.lead_attend_outcomes (organization_id, conversation_id, created_at desc);
create index if not exists lead_attend_outcomes_recent_idx
    on public.lead_attend_outcomes (organization_id, created_at desc);

comment on table public.lead_attend_outcomes is
    'Cómo salió un lead de «Leads por atender»: cita, venta o enviado al historial. Alimenta el Historial de leads. Solo inserción; nunca se purga por antigüedad.';

alter table public.lead_attend_outcomes enable row level security;
-- Sin políticas: se lee con lead_history() y se escribe con close_lead_to_history().
revoke all on table public.lead_attend_outcomes from anon, authenticated;

-- 2 ---------------------------------------------------------------------------------------------------------
create or replace function public.close_lead_to_history(
    p_organization_id uuid,
    p_conversation_id text,
    p_outcome text,
    p_credited_user_id uuid,
    p_actor_user_id uuid default null,
    p_on_behalf_of_user_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_conversation text := nullif(btrim(coalesce(p_conversation_id, '')), '');
    v_assigned uuid;
    v_id uuid;
begin
    if p_organization_id is null or v_conversation is null or v_conversation !~ '^-?[0-9]+$' then
        raise exception using errcode = '22023', message = 'Conversación inválida.';
    end if;
    if p_outcome not in ('appointment', 'sale', 'sent_to_history') then
        raise exception using errcode = '22023', message = 'Resultado inválido.';
    end if;

    select la.assigned_user_id into v_assigned
      from public.lead_assignments la
     where la.organization_id = p_organization_id
       and la.conversation_id = v_conversation
       and la.status = 'open';

    insert into public.lead_attend_outcomes (
        organization_id, conversation_id, outcome, credited_user_id, actor_user_id, on_behalf_of_user_id, assigned_user_id
    ) values (
        p_organization_id, v_conversation, p_outcome, p_credited_user_id,
        coalesce(p_actor_user_id, p_credited_user_id), p_on_behalf_of_user_id, v_assigned
    )
    returning id into v_id;

    -- Libera al asesor en el reparto: sin esto seguiría contando el lead como abierto.
    perform public.close_lead_assignment(p_organization_id, v_conversation);
    return v_id;
end;
$$;

revoke all on function public.close_lead_to_history(uuid, text, text, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.close_lead_to_history(uuid, text, text, uuid, uuid, uuid) to service_role;

-- Quién ve todo el negocio en Conversaciones. El resto (operator) solo ve lo suyo.
create or replace function public.lead_attend_sees_everything(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select coalesce(auth.role(), '') = 'service_role'
        or public.check_is_platform_admin()
        or public.has_organization_role(
            p_organization_id,
            array['company_owner', 'company_admin', 'project_admin']::public.app_role[]
        );
$$;

revoke all on function public.lead_attend_sees_everything(uuid) from public, anon, authenticated;
grant execute on function public.lead_attend_sees_everything(uuid) to service_role;

-- 3 ---------------------------------------------------------------------------------------------------------
create or replace function public.send_lead_to_history(p_organization_id uuid, p_conversation_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor uuid := auth.uid();
    v_conversation text := nullif(btrim(coalesce(p_conversation_id, '')), '');
    v_acting uuid;
    v_credited uuid;
    v_owner uuid;
    v_id uuid;
begin
    if v_actor is null or not public.can_access_organization_data(p_organization_id) then
        raise exception using errcode = '42501', message = 'No tienes acceso a este negocio.';
    end if;
    if v_conversation is null or v_conversation !~ '^-?[0-9]+$' then
        raise exception using errcode = '22023', message = 'Conversación inválida.';
    end if;

    -- Simplia en «Entrar como administrador» registra a nombre de un miembro (encabezado x-acting-for-user).
    v_acting := public.lead_acting_for_member(p_organization_id);
    if v_acting is null and public.check_is_platform_admin() then
        raise exception using errcode = 'P0001', message = 'Elige a nombre de qué miembro del negocio registras este cambio.';
    end if;
    v_credited := coalesce(v_acting, v_actor);

    select la.assigned_user_id into v_owner
      from public.lead_assignments la
     where la.organization_id = p_organization_id
       and la.conversation_id = v_conversation
       and la.status = 'open';

    -- Un asesor solo gestiona su bandeja: el lead de otro asesor ni siquiera lo ve.
    if not public.lead_attend_sees_everything(p_organization_id) and v_owner is distinct from v_actor then
        raise exception using errcode = '42501', message = 'Solo puedes enviar al historial tus propios leads.';
    end if;

    v_id := public.close_lead_to_history(p_organization_id, v_conversation, 'sent_to_history', v_credited, v_actor, v_acting);

    insert into public.organization_action_log (
        organization_id, actor_user_id, actor_role, source, action, resource_type, resource_id, new_value,
        on_behalf_of_user_id
    ) values (
        p_organization_id, v_actor, case when v_acting is not null then 'platform_admin' end,
        'send_lead_to_history', 'send_lead_to_history', 'lead', v_conversation,
        jsonb_build_object(
            'lead_asignado_a', v_owner,
            'atendio_lead_ajeno', v_owner is not null and v_owner <> v_credited
        ),
        v_acting
    );

    return jsonb_build_object('ok', true, 'outcome_id', v_id);
end;
$$;

revoke all on function public.send_lead_to_history(uuid, text) from public, anon;
grant execute on function public.send_lead_to_history(uuid, text) to authenticated, service_role;

-- 4 ---------------------------------------------------------------------------------------------------------
create or replace function public.assign_lead_to_member(
    p_organization_id uuid,
    p_conversation_id text,
    p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor uuid := auth.uid();
    v_conversation text := nullif(btrim(coalesce(p_conversation_id, '')), '');
    v_acting uuid;
    v_previous uuid;
    v_previous_status text;
begin
    if v_actor is null or not public.can_access_organization_data(p_organization_id) then
        raise exception using errcode = '42501', message = 'No tienes acceso a este negocio.';
    end if;
    if not public.lead_attend_sees_everything(p_organization_id) then
        raise exception using errcode = '42501', message = 'Solo un administrador puede mandar un lead a un asesor.';
    end if;
    if v_conversation is null or v_conversation !~ '^-?[0-9]+$' then
        raise exception using errcode = '22023', message = 'Conversación inválida.';
    end if;
    if p_user_id is null or not exists (
        select 1 from public.organization_members m
        where m.organization_id = p_organization_id and m.user_id = p_user_id and m.status = 'active'
    ) then
        raise exception using errcode = '22023', message = 'Esa persona no es miembro activo del negocio.';
    end if;

    v_acting := public.lead_acting_for_member(p_organization_id);

    select la.assigned_user_id, la.status into v_previous, v_previous_status
      from public.lead_assignments la
     where la.organization_id = p_organization_id and la.conversation_id = v_conversation;

    -- Una fila por conversación: se reabre aunque estuviera cerrada. `assigned_at` nuevo es lo que la hace
    -- reaparecer en «Leads por atender» aunque ya hubiera salido al historial.
    insert into public.lead_assignments (organization_id, conversation_id, assigned_user_id, status, assigned_by, assigned_at)
    values (p_organization_id, v_conversation, p_user_id, 'open', 'admin', now())
    on conflict (organization_id, conversation_id) do update
       set assigned_user_id = excluded.assigned_user_id,
           status = 'open',
           assigned_by = 'admin',
           assigned_at = now(),
           closed_at = null,
           updated_at = now();

    insert into public.organization_action_log (
        organization_id, actor_user_id, actor_role, source, action, resource_type, resource_id,
        previous_value, new_value, on_behalf_of_user_id
    ) values (
        p_organization_id, v_actor, case when public.check_is_platform_admin() then 'platform_admin' end,
        'assign_lead_to_member', 'assign_lead_to_member', 'lead', v_conversation,
        jsonb_build_object('lead_asignado_a', v_previous, 'estado', v_previous_status),
        jsonb_build_object('lead_asignado_a', p_user_id),
        v_acting
    );

    return jsonb_build_object('ok', true, 'previous_user_id', v_previous);
end;
$$;

revoke all on function public.assign_lead_to_member(uuid, text, uuid) from public, anon;
grant execute on function public.assign_lead_to_member(uuid, text, uuid) to authenticated, service_role;

-- 5 ---------------------------------------------------------------------------------------------------------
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
    last_human_reply_at timestamptz,
    assigned_by text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    -- Nulo = ve todo el negocio. Si no, solo los leads asignados a esta persona (el asesor).
    v_scope_user uuid;
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.is_organization_member(p_organization_id)
        or public.check_is_platform_admin()) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    v_scope_user := case when public.lead_attend_sees_everything(p_organization_id) then null else auth.uid() end;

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
    ),
    engine_rows as (
        select r.conversation_id,
            case when r.base_reason = 'data' then
                case when cardinality(r.missing) > 0 then 'data_missing' else 'data_complete' end
            else r.base_reason end as reason,
            r.rank,
            r.waiting_since, r.product, r.lead_name, r.contact,
            case when r.base_reason in ('data', 'postponed') then r.missing else '{}'::text[] end as missing_fields,
            r.appointment_date, r.appointment_time
        from ranked r
    ),
    -- Lo que tiene un asesor y el motor no lista: lo que mandó un administrador, un traspaso o un claim. Es su
    -- bandeja, así que no caduca a los p_days. La Cola de Trabajo Diaria (seguimiento_humano) es de todo el equipo
    -- y vive en Seguimiento, salvo que un administrador se lo haya mandado a alguien.
    assigned_rows as (
        select la.conversation_id, 'assigned'::text as reason, 2::smallint as rank, la.assigned_at as waiting_since,
            la.product_value as product, null::text as lead_name, null::text as contact, '{}'::text[] as missing_fields,
            null::date as appointment_date, null::time as appointment_time
        from public.lead_assignments la
        where la.organization_id = p_organization_id
          and la.status = 'open'
          and la.assigned_at is not null
          and not exists (select 1 from engine_rows e where e.conversation_id = la.conversation_id)
          and (la.assigned_by = 'admin' or not exists (
              select 1 from cw.conversations_current_v2 cv
              where cv.organization_id = p_organization_id
                and cv.chatwoot_conversation_id::text = la.conversation_id
                and cv.labels && array['seguimiento_humano']
          ))
    ),
    all_rows as (
        select * from engine_rows
        union all
        select * from assigned_rows
    )
    select a.conversation_id,
        a.reason,
        a.rank,
        a.waiting_since,
        coalesce(a.product, la.product_value),
        coalesce(a.lead_name, nullif(btrim(cv.nombre_completo), '')),
        coalesce(a.contact, nullif(btrim(cv.celular), ''), nullif(btrim(cv.correo), '')),
        a.missing_fields,
        a.appointment_date, a.appointment_time,
        la.assigned_user_id,
        coalesce(nullif(btrim(up.display_name), ''), up.email),
        (select max(h.replied_at) from public.lead_human_replies h
          where h.organization_id = p_organization_id
            and h.conversation_id = a.conversation_id
            and h.replied_at >= greatest(a.waiting_since, coalesce(la.assigned_at, a.waiting_since))),
        la.assigned_by
    from all_rows a
    left join public.lead_assignments la
      on la.organization_id = p_organization_id
     and la.conversation_id = a.conversation_id
     and la.status = 'open'
    left join public.user_profiles up on up.id = la.assigned_user_id
    left join cw.conversations_current_v2 cv
      on cv.organization_id = p_organization_id
     and cv.chatwoot_conversation_id = case when a.conversation_id ~ '^[0-9]+$' then a.conversation_id::bigint end
    -- Ya salió de la bandeja (cita, venta o enviado al historial) después de entrar: no se repite. Si vuelve a
    -- entrar (otra derivación, o un administrador se lo manda a alguien), la entrada es más nueva y reaparece.
    where not exists (
        select 1 from public.lead_attend_outcomes o
        where o.organization_id = p_organization_id
          and o.conversation_id = a.conversation_id
          and o.created_at >= greatest(a.waiting_since, coalesce(la.assigned_at, a.waiting_since))
    )
      and (v_scope_user is null or la.assigned_user_id = v_scope_user)
    order by a.rank, a.waiting_since asc
    limit greatest(p_limit, 1);
end;
$$;

revoke all on function public.leads_to_attend(uuid, integer, integer) from public, anon;
grant execute on function public.leads_to_attend(uuid, integer, integer) to authenticated, service_role;

-- 6 ---------------------------------------------------------------------------------------------------------
create or replace function public.lead_history(
    p_organization_id uuid,
    p_from timestamptz default null,
    p_to timestamptz default null,
    p_limit integer default 500
)
returns table (
    conversation_id text,
    outcome text,
    outcome_at timestamptz,
    credited_user_id uuid,
    credited_user_name text,
    lead_name text,
    contact text,
    product text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_scope_user uuid;
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.is_organization_member(p_organization_id)
        or public.check_is_platform_admin()) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    v_scope_user := case when public.lead_attend_sees_everything(p_organization_id) then null else auth.uid() end;

    return query
    with latest as (
        select distinct on (o.conversation_id) o.*
        from public.lead_attend_outcomes o
        where o.organization_id = p_organization_id
          and (p_from is null or o.created_at >= p_from)
          and (p_to is null or o.created_at < p_to)
        order by o.conversation_id, o.created_at desc
    )
    select l.conversation_id,
        l.outcome,
        l.created_at,
        l.credited_user_id,
        coalesce(nullif(btrim(up.display_name), ''), up.email),
        coalesce(req.lead_name, nullif(btrim(cv.nombre_completo), '')),
        coalesce(req.contact, nullif(btrim(cv.celular), ''), nullif(btrim(cv.correo), '')),
        coalesce(req.product, la.product_value)
    from latest l
    left join public.user_profiles up on up.id = l.credited_user_id
    left join public.lead_assignments la
      on la.organization_id = p_organization_id and la.conversation_id = l.conversation_id
    left join cw.conversations_current_v2 cv
      on cv.organization_id = p_organization_id
     and cv.chatwoot_conversation_id = case when l.conversation_id ~ '^[0-9]+$' then l.conversation_id::bigint end
    left join lateral (
        select
            (select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = r.id and v.field_key = 'full_name') as lead_name,
            coalesce((select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = r.id and v.field_key = 'phone'),
                (select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = r.id and v.field_key = 'email')) as contact,
            r.state->'captures'->>'producto_interes' as product
        from public.qualification_requests r
        where r.organization_id = p_organization_id and r.conversation_id = l.conversation_id
        order by r.opened_at desc
        limit 1
    ) req on true
    where v_scope_user is null or l.credited_user_id = v_scope_user
    order by l.created_at desc
    limit greatest(p_limit, 1);
end;
$$;

revoke all on function public.lead_history(uuid, timestamptz, timestamptz, integer) from public, anon;
grant execute on function public.lead_history(uuid, timestamptz, timestamptz, integer) to authenticated, service_role;
