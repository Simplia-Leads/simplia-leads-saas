-- Conversación 8 de PRODESEG (2026-11-04). Ver N8N_WORKFLOW.md §78 y docs/qa/CONTRATO_CONVERSACIONAL.md.

-- 1) Modelo del bot en datos: cambiarlo para todos es un UPDATE, y revertirlo otro.
--    Una fila de rollout con bot_model gana sobre el valor global (QA de un modelo nuevo en un negocio).
alter table public.qualification_runtime_rollouts
    add column if not exists bot_model text
    check (bot_model is null or bot_model ~ '^[A-Za-z0-9][A-Za-z0-9._-]{2,59}$');

insert into public.billing_settings (key, value, is_public)
values ('bot_model', '{"model": "gpt-4.1-mini"}'::jsonb, false)
on conflict (key) do nothing;

-- 2) Monitor diario, sin modelo: lo que degrada una conversación sin levantar ningún error.
--    Lo lee cron-heartbeat-monitor y avisa a Simplia.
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
$$;

revoke all on function public.conversation_health_findings(timestamptz) from public, anon, authenticated;
grant execute on function public.conversation_health_findings(timestamptz) to service_role;
