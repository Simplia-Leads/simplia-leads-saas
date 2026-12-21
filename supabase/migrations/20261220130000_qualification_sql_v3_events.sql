-- SQL calificado v3: qué salida de «Qué preguntar antes» lo produjo, con qué respuesta y con qué dato (SL-LEGAL-002).
--
-- El motor guarda por qué salida terminaron las preguntas (`qualification_requests.state->'exit'`). De ahí, y del primer
-- dato que el cliente compartió, sale cada SQL. Esta migración solo lo REGISTRA como evidencia: el cobro sigue siendo el
-- de la regla v2 (`run_qualified_leads_metering`, `billing_qualified_leads`) y no se toca.
--
-- `sqlRuleForExit` (src/domain/bre/qualifiedSqlRule.ts) y `public.qualification_sql_rule` son la misma regla: cambia las
-- dos. Reproducible sobre una base vacía: solo objetos nuevos.

-- 1. La evidencia ----------------------------------------------------------------------------------------------------
create table if not exists public.qualification_sql_events (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    project_id uuid references bre.projects(id) on delete set null,
    chatwoot_account_id bigint,
    conversation_id text not null,
    chatwoot_contact_id bigint,
    -- Un SQL por solicitud. Queda nulo si la solicitud se borra (derecho de eliminación del contacto).
    request_id uuid unique references public.qualification_requests(id) on delete set null,
    rule_code text not null check (rule_code in (
        'option_to_booking', 'option_to_team_with_data', 'option_to_team',
        'free_text_to_booking', 'free_text_to_team_with_data', 'free_text_to_team'
    )),
    -- La salida: qué se preguntó, qué respondió el cliente y a dónde llevaba.
    question_key text not null,
    question_text text,
    answer_text text,
    destination text not null check (destination in ('booking', 'team')),
    related_product_name text,
    location_name text,
    exit_snapshot jsonb not null check (jsonb_typeof(exit_snapshot) = 'object'),
    -- Los mensajes de Chatwoot que lo prueban, sin los sufijos internos del motor.
    exit_message_id text,
    first_data_message_id text,
    first_data_field text,
    qualified_at timestamptz not null,
    lead_name text,
    channel text,
    -- `same_open_case`: su caso anterior sigue abierto (reagendar, volver a pasar por las preguntas).
    -- `silent_test`: conversación de prueba de Simplia.
    counts boolean not null,
    skip_reason text check (skip_reason in ('same_open_case', 'silent_test')),
    -- 1.º, 2.º… SQL de este lead. En `same_open_case`, el número del SQL al que pertenece (nulo si es de una cita anterior a la v3).
    lead_sequence integer check (lead_sequence is null or lead_sequence > 0),
    created_at timestamptz not null default now(),
    constraint qualification_sql_events_skip check (counts = (skip_reason is null))
);

create index if not exists qualification_sql_events_period_idx
    on public.qualification_sql_events (organization_id, qualified_at desc);
create index if not exists qualification_sql_events_conversation_idx
    on public.qualification_sql_events (organization_id, conversation_id, qualified_at desc);
create index if not exists qualification_sql_events_contact_idx
    on public.qualification_sql_events (organization_id, chatwoot_contact_id, qualified_at desc)
    where chatwoot_contact_id is not null;

comment on table public.qualification_sql_events is
    'SQL calificado v3: una fila por solicitud cuya salida de «Qué preguntar antes» cumplió la regla. Evidencia de cobro: solo inserción, nunca se purga por antigüedad. La escribe register_qualification_sql.';

alter table public.qualification_sql_events enable row level security;
-- Sin políticas: se lee por funciones con control de rol y solo la escribe register_qualification_sql.
revoke all on table public.qualification_sql_events from anon, authenticated, service_role;
grant select on table public.qualification_sql_events to service_role;

-- La evidencia no se edita. Lo único que cambia una fila es el borrado de su solicitud (o de su proyecto): la llave
-- queda nula y, si fue la solicitud, se van con ella los datos personales.
create or replace function public.protect_qualification_sql_event()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    if old.request_id is not null and new.request_id is null then
        new := old;
        new.request_id := null;
        new.lead_name := null;
        new.answer_text := null;
        new.exit_snapshot := old.exit_snapshot - 'answer';
        return new;
    end if;
    if old.project_id is not null and new.project_id is null then
        new := old;
        new.project_id := null;
        return new;
    end if;
    raise exception 'La evidencia de un SQL calificado no se modifica' using errcode = '42501';
end;
$$;

revoke all on function public.protect_qualification_sql_event() from public, anon, authenticated;

drop trigger if exists protect_qualification_sql_event on public.qualification_sql_events;
create trigger protect_qualification_sql_event
    before update on public.qualification_sql_events
    for each row execute function public.protect_qualification_sql_event();

-- 2. La regla --------------------------------------------------------------------------------------------------------
create or replace function public.qualification_sql_rule(p_exit jsonb, p_has_datum boolean)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
    select case
        when p_exit is null or coalesce(p_exit ->> 'kind', '') not in ('option', 'completion') then null
        when p_exit ->> 'outcome' = 'qualify' then
            case when p_has_datum then f.origin || '_to_booking' end
        when p_exit ->> 'outcome' = 'handoff' and p_exit -> 'collectData' = 'true'::jsonb then
            case when p_has_datum then f.origin || '_to_team_with_data' end
        when p_exit ->> 'outcome' = 'handoff' then f.origin || '_to_team'
    end
    from (select case when p_exit ->> 'kind' = 'option' then 'option' else 'free_text' end as origin) f;
$$;

revoke all on function public.qualification_sql_rule(jsonb, boolean) from public, anon, authenticated;
grant execute on function public.qualification_sql_rule(jsonb, boolean) to service_role;

-- 3. ¿El caso anterior del lead sigue abierto? ------------------------------------------------------------------------
-- Cerrado = la cita o reunión de ese caso ya pasó, o el equipo lo resolvió y salió de «Leads por atender». Cualquier
-- duda es «abierto», que es a favor del negocio: no se le cuenta otra vez.
create or replace function public.qualification_sql_case_open(
    p_organization_id uuid,
    p_project_id uuid,
    p_conversation_ids text[],
    p_contact_id bigint,
    p_since timestamptz,
    p_at timestamptz
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_timezone text;
begin
    if coalesce(auth.role(), 'service_role') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    -- Tiene una cita o reunión por delante: lo que haga ahora es reagendarla, aunque la haya reservado antes de la v3.
    if exists (
        select 1 from public.scheduled_appointments a
         where a.organization_id = p_organization_id
           and (a.conversation_id = any (p_conversation_ids) or a.contact_id = p_contact_id::text)
           and a.status <> 'cancelled'
           and a.created_at < p_at
           and ((a.appointment_date + a.appointment_time) at time zone public.billing_safe_timezone(
                coalesce(nullif(a.business_timezone, ''), a.appointment_timezone))) > p_at
    ) then
        return true;
    end if;
    if p_since is null then
        return false;
    end if;

    select public.billing_safe_timezone(ac.timezone) into v_timezone
      from bre.agenda_configs ac where ac.project_id = p_project_id limit 1;
    -- Una persona le agendó una cita que todavía no llega.
    if exists (
        select 1 from public.lead_history_entries e
         where e.organization_id = p_organization_id
           and (e.conversation_id = any (p_conversation_ids) or e.chatwoot_contact_id = p_contact_id)
           and e.exit_label = 'cita_agendada_humano'
           and e.closed_at > p_since
           and e.event_date >= (p_at at time zone coalesce(v_timezone, 'UTC'))::date
    ) then
        return true;
    end if;

    return not (
        exists (
            select 1 from public.scheduled_appointments a
             where a.organization_id = p_organization_id
               and (a.conversation_id = any (p_conversation_ids) or a.contact_id = p_contact_id::text)
               and a.status <> 'cancelled'
               and a.created_at >= p_since
        )
        -- Si volvió porque el cliente escribió otra vez (`returned_by` nulo), el caso anterior igual quedó cerrado. Si lo
        -- devolvió una persona, no estaba resuelto.
        or exists (
            select 1 from public.lead_history_entries e
             where e.organization_id = p_organization_id
               and (e.conversation_id = any (p_conversation_ids) or e.chatwoot_contact_id = p_contact_id)
               and e.closed_at > p_since and e.closed_at <= p_at
               and (e.returned_at is null or e.returned_by is null or e.returned_at >= p_at)
        )
        -- La pantalla anterior todavía escribe aquí. Una asignación más nueva significa que el lead volvió.
        or exists (
            select 1 from public.lead_attend_outcomes o
             where o.organization_id = p_organization_id
               and o.conversation_id = any (p_conversation_ids)
               and o.created_at > p_since and o.created_at <= p_at
               and not exists (
                   select 1 from public.lead_assignments la
                    where la.organization_id = o.organization_id and la.conversation_id = o.conversation_id
                      and la.status = 'open' and la.assigned_at > o.created_at and la.assigned_at < p_at
               )
               and not exists (
                   select 1 from public.lead_history_entries e
                    where e.organization_id = o.organization_id and e.conversation_id = o.conversation_id
                      and e.closed_at >= o.created_at
               )
        )
    );
end;
$$;

revoke all on function public.qualification_sql_case_open(uuid, uuid, text[], bigint, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.qualification_sql_case_open(uuid, uuid, text[], bigint, timestamptz, timestamptz) to service_role;

-- 4. Registrar --------------------------------------------------------------------------------------------------------
-- Idempotente: la solicitud que ya tiene su SQL devuelve ese. Los dos disparadores la llaman, y se puede volver a llamar
-- a mano para una solicitud que falló.
create or replace function public.register_qualification_sql(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_request public.qualification_requests%rowtype;
    v_event public.qualification_sql_events%rowtype;
    v_prior public.qualification_sql_events%rowtype;
    v_datum record;
    v_conversation cw.conversations_current_v2%rowtype;
    v_exit jsonb;
    v_rule text;
    v_exit_at timestamptz;
    v_qualified_at timestamptz;
    v_conversation_ids text[];
    v_skip text;
begin
    if coalesce(auth.role(), 'service_role') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    select * into v_request from public.qualification_requests where id = p_request_id;
    if not found or v_request.state is null or jsonb_typeof(v_request.state -> 'exit') is distinct from 'object' then
        return jsonb_build_object('registered', false, 'reason', 'no_exit');
    end if;

    -- El dato y la salida pueden llegar en dos transacciones a la vez: sin este candado ninguna vería a la otra.
    perform pg_advisory_xact_lock(hashtextextended(
        'qualification_sql:' || v_request.organization_id::text || ':' || v_request.conversation_id, 0));
    select * into v_event from public.qualification_sql_events where request_id = p_request_id;
    if found then
        return jsonb_build_object('registered', true, 'duplicate', true, 'id', v_event.id,
            'rule_code', v_event.rule_code, 'counts', v_event.counts, 'skip_reason', v_event.skip_reason);
    end if;
    select * into v_request from public.qualification_requests where id = p_request_id;
    v_exit := v_request.state -> 'exit';

    -- El primer dato que compartió, también si fue antes de las preguntas o en una solicitud anterior (copiado). Las
    -- claves con «_» son internas; el número del canal y lo que anota el equipo no lo compartió el cliente.
    select v.field_key, v.source_message_id, v.received_at into v_datum
      from public.lead_request_values v
     where v.request_id = p_request_id
       and left(v.field_key, 1) <> '_'
       and v.source in ('chat', 'secure_link')
       and nullif(btrim(v.field_value #>> '{}'), '') is not null
     order by v.received_at, v.field_key
     limit 1;

    v_rule := public.qualification_sql_rule(v_exit, v_datum.field_key is not null);
    if v_rule is null then
        return jsonb_build_object('registered', false, 'reason', 'rule_not_met');
    end if;

    v_exit_at := least(coalesce(nullif(v_exit ->> 'at', '')::timestamptz, now()), now());
    v_qualified_at := case when v_rule in ('option_to_team', 'free_text_to_team') then v_exit_at
        else least(greatest(v_exit_at, v_datum.received_at), now()) end;

    if v_request.conversation_id ~ '^-?[0-9]{1,18}$' then
        select * into v_conversation from cw.conversations_current_v2 c
         where c.organization_id = v_request.organization_id
           and c.chatwoot_conversation_id = v_request.conversation_id::bigint
         limit 1;
    end if;
    v_conversation_ids := array[v_request.conversation_id];
    if v_conversation.chatwoot_contact_id is not null then
        perform pg_advisory_xact_lock(hashtextextended(
            'qualification_sql_contact:' || v_request.organization_id::text || ':' || v_conversation.chatwoot_contact_id, 0));
        select v_conversation_ids || coalesce(array_agg(c.chatwoot_conversation_id::text), '{}') into v_conversation_ids
          from cw.conversations_current_v2 c
         where c.organization_id = v_request.organization_id
           and c.chatwoot_contact_id = v_conversation.chatwoot_contact_id;
    end if;

    select * into v_prior from public.qualification_sql_events e
     where e.organization_id = v_request.organization_id
       and e.counts
       and (e.conversation_id = any (v_conversation_ids) or e.chatwoot_contact_id = v_conversation.chatwoot_contact_id)
     order by e.qualified_at desc, e.created_at desc
     limit 1;

    v_skip := case
        when lower(btrim(coalesce(v_conversation.contact_custom_attributes ->> 'simplia_prueba', ''))) = 'silenciosa'
            then 'silent_test'
        when public.qualification_sql_case_open(v_request.organization_id, v_request.project_id, v_conversation_ids,
            v_conversation.chatwoot_contact_id, v_prior.qualified_at, v_exit_at) then 'same_open_case'
    end;

    insert into public.qualification_sql_events (
        organization_id, project_id, chatwoot_account_id, conversation_id, chatwoot_contact_id, request_id, rule_code,
        question_key, question_text, answer_text, destination, related_product_name, location_name, exit_snapshot,
        exit_message_id, first_data_message_id, first_data_field, qualified_at, lead_name, channel, counts, skip_reason,
        lead_sequence
    ) values (
        v_request.organization_id, v_request.project_id,
        coalesce(v_conversation.chatwoot_account_id, (select oca.chatwoot_account_id
            from public.organization_chatwoot_accounts oca where oca.organization_id = v_request.organization_id limit 1)),
        v_request.conversation_id, v_conversation.chatwoot_contact_id, p_request_id, v_rule,
        coalesce(v_exit ->> 'nodeKey', ''),
        (select q ->> 'question' from jsonb_array_elements(
            case when jsonb_typeof(v_request.tree_snapshot -> 'questions') = 'array'
                then v_request.tree_snapshot -> 'questions' else '[]'::jsonb end) q
          where q ->> 'nodeKey' = v_exit ->> 'nodeKey' limit 1),
        nullif(btrim(v_exit ->> 'answer'), ''),
        case when v_exit ->> 'outcome' = 'qualify' then 'booking' else 'team' end,
        nullif(btrim(v_exit ->> 'relatedProductName'), ''),
        nullif(btrim(v_exit #>> '{location,name}'), ''),
        v_exit,
        nullif(btrim(v_exit ->> 'messageId'), ''),
        nullif(regexp_replace(coalesce(v_datum.source_message_id, ''), '(#|:start).*$', ''), ''),
        v_datum.field_key,
        v_qualified_at,
        coalesce(
            (select nullif(btrim(v.field_value #>> '{}'), '') from public.lead_request_values v
              where v.request_id = p_request_id and v.field_key in ('full_name', 'full_name_partial')
              order by v.field_key limit 1),
            nullif(btrim(v_conversation.nombre_completo), '')),
        coalesce(nullif(btrim(v_conversation.canal), ''), nullif(btrim(v_conversation.channel_type), '')),
        v_skip is null, v_skip,
        case when v_skip is null then coalesce(v_prior.lead_sequence, 0) + 1
             when v_skip = 'same_open_case' then v_prior.lead_sequence end
    )
    on conflict (request_id) do nothing
    returning * into v_event;
    return jsonb_build_object('registered', v_event.id is not null, 'id', v_event.id, 'rule_code', v_rule,
        'counts', v_event.counts, 'skip_reason', v_event.skip_reason);
end;
$$;

revoke all on function public.register_qualification_sql(uuid) from public, anon, authenticated;
grant execute on function public.register_qualification_sql(uuid) to service_role;

-- 5. Los disparadores --------------------------------------------------------------------------------------------------
-- Corren dentro del turno del cliente: un fallo aquí se registra y el turno sigue.
create or replace function public.register_qualification_sql_on_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_request_id uuid;
    v_error text;
begin
    if tg_table_name = 'qualification_requests' then
        v_request_id := new.id;
    else
        v_request_id := new.request_id;
    end if;
    perform public.register_qualification_sql(v_request_id);
    return null;
exception when others then
    v_error := sqlerrm;
    raise warning 'register_qualification_sql(%) falló: %', v_request_id, v_error;
    begin
        insert into public.qualification_runtime_alerts (organization_id, project_id, conversation_id, code)
        select r.organization_id, r.project_id, r.conversation_id, 'sql_register_failed'
          from public.qualification_requests r where r.id = v_request_id;
    exception when others then
        raise warning 'No se pudo registrar el fallo de register_qualification_sql(%): %', v_request_id, sqlerrm;
    end;
    return null;
end;
$$;

revoke all on function public.register_qualification_sql_on_change() from public, anon, authenticated;

drop trigger if exists register_qualification_sql_on_exit on public.qualification_requests;
create trigger register_qualification_sql_on_exit
    after insert or update of state, status on public.qualification_requests
    for each row when (new.state ? 'exit')
    execute function public.register_qualification_sql_on_change();

drop trigger if exists register_qualification_sql_on_datum on public.lead_request_values;
create trigger register_qualification_sql_on_datum
    after insert or update of field_value on public.lead_request_values
    for each row when (left(new.field_key, 1) <> '_')
    execute function public.register_qualification_sql_on_change();
