-- SQL calificado v3: el cobro, el documento y la evidencia (SL-LEGAL-002; docs/ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md).
--
-- La migración 20261220130000 construyó el MOTOR: `public.qualification_sql_events` registra qué salida de «Qué
-- preguntar antes» cumplió la regla, con su respuesta y su primer dato, y si cuenta. Hasta aquí era solo evidencia: el
-- cobro seguía siendo el de la v2 (cada cita o reunión que el asistente agenda). Esta migración lo conecta al cobro.
--
-- Decisiones del dueño que se implementan:
--   * **La frontera es UNA FECHA GLOBAL, igual para todos** (decisión del dueño, 2026-12-22): estar dentro de la app
--     ya cuenta como haber aceptado los términos, así que todos los negocios pasan a la regla nueva el mismo día, sin
--     casilla ni aceptación negocio por negocio. La fecha vive en `billing_settings.sql_rule.v3.effective_at` y la lee
--     `public.qualified_sql_v3_effective_at()`. Moverla es un `update` sobre esa fila, nunca una migración nueva.
--   * **Nunca el mismo caso dos veces al cruzar la frontera**: una cita creada antes de esa fecha cobra como
--     `bot_booking`; desde esa fecha `bot_booking` deja de cobrar y cobra `qualified_sql`. Un SQL v3 cuya
--     conversación ya cobró en el período abierto queda `already_counted`.
--   * **En prueba gratuita se registra y no se cobra**, ni después de convertir: la decisión mira si el negocio estaba
--     en prueba EN EL MOMENTO del SQL (`organization_trials.converted_at`), no hoy.
--   * Los períodos ya cerrados no se recalculan: cada SQL se decide una sola vez y la decisión es inmutable.
--
-- Trampa viva de CLAUDE.md: la llave única de `billing_qualified_leads` es PARCIAL (una por conversación en
-- `legacy_label`, una por cita en `bot_booking`, y desde aquí una por evento en `qualified_sql`). Todo `on conflict`
-- lleva su predicado, o Postgres responde 42P10 y la medición entera falla.
--
-- Las 206 filas `legacy_label` de la regla v1 y las filas `bot_booking` de la v2 son evidencia de cobro: no se tocan.
-- Reproducible sobre una base vacía: solo objetos nuevos y `alter`/`create or replace` sobre lo que ya existe.

-- 1. El corte del documento ------------------------------------------------------------------------------------------
-- `effective_at` de la raíz sigue siendo el corte v1 → v2. `v3.effective_at` es el corte v2 → v3, también igual para
-- todos: el día en que esta migración se aplica en ese proyecto. Se deja escrito para poder moverlo después con un
-- `update` (por ejemplo, para que en pruebas la v3 rija desde antes que la copia de los negocios).
update public.billing_settings
   set value = value || jsonb_build_object(
           'v3', jsonb_build_object(
               'version', 3,
               'document_code', 'simplialeads-sql-calificado',
               'effective_at', to_jsonb(now()),
               'definition', 'La salida de «Qué preguntar antes» hacia la cita, la reunión o el equipo humano'
           )
       ),
       updated_at = now()
 where key = 'sql_rule';

-- 2. Desde cuándo rige la v3 -------------------------------------------------------------------------------------------
-- Una sola fecha para todos los negocios. No hay aceptación por negocio: estar dentro de la app ya cuenta como haber
-- aceptado los términos (los generales incorporan SL-LEGAL-002), así que ningún negocio se queda en la regla vieja por
-- no haber vuelto a tocar sus preguntas. `null` (fila ausente o sin `v3`) = la v3 todavía no rige y cobra la v2.
create or replace function public.qualified_sql_v3_effective_at()
returns timestamptz
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
    select (value -> 'v3' ->> 'effective_at')::timestamptz
      from public.billing_settings
     where key = 'sql_rule';
$$;

revoke all on function public.qualified_sql_v3_effective_at() from public, anon, authenticated;
-- Solo service_role: la lee la medición. Es `security definer`, no comprueba membresía y no necesita hacerlo (no
-- devuelve nada de ningún negocio), pero tampoco tiene por qué contestarle al navegador. La medición la llama por fila
-- sobre todas las citas y todos los SQL, así que en `sql` se mantiene inlinable.
grant execute on function public.qualified_sql_v3_effective_at() to service_role;

comment on function public.qualified_sql_v3_effective_at() is
    'Frontera de cobro v2 → v3: billing_settings.sql_rule.v3.effective_at, la misma fecha para todos los negocios. Null = todavía cobra la regla v2.';

-- La frontera por negocio que existió mientras se construyó la v3 ya no se usa: sobraba desde que la fecha es global.
drop function if exists public.qualified_sql_terms_accepted_at(uuid);

-- 3. El libro de SQL acepta una fila por SQL calificado -----------------------------------------------------------------
alter table public.billing_qualified_leads
    add column if not exists sql_event_id uuid;

comment on column public.billing_qualified_leads.sql_event_id is
    'SQL calificado v3 (public.qualification_sql_events) que generó la fila. Sin FK a propósito: la fila es evidencia de cobro y sobrevive al borrado del evento.';

create unique index if not exists billing_qualified_leads_sql_event_key
    on public.billing_qualified_leads (sql_event_id)
    where sql_event_id is not null;

alter table public.billing_qualified_leads drop constraint if exists billing_qualified_leads_rule_source_check;
alter table public.billing_qualified_leads
    add constraint billing_qualified_leads_rule_source_check
    check (rule_source = any (array['legacy_label'::text, 'bot_booking'::text, 'qualified_sql'::text]));

alter table public.billing_qualified_leads drop constraint if exists billing_qualified_leads_qualified_sql_has_event;
alter table public.billing_qualified_leads
    add constraint billing_qualified_leads_qualified_sql_has_event
    check (rule_source <> 'qualified_sql' or sql_event_id is not null);

-- 4. Una decisión de cobro por SQL calificado ----------------------------------------------------------------------------
-- Igual que `billing_appointment_decisions` para las citas: lo que no cobró queda dicho, con su motivo, y no vuelve a
-- evaluarse al cambiar de período. La evidencia del negocio lista las dos cosas.
create table if not exists public.billing_sql_decisions (
    sql_event_id uuid primary key,
    organization_id uuid not null references public.organizations(id) on delete cascade,
    chatwoot_conversation_id bigint not null,
    qualified_at timestamptz not null,
    rule_code text not null,
    -- billed: cobra. trial: el negocio estaba en prueba gratuita (se registra, no se cobra, tampoco al convertir).
    -- already_counted: ese mismo caso ya cobró con la regla anterior en el período abierto al aceptar el documento.
    decision text not null check (decision in ('billed', 'trial', 'already_counted')),
    related_billing_id bigint,
    evidence jsonb not null default '{}'::jsonb,
    decided_at timestamptz not null default now()
);

comment on table public.billing_sql_decisions is
    'Cada SQL calificado v3 posterior a la aceptación de SL-LEGAL-002, decidido una sola vez: billed, trial (prueba gratuita: se registra y no se cobra) o already_counted (el mismo caso ya cobró con la regla v2 en el período abierto). Evidencia de cobro: nunca se purga por antigüedad.';

create index if not exists billing_sql_decisions_org_qualified_idx
    on public.billing_sql_decisions (organization_id, qualified_at);

alter table public.billing_sql_decisions enable row level security;
revoke all on table public.billing_sql_decisions from anon, authenticated;
grant all on table public.billing_sql_decisions to service_role;

-- 5. ¿El negocio estaba en prueba gratuita cuando calificó? ----------------------------------------------------------------
-- Punto en el tiempo, no estado de hoy: un SQL de la prueba no debe cobrar nunca, tampoco después de convertir. Sin
-- fila de prueba el negocio nació de pago.
create or replace function public.organization_was_on_trial_at(p_organization_id uuid, p_at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
    select exists (
        select 1 from public.organization_trials t
         where t.organization_id = p_organization_id
           and (t.converted_at is null or p_at < t.converted_at)
    );
$$;

revoke all on function public.organization_was_on_trial_at(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.organization_was_on_trial_at(uuid, timestamptz) to service_role;

-- 6. La medición ---------------------------------------------------------------------------------------------------------
-- Tres reglas conviviendo, cada una sobre su propio tramo de tiempo:
--   v1 `legacy_label`  → eventos de etiqueta anteriores a billing_settings.sql_rule.effective_at.
--   v2 `bot_booking`   → citas del asistente entre ese corte y la aceptación de SL-LEGAL-002 de ESE negocio.
--   v3 `qualified_sql` → SQL calificados desde esa aceptación.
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

    -- Regla v1: solo termina de medir lo que pasó ANTES del corte (el cron corre cada 15 min).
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

    -- Regla v2: cada cita del asistente entre el corte y la aceptación del documento, en el orden en que se agendaron.
    -- Una cita creada DESPUÉS de la aceptación ya no cobra: desde ahí lo que cobra es la salida de las preguntas, y
    -- cobrar las dos sería cobrar dos veces el mismo caso.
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
          and a.created_at < coalesce(public.qualified_sql_v3_effective_at(), 'infinity'::timestamptz)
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

    -- Regla v3: cada SQL calificado desde que el negocio aceptó SL-LEGAL-002. El motor ya descartó lo que no cumple la
    -- regla, el caso que seguía abierto (`same_open_case`) y las conversaciones de prueba de Simplia (`silent_test`):
    -- aquí solo quedan la prueba gratuita y el cruce de la frontera.
    for r in
        select e.id, e.organization_id, e.conversation_id::bigint as conversation_number, e.qualified_at, e.rule_code,
               e.lead_sequence, e.question_key, e.first_data_field, e.destination,
               coalesce(e.chatwoot_account_id, account.chatwoot_account_id) as chatwoot_account_id
        from public.qualification_sql_events e
        join lateral (
            select oca.chatwoot_account_id
            from public.organization_chatwoot_accounts oca
            where oca.organization_id = e.organization_id
            limit 1
        ) account on true
        where e.counts
          and e.conversation_id ~ '^[0-9]{1,18}$'
          and e.qualified_at >= coalesce(public.qualified_sql_v3_effective_at(), 'infinity'::timestamptz)
          and not exists (
              select 1 from public.billing_sql_decisions d where d.sql_event_id = e.id
          )
        order by e.qualified_at, e.id
    loop
        v_evidence := jsonb_strip_nulls(jsonb_build_object(
            'rule_code', r.rule_code,
            'destination', r.destination,
            'question_key', nullif(r.question_key, ''),
            'first_data_field', r.first_data_field,
            'lead_sequence', r.lead_sequence
        ));

        -- Prueba gratuita: se registra y no se cobra, tampoco al convertir (se mira el momento del SQL).
        if public.organization_was_on_trial_at(r.organization_id, r.qualified_at) then
            insert into public.billing_sql_decisions (
                sql_event_id, organization_id, chatwoot_conversation_id, qualified_at, rule_code, decision, evidence
            ) values (
                r.id, r.organization_id, r.conversation_number, r.qualified_at, r.rule_code, 'trial', v_evidence
            ) on conflict (sql_event_id) do nothing;
            continue;
        end if;

        -- Cruce de la frontera: esa misma conversación ya cobró con la regla anterior dentro del período abierto. El
        -- caso es el mismo y no se cobra dos veces. Cada crédito así se usa una sola vez.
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
               and b.rule_source in ('legacy_label', 'bot_booking')
               and b.first_qualified_at >= v_period_start
               and b.first_qualified_at <= r.qualified_at
               and not exists (
                   select 1 from public.billing_sql_decisions d
                   where d.organization_id = r.organization_id
                     and d.chatwoot_conversation_id = r.conversation_number
                     and d.decision = 'already_counted'
               )
             limit 1;
        end if;

        if v_legacy_id is not null then
            insert into public.billing_sql_decisions (
                sql_event_id, organization_id, chatwoot_conversation_id, qualified_at, rule_code, decision,
                related_billing_id, evidence
            ) values (
                r.id, r.organization_id, r.conversation_number, r.qualified_at, r.rule_code, 'already_counted',
                v_legacy_id, v_evidence
            ) on conflict (sql_event_id) do nothing;
            continue;
        end if;

        v_billing_id := null;
        insert into public.billing_qualified_leads (
            organization_id, chatwoot_account_id, chatwoot_conversation_id, first_qualified_at,
            rule_source, sql_event_id, evidence
        ) values (
            r.organization_id, r.chatwoot_account_id, r.conversation_number, r.qualified_at,
            'qualified_sql', r.id, v_evidence
        )
        on conflict (sql_event_id) where sql_event_id is not null do nothing
        returning id into v_billing_id;
        get diagnostics v_rows = row_count;
        v_inserted := v_inserted + v_rows;

        insert into public.billing_sql_decisions (
            sql_event_id, organization_id, chatwoot_conversation_id, qualified_at, rule_code, decision,
            related_billing_id, evidence
        ) values (
            r.id, r.organization_id, r.conversation_number, r.qualified_at, r.rule_code, 'billed',
            v_billing_id, v_evidence
        ) on conflict (sql_event_id) do nothing;
    end loop;

    return v_inserted;
end;
$$;

revoke all on function public.run_qualified_leads_metering() from public, anon, authenticated;
grant execute on function public.run_qualified_leads_metering() to service_role;

-- 7. Evidencia por SQL (Ajustes → Facturación → «SQLs calificados») ----------------------------------------------------
-- UNA FILA POR SQL (decisión del dueño): así las filas suman exactamente lo que se cobra. Cada fila trae el lead, el
-- día y la hora, qué regla del documento cumplió, el número de SQL de ese lead («2.º SQL de este lead») y los mensajes
-- que lo calificaron, para resaltarlos al abrir la conversación. Lo que NO cobró también se lista, con su motivo.
-- `create or replace` NO basta: la v2 (20261208110000) ya la dejo con otras columnas de salida, y cambiar el
-- tipo de retorno de una funcion que existe falla con 42P13 («Row type defined by OUT parameters is
-- different»). Pasa en cualquier base que ya corrio la v2, produccion incluida, no solo en una base vacia.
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
               b.appointment_id, null::uuid as related_appointment_id, b.evidence, b.sql_event_id
        from public.billing_qualified_leads b
        where b.organization_id = p_organization_id
          and b.first_qualified_at >= p_from and b.first_qualified_at < p_to
        union all
        -- Citas del asistente que no cobraron (regla v2).
        select false, null::text, d.decision, d.booked_at, d.chatwoot_conversation_id,
               d.appointment_id, d.related_appointment_id, d.evidence, null::uuid
        from public.billing_appointment_decisions d
        where d.organization_id = p_organization_id
          and d.decision <> 'billed'
          and d.booked_at >= p_from and d.booked_at < p_to
        union all
        -- SQL calificados que no cobraron (regla v3): prueba gratuita o el mismo caso ya cobrado.
        select false, null::text, 'sql_' || s.decision, s.qualified_at, s.chatwoot_conversation_id,
               null::uuid, null::uuid, s.evidence, s.sql_event_id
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

revoke all on function public.qualified_leads_evidence(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.qualified_leads_evidence(uuid, timestamptz, timestamptz) to authenticated, service_role;
