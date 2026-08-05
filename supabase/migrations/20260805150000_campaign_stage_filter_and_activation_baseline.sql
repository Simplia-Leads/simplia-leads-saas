-- Módulo Campañas — dos correcciones de lógica encontradas al montar la prueba
-- en vivo (2026-08-05).
--
-- 1. NADA RETROACTIVO. La ventana del traspaso va desde `handoff_delay_minutes`
--    hasta el corte de 24 h, es decir 8 horas de ancho con los valores por
--    defecto. Al encender la campaña, TODA conversación cuyo último mensaje del
--    lead cayera en ese rango recibía el traspaso de golpe: un negocio activaba
--    la función y se encontraba con media docena de conversaciones marcadas
--    `seguimiento_humano` de un plumazo, sin haber hecho nada.
--
--    Se añade `enabled_at`: la campaña solo actúa sobre conversaciones cuyo
--    último mensaje del lead sea POSTERIOR a la activación. Encenderla no
--    reescribe el pasado. Apagarla y volver a encenderla empieza de cero.
--
-- 2. A QUIÉN SE LE ESCRIBE LO DECIDE EL NEGOCIO. El filtro era una lista de
--    exclusión fija en el código de la función (`cita_agendada`,
--    `desinteresado`, `tiene_dudas`), así que un lead `interesado` también
--    recibía recordatorios sin que nadie lo hubiera decidido. Pasa a ser una
--    lista de INCLUSIÓN configurable por negocio.
--
--    Como lista de inclusión, además, se cierra sola: en cuanto el traspaso
--    escribe `pipeline_stage = 'seguimiento_humano'`, esa etapa deja de estar en
--    la lista y la conversación sale de la campaña. Con la lista de exclusión
--    había que acordarse de añadirla.

alter table public.organization_campaign_settings
    add column if not exists eligible_stages text[] not null
        default array['bienvenida', 'solicita_informacion']::text[],
    add column if not exists enabled_at timestamptz;

comment on column public.organization_campaign_settings.eligible_stages is
    'Etapas del embudo a las que la campaña les escribe. Lista de INCLUSIÓN: lo que no está aquí, no recibe nada. Vocabulario del matcher (buildMatcherCode en onboarding-bre-api): bienvenida, solicita_informacion, interesado, desinteresado, cita_agendada, tiene_dudas.';

comment on column public.organization_campaign_settings.enabled_at is
    'Momento en que se encendió la campaña. Solo se actúa sobre conversaciones con actividad posterior: encenderla no puede reescribir el pasado. Lo mantiene un trigger, no el cliente.';

do $$
begin
    if not exists (
        select 1 from pg_constraint where conname = 'organization_campaign_settings_eligible_stages'
    ) then
        alter table public.organization_campaign_settings
            add constraint organization_campaign_settings_eligible_stages check (
                array_length(eligible_stages, 1) >= 1
                and eligible_stages <@ array[
                    'bienvenida', 'solicita_informacion', 'interesado',
                    'desinteresado', 'cita_agendada', 'tiene_dudas'
                ]::text[]
            );
    end if;
end$$;

-- Los negocios que ya tenían la campaña encendida antes de esta migración
-- arrancan su línea base ahora: sin esto, `enabled_at` sería NULL y la campaña
-- dejaría de enviar en silencio, que es justo la clase de fallo que este módulo
-- lleva todo el día persiguiendo.
update public.organization_campaign_settings
set enabled_at = coalesce(enabled_at, now())
where enabled;

create or replace function public.set_campaign_enabled_at()
returns trigger
language plpgsql
as $function$
begin
    if new.enabled and not coalesce(old.enabled, false) then
        -- Se acaba de encender (o es la primera vez): línea base = ahora.
        new.enabled_at := now();
    elsif not new.enabled then
        -- Apagada: se olvida la línea base, para que volver a encenderla no
        -- arrastre conversaciones de la etapa anterior.
        new.enabled_at := null;
    end if;
    return new;
end;
$function$;

drop trigger if exists set_organization_campaign_enabled_at on public.organization_campaign_settings;
create trigger set_organization_campaign_enabled_at
before insert or update on public.organization_campaign_settings
for each row execute function public.set_campaign_enabled_at();

-- =============================================================================
-- claim_due_followups: lista de inclusión + línea base de activación
-- =============================================================================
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

-- La auditoría tiene que reflejar también lo nuevo.
create or replace function public.log_campaign_settings_change()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    v_project_id uuid;
begin
    select id into v_project_id
    from bre.projects
    where organization_id = new.organization_id
    order by created_at asc
    limit 1;

    if v_project_id is null then
        return new;
    end if;

    insert into bre.audit_logs (project_id, actor_id, actor_type, action, entity_type, entity_id, payload)
    values (
        v_project_id,
        auth.uid(),
        case when auth.uid() is null then 'system' else 'user' end,
        'campaign_settings_updated',
        'organization',
        new.organization_id::text,
        jsonb_build_object(
            'enabled', new.enabled,
            'enabled_at', new.enabled_at,
            'eligible_stages', new.eligible_stages,
            'step_1_delay_minutes', new.step_1_delay_minutes,
            'step_2_delay_minutes', new.step_2_delay_minutes,
            'handoff_enabled', new.handoff_enabled,
            'handoff_delay_minutes', new.handoff_delay_minutes,
            'grace_minutes', new.grace_minutes,
            'quiet_recent_minutes', new.quiet_recent_minutes,
            'step_1_message_length', length(coalesce(new.step_1_message, '')),
            'step_2_message_length', length(coalesce(new.step_2_message, ''))
        )
    );
    return new;
end;
$function$;
