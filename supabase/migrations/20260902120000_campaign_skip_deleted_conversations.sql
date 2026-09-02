-- Campañas: una conversación borrada en Chatwoot deja de reclamarse.
--
-- EL FALLO. `Fetch Conversation State` no encuentra la conversación -> el IF
-- manda el item a `Release Failed Claim` -> `release_followup_claim(...,'failed')`
-- BORRA la fila de n8n_followups_sent -> el tick siguiente (5 min) vuelve a
-- reclamar exactamente lo mismo. Para una conversación que una persona borró en
-- Chatwoot eso no converge nunca: se repite cada 5 minutos hasta agotar la
-- ventana de gracia del paso (5-60 min), y luego otra vez con step_2 y otra con
-- el traspaso. 'failed' está bien para un fallo TRANSITORIO (justo por eso borra
-- el reclamo, para reintentar); es la respuesta equivocada para algo definitivo.
--
-- ESTO ES LA SEGUNDA CAPA. La primera vive en el workflow: al recibir un 404
-- escribe `pipeline_stage = 'conversation_missing'`, que no está en el
-- vocabulario de `eligible_stages` (CHECK de organization_campaign_settings), así
-- que ningún negocio puede seleccionarlo y la conversación sale sola de la
-- campaña -- el mismo cierre automático que ya usa `seguimiento_humano`. Esta
-- capa cubre lo que aquella no puede: la conversación borrada MIENTRAS no vencía
-- ningún paso (nunca hubo 404 que detectar) y el caso de que aquella escritura
-- fallara.
--
-- LA FUENTE DE VERDAD es `cw.conversation_source_tombstones`, que ya existe y ya
-- funciona en producción: la escribe `cw.reconcile_conversation_inventory()`
-- desde `chatwoot-sync` con `mode = 'full'`, disparada por el cron
-- `reconcile-chatwoot-inventory` cada 5 minutos, y SOLO tras un inventario
-- COMPLETO y dos barridos consecutivos sin ver la conversación. Una caída de
-- Chatwoot no produce lápidas -- el reconciliador lanza excepción si el
-- inventario quedó incompleto -- así que no puede confundirse un apagón con un
-- borrado.
--
-- NO se filtra además por `cw.conversation_inventory_state.consecutive_missing_scans`:
-- a 1 es "faltó en un barrido" (demasiado débil: una paginación lenta bastaría
-- para saltarse una conversación viva) y a >= 2 la propia función pone la lápida
-- Y BORRA esa fila, así que el contador nunca se queda alto. La lápida es el
-- registro duradero; el contador es andamio.
--
-- La función es SECURITY DEFINER y su dueño (postgres) es también el dueño de
-- `cw.conversation_source_tombstones`, que no tiene `force row level security`,
-- así que puede leerla pese a estar reservada a service_role. El `search_path`
-- es solo 'public', por eso la referencia va calificada con esquema.

-- Sonda por índice para el anti-join. El casteo bigint->text pasa por
-- `int8out`/`textin`, ambas IMMUTABLE, así que Postgres acepta la expresión.
create index if not exists conversation_source_tombstones_org_conversation_text_idx
    on cw.conversation_source_tombstones (organization_id, (chatwoot_conversation_id::text));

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
    'Devuelve y reclama, de forma atómica, los seguimientos que vencen en este instante. Es toda la lógica del módulo Campañas: el workflow de n8n solo recorre el resultado y llama a Chatwoot. Seguro de ejecutar en paralelo (la exclusión la da el índice único de n8n_followups_sent, no un lock). Desde 2026-09-02 excluye las conversaciones con lápida en cw.conversation_source_tombstones: borradas en Chatwoot por una persona, no hay a quién escribirle.';
