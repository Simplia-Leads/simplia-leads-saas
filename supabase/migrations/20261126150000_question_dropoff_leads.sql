-- Detalle de «Dónde se quedan los leads»: quiénes están detrás de cada número.
--
-- `public.qualification_question_dropoff` (migración 20261105140000) entrega tres
-- conteos por pregunta —llegaron, sin responder, pasaron a una persona— y hasta hoy
-- eran un callejón sin salida: el dueño veía «8 se quedaron aquí» y no tenía forma de
-- saber quiénes. Esta función devuelve esos leads.
--
-- Los predicados de cada cubeta son COPIA EXACTA de los de la función agregada. Si se
-- cambia uno, hay que cambiar el otro, o la lista dirá una cosa y el número otra.
--
-- A diferencia de la agregada, el detalle trae nombre y contacto, así que solo lo ve
-- quien ve todo el negocio (los mismos roles que `leads_to_attend`): un asesor no
-- recibe los datos de los leads de otros. La tarjeta en la app ya se muestra solo con
-- ese permiso.
create or replace function public.qualification_question_dropoff_leads(
    p_organization_id uuid,
    p_node_key text,
    p_bucket text,
    p_days integer default 30,
    p_limit integer default 200
)
returns table (
    conversation_id text,
    lead_name text,
    contact text,
    status text,
    last_activity_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if p_bucket not in ('reached', 'stuck', 'handed_off') then
        raise exception 'Cubeta desconocida: %', p_bucket using errcode = '22023';
    end if;

    if not (coalesce(auth.role(), '') = 'service_role'
        or public.check_is_platform_admin()
        or public.has_organization_role(p_organization_id,
            array['company_owner', 'company_admin', 'project_admin']::public.app_role[])) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    return query
    with requests as (
        select r.id, r.conversation_id, r.status, r.state, r.opened_at, r.closed_at,
            (select max(t.created_at) from public.qualification_turns t where t.request_id = r.id) as last_turn_at
        from public.qualification_requests r
        where r.organization_id = p_organization_id
          and r.opened_at >= now() - make_interval(days => greatest(p_days, 1))
    ),
    visits as (
        select r.id, step.value->>'nodeKey' as node_key from requests r,
            jsonb_array_elements(coalesce(r.state->'path', '[]'::jsonb)) step
        union
        select r.id, r.state->>'nodeKey' from requests r where r.state->>'nodeKey' is not null
        union
        select r.id, r.state->>'handoffNodeKey' from requests r where r.state->>'handoffNodeKey' is not null
    ),
    matched as (
        select distinct r.id, r.conversation_id, r.status, r.opened_at, r.last_turn_at
        from visits v
        join requests r on r.id = v.id
        where v.node_key = p_node_key
          and case p_bucket
              when 'reached' then true
              when 'stuck' then r.status = 'active' and r.closed_at is null
                  and r.state->>'nodeKey' = p_node_key
                  and coalesce(r.last_turn_at, r.opened_at) < now() - interval '1 day'
              when 'handed_off' then r.status = 'handoff' and r.state->>'handoffNodeKey' = p_node_key
          end
    )
    select m.conversation_id,
        (select v.field_value #>> '{}' from public.lead_request_values v
            where v.request_id = m.id and v.field_key = 'full_name'),
        coalesce(
            (select v.field_value #>> '{}' from public.lead_request_values v
                where v.request_id = m.id and v.field_key = 'phone'),
            (select v.field_value #>> '{}' from public.lead_request_values v
                where v.request_id = m.id and v.field_key = 'email')),
        m.status,
        coalesce(m.last_turn_at, m.opened_at)
    from matched m
    order by coalesce(m.last_turn_at, m.opened_at) desc
    limit greatest(p_limit, 1);
end;
$$;

revoke all on function public.qualification_question_dropoff_leads(uuid, text, text, integer, integer) from public, anon;
grant execute on function public.qualification_question_dropoff_leads(uuid, text, text, integer, integer) to authenticated, service_role;
