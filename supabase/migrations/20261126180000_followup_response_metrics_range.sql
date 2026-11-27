-- Corrige los dos relojes de `followup_response_metrics` y añade la lista de asesores del filtro.
--
-- Qué cambia respecto de 20261126170000 y por qué:
--
-- 1. **Rango de fechas en vez de `p_days`.** Estas dos tarjetas son una MEDICIÓN, no una cola de
--    trabajo, así que las manda el selector de fechas que ya existe arriba del módulo Seguimiento
--    (igual que las tarjetas de Operación). `leads_to_attend` sí ignora ese selector a propósito,
--    porque es una cola.
--
-- 2. **El reloj A también arranca con un fallo del asistente.** `public.assistant_incidents` deja a
--    un lead necesitando una persona exactamente igual que una derivación, y `leads_to_attend` ya lo
--    trata así. Sin esto, los leads que el asistente no pudo atender no contaban en ninguna parte.
--
-- 3. **El reloj B arranca con lo primero que ocurra: la etiqueta de cola o la asignación.**
--    `seguimiento_humano` no se ha aplicado nunca en producción (comprobado en
--    `cw.conversation_label_events_v2`), así que anclarlo solo en la etiqueta daba una tarjeta vacía
--    para siempre. `lead_assignments.assigned_at` SÍ sirve como inicio: `assign_lead_to_advisor`
--    retorna antes cuando la fila ya está `open` (migración 20260824140000, líneas 128-137), así que
--    ese sello NO se sobreescribe mientras la asignación sigue abierta — es el momento en que el lead
--    pasó a ser responsabilidad de ese asesor. Un traspaso lo reinicia, que es lo correcto: el reloj
--    del asesor nuevo empieza cuando lo recibe.
--
-- Lo que NO se hace aquí, a propósito: poner `seguimiento_humano` automáticamente al derivar. Sería
-- un solo renglón y encendería la cola, el reparto y el reloj B de golpe, pero `leads_to_attend`
-- EXCLUYE las conversaciones con esa etiqueta («una persona ya lo está atendiendo»), así que los
-- leads de los negocios reales desaparecerían de «Leads para atender» de un día para otro. Es una
-- decisión de producto con su propia QA, no un efecto colateral.
drop function if exists public.followup_response_metrics(uuid, text[], integer);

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
    -- Defensa en profundidad contra la trampa del `[]`: un llamador que pase el arreglo vacío que
    -- `cw.dashboard_tag_settings` guarda cae al estándar, igual que `normalizeStructuralTagArray`.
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
        -- Inicio del reloj A: el lead necesitó una persona. Dos vías, las mismas que reconoce
        -- `leads_to_attend`: el motor lo derivó, o el asistente no pudo atenderlo.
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
        -- Inicio del reloj B: quedó en manos de una persona. La etiqueta tiene historia
        -- (`conversation_label_events_v2` es de solo inserción) y la asignación tiene su sello.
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
        select u.conversation_id, u.needed_at, u.in_hands_at,
            la.assigned_user_id,
            (select min(r.replied_at) from public.lead_human_replies r
              where r.organization_id = p_organization_id
                and r.conversation_id = u.conversation_id
                and u.needed_at is not null
                and r.replied_at >= u.needed_at) as reply_after_needed,
            (select min(r.replied_at) from public.lead_human_replies r
              where r.organization_id = p_organization_id
                and r.conversation_id = u.conversation_id
                and u.in_hands_at is not null
                and r.replied_at >= u.in_hands_at) as reply_after_in_hands,
            -- ¿Salió ALGÚN mensaje al cliente después? Sin respuesta humana registrada, esto
            -- distingue «nadie contestó» de «contestó el asistente». El margen de 30 s descarta el
            -- aviso que acompaña al propio incidente, igual que `leads_to_attend`.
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
    ),
    buckets as (
        select m.conversation_id, m.assigned_user_id,
            (coalesce(m.reply_after_needed, m.reply_after_in_hands) is not null) as is_answered,
            (coalesce(m.reply_after_needed, m.reply_after_in_hands) is null and m.had_outgoing) as is_assistant_only,
            (coalesce(m.reply_after_needed, m.reply_after_in_hands) is null and not m.had_outgoing) as is_waiting,
            (m.in_hands_at is null) as is_never_queued,
            case when m.needed_at is not null and m.reply_after_needed is not null
                then extract(epoch from (m.reply_after_needed - m.needed_at)) end as customer_wait_seconds,
            case when m.in_hands_at is not null and m.reply_after_in_hands is not null
                then extract(epoch from (m.reply_after_in_hands - m.in_hands_at)) end as advisor_time_seconds
        from measured m
    )
    -- Fila agregada. La mediana NO se puede recomponer a partir de las medianas por asesor, así que
    -- el total se calcula aquí y no en el navegador.
    select 'total'::text, null::uuid, null::text,
        count(*)::bigint,
        count(*) filter (where b.is_answered)::bigint,
        count(*) filter (where b.is_assistant_only)::bigint,
        count(*) filter (where b.is_waiting)::bigint,
        count(*) filter (where b.is_never_queued)::bigint,
        count(*) filter (where b.assigned_user_id is not null)::bigint,
        round(avg(b.customer_wait_seconds))::integer,
        round(percentile_cont(0.5) within group (order by b.customer_wait_seconds))::integer,
        count(b.customer_wait_seconds)::bigint,
        round(avg(b.advisor_time_seconds))::integer,
        round(percentile_cont(0.5) within group (order by b.advisor_time_seconds))::integer,
        count(b.advisor_time_seconds)::bigint
    from buckets b
    having count(*) > 0

    union all

    -- Una fila por asesor. `assigned_user_id` nulo es la bandeja «Sin asignar»: leads que ningún
    -- asesor cubre, que es información útil por sí misma y nunca se esconde.
    select 'advisor'::text, b.assigned_user_id,
        coalesce(nullif(trim(up.display_name), ''), up.email),
        count(*)::bigint,
        count(*) filter (where b.is_answered)::bigint,
        count(*) filter (where b.is_assistant_only)::bigint,
        count(*) filter (where b.is_waiting)::bigint,
        count(*) filter (where b.is_never_queued)::bigint,
        count(*) filter (where b.assigned_user_id is not null)::bigint,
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

revoke all on function public.followup_response_metrics(uuid, timestamptz, timestamptz, text[]) from public, anon;
grant execute on function public.followup_response_metrics(uuid, timestamptz, timestamptz, text[]) to authenticated, service_role;

-- Los asesores que pueden aparecer en el filtro «Asesor» de Seguimiento.
--
-- Hace falta una función porque `public.user_profiles` tiene RLS de «solo yo» (`auth.uid() = id`):
-- el navegador no puede resolver el nombre de otra persona por sí mismo. Hasta hoy el desplegable
-- solo ofrecía «Todos los asesores» y «Sin asignar», es decir, no servía para nada.
--
-- No se filtra por `status = 'open'` a propósito: un asesor que solo tiene asignaciones cerradas
-- debe seguir siendo elegible, o el filtro perdería opciones según el rango de fechas elegido.
create or replace function public.lead_assignment_advisors(p_organization_id uuid)
returns table (user_id uuid, display_name text, open_leads bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.check_is_platform_admin()
        or public.has_organization_role(p_organization_id,
            array['company_owner', 'company_admin', 'project_admin']::public.app_role[])) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    return query
    select a.assigned_user_id,
        coalesce(nullif(trim(up.display_name), ''), up.email, 'Asesor'),
        count(*) filter (where a.status = 'open')::bigint
    from public.lead_assignments a
    left join public.user_profiles up on up.id = a.assigned_user_id
    where a.organization_id = p_organization_id
      and a.assigned_user_id is not null
    group by a.assigned_user_id, up.display_name, up.email
    order by 2;
end;
$$;

revoke all on function public.lead_assignment_advisors(uuid) from public, anon;
grant execute on function public.lead_assignment_advisors(uuid) to authenticated, service_role;
