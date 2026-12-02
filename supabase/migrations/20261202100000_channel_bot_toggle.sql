-- Asistente por canal (2026-12-02, pedido del dueño): en Integraciones → Canales el negocio
-- enciende o apaga el Asistente de Ventas en cada canal. Con WhatsApp e Instagram encendidos
-- y Facebook apagado, el asistente solo responde en WhatsApp e Instagram; Facebook lo atiende
-- el equipo.
--
-- SIN FILA = ENCENDIDO. Solo se guarda lo que el negocio cambió, así que ningún canal existente
-- cambia de comportamiento con esta migración.
--
-- DÓNDE SE APLICA:
--   1. `chatwoot-label-webhook` no encola en `bot_event_deliveries` un mensaje entrante de un
--      canal apagado. Es la única entrada al asistente (todos los negocios están en
--      `bot_delivery_mode = 'durable'` y n8n descarta lo que no trae `x-simplia-delivery-id`),
--      así que el asistente no responde, no etiqueta, no puntúa y no manda el aviso de fuera
--      de horario en ese canal. n8n no cambia.
--   2. `claim_due_followups` (Campañas → Seguimiento automático) no reclama conversaciones de un
--      canal apagado: los recordatorios hablan con la voz del asistente.
--
-- El interruptor general (`bre.projects.bot_enabled`, Ajustes → Disponibilidad) sigue mandando:
-- apagado allí, el asistente no responde en ningún canal.

create table if not exists public.organization_channel_bot_settings (
    organization_id uuid not null references public.organizations(id) on delete cascade,
    chatwoot_account_id bigint not null check (chatwoot_account_id > 0),
    chatwoot_inbox_id bigint not null check (chatwoot_inbox_id > 0),
    bot_enabled boolean not null default true,
    updated_at timestamptz not null default now(),
    updated_by uuid references auth.users(id) on delete set null,
    primary key (organization_id, chatwoot_account_id, chatwoot_inbox_id)
);

alter table public.organization_channel_bot_settings enable row level security;
-- Solo la toca `service_role` (organization-integrations-api, chatwoot-label-webhook) y la
-- función de campañas (SECURITY DEFINER). Sin políticas y sin grants para el navegador.
revoke all on table public.organization_channel_bot_settings from anon, authenticated;

comment on table public.organization_channel_bot_settings is
    'Asistente de Ventas encendido o apagado por canal (inbox de Chatwoot). Sin fila = encendido. La escribe organization-integrations-api (set_channel_bot_enabled); la leen chatwoot-label-webhook (no encola mensajes de un canal apagado) y claim_due_followups (no manda recordatorios en un canal apagado). 2026-12-02.';

-- El cuerpo es el de 20260902120000 (comprobado idéntico al vivo el 2026-12-02 por md5 de
-- prosrc) con dos cambios: `businesses` expone `chatwoot_account_id` y `candidates` excluye las
-- conversaciones de un canal apagado.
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
    'Devuelve y reclama, de forma atómica, los seguimientos que vencen en este instante. Es toda la lógica del módulo Campañas: el workflow de n8n solo recorre el resultado y llama a Chatwoot. Seguro de ejecutar en paralelo (la exclusión la da el índice único de n8n_followups_sent, no un lock). Excluye las conversaciones con lápida en cw.conversation_source_tombstones (borradas en Chatwoot) y, desde 2026-12-02, las de un canal con el asistente apagado (organization_channel_bot_settings).';
