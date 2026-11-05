-- El monitor diario también avisa de la peor degradación posible: decirle al cliente que su cita quedó
-- registrada sin haberla guardado. Visto en vivo el 2026-11-04 (N8N_WORKFLOW.md §78): sin ningún error.
-- Una prueba gratuita no guarda reservas a propósito (TRIAL_PERSIST_GATE), así que no cuenta.
create or replace function public.conversation_health_findings(
    p_since timestamptz default now() - interval '24 hours'
)
returns table(kind text, organization_id uuid, organization_name text, conversation_id text, detail text)
language sql
stable
security definer
set search_path = public
as $$
    -- Se le dijo al cliente «ya avisé al equipo» y no había a quién avisar.
    select 'handoff_no_recipient'::text, n.organization_id, o.name, n.conversation_id,
        coalesce(n.last_error, 'Sin destinatario para el aviso.')
    from public.qualification_handoff_notifications n
    join public.organizations o on o.id = n.organization_id
    where n.status = 'no_recipient' and n.created_at >= p_since

    union all
    -- Se retomó porque el cliente seguía interesado y volvió a derivar.
    select 'reopened_then_handoff'::text, r.organization_id, o.name, r.conversation_id,
        'Se retomó ' || (r.state->>'reopenCount') || ' vez/veces y volvió a derivar.'
    from public.qualification_requests r
    join public.organizations o on o.id = r.organization_id
    where r.status = 'handoff' and coalesce((r.state->>'reopenCount')::int, 0) >= 1
      and exists (
          select 1 from public.qualification_turns t
          where t.request_id = r.id and t.action = 'handoff' and t.created_at >= p_since
      )

    union all
    -- La misma pregunta se le hizo tres veces o más al mismo cliente.
    select 'repeated_question'::text, r.organization_id, o.name, r.conversation_id,
        'La pregunta ' || t.node_key_after || ' se hizo ' || count(*) || ' veces.'
    from public.qualification_turns t
    join public.qualification_requests r on r.id = t.request_id
    join public.organizations o on o.id = r.organization_id
    where t.created_at >= p_since and t.action in ('ask', 'clarify', 'resume') and t.node_key_after is not null
    group by r.organization_id, o.name, r.conversation_id, t.node_key_after
    having count(*) >= 3

    union all
    -- Confirmó una cita o reunión al cliente y no hay ninguna fila de esa conversación.
    select distinct 'confirmed_without_booking'::text, m.organization_id, o.name, m.chatwoot_conversation_id::text,
        'Se le confirmó al cliente y no se guardó la reserva.'
    from cw.messages_v2 m
    join public.organizations o on o.id = m.organization_id
    join bre.projects p on p.organization_id = m.organization_id
    where m.created_at >= p_since
      and m.message_direction = 'outgoing'
      and (m.content ilike '%ha sido registrada correctamente%'
        or m.content ilike '%quedó registrada para%'
        or m.content ilike '%ha sido agendada con éxito%')
      and public.organization_plan_tier(m.organization_id) <> 'trial'
      and not exists (
          select 1 from public.scheduled_appointments a
          where a.bre_project_id = p.id and a.conversation_id = m.chatwoot_conversation_id::text
      )
$$;

revoke all on function public.conversation_health_findings(timestamptz) from public, anon, authenticated;
grant execute on function public.conversation_health_findings(timestamptz) to service_role;
