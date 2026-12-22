-- Objetar un SQL calificado: ida y vuelta, una sola vez (SL-LEGAL-002 §9).
--
-- Decisión del dueño (2026-12-22): el negocio abre «SQLs calificados», elige el SQL que cree que no debió cobrarse y
-- pulsa «Objetar». Escribe por qué. Eso crea un ticket de soporte con su SLA, visible en /admin → Soporte. Simplia
-- responde UNA vez: acepta la objeción, y entonces ese SQL sale de «SQLs calificados» y deja de contar en la
-- facturación; o no la acepta, y entonces escribe el motivo, que el negocio ve en esa misma pantalla.
--
-- **Es ida y vuelta, no una conversación**: una objeción por SQL (llave primaria sobre el cobro), el motivo se escribe
-- una vez y la respuesta también. Resuelta, no se puede volver a objetar ese SQL ni seguir escribiendo.
--
-- Cómo sale del cobro sin romper los 19 lectores que cuentan filas de `billing_qualified_leads`: se BORRA la fila de
-- cobro y su decisión queda en `objected`. Es el patrón que ya usa el proyecto (CLAUDE.md, «Datos»): la decisión
-- impide que la medición la vuelva a crear en la siguiente pasada. La objeción misma conserva la evidencia —quién,
-- cuándo, por qué y qué respondió Simplia— y no se purga nunca por antigüedad.
--
-- Reproducible sobre una base vacía: solo objetos nuevos y `alter` sobre lo que ya existe.

-- 1. Las decisiones admiten «objetado» --------------------------------------------------------------------------------
-- Sin este valor, aceptar una objeción tendría que borrar la decisión, y la medición volvería a crear el cobro.
alter table public.billing_appointment_decisions drop constraint if exists billing_appointment_decisions_decision_check;
alter table public.billing_appointment_decisions
    add constraint billing_appointment_decisions_decision_check
    check (decision in ('billed', 'rescheduled', 'already_counted', 'objected'));

alter table public.billing_sql_decisions drop constraint if exists billing_sql_decisions_decision_check;
alter table public.billing_sql_decisions
    add constraint billing_sql_decisions_decision_check
    check (decision in ('billed', 'trial', 'already_counted', 'objected'));

-- 2. La objeción -------------------------------------------------------------------------------------------------------
create table if not exists public.qualified_sql_objections (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    -- El cobro objetado. No es una llave foránea: aceptar la objeción BORRA esa fila y la objeción tiene que sobrevivir
    -- como evidencia de por qué dejó de cobrarse.
    qualified_lead_id bigint not null,
    chatwoot_conversation_id bigint not null,
    qualified_at timestamptz not null,
    rule_source text not null,
    sql_event_id uuid,
    appointment_id uuid,
    reason text not null check (char_length(btrim(reason)) between 10 and 2000),
    status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
    resolution_note text,
    support_ticket_id uuid references public.support_tickets(id) on delete set null,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    resolved_by uuid references auth.users(id) on delete set null,
    resolved_at timestamptz,
    -- Una objeción por SQL: ida y vuelta, nunca una conversación.
    unique (organization_id, qualified_lead_id),
    constraint qualified_sql_objections_resolution check (
        (status = 'pending' and resolution_note is null and resolved_at is null)
        or (status <> 'pending' and char_length(btrim(coalesce(resolution_note, ''))) >= 10 and resolved_at is not null)
    )
);

comment on table public.qualified_sql_objections is
    'SL-LEGAL-002 §9: el negocio objeta un SQL cobrado y Simplia responde una sola vez. Evidencia de cobro: solo
     inserción y actualización de la resolución, nunca se purga por antigüedad.';

create index if not exists qualified_sql_objections_org_status_idx
    on public.qualified_sql_objections (organization_id, status, created_at desc);
create index if not exists qualified_sql_objections_pending_idx
    on public.qualified_sql_objections (created_at) where status = 'pending';

alter table public.qualified_sql_objections enable row level security;
revoke all on table public.qualified_sql_objections from anon, authenticated;
-- El negocio no lee ni escribe esta tabla por PostgREST: todo pasa por las funciones de abajo, que comprueban el rol.
grant all on table public.qualified_sql_objections to service_role;

-- 3. El negocio objeta -------------------------------------------------------------------------------------------------
-- Quien puede ver «SQLs calificados» puede objetar: propietario y administrador del negocio (los mismos roles que
-- `qualified_leads_evidence`). El ticket de soporte lo crea después la Edge Function, que sabe calcular el SLA.
create or replace function public.submit_qualified_sql_objection(
    p_organization_id uuid,
    p_qualified_lead_id bigint,
    p_reason text
)
returns public.qualified_sql_objections
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
    v_lead public.billing_qualified_leads;
    v_row public.qualified_sql_objections;
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.check_is_platform_admin()
        or public.has_organization_role(
            p_organization_id,
            array['company_owner', 'company_admin']::public.app_role[]
        )) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    select * into v_lead
      from public.billing_qualified_leads
     where id = p_qualified_lead_id and organization_id = p_organization_id;
    if not found then
        raise exception 'Ese SQL no existe o ya no se esta cobrando.' using errcode = 'P0002';
    end if;
    -- La regla v1 («primera vez interesado») no tiene tabla de decisiones: quitar su cobro obligaria a borrar su
    -- evento de etiqueta, que es evidencia de otro periodo ya cerrado. Sus 206 filas no se tocan (CLAUDE.md).
    if v_lead.rule_source not in ('bot_booking', 'qualified_sql') then
        raise exception 'Ese SQL es de la regla anterior y su periodo ya cerro: no se puede objetar desde la app.'
            using errcode = '22023';
    end if;

    insert into public.qualified_sql_objections (
        organization_id, qualified_lead_id, chatwoot_conversation_id, qualified_at, rule_source,
        sql_event_id, appointment_id, reason, created_by
    ) values (
        p_organization_id, v_lead.id, v_lead.chatwoot_conversation_id, v_lead.first_qualified_at, v_lead.rule_source,
        v_lead.sql_event_id, v_lead.appointment_id, btrim(p_reason), auth.uid()
    )
    returning * into v_row;

    return v_row;
exception
    when unique_violation then
        raise exception 'Ese SQL ya tiene una objecion.' using errcode = '23505';
end;
$$;

revoke all on function public.submit_qualified_sql_objection(uuid, bigint, text) from public, anon;
grant execute on function public.submit_qualified_sql_objection(uuid, bigint, text) to authenticated, service_role;

comment on function public.submit_qualified_sql_objection(uuid, bigint, text) is
    'SL-LEGAL-002 seccion 9: el negocio objeta un SQL cobrado, una sola vez por SQL. No cambia el cobro: eso lo hace
     resolve_qualified_sql_objection si Simplia la acepta.';

-- 4. Simplia responde, una sola vez ------------------------------------------------------------------------------------
-- Aceptar quita el cobro y deja su decision en `objected`, asi la medicion no lo vuelve a crear. No aceptar solo guarda
-- el motivo. En los dos casos la objecion queda resuelta y no admite nada mas.
create or replace function public.resolve_qualified_sql_objection(
    p_objection_id uuid,
    p_accept boolean,
    p_note text,
    p_actor_user_id uuid
)
returns public.qualified_sql_objections
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
    v_row public.qualified_sql_objections;
begin
    if not (coalesce(auth.role(), '') = 'service_role' or public.check_is_platform_admin()) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    if char_length(btrim(coalesce(p_note, ''))) < 10 then
        raise exception 'Escribe el motivo de la respuesta (al menos 10 caracteres).' using errcode = '22023';
    end if;

    select * into v_row from public.qualified_sql_objections where id = p_objection_id for update;
    if not found then
        raise exception 'Esa objecion no existe.' using errcode = 'P0002';
    end if;
    if v_row.status <> 'pending' then
        raise exception 'Esa objecion ya fue respondida.' using errcode = '23505';
    end if;

    if p_accept then
        -- El cobro sale de «SQLs calificados» y su decision impide que la medicion lo vuelva a crear.
        delete from public.billing_qualified_leads
         where id = v_row.qualified_lead_id and organization_id = v_row.organization_id;
        if v_row.sql_event_id is not null then
            update public.billing_sql_decisions
               set decision = 'objected', related_billing_id = null,
                   evidence = evidence || jsonb_build_object('objection_id', v_row.id)
             where sql_event_id = v_row.sql_event_id;
        end if;
        if v_row.appointment_id is not null then
            update public.billing_appointment_decisions
               set decision = 'objected', related_billing_id = null,
                   evidence = evidence || jsonb_build_object('objection_id', v_row.id)
             where appointment_id = v_row.appointment_id;
        end if;
    end if;

    update public.qualified_sql_objections
       set status = case when p_accept then 'accepted' else 'rejected' end,
           resolution_note = btrim(p_note),
           resolved_by = coalesce(p_actor_user_id, auth.uid()),
           resolved_at = now()
     where id = p_objection_id
    returning * into v_row;

    return v_row;
end;
$$;

-- Solo `support-api` la llama, con el administrador de Simplia ya verificado: un cliente PostgREST con
-- `service_role` no resuelve `auth.uid()`, por eso el actor viaja como argumento (CLAUDE.md).
revoke all on function public.resolve_qualified_sql_objection(uuid, boolean, text, uuid) from public, anon, authenticated;
grant execute on function public.resolve_qualified_sql_objection(uuid, boolean, text, uuid) to service_role;

comment on function public.resolve_qualified_sql_objection(uuid, boolean, text, uuid) is
    'SL-LEGAL-002 seccion 9: Simplia acepta la objecion (el SQL sale del cobro) o no la acepta (queda el motivo). Una
     sola vez: una objecion ya respondida no vuelve a abrirse.';

-- 5. La evidencia enseña la objeción -----------------------------------------------------------------------------------
-- `qualified_leads_evidence` gana el id del cobro —sin el, la pantalla no sabria que fila objetar— y el estado de su
-- objecion con la respuesta de Simplia, que es lo que el negocio lee cuando vuelve a entrar. Cambiar las columnas de
-- salida obliga a borrar la funcion antes: `create or replace` no puede cambiar su firma.
drop function if exists public.qualified_leads_evidence(uuid, timestamptz, timestamptz);

create or replace function public.qualified_leads_evidence(
    p_organization_id uuid,
    p_from timestamptz,
    p_to timestamptz
)
returns table (
    billed boolean,
    rule_source text,
    decision text,
    qualified_at timestamptz,
    conversation_id bigint,
    appointment_id uuid,
    related_appointment_id uuid,
    appointment_date date,
    appointment_time text,
    appointment_timezone text,
    appointment_status text,
    product text,
    agency text,
    lead_name text,
    legacy_reason text,
    message_content text,
    message_at timestamptz,
    label_timeline jsonb,
    qualified_lead_id bigint,
    objection_status text,
    objection_reason text,
    objection_note text,
    objection_at timestamptz,
    sql_event_id uuid,
    rule_code text,
    destination text,
    question_text text,
    answer_text text,
    lead_sequence integer,
    highlight_message_ids jsonb
)
language plpgsql
stable
security definer
set search_path = public, cw, pg_catalog
as $$
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.check_is_platform_admin()
        or public.has_organization_role(
            p_organization_id,
            array['company_owner', 'company_admin']::public.app_role[]
        )) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    return query
    with entries as (
        -- Lo cobrado, con cualquiera de las tres reglas.
        select true as billed, b.rule_source,
               case b.rule_source
                   when 'bot_booking' then 'billed'
                   when 'qualified_sql' then 'qualified_sql'
                   else 'legacy'
               end as decision,
               b.first_qualified_at as qualified_at, b.chatwoot_conversation_id as conversation_id,
               b.appointment_id, null::uuid as related_appointment_id, b.evidence, b.sql_event_id,
               b.id as qualified_lead_id
        from public.billing_qualified_leads b
        where b.organization_id = p_organization_id
          and b.first_qualified_at >= p_from and b.first_qualified_at < p_to
        union all
        -- Citas del asistente que no cobraron (regla v2).
        select false, null::text, d.decision, d.booked_at, d.chatwoot_conversation_id,
               d.appointment_id, d.related_appointment_id, d.evidence, null::uuid, null::bigint
        from public.billing_appointment_decisions d
        where d.organization_id = p_organization_id
          and d.decision <> 'billed'
          and d.booked_at >= p_from and d.booked_at < p_to
        union all
        -- SQL calificados que no cobraron (regla v3): prueba gratuita o el mismo caso ya cobrado.
        select false, null::text, 'sql_' || s.decision, s.qualified_at, s.chatwoot_conversation_id,
               null::uuid, null::uuid, s.evidence, s.sql_event_id, null::bigint
        from public.billing_sql_decisions s
        where s.organization_id = p_organization_id
          and s.decision <> 'billed'
          and s.qualified_at >= p_from and s.qualified_at < p_to
    )
    select e.billed, e.rule_source, e.decision, e.qualified_at, e.conversation_id,
           e.appointment_id, e.related_appointment_id,
           coalesce(a.appointment_date, nullif(e.evidence ->> 'appointment_date', '')::date),
           coalesce(to_char(a.appointment_time, 'HH24:MI'), e.evidence ->> 'appointment_time'),
           coalesce(nullif(a.business_timezone, ''), e.evidence ->> 'timezone'),
           coalesce(a.status, e.evidence ->> 'status'),
           coalesce(a.product, e.evidence ->> 'product', ev.related_product_name),
           coalesce(a.agency, e.evidence ->> 'agency', ev.location_name),
           coalesce(nullif(btrim(contact.name), ''), nullif(btrim(c.nombre_completo), ''),
                    nullif(btrim(a.full_name), ''), nullif(btrim(ev.lead_name), '')),
           reason.sql_reason,
           msg.content,
           msg.created_at_chatwoot,
           tl.timeline,
           e.qualified_lead_id,
           obj.status, obj.reason, obj.resolution_note, obj.resolved_at,
           e.sql_event_id,
           coalesce(ev.rule_code, e.evidence ->> 'rule_code'),
           coalesce(ev.destination, e.evidence ->> 'destination'),
           ev.question_text,
           ev.answer_text,
           coalesce(ev.lead_sequence, nullif(e.evidence ->> 'lead_sequence', '')::integer),
           -- Los mensajes de Chatwoot que calificaron a este lead: el que eligió la opción y el del primer dato.
           coalesce((select jsonb_agg(distinct id) from unnest(array[ev.exit_message_id, ev.first_data_message_id]) id
                      where nullif(btrim(id), '') is not null), '[]'::jsonb)
    from entries e
    left join public.qualified_sql_objections obj
           on obj.organization_id = p_organization_id and obj.qualified_lead_id = e.qualified_lead_id
    left join public.qualification_sql_events ev on ev.id = e.sql_event_id
    left join public.scheduled_appointments a on a.id = e.appointment_id
    left join cw.conversations_current_v2 c
        on c.organization_id = p_organization_id and c.chatwoot_conversation_id = e.conversation_id
    left join cw.contacts_current_v2 contact
        on contact.organization_id = p_organization_id and contact.chatwoot_contact_id = c.chatwoot_contact_id
    left join lateral (
        select s.sql_reason
        from public.lead_sql_classifications s
        where e.rule_source = 'legacy_label'
          and s.organization_id = p_organization_id
          and s.conversation_id = e.conversation_id::text
          and s.sql_status
        order by s.qualified_at
        limit 1
    ) reason on true
    left join lateral (
        select m.content, m.created_at_chatwoot
        from cw.messages_v2 m
        where m.organization_id = p_organization_id
          and m.chatwoot_conversation_id = e.conversation_id
          and m.message_direction = 'outgoing'
          and coalesce(m.is_private, false) = false
          and m.created_at_chatwoot between e.qualified_at - interval '15 minutes' and e.qualified_at + interval '15 minutes'
        order by abs(extract(epoch from m.created_at_chatwoot - e.qualified_at))
        limit 1
    ) msg on true
    left join lateral (
        select coalesce(jsonb_agg(jsonb_build_object(
                   'at', t.occurred_at,
                   'before', coalesce(t.previous_labels, '{}'::text[]),
                   'after', coalesce(t.next_labels, '{}'::text[]),
                   'source', t.event_source
               ) order by t.occurred_at), '[]'::jsonb) as timeline
        from (
            select ev2.occurred_at, ev2.previous_labels, ev2.next_labels, ev2.event_source
            from cw.conversation_label_events_v2 ev2
            where ev2.organization_id = p_organization_id
              and ev2.chatwoot_conversation_id = e.conversation_id
              and ev2.occurred_at <= e.qualified_at + interval '30 minutes'
            order by ev2.occurred_at desc
            limit 8
        ) t
    ) tl on true
    order by e.qualified_at desc;
end;
$$;

comment on function public.qualified_leads_evidence(uuid, timestamptz, timestamptz) is
    'Una fila por SQL del periodo, cobrado o no, con su evidencia, el id del cobro para poder objetarlo y el estado de
     su objecion (SL-LEGAL-002 seccion 9).';

-- 6. La bandeja de Simplia ---------------------------------------------------------------------------------------------
-- Las objeciones pendientes de todos los negocios, para el modulo de Soporte. Solo Simplia.
create or replace function public.pending_qualified_sql_objections()
returns table (
    id uuid,
    organization_id uuid,
    organization_name text,
    qualified_lead_id bigint,
    conversation_id bigint,
    qualified_at timestamptz,
    rule_source text,
    reason text,
    created_at timestamptz,
    support_ticket_id uuid,
    ticket_number text,
    lead_name text
)
language sql
stable
security definer
set search_path = public, cw, pg_catalog
as $$
    select o.id, o.organization_id, org.name, o.qualified_lead_id, o.chatwoot_conversation_id, o.qualified_at,
           o.rule_source, o.reason, o.created_at, o.support_ticket_id, t.ticket_number,
           nullif(btrim(c.nombre_completo), '')
      from public.qualified_sql_objections o
      join public.organizations org on org.id = o.organization_id
      left join public.support_tickets t on t.id = o.support_ticket_id
      left join cw.conversations_current_v2 c
             on c.organization_id = o.organization_id and c.chatwoot_conversation_id = o.chatwoot_conversation_id
     where o.status = 'pending'
       and (coalesce(auth.role(), '') = 'service_role' or public.check_is_platform_admin())
     order by o.created_at;
$$;

revoke all on function public.pending_qualified_sql_objections() from public, anon, authenticated;
grant execute on function public.pending_qualified_sql_objections() to service_role;

comment on function public.pending_qualified_sql_objections() is
    'Objeciones de SQL sin responder, para /admin → Soporte. Vacia para quien no es Simplia: el guard va en el where,
     porque una funcion `sql` no puede lanzar.';
