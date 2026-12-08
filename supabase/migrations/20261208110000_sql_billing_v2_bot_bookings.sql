-- SQL calificado v2 (decisión del dueño, 2026-12-08; docs/ajustes/DEFINICION_OPERATIVA_SQL_v2.0.md).
--
-- Un SQL es cada cita o reunión que el ASISTENTE deja guardada (public.scheduled_appointments, que solo inserta n8n;
-- en prueba gratuita no hay fila, TRIAL_PERSIST_GATE). Se cobra la calificación efectiva hecha con IA. Ya no son SQL
-- «interesado», «tiene_dudas», «gestion_humana», una cita o venta registrada por una persona, ni la venta manual.
--
--   * Varias citas de la misma conversación cuentan cada una.
--   * Reagendar no cobra otra vez (P-1): una cita hecha mientras la fecha de una reserva anterior de la misma
--     conversación todavía no llegaba (cambio de hora, o cancelar y volver a agendar) queda «rescheduled».
--   * Sin doble cobro en el período abierto al corte: la primera cita posterior al corte de una conversación que ya
--     se cobró como «interesado» en el mismo período queda «already_counted».
--   * Cada cita se decide UNA vez (billing_appointment_decisions): una cita no cobrada no se cobra después al
--     cambiar de período, y la decisión queda como evidencia de por qué no cobró.
--
-- Las 206 filas «legacy_label» se conservan intactas (evidencia de cobro, nunca se purgan). La regla anterior solo
-- termina de medir lo que pasó antes del corte.
--
-- Se quita «Marcar SQL» (regla alternativa, sin ningún corte creado en producción): funciones
-- record_human_qualification y record_qualification_billing_event, la llamada en confirm_qualification_booking y las
-- tablas vacías qualification_billing_cutovers y qualification_human_reasons. qualification_billing_events tiene 77
-- eventos que nunca cobraron: se conserva congelada, sin escritores. billing_qualified_leads.qualification_event_id
-- se conserva (null en todas las filas) porque purge_contact_data todavía la escribe.

-- 1. El corte ------------------------------------------------------------------------------------------------------
insert into public.billing_settings (key, value, is_public, updated_at)
values ('sql_rule', jsonb_build_object(
    'version', 2,
    'effective_at', now(),
    'definition', 'Cada cita o reunión agendada por el asistente de IA'
), false, now())
on conflict (key) do nothing;

-- 2. El libro de SQL acepta una fila por cita ------------------------------------------------------------------------
alter table public.billing_qualified_leads
    add column if not exists appointment_id uuid,
    add column if not exists evidence jsonb not null default '{}'::jsonb;

comment on column public.billing_qualified_leads.appointment_id is
    'Cita del asistente que generó el SQL (regla v2). Sin FK a propósito: la fila es evidencia de cobro y sobrevive al borrado de la cita; evidence guarda su copia.';
comment on column public.billing_qualified_leads.evidence is
    'Copia de la cita al cobrarla (fecha, hora, huso, estado, producto, sede, proyecto). Sin datos personales: el nombre se lee de la conversación.';
comment on column public.billing_qualified_leads.qualification_event_id is
    'Sin uso desde 2026-12-08 (se quitó «Marcar SQL»). Se conserva porque purge_contact_data la pone en null.';

alter table public.billing_qualified_leads
    drop constraint if exists billing_qualified_leads_organization_id_chatwoot_conversati_key;
create unique index if not exists billing_qualified_leads_legacy_conversation_key
    on public.billing_qualified_leads (organization_id, chatwoot_conversation_id)
    where rule_source = 'legacy_label';
create unique index if not exists billing_qualified_leads_appointment_key
    on public.billing_qualified_leads (appointment_id)
    where appointment_id is not null;

alter table public.billing_qualified_leads drop constraint if exists billing_qualified_leads_rule_source_check;
alter table public.billing_qualified_leads
    add constraint billing_qualified_leads_rule_source_check
    check (rule_source = any (array['legacy_label'::text, 'bot_booking'::text]));
alter table public.billing_qualified_leads drop constraint if exists billing_qualified_leads_bot_booking_has_appointment;
alter table public.billing_qualified_leads
    add constraint billing_qualified_leads_bot_booking_has_appointment
    check (rule_source <> 'bot_booking' or appointment_id is not null);

-- 3. Una decisión por cita -------------------------------------------------------------------------------------------
create table if not exists public.billing_appointment_decisions (
    appointment_id uuid primary key,
    organization_id uuid not null references public.organizations(id) on delete cascade,
    chatwoot_conversation_id bigint not null,
    booked_at timestamptz not null,
    decision text not null check (decision in ('billed', 'rescheduled', 'already_counted')),
    related_appointment_id uuid,
    related_billing_id bigint,
    evidence jsonb not null default '{}'::jsonb,
    decided_at timestamptz not null default now()
);

comment on table public.billing_appointment_decisions is
    'Cada cita del asistente posterior al corte del SQL v2, decidida una sola vez: billed (cobró), rescheduled (reagendó una reserva cuya fecha no había llegado) o already_counted (la conversación ya se cobró como «interesado» en el mismo período). Evidencia de cobro: nunca se purga por edad.';

create index if not exists billing_appointment_decisions_org_booked_idx
    on public.billing_appointment_decisions (organization_id, booked_at);
create index if not exists billing_appointment_decisions_org_conversation_idx
    on public.billing_appointment_decisions (organization_id, chatwoot_conversation_id);

alter table public.billing_appointment_decisions enable row level security;
revoke all on table public.billing_appointment_decisions from anon, authenticated;
grant all on table public.billing_appointment_decisions to service_role;

-- 4. Huso seguro para comparar la fecha de una cita -------------------------------------------------------------------
create or replace function public.billing_safe_timezone(p_timezone text)
returns text
language sql
stable
set search_path = pg_catalog
as $$
    select coalesce(
        (select tz.name from pg_catalog.pg_timezone_names tz where tz.name = nullif(btrim(p_timezone), '') limit 1),
        'UTC'
    );
$$;

revoke all on function public.billing_safe_timezone(text) from public, anon, authenticated;
grant execute on function public.billing_safe_timezone(text) to service_role;

-- 5. La medición -----------------------------------------------------------------------------------------------------
create or replace function public.run_qualified_leads_metering()
returns integer
language plpgsql
security definer
set search_path = public, cw, pg_catalog
as $$
declare
    v_effective timestamptz;
    v_inserted integer := 0;
    v_rows integer;
    v_prior_id uuid;
    v_legacy_id bigint;
    v_billing_id bigint;
    v_period_start timestamptz;
    v_evidence jsonb;
    r record;
begin
    perform pg_advisory_xact_lock(pg_catalog.hashtext('public.run_qualified_leads_metering'));

    select nullif(value ->> 'effective_at', '')::timestamptz
      into v_effective
      from public.billing_settings
     where key = 'sql_rule';
    if v_effective is null then
        raise exception 'billing_settings.sql_rule.effective_at no está configurado';
    end if;

    -- Regla anterior: solo termina de medir lo que pasó ANTES del corte (el cron corre cada 15 min).
    with org_tags as (
        select oca.organization_id, oca.chatwoot_account_id,
            coalesce((select array_agg(tag)
                from jsonb_array_elements_text(dts.settings -> 'sqlTags') as tag),
                array['interesado', 'crear_confianza', 'crear_urgencia']) as sql_tags
        from public.organization_chatwoot_accounts oca
        left join cw.dashboard_tag_settings dts on dts.organization_id = oca.organization_id
    ),
    legacy_first as (
        select ot.organization_id, ot.chatwoot_account_id, e.chatwoot_conversation_id,
            min(e.occurred_at) as first_qualified_at
        from cw.conversation_label_events_v2 e
        join cw.conversations_current_v2 c
            on c.organization_id = e.organization_id
           and c.chatwoot_conversation_id = e.chatwoot_conversation_id
        join org_tags ot on ot.organization_id = e.organization_id
        where e.occurred_at < v_effective
          and (coalesce(e.added_labels, '{}'::text[]) && ot.sql_tags
               or (coalesce(e.next_labels, '{}'::text[]) && ot.sql_tags
                   and not (coalesce(e.previous_labels, '{}'::text[]) && ot.sql_tags)))
        group by 1, 2, 3
    )
    insert into public.billing_qualified_leads (
        organization_id, chatwoot_account_id, chatwoot_conversation_id, first_qualified_at, rule_source
    )
    select organization_id, chatwoot_account_id, chatwoot_conversation_id, first_qualified_at, 'legacy_label'
    from legacy_first
    on conflict (organization_id, chatwoot_conversation_id) where rule_source = 'legacy_label' do nothing;
    get diagnostics v_rows = row_count;
    v_inserted := v_inserted + v_rows;

    -- Regla vigente: cada cita del asistente posterior al corte, en el orden en que se agendaron.
    for r in
        select a.id, a.organization_id, account.chatwoot_account_id, a.conversation_id,
               a.conversation_id::bigint as conversation_number, a.created_at,
               a.appointment_date, a.appointment_time, a.status, a.product, a.agency, a.bre_project_id,
               public.billing_safe_timezone(coalesce(nullif(a.business_timezone, ''), a.appointment_timezone)) as tz
        from public.scheduled_appointments a
        join lateral (
            select oca.chatwoot_account_id
            from public.organization_chatwoot_accounts oca
            where oca.organization_id = a.organization_id
            limit 1
        ) account on true
        where a.created_at >= v_effective
          and a.organization_id is not null
          and a.conversation_id ~ '^[0-9]{1,18}$'
          and not exists (
              select 1 from public.billing_appointment_decisions d where d.appointment_id = a.id
          )
        order by a.created_at, a.id
    loop
        v_evidence := jsonb_strip_nulls(jsonb_build_object(
            'appointment_date', r.appointment_date,
            'appointment_time', to_char(r.appointment_time, 'HH24:MI'),
            'timezone', r.tz,
            'status', r.status,
            'product', r.product,
            'agency', r.agency,
            'project_id', r.bre_project_id
        ));

        -- Reagendar: una reserva anterior de la misma conversación cuya fecha todavía no había llegado.
        v_prior_id := null;
        select prior.id
          into v_prior_id
          from public.scheduled_appointments prior
         where prior.organization_id = r.organization_id
           and prior.conversation_id = r.conversation_id
           and (prior.created_at, prior.id) < (r.created_at, r.id)
           and ((prior.appointment_date + prior.appointment_time)
                at time zone public.billing_safe_timezone(
                    coalesce(nullif(prior.business_timezone, ''), prior.appointment_timezone))) > r.created_at
         order by prior.created_at desc, prior.id desc
         limit 1;

        if v_prior_id is not null then
            insert into public.billing_appointment_decisions (
                appointment_id, organization_id, chatwoot_conversation_id, booked_at, decision,
                related_appointment_id, evidence
            ) values (
                r.id, r.organization_id, r.conversation_number, r.created_at, 'rescheduled', v_prior_id, v_evidence
            ) on conflict (appointment_id) do nothing;
            continue;
        end if;

        -- Sin doble cobro: la conversación ya se cobró como «interesado» en el período abierto (una sola vez).
        v_legacy_id := null;
        v_period_start := null;
        select s.current_period_start
          into v_period_start
          from public.organization_subscriptions s
         where s.organization_id = r.organization_id
         limit 1;
        if v_period_start is not null then
            select b.id
              into v_legacy_id
              from public.billing_qualified_leads b
             where b.organization_id = r.organization_id
               and b.chatwoot_conversation_id = r.conversation_number
               and b.rule_source = 'legacy_label'
               and b.first_qualified_at >= v_period_start
               and not exists (
                   select 1 from public.billing_appointment_decisions d
                   where d.organization_id = r.organization_id
                     and d.chatwoot_conversation_id = r.conversation_number
                     and d.decision = 'already_counted'
               )
             limit 1;
        end if;

        if v_legacy_id is not null then
            insert into public.billing_appointment_decisions (
                appointment_id, organization_id, chatwoot_conversation_id, booked_at, decision,
                related_billing_id, evidence
            ) values (
                r.id, r.organization_id, r.conversation_number, r.created_at, 'already_counted', v_legacy_id, v_evidence
            ) on conflict (appointment_id) do nothing;
            continue;
        end if;

        v_billing_id := null;
        insert into public.billing_qualified_leads (
            organization_id, chatwoot_account_id, chatwoot_conversation_id, first_qualified_at,
            rule_source, appointment_id, evidence
        ) values (
            r.organization_id, r.chatwoot_account_id, r.conversation_number, r.created_at,
            'bot_booking', r.id, v_evidence
        )
        on conflict (appointment_id) where appointment_id is not null do nothing
        returning id into v_billing_id;
        get diagnostics v_rows = row_count;
        v_inserted := v_inserted + v_rows;

        insert into public.billing_appointment_decisions (
            appointment_id, organization_id, chatwoot_conversation_id, booked_at, decision,
            related_billing_id, evidence
        ) values (
            r.id, r.organization_id, r.conversation_number, r.created_at, 'billed', v_billing_id, v_evidence
        ) on conflict (appointment_id) do nothing;
    end loop;

    return v_inserted;
end;
$$;

revoke all on function public.run_qualified_leads_metering() from public, anon, authenticated;
grant execute on function public.run_qualified_leads_metering() to service_role;

-- 6. Evidencia por SQL (Ajustes → Facturación → «Detalle de SQLs calificados») ----------------------------------------
-- Cada fila: el lead, la cita, el mensaje del asistente más cercano al momento del cobro y la línea de tiempo de
-- etiquetas hasta ese momento. Incluye las citas que NO cobraron, con su motivo, para que el negocio vea el porqué.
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
    label_timeline jsonb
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
        select true as billed, b.rule_source,
               case when b.rule_source = 'bot_booking' then 'billed' else 'legacy' end as decision,
               b.first_qualified_at as qualified_at, b.chatwoot_conversation_id as conversation_id,
               b.appointment_id, null::uuid as related_appointment_id, b.evidence
        from public.billing_qualified_leads b
        where b.organization_id = p_organization_id
          and b.first_qualified_at >= p_from and b.first_qualified_at < p_to
        union all
        select false, null::text, d.decision, d.booked_at, d.chatwoot_conversation_id,
               d.appointment_id, d.related_appointment_id, d.evidence
        from public.billing_appointment_decisions d
        where d.organization_id = p_organization_id
          and d.decision <> 'billed'
          and d.booked_at >= p_from and d.booked_at < p_to
    )
    select e.billed, e.rule_source, e.decision, e.qualified_at, e.conversation_id,
           e.appointment_id, e.related_appointment_id,
           coalesce(a.appointment_date, nullif(e.evidence ->> 'appointment_date', '')::date),
           coalesce(to_char(a.appointment_time, 'HH24:MI'), e.evidence ->> 'appointment_time'),
           coalesce(nullif(a.business_timezone, ''), e.evidence ->> 'timezone'),
           coalesce(a.status, e.evidence ->> 'status'),
           coalesce(a.product, e.evidence ->> 'product'),
           coalesce(a.agency, e.evidence ->> 'agency'),
           coalesce(nullif(btrim(contact.name), ''), nullif(btrim(c.nombre_completo), ''), nullif(btrim(a.full_name), '')),
           reason.sql_reason,
           msg.content,
           msg.created_at_chatwoot,
           tl.timeline
    from entries e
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
            select ev.occurred_at, ev.previous_labels, ev.next_labels, ev.event_source
            from cw.conversation_label_events_v2 ev
            where ev.organization_id = p_organization_id
              and ev.chatwoot_conversation_id = e.conversation_id
              and ev.occurred_at <= e.qualified_at + interval '30 minutes'
            order by ev.occurred_at desc
            limit 8
        ) t
    ) tl on true
    order by e.qualified_at desc;
end;
$$;

revoke all on function public.qualified_leads_evidence(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.qualified_leads_evidence(uuid, timestamptz, timestamptz) to authenticated, service_role;

-- 7. Sin «Marcar SQL» ------------------------------------------------------------------------------------------------
-- Cuerpo vivo de confirm_qualification_booking (comprobado el 2026-12-08) sin la llamada a
-- record_qualification_billing_event: la cita la cobra la medición al leer scheduled_appointments.
create or replace function public.confirm_qualification_booking(p_request_id uuid, p_external_booking_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_request public.qualification_requests%rowtype;
    v_gate jsonb;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    if trim(coalesce(p_external_booking_id, '')) = '' then
        raise exception 'External booking id required' using errcode = '22023';
    end if;
    select * into v_request from public.qualification_requests where id = p_request_id for update;
    if not found then return jsonb_build_object('confirmed', false, 'reason', 'request_not_found'); end if;
    if v_request.status = 'reserved' and v_request.booking_external_id = p_external_booking_id then
        return jsonb_build_object('confirmed', true, 'duplicate', true);
    end if;
    v_gate := public.authorize_qualification_booking(p_request_id);
    if not coalesce((v_gate->>'allowed')::boolean, false) then
        return jsonb_build_object('confirmed', false, 'reason', v_gate->>'reason',
            'missingFields', v_gate->'missingFields');
    end if;
    update public.qualification_requests set status = 'reserved',
        booked_at = now(), booking_external_id = p_external_booking_id,
        closed_at = now()
    where id = p_request_id;
    return jsonb_build_object('confirmed', true, 'duplicate', false);
end;
$$;

drop function if exists public.record_human_qualification(uuid, uuid, text);
drop function if exists public.record_qualification_billing_event(uuid, text, uuid);

do $$
begin
    if exists (select 1 from public.qualification_billing_cutovers) then
        raise exception 'qualification_billing_cutovers tiene filas: revisar antes de quitar «Marcar SQL»';
    end if;
    if exists (select 1 from public.qualification_human_reasons) then
        raise exception 'qualification_human_reasons tiene filas: revisar antes de quitar «Marcar SQL»';
    end if;
end;
$$;

drop table if exists public.qualification_human_reasons;
drop table if exists public.qualification_billing_cutovers;

comment on table public.qualification_billing_events is
    'Congelada desde 2026-12-08: eventos de la regla «Marcar SQL», que nunca llegó a cobrar (ningún corte en producción). Sin escritores; se conserva como registro.';
