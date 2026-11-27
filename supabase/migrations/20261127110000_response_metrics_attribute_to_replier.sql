-- La respuesta se le cuenta a QUIEN RESPONDIÓ, no al dueño del lead.
--
-- Error introducido ayer (20261126170000/180000): las filas por asesor agrupaban por
-- `lead_assignments.assigned_user_id` y `lead_human_replies` se leía solo como fuente de la hora
-- (`min(replied_at)`), nunca como identidad. Resultado: si Lukas contestaba un lead de Paolo, el
-- buen tiempo de respuesta mejoraba el número de **Paolo**. Es justo lo contrario de lo que pide el
-- dueño («que quede registro que Lukas hizo eso aunque era de Paolo»).
--
-- DOS CRITERIOS en la misma tabla, a propósito, y la tarjeta lo dice:
--   · Un lead **respondido** se le cuenta a quien lo respondió — el mérito es de quien trabajó.
--   · Un lead **sin responder** se le cuenta a quien lo tiene asignado — la deuda es de quien lo debe.
-- Sin esa distinción, o se premia a quien no hizo nada, o se reclama a quien no le tocaba.
create or replace function public.followup_response_metrics(
    p_organization_id uuid,
    p_from timestamptz default null,
    p_to timestamptz default null,
    p_queue_labels text[] default null
)
returns table (
    scope text,
    advisor_user_id uuid,
    advisor_name text,
    leads bigint,
    answered bigint,
    assistant_only bigint,
    waiting bigint,
    never_queued bigint,
    with_advisor bigint,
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
    v_from timestamptz := coalesce(p_from, now() - interval '30 days');
    v_to timestamptz := coalesce(p_to, now());
    v_labels text[] := coalesce(nullif(p_queue_labels, '{}'), array['seguimiento_humano']);
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.check_is_platform_admin()
        or public.has_organization_role(p_organization_id,
            array['company_owner', 'company_admin', 'project_admin']::public.app_role[])) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    return query
    with needs_person as (
        select origins.conversation_id, min(origins.started_at) as started_at
        from (
            select r.conversation_id, t.created_at as started_at
            from public.qualification_turns t
            join public.qualification_requests r on r.id = t.request_id
            where r.organization_id = p_organization_id
              and t.action = 'handoff'
              and t.created_at between v_from and v_to
            union all
            select i.conversation_id, i.created_at
            from public.assistant_incidents i
            where i.organization_id = p_organization_id
              and i.created_at between v_from and v_to
        ) origins
        group by origins.conversation_id
    ),
    in_hands as (
        select entries.conversation_id, min(entries.started_at) as started_at
        from (
            select e.chatwoot_conversation_id::text as conversation_id, e.occurred_at as started_at
            from cw.conversation_label_events_v2 e
            where e.organization_id = p_organization_id
              and e.added_labels && v_labels
              and e.occurred_at between v_from and v_to
            union all
            select a.conversation_id, a.assigned_at
            from public.lead_assignments a
            where a.organization_id = p_organization_id
              and a.assigned_at between v_from and v_to
        ) entries
        group by entries.conversation_id
    ),
    universe as (
        select coalesce(n.conversation_id, h.conversation_id) as conversation_id,
            n.started_at as needed_at,
            h.started_at as in_hands_at
        from needs_person n
        full outer join in_hands h on h.conversation_id = n.conversation_id
    ),
    measured as (
        -- Las dos primeras respuestas humanas (una por reloj) CON SU AUTOR. El `limit 1` sobre
        -- `order by replied_at` da la más antigua, que es la que mide el tiempo.
        select u.conversation_id, u.needed_at, u.in_hands_at,
            la.assigned_user_id,
            needed_reply.replied_at as reply_after_needed,
            needed_reply.user_id as replier_after_needed,
            hands_reply.replied_at as reply_after_in_hands,
            exists (
                select 1 from cw.messages_v2 m
                where m.organization_id = p_organization_id
                  and m.chatwoot_conversation_id = case
                      when u.conversation_id ~ '^[0-9]+$' then u.conversation_id::bigint end
                  and m.message_direction = 'outgoing'
                  and coalesce(m.is_private, false) = false
                  and m.created_at_chatwoot > coalesce(u.in_hands_at, u.needed_at) + interval '30 seconds'
            ) as had_outgoing
        from universe u
        left join public.lead_assignments la
            on la.organization_id = p_organization_id
           and la.conversation_id = u.conversation_id
        left join lateral (
            select r.replied_at, r.user_id
            from public.lead_human_replies r
            where r.organization_id = p_organization_id
              and r.conversation_id = u.conversation_id
              and u.needed_at is not null
              and r.replied_at >= u.needed_at
            order by r.replied_at
            limit 1
        ) needed_reply on true
        left join lateral (
            select r.replied_at, r.user_id
            from public.lead_human_replies r
            where r.organization_id = p_organization_id
              and r.conversation_id = u.conversation_id
              and u.in_hands_at is not null
              and r.replied_at >= u.in_hands_at
            order by r.replied_at
            limit 1
        ) hands_reply on true
    ),
    buckets as (
        select m.conversation_id,
            -- AQUÍ está la corrección: respondido se atribuye a quien respondió; sin responder, a
            -- quien lo tiene asignado.
            coalesce(m.replier_after_needed, m.assigned_user_id) as credited_user_id,
            (coalesce(m.reply_after_needed, m.reply_after_in_hands) is not null) as is_answered,
            (coalesce(m.reply_after_needed, m.reply_after_in_hands) is null and m.had_outgoing) as is_assistant_only,
            (coalesce(m.reply_after_needed, m.reply_after_in_hands) is null and not m.had_outgoing) as is_waiting,
            (m.in_hands_at is null) as is_never_queued,
            (m.assigned_user_id is not null) as has_advisor,
            case when m.needed_at is not null and m.reply_after_needed is not null
                then extract(epoch from (m.reply_after_needed - m.needed_at)) end as customer_wait_seconds,
            case when m.in_hands_at is not null and m.reply_after_in_hands is not null
                then extract(epoch from (m.reply_after_in_hands - m.in_hands_at)) end as advisor_time_seconds
        from measured m
    )
    select 'total'::text, null::uuid, null::text,
        count(*)::bigint,
        count(*) filter (where b.is_answered)::bigint,
        count(*) filter (where b.is_assistant_only)::bigint,
        count(*) filter (where b.is_waiting)::bigint,
        count(*) filter (where b.is_never_queued)::bigint,
        count(*) filter (where b.has_advisor)::bigint,
        round(avg(b.customer_wait_seconds))::integer,
        round(percentile_cont(0.5) within group (order by b.customer_wait_seconds))::integer,
        count(b.customer_wait_seconds)::bigint,
        round(avg(b.advisor_time_seconds))::integer,
        round(percentile_cont(0.5) within group (order by b.advisor_time_seconds))::integer,
        count(b.advisor_time_seconds)::bigint
    from buckets b
    having count(*) > 0

    union all

    select 'advisor'::text, b.credited_user_id,
        coalesce(nullif(trim(up.display_name), ''), up.email),
        count(*)::bigint,
        count(*) filter (where b.is_answered)::bigint,
        count(*) filter (where b.is_assistant_only)::bigint,
        count(*) filter (where b.is_waiting)::bigint,
        count(*) filter (where b.is_never_queued)::bigint,
        count(*) filter (where b.has_advisor)::bigint,
        round(avg(b.customer_wait_seconds))::integer,
        round(percentile_cont(0.5) within group (order by b.customer_wait_seconds))::integer,
        count(b.customer_wait_seconds)::bigint,
        round(avg(b.advisor_time_seconds))::integer,
        round(percentile_cont(0.5) within group (order by b.advisor_time_seconds))::integer,
        count(b.advisor_time_seconds)::bigint
    from buckets b
    left join public.user_profiles up on up.id = b.credited_user_id
    group by b.credited_user_id, up.display_name, up.email
    order by 1 desc, 4 desc;
end;
$$;

revoke all on function public.followup_response_metrics(uuid, timestamptz, timestamptz, text[]) from public, anon;
grant execute on function public.followup_response_metrics(uuid, timestamptz, timestamptz, text[]) to authenticated, service_role;
