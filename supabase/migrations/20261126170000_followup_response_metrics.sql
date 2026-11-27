-- Tiempo de respuesta y leads sin respuesta de Seguimiento, en general y por asesor.
--
-- DOS RELOJES, porque miden cosas distintas y el negocio necesita ver las dos:
--   A. «Espera del cliente»: desde que el asistente derivó el lead (el mismo instante que lo pone en
--      «Leads para atender») hasta que una persona respondió. Es lo que sufre el cliente.
--   B. «Tiempo del asesor»: desde que el lead entró a la cola humana (una de las etiquetas
--      configuradas) hasta esa misma respuesta. Mide al equipo sin cargarle la espera previa.
--
-- El FIN de los dos relojes es `public.lead_human_replies`, no un mensaje de Chatwoot. Motivo en la
-- migración 20261126160000: los salientes de `cw.messages_v2` no distinguen al asistente de una
-- persona ni a una persona de otra (un solo token por negocio), así que medir sobre ellos daba
-- medianas de ~1,5 min que en realidad eran el asistente hablando.
--
-- TRES RESULTADOS, no dos, porque es lo honesto:
--   `answered`  → hay una respuesta humana registrada. Certeza.
--   `waiting`   → no hay respuesta humana NI ningún mensaje saliente posterior. Certeza: nadie contestó.
--   `unknown`   → no hay respuesta humana registrada pero sí salió algún mensaje. **No se sabe** si fue
--                 el asistente o alguien respondiendo directamente en Chatwoot, fuera de la app.
-- Esa tercera cubeta es la que explica la diferencia entre lo que se puede afirmar y lo que no; sin
-- ella habría que mentir en una de las otras dos.
--
-- Las etiquetas de la cola humana llegan por parámetro (`p_queue_labels`) y no se leen aquí: la
-- pantalla ya las resolvió con `useHumanFlowConfig`, y leerlas en SQL obligaría a duplicar la trampa
-- de `cw.dashboard_tag_settings` (arreglos guardados como `[]` que caen al estándar), documentada en
-- CLAUDE.md.
--
-- Solo lo ve quien ve todo el negocio: la fila por asesor lleva nombre y es evidencia de desempeño de
-- personas. Mismo guard que `qualification_question_dropoff_leads`.
create or replace function public.followup_response_metrics(
    p_organization_id uuid,
    p_queue_labels text[] default array['seguimiento_humano'],
    p_days integer default 30
)
returns table (
    scope text,
    advisor_user_id uuid,
    advisor_name text,
    leads bigint,
    answered bigint,
    waiting bigint,
    unknown_replies bigint,
    never_queued bigint,
    customer_wait_avg_seconds integer,
    customer_wait_median_seconds integer,
    customer_wait_samples bigint,
    advisor_time_avg_seconds integer,
    advisor_time_median_seconds integer,
    advisor_time_samples bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_since timestamptz := now() - make_interval(days => greatest(p_days, 1));
    v_labels text[] := coalesce(p_queue_labels, '{}'::text[]);
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.check_is_platform_admin()
        or public.has_organization_role(p_organization_id,
            array['company_owner', 'company_admin', 'project_admin']::public.app_role[])) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    return query
    with derived as (
        -- Lo que el motor derivó: inicio del reloj A.
        select r.conversation_id, min(t.created_at) as derived_at
        from public.qualification_turns t
        join public.qualification_requests r on r.id = t.request_id
        where r.organization_id = p_organization_id
          and t.action = 'handoff'
          and t.created_at >= v_since
        group by r.conversation_id
    ),
    queued as (
        -- Cuándo entró a la cola humana: inicio del reloj B. `conversation_label_events_v2` es de
        -- solo inserción, así que esto sí tiene historia (a diferencia de `lead_assignments`, cuyo
        -- `assigned_at` se sobreescribe en cada reasignación).
        select e.chatwoot_conversation_id::text as conversation_id, min(e.occurred_at) as queued_at
        from cw.conversation_label_events_v2 e
        where e.organization_id = p_organization_id
          and e.added_labels && v_labels
          and e.occurred_at >= v_since
        group by e.chatwoot_conversation_id
    ),
    universe as (
        -- Todo lo que necesitó una persona, por cualquiera de las dos vías.
        select coalesce(d.conversation_id, q.conversation_id) as conversation_id,
            d.derived_at, q.queued_at
        from derived d
        full outer join queued q on q.conversation_id = d.conversation_id
    ),
    measured as (
        select u.conversation_id, u.derived_at, u.queued_at,
            la.assigned_user_id,
            (select min(h.replied_at) from public.lead_human_replies h
              where h.organization_id = p_organization_id
                and h.conversation_id = u.conversation_id
                and u.derived_at is not null
                and h.replied_at >= u.derived_at) as reply_after_derived,
            (select min(h.replied_at) from public.lead_human_replies h
              where h.organization_id = p_organization_id
                and h.conversation_id = u.conversation_id
                and u.queued_at is not null
                and h.replied_at >= u.queued_at) as reply_after_queued,
            -- ¿Salió ALGÚN mensaje al cliente después? Si no hay respuesta humana registrada, esto
            -- distingue «nadie contestó» de «contestó alguien o el asistente, y no sabemos quién».
            -- El margen de 30 s descarta el propio aviso automático, igual que `leads_to_attend`.
            exists (
                select 1 from cw.messages_v2 m
                where m.organization_id = p_organization_id
                  and m.chatwoot_conversation_id = case
                      when u.conversation_id ~ '^[0-9]+$' then u.conversation_id::bigint end
                  and m.message_direction = 'outgoing'
                  and coalesce(m.is_private, false) = false
                  and m.created_at_chatwoot > coalesce(u.queued_at, u.derived_at) + interval '30 seconds'
            ) as had_outgoing
        from universe u
        left join public.lead_assignments la
            on la.organization_id = p_organization_id
           and la.conversation_id = u.conversation_id
    ),
    classified as (
        select m.*,
            coalesce(m.reply_after_derived, m.reply_after_queued) as human_reply_at,
            case when m.derived_at is not null and m.reply_after_derived is not null
                then extract(epoch from (m.reply_after_derived - m.derived_at)) end as customer_wait_seconds,
            case when m.queued_at is not null and m.reply_after_queued is not null
                then extract(epoch from (m.reply_after_queued - m.queued_at)) end as advisor_time_seconds
        from measured m
    ),
    buckets as (
        select c.*,
            (c.human_reply_at is not null) as is_answered,
            (c.human_reply_at is null and not c.had_outgoing) as is_waiting,
            (c.human_reply_at is null and c.had_outgoing) as is_unknown,
            (c.queued_at is null) as is_never_queued
        from classified c
    )
    -- Fila agregada. La mediana NO se puede recomponer a partir de las medianas por asesor, así que
    -- el total se calcula aquí y no en el navegador.
    select 'total'::text, null::uuid, null::text,
        count(*)::bigint,
        count(*) filter (where b.is_answered)::bigint,
        count(*) filter (where b.is_waiting)::bigint,
        count(*) filter (where b.is_unknown)::bigint,
        count(*) filter (where b.is_never_queued)::bigint,
        round(avg(b.customer_wait_seconds))::integer,
        round(percentile_cont(0.5) within group (order by b.customer_wait_seconds))::integer,
        count(b.customer_wait_seconds)::bigint,
        round(avg(b.advisor_time_seconds))::integer,
        round(percentile_cont(0.5) within group (order by b.advisor_time_seconds))::integer,
        count(b.advisor_time_seconds)::bigint
    from buckets b
    having count(*) > 0

    union all

    -- Una fila por asesor. `assigned_user_id` nulo es la bandeja «Sin asignar», que es información
    -- útil por sí misma: son leads que ningún asesor cubre.
    select 'advisor'::text, b.assigned_user_id,
        coalesce(nullif(trim(up.display_name), ''), up.email),
        count(*)::bigint,
        count(*) filter (where b.is_answered)::bigint,
        count(*) filter (where b.is_waiting)::bigint,
        count(*) filter (where b.is_unknown)::bigint,
        count(*) filter (where b.is_never_queued)::bigint,
        round(avg(b.customer_wait_seconds))::integer,
        round(percentile_cont(0.5) within group (order by b.customer_wait_seconds))::integer,
        count(b.customer_wait_seconds)::bigint,
        round(avg(b.advisor_time_seconds))::integer,
        round(percentile_cont(0.5) within group (order by b.advisor_time_seconds))::integer,
        count(b.advisor_time_seconds)::bigint
    from buckets b
    left join public.user_profiles up on up.id = b.assigned_user_id
    group by b.assigned_user_id, up.display_name, up.email
    order by 1 desc, 4 desc;
end;
$$;

revoke all on function public.followup_response_metrics(uuid, text[], integer) from public, anon;
grant execute on function public.followup_response_metrics(uuid, text[], integer) to authenticated, service_role;
