-- Fase 3 del rediseño del 2026-12-01: Operación mide al asistente y a cada persona del equipo.
--
--   1. team_lead_performance(org, desde, hasta): una fila por miembro del negocio (todos los roles), más
--      «Sin asignar» y el total. Reemplaza a followup_response_metrics (que vivía en Seguimiento):
--        asignados          → filas de lead_assignments con asesor y assigned_at en el rango;
--        respondidos        → hay una respuesta de una PERSONA (lead_human_replies) después de la asignación;
--        sin responder      → el resto, incluidos los que solo respondió el asistente (decisión del dueño);
--        tiempo promedio    → desde la asignación (≈ el aviso por correo) hasta esa primera respuesta. Excluye
--                             los *claims* (assigned_by = 'claim'): el lead pasó a ser suyo AL responder, así
--                             que medirían ~0 s y mentirían a favor;
--        acciones / citas / ventas → organization_action_log sobre leads, acreditadas a quien cuenta
--                             (on_behalf_of_user_id si Simplia actuó a su nombre, si no actor_user_id).
--      La fila 'total' se calcula aquí y no en el navegador: el promedio general es sobre TODAS las muestras,
--      no el promedio de los promedios.
--      «Respondido» cuenta la primera respuesta de cualquier persona del equipo, sea o no el asesor: lo que
--      importa al cliente es que alguien le contestó. Si fue otro, queda en Actividad como atendio_lead_ajeno.
--   2. handoff_cases(org): el árbol publicado y lo necesario para listar en Operación los casos que llegan a un
--      asesor en ESTE negocio. Las preguntas y opciones son lo que el cliente ya ve en el chat.
--   3. followup_response_metrics se borra: sus tarjetas ya no se muestran y la reemplaza (1).

-- 1 ---------------------------------------------------------------------------------------------------------
create or replace function public.team_lead_performance(
    p_organization_id uuid,
    p_from timestamptz,
    p_to timestamptz
)
returns table (
    scope text,
    user_id uuid,
    member_name text,
    member_role text,
    member_status text,
    assigned bigint,
    answered bigint,
    unanswered bigint,
    avg_response_seconds integer,
    response_samples bigint,
    actions bigint,
    appointments bigint,
    sales bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
    v_from timestamptz := coalesce(p_from, now() - interval '30 days');
    v_to timestamptz := coalesce(p_to, now());
begin
    -- Quien ve Operación: es evidencia del desempeño de personas, no la ve un asesor ni marketing.
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.check_is_platform_admin()
        or public.has_organization_role(p_organization_id,
            array['company_owner', 'company_admin', 'project_admin', 'viewer']::public.app_role[])) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    return query
    with assigned_leads as (
        select la.conversation_id, la.assigned_user_id, la.assigned_at, la.assigned_by,
            (select min(h.replied_at) from public.lead_human_replies h
              where h.organization_id = p_organization_id
                and h.conversation_id = la.conversation_id
                and h.replied_at >= la.assigned_at) as first_reply_at
        from public.lead_assignments la
        where la.organization_id = p_organization_id
          and la.assigned_at >= v_from
          and la.assigned_at < v_to
    ),
    measured as (
        select a.*,
            case when a.first_reply_at is not null and a.assigned_by <> 'claim'
                then extract(epoch from (a.first_reply_at - a.assigned_at)) end as response_seconds
        from assigned_leads a
    ),
    by_member as (
        select m.assigned_user_id as member_id,
            count(*)::bigint as n_assigned,
            count(*) filter (where m.first_reply_at is not null)::bigint as n_answered,
            count(*) filter (where m.first_reply_at is null)::bigint as n_unanswered,
            round(avg(m.response_seconds))::integer as avg_seconds,
            count(m.response_seconds)::bigint as n_samples
        from measured m
        group by m.assigned_user_id
    ),
    lead_actions as (
        select coalesce(l.on_behalf_of_user_id, l.actor_user_id) as member_id,
            count(*)::bigint as n_actions,
            count(*) filter (where l.action = 'schedule_human_appointment')::bigint as n_appointments,
            count(*) filter (where l.action in ('register_sale', 'record_manual_sale'))::bigint as n_sales
        from public.organization_action_log l
        where l.organization_id = p_organization_id
          and l.resource_type = 'lead'
          and l.result = 'success'
          and l.created_at >= v_from
          and l.created_at < v_to
          and coalesce(l.on_behalf_of_user_id, l.actor_user_id) is not null
        group by 1
    ),
    members as (
        select om.user_id as member_id,
            coalesce(nullif(btrim(up.display_name), ''), up.email) as the_name,
            om.role::text as the_role,
            om.status as the_status
        from public.organization_members om
        left join public.user_profiles up on up.id = om.user_id
        where om.organization_id = p_organization_id
    ),
    member_rows as (
        select coalesce(mem.member_id, bm.member_id) as member_id, mem.the_name, mem.the_role, mem.the_status,
            bm.n_assigned, bm.n_answered, bm.n_unanswered, bm.avg_seconds, bm.n_samples
        from members mem
        full outer join (select * from by_member b where b.member_id is not null) bm on bm.member_id = mem.member_id
    )
    -- Total del negocio: promedio sobre todas las muestras.
    select 'total'::text, null::uuid, null::text, null::text, null::text,
        count(*)::bigint,
        count(*) filter (where m.first_reply_at is not null)::bigint,
        count(*) filter (where m.first_reply_at is null)::bigint,
        round(avg(m.response_seconds))::integer,
        count(m.response_seconds)::bigint,
        coalesce((select sum(a.n_actions) from lead_actions a), 0)::bigint,
        coalesce((select sum(a.n_appointments) from lead_actions a), 0)::bigint,
        coalesce((select sum(a.n_sales) from lead_actions a), 0)::bigint
    from measured m

    union all

    -- Una fila por miembro, tenga o no datos: el dueño quiere ver a todo el equipo. Un exmiembro con datos en el
    -- rango también sale, para que el total cuadre.
    select 'member'::text, coalesce(mr.member_id, la.member_id),
        mr.the_name, mr.the_role, mr.the_status,
        coalesce(mr.n_assigned, 0), coalesce(mr.n_answered, 0), coalesce(mr.n_unanswered, 0),
        mr.avg_seconds, coalesce(mr.n_samples, 0),
        coalesce(la.n_actions, 0), coalesce(la.n_appointments, 0), coalesce(la.n_sales, 0)
    from member_rows mr
    full outer join lead_actions la on la.member_id = mr.member_id

    union all

    -- Lo que no tiene asesor: dice a quién le falta cubrir el reparto.
    select 'unassigned'::text, null::uuid, null::text, null::text, null::text,
        b.n_assigned, b.n_answered, b.n_unanswered, b.avg_seconds, b.n_samples,
        0::bigint, 0::bigint, 0::bigint
    from by_member b
    where b.member_id is null;
end;
$$;

revoke all on function public.team_lead_performance(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.team_lead_performance(uuid, timestamptz, timestamptz) to authenticated, service_role;

-- 2 ---------------------------------------------------------------------------------------------------------
create or replace function public.handoff_cases(p_organization_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, bre
as $$
declare
    v_project_id uuid;
    v_result jsonb;
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.check_is_platform_admin()
        or public.is_organization_member(p_organization_id)) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    select ip.bre_project_id into v_project_id
    from public.integration_project_ids ip
    where ip.organization_id = p_organization_id and ip.integration = 'n8n'
    limit 1;

    select jsonb_build_object(
        'businessName', (select o.name from public.organizations o where o.id = p_organization_id),
        'botEnabled', (select p.bot_enabled from bre.projects p where p.id = v_project_id),
        'published', pv.id is not null,
        'versionNumber', pv.version_number,
        'publishedAt', pv.published_at,
        'tree', pv.qualifying_tree_snapshot
    )
    into v_result
    from (select 1) one
    left join lateral (
        select v.id, v.version_number, v.published_at, v.qualifying_tree_snapshot
        from bre.prompt_versions v
        where v.project_id = v_project_id and v.status = 'published'
        order by v.version_number desc
        limit 1
    ) pv on true;

    return v_result;
end;
$$;

revoke all on function public.handoff_cases(uuid) from public, anon;
grant execute on function public.handoff_cases(uuid) to authenticated, service_role;

-- 3 ---------------------------------------------------------------------------------------------------------
drop function if exists public.followup_response_metrics(uuid, text[], integer);
