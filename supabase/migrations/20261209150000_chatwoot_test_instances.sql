-- Los 5 Chatwoot de prueba pueden estar apagados sin avisar ni frenar a nadie.
--
-- chatwoot-test1 a chatwoot-test5 viven en el servidor de Vultr, junto a n8n-padre, y se apagan cuando
-- no se usan. Hasta hoy, cada corrida de reconcile-chatwoot-inventory (cada 5 min) les esperaba ~27 s
-- hasta un 500, retrasaba a los negocios reales y a veces moría sin latido, y llegaba el correo
-- «[SimpliaLeads][Infra] job(s) sin latido: reconcile-chatwoot-inventory». En 3 días, 185 sincronizaciones
-- fallidas, todas de esos 5 hosts; Prodeseg y Metrovalores (Chatwoot Cloud), ninguna.
--
-- Regla (decisión del dueño, 2026-12-08): SOLO estos 5 hosts quedan exentos. Cualquier otro Chatwoot, en
-- Cloud o autoalojado, avisa como siempre. La lista es fija: cambiarla exige otra migración.
--
-- - public.chatwoot_test_instances: los 5 hosts y si están caídos (unreachable_since).
-- - chatwoot-sync los sondea con GET /api (5 s), los deja al final de la fila, no cuenta sus fallas en el
--   latido y pone o quita unreachable_since (_shared/chatwoot-test-instances.ts).
-- - Mientras uno está caído, claim_due_followups, claim_campaign_recipients y el barrido de
--   claim_bot_event_deliveries saltan a su negocio: lo pendiente espera, no se consume ni se pierde.
--   Al prenderlo, la siguiente corrida de chatwoot-sync (5 min o menos) quita la marca y todo sigue.
-- - El flujo de errores de n8n registra siempre y solo calla el aviso si el pedido que falló iba a uno de
--   los 5 hosts y ese host no responde a una sonda hecha en ese momento (n8n_error_*_test_chatwoot_*).
--
-- Las tres funciones de reparto son copia exacta de su última definición (md5 de prosrc igual al de
-- producción el 2026-12-09) más una sola condición nueva: organization_chatwoot_available().
--
-- Doc: docs/operacion/ENTORNO_DE_PRUEBAS.md §10.

create table if not exists public.chatwoot_test_instances (
    host text primary key
        check (host = lower(host) and host !~ '[/:@[:space:]]'),
    unreachable_since timestamptz,
    last_checked_at timestamptz,
    last_error text,
    updated_at timestamptz not null default now()
);

alter table public.chatwoot_test_instances enable row level security;
revoke all on table public.chatwoot_test_instances from anon, authenticated;

comment on table public.chatwoot_test_instances is
    'Los 5 Chatwoot de prueba que pueden estar apagados sin avisar. Lista fija: cambiarla exige otra migración; ningún otro Chatwoot queda exento. unreachable_since lo ponen y lo quitan las sondas de chatwoot-sync (GET /api).';

insert into public.chatwoot_test_instances (host) values
    ('chatwoot-test1.simpliaconsulting.com'),
    ('chatwoot-test2.simpliaconsulting.com'),
    ('chatwoot-test3.simpliaconsulting.com'),
    ('chatwoot-test4.simpliaconsulting.com'),
    ('chatwoot-test5.simpliaconsulting.com')
on conflict (host) do nothing;

-- Host de la URL de Chatwoot de un negocio: minúsculas, sin esquema, ruta, consulta ni puerto.
-- NULL (Chatwoot Cloud por defecto) nunca es un host de prueba.
create or replace function public.chatwoot_url_host(p_url text)
returns text
language sql
immutable
set search_path = public
as $$
    select nullif(lower(split_part(split_part(split_part(
        regexp_replace(btrim(coalesce(p_url, '')), '^[a-z][a-z0-9+.-]*://', '', 'i'),
        '/', 1), '?', 1), ':', 1)), '');
$$;

revoke all on function public.chatwoot_url_host(text) from public, anon, authenticated;
grant execute on function public.chatwoot_url_host(text) to service_role;

-- Qué negocios están en un Chatwoot de prueba y si está caído. La lee chatwoot-sync en cada corrida.
create or replace function public.chatwoot_test_instance_accounts()
returns table (organization_id uuid, host text, unreachable_since timestamptz)
language sql
stable
security definer
set search_path = public
as $$
    select a.organization_id, t.host, t.unreachable_since
    from public.organization_chatwoot_accounts a
    join public.chatwoot_test_instances t on t.host = public.chatwoot_url_host(a.chatwoot_base_url);
$$;

revoke all on function public.chatwoot_test_instance_accounts() from public, anon, authenticated;
grant execute on function public.chatwoot_test_instance_accounts() to service_role;

-- Resultado de la sonda: caído desde la primera falla seguida, y limpio en cuanto vuelve a responder.
-- Un host que no está en la lista no se toca: nunca se exime a otro Chatwoot por esta vía.
create or replace function public.record_chatwoot_test_instance_probe(
    p_host text,
    p_reachable boolean,
    p_error text default null
)
returns void
language sql
security definer
set search_path = public
as $$
    update public.chatwoot_test_instances
    set unreachable_since = case when p_reachable then null else coalesce(unreachable_since, now()) end,
        last_checked_at = now(),
        last_error = case when p_reachable then null else left(coalesce(nullif(btrim(p_error), ''), 'sin respuesta'), 500) end,
        updated_at = now()
    where host = lower(btrim(p_host));
$$;

revoke all on function public.record_chatwoot_test_instance_probe(text, boolean, text) from public, anon, authenticated;
grant execute on function public.record_chatwoot_test_instance_probe(text, boolean, text) to service_role;

-- false solo si el negocio está en un Chatwoot de prueba que chatwoot-sync encontró caído.
-- Cloud y cualquier otro autoalojado: siempre true, como antes de esta migración.
create or replace function public.organization_chatwoot_available(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select not exists (
        select 1
        from public.organization_chatwoot_accounts a
        join public.chatwoot_test_instances t on t.host = public.chatwoot_url_host(a.chatwoot_base_url)
        where a.organization_id = p_organization_id
          and t.unreachable_since is not null
    );
$$;

revoke all on function public.organization_chatwoot_available(uuid) from public, anon, authenticated;
grant execute on function public.organization_chatwoot_available(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Flujo de errores de n8n (Technical Support Simplia Leads, scripts/n8n_technical_support_workflow.mjs).
-- Una ejecución que estaba a medias cuando se apagó su Chatwoot falla en segundos, antes de que
-- chatwoot-sync (cada 5 min) ponga la marca. Por eso n8n no se fía de la marca: si el pedido que falló
-- iba a uno de los 5 hosts, sondea GET /api en ese momento y solo calla el aviso si no responde.
-- El registro en n8n_error_logs se escribe siempre, antes de decidir.
-- ---------------------------------------------------------------------------

-- El host de prueba al que iba el pedido que falló (URL completa o host suelto), o NULL.
create or replace function public.n8n_error_test_chatwoot_host(p_request_url text)
returns text
language sql
stable
security definer
set search_path = public
as $$
    select t.host
    from public.chatwoot_test_instances t
    where t.host = public.chatwoot_url_host(p_request_url);
$$;

revoke all on function public.n8n_error_test_chatwoot_host(text) from public, anon, authenticated;
grant execute on function public.n8n_error_test_chatwoot_host(text) to service_role;

-- Resultado de la sonda que hizo n8n: la anota (pone o quita unreachable_since, así los repartos lo
-- saltan desde ya) y devuelve true solo si hay que callar el aviso: el host es uno de los 5 y no
-- respondió. Misma regla que probeChatwootInstance (_shared/chatwoot-test-instances.ts): vivo solo con
-- 2xx, JSON con «version» de texto y «data_services» ausente o «ok».
create or replace function public.n8n_error_record_test_chatwoot_probe(
    p_host text,
    p_status integer,
    p_body text,
    p_error text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
    v_host text := public.n8n_error_test_chatwoot_host(p_host);
    v_body jsonb;
    v_reachable boolean;
    v_error text;
begin
    if v_host is null then
        return false;
    end if;

    begin
        v_body := p_body::jsonb;
    exception when others then
        v_body := null;
    end;

    v_reachable := coalesce(
        p_status between 200 and 299
            and jsonb_typeof(v_body) = 'object'
            and jsonb_typeof(v_body -> 'version') = 'string'
            and (jsonb_typeof(v_body -> 'data_services') is distinct from 'string'
                 or v_body ->> 'data_services' = 'ok'),
        false
    );

    v_error := case
        when v_reachable then null
        when p_status is null then 'GET /api sin respuesta: ' || coalesce(nullif(btrim(p_error), ''), 'sin detalle')
        when p_status not between 200 and 299 then 'GET /api respondió HTTP ' || p_status
        when jsonb_typeof(v_body) is distinct from 'object'
            or jsonb_typeof(v_body -> 'version') is distinct from 'string' then 'GET /api no respondió como Chatwoot'
        else 'GET /api: la base de datos de Chatwoot está «' || (v_body ->> 'data_services') || '»'
    end;

    perform public.record_chatwoot_test_instance_probe(v_host, v_reachable, v_error);
    return not v_reachable;
end;
$$;

revoke all on function public.n8n_error_record_test_chatwoot_probe(text, integer, text, text) from public, anon, authenticated;
grant execute on function public.n8n_error_record_test_chatwoot_probe(text, integer, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Seguimiento automático (n8n «Follow-up Campaigns»): sin cambios salvo la condición
-- organization_chatwoot_available en el CTE de negocios.
-- ---------------------------------------------------------------------------
-- Copia de 20261202100000_channel_bot_toggle.sql + organization_chatwoot_available.
create or replace function public.claim_due_followups(p_limit integer default 200)
returns table (
    followup_id uuid,
    organization_id uuid,
    bre_project_id uuid,
    conversation_id text,
    followup_key text,
    message text,
    channel text,
    url_chatwoot text,
    chatwoot_api_token text
)
language plpgsql
volatile
security definer
set search_path to 'public'
as $function$
#variable_conflict use_column
declare
    v_now timestamptz := now();
    v_limit integer := least(greatest(coalesce(p_limit, 200), 1), 1000);
begin
    if not (auth.role() is null or auth.role() = 'service_role') then
        raise exception 'claim_due_followups is not callable by %', coalesce(auth.role(), 'unknown')
            using errcode = '42501';
    end if;

    return query
    with businesses as (
        select distinct on (ocs.organization_id)
            ocs.organization_id,
            p.id as project_id,
            oca.chatwoot_account_id,
            ocs.eligible_stages,
            ocs.enabled_at,
            ocs.step_1_delay_minutes,
            ocs.step_1_message,
            ocs.step_2_delay_minutes,
            ocs.step_2_message,
            ocs.handoff_enabled,
            ocs.handoff_delay_minutes,
            ocs.grace_minutes,
            ocs.quiet_recent_minutes,
            rtrim(coalesce(oca.chatwoot_base_url, 'https://app.chatwoot.com'), '/')
                || '/api/v1/accounts/' || oca.chatwoot_account_id || '/' as url_chatwoot,
            public.get_organization_secret(ocs.organization_id, 'chatwoot_api_token') as chatwoot_api_token
        from public.organization_campaign_settings ocs
        join bre.projects p on p.organization_id = ocs.organization_id
        join public.organization_chatwoot_accounts oca on oca.organization_id = ocs.organization_id
        where ocs.enabled
          -- Sin línea base no se actúa. Sería una fila incoherente (encendida sin
          -- momento de encendido) y es preferible no hacer nada a hacerlo sobre
          -- todo el historial.
          and ocs.enabled_at is not null
          and p.bot_enabled
          and public.can_run_organization_automation(ocs.organization_id)
          and public.organization_chatwoot_available(ocs.organization_id)
          and public.organization_plan_tier(ocs.organization_id) = 'paid'
          and public.service_hours_open_at(p.id, v_now)
        order by ocs.organization_id, p.created_at asc
    ),
    recent as (
        select
            h.session_id,
            h.bre_project_id,
            h.conversation_id,
            h.channel,
            h.pipeline_stage,
            h.message,
            h.created_at
        from public.n8n_chat_histories h
        where h.created_at >= v_now - interval '24 hours'
          and h.session_id is not null
          and h.conversation_id is not null
          and h.bre_project_id is not null
    ),
    conversation_state as (
        select distinct on (r.session_id)
            r.session_id, r.bre_project_id, r.conversation_id, r.channel, r.pipeline_stage
        from recent r
        order by r.session_id, r.created_at desc
    ),
    last_human as (
        select distinct on (r.session_id)
            r.session_id, r.created_at as last_human_at
        from recent r
        where r.message->>'type' = 'human'
        order by r.session_id, r.created_at desc
    ),
    candidates as (
        select
            b.organization_id,
            cs.bre_project_id,
            cs.conversation_id,
            cs.channel,
            lh.last_human_at,
            b.step_1_delay_minutes, b.step_1_message,
            b.step_2_delay_minutes, b.step_2_message,
            b.handoff_enabled, b.handoff_delay_minutes,
            b.grace_minutes,
            b.url_chatwoot, b.chatwoot_api_token
        from conversation_state cs
        join last_human lh on lh.session_id = cs.session_id
        join businesses b on b.project_id = cs.bre_project_id
        where
            -- Lista de INCLUSIÓN elegida por el negocio. Una conversación sin
            -- etapa todavía no ha sido clasificada por el matcher: no se toca.
            cs.pipeline_stage = any (b.eligible_stages)
            -- Nada retroactivo: solo conversaciones con actividad posterior a
            -- haber encendido la campaña.
            and lh.last_human_at >= b.enabled_at
            and lh.last_human_at <= v_now - make_interval(mins => b.quiet_recent_minutes)
            -- Chatwoot ya no tiene esta conversación: una persona la borró. No se
            -- reclama, porque no hay a quién escribirle y el reclamo solo
            -- produciría un 404 cada 5 minutos hasta agotar la ventana de gracia.
            --
            -- El casteo va de bigint a text y NUNCA al revés. `conversation_id` es
            -- text libre, y `conversation_id::bigint` reventaría con 22P02 en la
            -- primera fila no numérica -- tumbando la campaña de TODOS los
            -- negocios a la vez. Un guardia `conversation_id ~ '^[0-9]+$'` NO
            -- protege: dentro de un WHERE con AND, Postgres no garantiza el orden
            -- de evaluación.
            and not exists (
                select 1
                from cw.conversation_source_tombstones t
                where t.organization_id = b.organization_id
                  and t.chatwoot_conversation_id::text = cs.conversation_id
            )
            -- CHANNEL_BOT_TOGGLE_2026_12_02: el negocio apagó el asistente en el
            -- canal de esta conversación. Los recordatorios hablan con su voz, así
            -- que tampoco salen. Empieza por la tabla de ajustes (casi siempre
            -- vacía) y el casteo va de bigint a text, por la misma razón de arriba.
            and not exists (
                select 1
                from public.organization_channel_bot_settings s
                join cw.conversations_current_v2 cv
                  on cv.organization_id = s.organization_id
                 and cv.chatwoot_inbox_id = s.chatwoot_inbox_id
                where s.organization_id = b.organization_id
                  and s.chatwoot_account_id = b.chatwoot_account_id
                  and not s.bot_enabled
                  and cv.chatwoot_conversation_id::text = cs.conversation_id
            )
    ),
    due as (
        select
            c.organization_id,
            c.bre_project_id,
            c.conversation_id,
            c.channel,
            c.url_chatwoot,
            c.chatwoot_api_token,
            step.followup_key,
            step.message,
            step.due_at
        from candidates c
        cross join lateral (
            values
                (
                    'step_1',
                    c.step_1_message,
                    c.last_human_at + make_interval(mins => c.step_1_delay_minutes),
                    c.last_human_at + make_interval(mins => c.step_1_delay_minutes + c.grace_minutes)
                ),
                (
                    'step_2',
                    c.step_2_message,
                    c.last_human_at + make_interval(mins => c.step_2_delay_minutes),
                    c.last_human_at + make_interval(mins => c.step_2_delay_minutes + c.grace_minutes)
                ),
                (
                    'handoff',
                    null::text,
                    c.last_human_at + make_interval(mins => c.handoff_delay_minutes),
                    c.last_human_at + interval '24 hours'
                )
        ) as step(followup_key, message, due_at, window_end)
        where v_now >= step.due_at
          and v_now < step.window_end
          and (step.followup_key <> 'handoff' or c.handoff_enabled)
          and (step.followup_key = 'handoff' or coalesce(btrim(step.message), '') <> '')
    ),
    eligible as (
        select distinct on (d.bre_project_id, d.conversation_id) d.*
        from due d
        where not exists (
            select 1
            from public.n8n_followups_sent f
            where f.organization_id = d.organization_id
              and f.bre_project_id = d.bre_project_id
              and f.conversation_id = d.conversation_id
              and f.followup_key = d.followup_key
        )
        order by d.bre_project_id, d.conversation_id, d.due_at desc
        limit v_limit
    ),
    claimed as (
        insert into public.n8n_followups_sent (
            organization_id, bre_project_id, conversation_id, followup_key, channel, status, sent_at, metadata
        )
        select
            e.organization_id, e.bre_project_id, e.conversation_id, e.followup_key, e.channel,
            'claimed', v_now,
            jsonb_build_object('due_at', e.due_at, 'claimed_at', v_now)
        from eligible e
        on conflict (organization_id, bre_project_id, conversation_id, followup_key) do nothing
        returning
            public.n8n_followups_sent.id,
            public.n8n_followups_sent.organization_id,
            public.n8n_followups_sent.bre_project_id,
            public.n8n_followups_sent.conversation_id,
            public.n8n_followups_sent.followup_key,
            public.n8n_followups_sent.channel
    )
    select
        c.id,
        c.organization_id,
        c.bre_project_id,
        c.conversation_id,
        c.followup_key,
        e.message,
        c.channel,
        e.url_chatwoot,
        e.chatwoot_api_token
    from claimed c
    join eligible e
      on e.organization_id = c.organization_id
     and e.bre_project_id = c.bre_project_id
     and e.conversation_id = c.conversation_id
     and e.followup_key = c.followup_key;
end;
$function$;

comment on function public.claim_due_followups(integer) is
    'Devuelve y reclama, de forma atómica, los seguimientos que vencen en este instante. Es toda la lógica del módulo Campañas: el workflow de n8n solo recorre el resultado y llama a Chatwoot. Seguro de ejecutar en paralelo (la exclusión la da el índice único de n8n_followups_sent, no un lock). Excluye las conversaciones con lápida en cw.conversation_source_tombstones (borradas en Chatwoot), desde 2026-12-02 las de un canal con el asistente apagado (organization_channel_bot_settings) y, desde 2026-12-09, los negocios en un Chatwoot de prueba caído (chatwoot_test_instances).';

revoke all on function public.claim_due_followups(integer) from public, anon, authenticated;
grant execute on function public.claim_due_followups(integer) to service_role;

-- ---------------------------------------------------------------------------
-- Campañas puntuales (campaign-dispatch-worker): sin cambios salvo la condición
-- organization_chatwoot_available en el CTE de destinatarios. Las de correo no pasan por Chatwoot.
-- ---------------------------------------------------------------------------
-- Copia de 20261109190000_campaigns_window_and_templates.sql + organization_chatwoot_available.
create or replace function public.claim_campaign_recipients(p_limit integer default 100)
returns table (
    recipient_id uuid,
    campaign_id uuid,
    organization_id uuid,
    kind text,
    channel text,
    chatwoot_conversation_id bigint,
    phone_e164 text,
    display_name text,
    source_data jsonb,
    message_text text,
    variable_mapping jsonb,
    template_name text,
    template_language text,
    template_header text,
    template_body text,
    attempts integer
)
language plpgsql
security definer
set search_path = public, cw
as $$
#variable_conflict use_column
declare
    v_limit integer := greatest(1, least(coalesce(p_limit, 100), 500));
begin
    if not (auth.role() = 'service_role' or auth.role() is null) then
        raise exception 'forbidden' using errcode = '42501';
    end if;

    -- Programadas cuya hora llegó.
    update public.campaigns
    set status = 'sending', started_at = coalesce(started_at, now())
    where status = 'scheduled' and deleted_at is null and scheduled_at <= now();

    -- Un worker que murió a mitad no reintenta: a lo sumo una vez es mejor que dos.
    update public.campaign_recipients
    set status = 'failed', error_message = 'El envío se interrumpió antes de confirmarse; no se reintenta para no duplicar.'
    where status = 'claimed' and claimed_at < now() - interval '15 minutes';

    -- Ventana cerrada antes de su turno (solo campañas de ventana abierta).
    update public.campaign_recipients r
    set status = 'skipped', skip_reason = 'window_closed'
    from public.campaigns cp
    where cp.id = r.campaign_id
      and cp.kind = 'window'
      and cp.status = 'sending'
      and r.status = 'pending'
      and r.scheduled_for <= now()
      and public.campaign_channel_window_hours(r.channel) is not null
      and coalesce((
          select max(m.created_at_chatwoot)
          from cw.messages_v2 m
          where m.organization_id = r.organization_id
            and m.chatwoot_conversation_id = r.chatwoot_conversation_id
            and m.message_direction = 'incoming'
            and not coalesce(m.is_private, false)
      ), '-infinity'::timestamptz) + make_interval(hours => public.campaign_channel_window_hours(r.channel)) <= now();

    -- Excluidos después de cargarse la lista.
    update public.campaign_recipients r
    set status = 'skipped', skip_reason = 'suppressed'
    from public.campaign_suppressions s
    where r.status = 'pending'
      and r.phone_e164 is not null
      and s.organization_id = r.organization_id
      and s.phone_e164 = r.phone_e164;

    return query
    with due as (
        select r.id
        from public.campaign_recipients r
        join public.campaigns cp on cp.id = r.campaign_id
        left join public.whatsapp_templates t on t.id = cp.template_id
        where r.status = 'pending'
          and r.scheduled_for <= now()
          and cp.status = 'sending'
          and cp.deleted_at is null
          and public.organization_plan_tier(cp.organization_id) = 'paid'
          and public.can_run_organization_automation(cp.organization_id)
          and public.organization_chatwoot_available(cp.organization_id)
          -- Una plantilla que Meta pausó o rechazó detiene la campaña sin consumir destinatarios.
          and (cp.kind = 'window' or (t.status = 'APPROVED' and t.deleted_at is null))
        order by r.scheduled_for, r.id
        limit v_limit
        for update of r skip locked
    ),
    claimed as (
        update public.campaign_recipients r
        set status = 'claimed', claimed_at = now(), attempts = r.attempts + 1
        from due
        where r.id = due.id
        returning r.id as rid, r.campaign_id as cid, r.organization_id as oid, r.channel as ch,
                  r.chatwoot_conversation_id as conv, r.phone_e164 as phone, r.display_name as person,
                  r.source_data as data, r.attempts as tries
    )
    select
        c.rid, c.cid, c.oid, cp.kind, c.ch, c.conv, c.phone, c.person, c.data,
        cp.message_text, cp.variable_mapping, t.name, t.language, t.header_text, t.body_text, c.tries
    from claimed c
    join public.campaigns cp on cp.id = c.cid
    left join public.whatsapp_templates t on t.id = cp.template_id;
end;
$$;

revoke all on function public.claim_campaign_recipients(integer) from public, anon, authenticated;
grant execute on function public.claim_campaign_recipients(integer) to service_role;

-- ---------------------------------------------------------------------------
-- Entregas al asistente (bot-delivery-worker): solo el barrido salta un Chatwoot de prueba caído.
-- La entrega inmediata (p_delivery_id) sigue igual: si acaba de llegar su webhook, está prendido.
-- ---------------------------------------------------------------------------
-- Copia de 20261207120000_bot_delivery_redeliver_unstarted.sql + organization_chatwoot_available.
create or replace function public.claim_bot_event_deliveries(
    p_delivery_id uuid default null,
    p_limit integer default 10
)
returns setof public.bot_event_deliveries
language plpgsql
security definer
set search_path = public
as $$
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;

    return query
    with due as (
        select d.id, d.status as previous_status
        from public.bot_event_deliveries d
        join public.organization_chatwoot_accounts oca
          on oca.organization_id = d.organization_id
         and oca.bot_delivery_mode = 'durable'
        where (p_delivery_id is null or d.id = p_delivery_id)
          and (p_delivery_id is not null or public.organization_chatwoot_available(d.organization_id))
          and (
              (d.status = 'pending' and d.next_attempt_at <= now())
              or (d.status = 'processing' and d.lease_until < now())
              or (
                  d.status = 'delivered'
                  and d.execution_claimed_at is null
                  and d.delivered_at < now() - interval '6 minutes'
                  and d.created_at > now() - interval '45 minutes'
                  and d.attempts < 4
                  and d.chatwoot_conversation_id is not null
                  and not exists (
                      select 1
                      from cw.messages_v2 m
                      where m.organization_id = d.organization_id
                        and m.chatwoot_conversation_id = d.chatwoot_conversation_id
                        and m.message_direction = 'outgoing'
                        and m.created_at_chatwoot > d.delivered_at
                  )
              )
          )
        order by d.created_at
        limit greatest(1, least(p_limit, 25))
        for update of d skip locked
    )
    update public.bot_event_deliveries d
       set status = 'processing',
           attempts = d.attempts + 1,
           lease_until = now() + interval '2 minutes',
           last_error = case when due.previous_status = 'delivered'
               then 'Reentregado: n8n aceptó el evento y nunca empezó la ejecución.'
               else null end,
           updated_at = now()
      from due
     where d.id = due.id
    returning d.*;
end;
$$;

revoke all on function public.claim_bot_event_deliveries(uuid, integer)
    from public, anon, authenticated;
grant execute on function public.claim_bot_event_deliveries(uuid, integer)
    to service_role;
