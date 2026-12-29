-- Seguimiento automático desde el Historial: el reclamo también toma a los leads inscritos
-- (docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md «Inscribir desde el Historial», docs/operacion/BANDEJAS_Y_APROBACIONES.md §5).
--
-- CONSTRUIDA Y SIN APLICAR (2026-12-21). Se aplica con el procedimiento de «Encendido del seguimiento automático desde
-- el Historial» de docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md, primero en pruebas y a producción solo con «a producción».
--
-- Antes de esto, `claim_due_followups` solo reclamaba conversaciones con una fila de `n8n_chat_histories` de las últimas
-- 24 h (necesita `pipeline_stage`), y un lead que lleva días en el Historial no la tiene: inscribirlo dejaba evidencia
-- pero no enviaba nada. Esta versión suma, SOLO con `billing_settings.followup_enrollment.delivery_enabled = true`:
--   - las conversaciones con una inscripción `active` y vigente (`followup_enrollments`), leyendo el último mensaje del
--     cliente de `cw.messages_v2`, y no `pipeline_stage`: la inscripción ya dice por qué sí y la etiqueta con la que salió;
--   - solo los dos recordatorios (`step_1` y `step_2`): un lead del Historial NUNCA recibe el traspaso (`handoff`), que lo
--     mandaría a la Cola de Trabajo con `seguimiento_humano`; aunque además esté en `n8n_chat_histories`;
--   - nunca después de `expires_at` (24 h del último mensaje del cliente, el corte del traspaso);
--   - la columna nueva `enrolled`: el flujo de n8n deja pasar `en_historial` solo cuando el reclamo la trae en `true`.
-- Con la llave apagada (nace apagada) el resultado es IDÉNTICO al de 20261209150000: ninguna conversación inscrita entra y
-- `enrolled` sale `false` en todas. Por eso se puede aplicar antes de encender nada, y el orden de despliegue (migración,
-- flujo, llave) no puede enviar un mensaje de más: el flujo viejo ignora la columna nueva.
--
-- Todo lo demás es el cuerpo de 20261209150000 sin cambios: negocios con campaña encendida y línea base, horario,
-- plan de pago, Chatwoot de prueba caído, lápidas, canal con el asistente apagado y el reclamo atómico
-- (`ON CONFLICT DO NOTHING` sobre `n8n_followups_sent`).
--
-- Agregar una columna cambia el tipo de retorno: `drop function` con su firma viva exacta (`integer`) y `create`.
-- Reproducible sobre una base vacía: una función y sus permisos; nada depende de datos.

drop function if exists public.claim_due_followups(integer);

create function public.claim_due_followups(p_limit integer default 200)
returns table (
    followup_id uuid,
    organization_id uuid,
    bre_project_id uuid,
    conversation_id text,
    followup_key text,
    message text,
    channel text,
    url_chatwoot text,
    chatwoot_api_token text,
    enrolled boolean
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
    -- FOLLOWUP_DELIVERY_FROM_HISTORY_2026_12_21: las inscripciones vigentes. Con la llave apagada (o sin fila) este CTE
    -- queda vacío y todo lo de abajo se comporta como antes.
    enrolled_set as (
        select fe.organization_id, fe.conversation_id, fe.expires_at
        from public.followup_enrollments fe
        where fe.status = 'active'
          and fe.expires_at > v_now
          and coalesce((select (bs.value ->> 'delivery_enabled')::boolean
                          from public.billing_settings bs
                         where bs.key = 'followup_enrollment'), false)
    ),
    -- El último mensaje del cliente y el canal de cada conversación inscrita, de la base de Chatwoot. El casteo va de
    -- bigint a text (la misma regla de abajo): `cv` es el que trae el id numérico para leer los mensajes por su índice.
    enrolled_state as (
        select
            es.organization_id,
            b.project_id as bre_project_id,
            es.conversation_id,
            es.expires_at,
            coalesce(public.campaign_channel_kind(i.channel_type), 'chat') as channel,
            (select max(m.created_at_chatwoot)
               from cw.messages_v2 m
              where m.organization_id = es.organization_id
                and m.chatwoot_conversation_id = cv.chatwoot_conversation_id
                and m.message_direction = 'incoming'
                and not coalesce(m.is_private, false)) as last_human_at
        from enrolled_set es
        join businesses b on b.organization_id = es.organization_id
        join cw.conversations_current_v2 cv
          on cv.organization_id = es.organization_id
         and cv.chatwoot_conversation_id::text = es.conversation_id
        left join cw.inboxes_v2 i
          on i.organization_id = cv.organization_id
         and i.chatwoot_inbox_id = cv.chatwoot_inbox_id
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
            b.url_chatwoot, b.chatwoot_api_token,
            -- Una conversación inscrita que además aparece aquí tampoco recibe el traspaso.
            exists (
                select 1 from enrolled_set es
                where es.organization_id = b.organization_id and es.conversation_id = cs.conversation_id
            ) as is_enrolled,
            null::timestamptz as enrollment_expires_at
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
            -- text libre, y un casteo a bigint reventaría con 22P02 en la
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
        union all
        -- FOLLOWUP_DELIVERY_FROM_HISTORY_2026_12_21: los leads inscritos desde el Historial. Sin `pipeline_stage`: no
        -- hay lista de etapas elegibles, la inscripción ya decidió. Mismas exclusiones que arriba.
        select
            b.organization_id,
            st.bre_project_id,
            st.conversation_id,
            st.channel,
            st.last_human_at,
            b.step_1_delay_minutes, b.step_1_message,
            b.step_2_delay_minutes, b.step_2_message,
            b.handoff_enabled, b.handoff_delay_minutes,
            b.grace_minutes,
            b.url_chatwoot, b.chatwoot_api_token,
            true as is_enrolled,
            st.expires_at as enrollment_expires_at
        from enrolled_state st
        join businesses b on b.project_id = st.bre_project_id
        where st.last_human_at is not null
            and st.last_human_at >= b.enabled_at
            and st.last_human_at <= v_now - make_interval(mins => b.quiet_recent_minutes)
            and not exists (
                select 1
                from cw.conversation_source_tombstones t
                where t.organization_id = b.organization_id
                  and t.chatwoot_conversation_id::text = st.conversation_id
            )
            and not exists (
                select 1
                from public.organization_channel_bot_settings s
                join cw.conversations_current_v2 cv
                  on cv.organization_id = s.organization_id
                 and cv.chatwoot_inbox_id = s.chatwoot_inbox_id
                where s.organization_id = b.organization_id
                  and s.chatwoot_account_id = b.chatwoot_account_id
                  and not s.bot_enabled
                  and cv.chatwoot_conversation_id::text = st.conversation_id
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
            c.is_enrolled,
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
          -- Un lead del Historial recibe los dos recordatorios y nunca el traspaso a la Cola de Trabajo.
          and (step.followup_key <> 'handoff' or (c.handoff_enabled and not c.is_enrolled))
          and (step.followup_key = 'handoff' or coalesce(btrim(step.message), '') <> '')
          -- Una inscripción no escribe después de su vencimiento (24 h del último mensaje del cliente).
          and (c.enrollment_expires_at is null or v_now < c.enrollment_expires_at)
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
                || case when e.is_enrolled then jsonb_build_object('enrolled', true) else '{}'::jsonb end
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
        e.chatwoot_api_token,
        e.is_enrolled
    from claimed c
    join eligible e
      on e.organization_id = c.organization_id
     and e.bre_project_id = c.bre_project_id
     and e.conversation_id = c.conversation_id
     and e.followup_key = c.followup_key;
end;
$function$;

comment on function public.claim_due_followups(integer) is
    'Devuelve y reclama, de forma atómica, los seguimientos que vencen en este instante. Es toda la lógica del módulo Campañas: el workflow de n8n solo recorre el resultado y llama a Chatwoot. Seguro de ejecutar en paralelo (la exclusión la da el índice único de n8n_followups_sent, no un lock). Excluye las conversaciones con lápida en cw.conversation_source_tombstones (borradas en Chatwoot), desde 2026-12-02 las de un canal con el asistente apagado (organization_channel_bot_settings) y, desde 2026-12-09, los negocios en un Chatwoot de prueba caído. Con billing_settings.followup_enrollment.delivery_enabled = true reclama también a los leads del Historial inscritos en el seguimiento automático (followup_enrollments), solo con los dos recordatorios y con la columna enrolled = true, que el flujo de n8n usa para dejar pasar en_historial.';

revoke all on function public.claim_due_followups(integer) from public, anon, authenticated;
grant execute on function public.claim_due_followups(integer) to service_role;
