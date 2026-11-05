-- Que ningún cliente se quede sin respuesta (docs/qualification/MAPA_DE_LA_CONVERSACION.md, fase 4).
--
-- Si el modelo o la transcripción fallaban, o si el cliente escribía fuera de horario, no recibía nada y el
-- negocio no se enteraba: el aviso de error solo le llegaba a Simplia. Aquí queda lo que pasó, para el aviso
-- en la app y para que el lead aparezca en «Leads para atender».
create table if not exists public.assistant_incidents (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    conversation_id text not null,
    kind text not null check (kind in ('model_failed', 'audio_failed', 'out_of_hours')),
    detail text,
    created_at timestamptz not null default now()
);

comment on table public.assistant_incidents is
    'Mensajes que el asistente no pudo responder con normalidad. Telemetría: se conservan 30 días (los borra qualification-runtime-api al registrar uno nuevo). Lectura para el aviso de la app; la escritura es solo de service_role.';

create index if not exists assistant_incidents_org_recent_idx
    on public.assistant_incidents (organization_id, created_at desc);
create index if not exists assistant_incidents_conversation_idx
    on public.assistant_incidents (organization_id, conversation_id, kind, created_at desc);

alter table public.assistant_incidents enable row level security;

drop policy if exists assistant_incidents_member_read on public.assistant_incidents;
create policy assistant_incidents_member_read
on public.assistant_incidents
for select to authenticated
using (public.is_organization_member(organization_id) or public.check_is_platform_admin());

revoke all on public.assistant_incidents from anon, authenticated;
grant select on public.assistant_incidents to authenticated;

-- La campaña de seguimiento, cuando un negocio la enciende, también le escribe a quien ya mostró interés: son
-- los leads más valiosos, y por defecto se quedaban fuera. No se enciende sola: consume mensajes del negocio.
alter table public.organization_campaign_settings
    alter column eligible_stages set default array['bienvenida', 'solicita_informacion', 'interesado']::text[];

update public.organization_campaign_settings
set eligible_stages = array['bienvenida', 'solicita_informacion', 'interesado']::text[]
where enabled is not true
  and eligible_stages = array['bienvenida', 'solicita_informacion']::text[];

-- «Leads para atender» gana dos motivos: el asistente no pudo responder, y escribió fuera de horario.
create or replace function public.leads_to_attend(p_organization_id uuid, p_days integer default 30, p_limit integer default 200)
returns table (
    conversation_id text,
    reason text,
    waiting_since timestamptz,
    product text,
    lead_name text,
    contact text,
    missing_fields text[],
    appointment_date date,
    appointment_time time
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_sees_all boolean;
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.is_organization_member(p_organization_id)
        or public.check_is_platform_admin()) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    v_sees_all := coalesce(auth.role(), '') = 'service_role'
        or public.check_is_platform_admin()
        or public.has_organization_role(p_organization_id, array['company_owner', 'company_admin', 'project_admin']::public.app_role[]);

    return query
    with latest as (
        select distinct on (r.conversation_id) r.*
        from public.qualification_requests r
        where r.organization_id = p_organization_id
        order by r.conversation_id, r.opened_at desc
    ),
    incidents as (
        select distinct on (i.conversation_id) i.conversation_id, i.kind, i.created_at
        from public.assistant_incidents i
        where i.organization_id = p_organization_id
          and i.created_at >= now() - interval '3 days'
        order by i.conversation_id, i.created_at desc
    ),
    enriched as (
        select l.id, l.conversation_id, l.status, l.project_id,
            l.state->>'handoffReason' as handoff_reason,
            l.state->'captures'->>'producto_interes' as product,
            last_turn.action as last_action,
            -- Si el asistente volvió a responder después, ese fallo ya quedó atrás.
            case when inc.created_at >= coalesce(last_turn.created_at, l.opened_at) then inc.kind end as incident_kind,
            greatest(l.opened_at, last_turn.created_at, l.booked_at, inc.created_at,
                (select max(v.received_at) from public.lead_request_values v where v.request_id = l.id)) as waiting_since,
            (select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = l.id and v.field_key = 'full_name') as lead_name,
            coalesce((select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = l.id and v.field_key = 'phone'),
                (select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = l.id and v.field_key = 'email')) as contact,
            appointment.appointment_date, appointment.appointment_time
        from latest l
        left join incidents inc on inc.conversation_id = l.conversation_id
        left join lateral (
            select t.action, t.created_at from public.qualification_turns t
            where t.request_id = l.id order by t.created_at desc, t.id desc limit 1
        ) last_turn on true
        left join lateral (
            select a.appointment_date, a.appointment_time from public.scheduled_appointments a
            where a.bre_project_id = l.project_id and a.conversation_id = l.conversation_id
              and a.status = 'scheduled' and a.appointment_date >= current_date
            order by a.appointment_date, a.appointment_time limit 1
        ) appointment on true
    ),
    classified as (
        select e.*,
            public.qualification_missing_fields(e.id) as missing,
            case
                when e.incident_kind in ('model_failed', 'audio_failed') then 'assistant_failed'
                when e.incident_kind = 'out_of_hours' then 'out_of_hours'
                when e.last_action = 'declined_interest' then null
                when e.status = 'reserved' and e.appointment_date is not null then 'booked'
                when e.status = 'reserved' then null
                when e.last_action = 'postponed' then 'postponed'
                when e.status = 'handoff' and e.handoff_reason = 'human_request' then 'asked_for_person'
                when e.status = 'handoff' then 'handed_off'
                when e.status in ('qualified', 'bypass') then 'data'
                else null
            end as base_reason
        from enriched e
    ),
    rows_found as (
        select c.conversation_id, c.base_reason, c.missing, c.waiting_since, c.product, c.lead_name, c.contact,
            c.appointment_date, c.appointment_time
        from classified c
        where c.base_reason is not null
        union all
        -- Escribió y nunca llegó al motor: fuera de horario desde el primer mensaje, por ejemplo.
        select inc.conversation_id,
            case when inc.kind = 'out_of_hours' then 'out_of_hours' else 'assistant_failed' end,
            '{}'::text[], inc.created_at, null::text, null::text, null::text, null::date, null::time
        from incidents inc
        where not exists (select 1 from latest l where l.conversation_id = inc.conversation_id)
    )
    select f.conversation_id,
        case when f.base_reason = 'data' then
            case when cardinality(f.missing) > 0 then 'data_missing' else 'data_complete' end
        else f.base_reason end,
        f.waiting_since, f.product, f.lead_name, f.contact,
        case when f.base_reason in ('data', 'postponed') then f.missing else '{}'::text[] end,
        f.appointment_date, f.appointment_time
    from rows_found f
    where f.waiting_since >= now() - make_interval(days => greatest(p_days, 1))
      -- Una persona ya lo está atendiendo: está en la Cola de Trabajo Diaria.
      and not exists (
          select 1 from cw.conversations_current_v2 cv
          where cv.organization_id = p_organization_id
            and cv.chatwoot_conversation_id::text = f.conversation_id
            and cv.labels && array['seguimiento_humano', 'cita_agendada_humano', 'venta_exitosa']
      )
      and (v_sees_all
        or exists (
            select 1 from public.lead_assignments a
            where a.organization_id = p_organization_id and a.conversation_id = f.conversation_id
              and a.status = 'open' and a.assigned_user_id = auth.uid()
        )
        or exists (
            select 1 from public.organization_member_products p
            where p.organization_id = p_organization_id and p.user_id = auth.uid()
              and p.product_value = any(string_to_array(f.product, ', '))
        ))
    order by case f.base_reason
            when 'assistant_failed' then 0 when 'asked_for_person' then 1 when 'data' then 2
            when 'handed_off' then 3 when 'out_of_hours' then 4 when 'postponed' then 5 else 6 end,
        f.waiting_since asc
    limit greatest(p_limit, 1);
end;
$$;

revoke all on function public.leads_to_attend(uuid, integer, integer) from public, anon;
grant execute on function public.leads_to_attend(uuid, integer, integer) to authenticated, service_role;
