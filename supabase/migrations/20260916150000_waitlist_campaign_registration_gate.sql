-- Evita que las campañas de recordatorio de Simplia Waitlist escriban a
-- contactos que ya se registraron o que rechazaron la invitacion.
-- La funcion es consumida por n8n mediante una conexion Postgres directa.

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
            ocs.step_1_delay_minutes,
            ocs.step_1_message,
            ocs.step_2_delay_minutes,
            ocs.step_2_message,
            ocs.handoff_enabled,
            ocs.handoff_delay_minutes,
            ocs.grace_minutes,
            ocs.quiet_recent_minutes,
            oca.chatwoot_account_id,
            rtrim(coalesce(oca.chatwoot_base_url, 'https://app.chatwoot.com'), '/')
                || '/api/v1/accounts/' || oca.chatwoot_account_id || '/' as url_chatwoot,
            public.get_organization_secret(ocs.organization_id, 'chatwoot_api_token') as chatwoot_api_token
        from public.organization_campaign_settings ocs
        join bre.projects p on p.organization_id = ocs.organization_id
        join public.organization_chatwoot_accounts oca on oca.organization_id = ocs.organization_id
        where ocs.enabled
          and p.bot_enabled
          and public.can_run_organization_automation(ocs.organization_id)
          and public.organization_plan_tier(ocs.organization_id) = 'paid'
          and public.service_hours_open_at(p.id, v_now)
        order by ocs.organization_id, p.created_at asc
    ),
    recent as (
        select h.session_id, h.bre_project_id, h.conversation_id, h.channel,
               h.pipeline_stage, h.message, h.created_at
        from public.n8n_chat_histories h
        where h.created_at >= v_now - interval '24 hours'
          and h.session_id is not null
          and h.conversation_id is not null
          and h.bre_project_id is not null
    ),
    conversation_state as (
        select distinct on (r.session_id)
            r.session_id, r.bre_project_id, r.conversation_id,
            r.channel, r.pipeline_stage
        from recent r
        order by r.session_id, r.created_at desc
    ),
    last_human as (
        select distinct on (r.session_id) r.session_id,
               r.created_at as last_human_at
        from recent r
        where r.message->>'type' = 'human'
        order by r.session_id, r.created_at desc
    ),
    candidates as (
        select b.organization_id, cs.bre_project_id, cs.conversation_id,
               cs.channel, lh.last_human_at,
               b.step_1_delay_minutes, b.step_1_message,
               b.step_2_delay_minutes, b.step_2_message,
               b.handoff_enabled, b.handoff_delay_minutes,
               b.grace_minutes, b.url_chatwoot, b.chatwoot_api_token
        from conversation_state cs
        join last_human lh on lh.session_id = cs.session_id
        join businesses b on b.project_id = cs.bre_project_id
        left join public.waitlist_reminder_state wrs
          on wrs.account_id = b.chatwoot_account_id
         and wrs.conversation_id = cs.conversation_id
        where coalesce(cs.pipeline_stage, '') not in
              ('cita_agendada', 'desinteresado', 'tiene_dudas')
          and lh.last_human_at <= v_now - make_interval(mins => b.quiet_recent_minutes)
          -- Chatwoot ya no tiene esta conversación: una persona la borró. No se
          -- reclama, porque no hay a quién escribirle y el reclamo solo
          -- produciría un 404 cada 5 minutos hasta agotar la ventana de gracia.
          --
          -- El casteo va de bigint a text y NUNCA al revés. conversation_id es
          -- text libre: hacer conversation_id::bigint puede tumbar toda la
          -- campaña con 22P02 si una sola fila trae un valor no numérico.
          and not exists (
              select 1
              from cw.conversation_source_tombstones t
              where t.organization_id = b.organization_id
                and t.chatwoot_conversation_id::text = cs.conversation_id
          )
          -- Un rechazo corta todas las campañas futuras para esa conversacion.
          and wrs.waitlist_rejected_at is null
          -- Un registro en cualquiera de las dos tablas corta la campaña,
          -- aunque el estado auxiliar aun no tenga signup_id.
          and not exists (
              select 1
              from public.waitlist_signups ws
              where (
                  nullif(regexp_replace(coalesce(wrs.whatsapp, ''), '\\D', '', 'g'), '') is not null
                  and regexp_replace(coalesce(ws.whatsapp, ''), '\\D', '', 'g') =
                      regexp_replace(coalesce(wrs.whatsapp, ''), '\\D', '', 'g')
              )
              or (
                  nullif(lower(btrim(coalesce(wrs.email, ''))), '') is not null
                  and lower(btrim(coalesce(ws.email, ''))) = lower(btrim(coalesce(wrs.email, '')))
              )
          )
          and not exists (
              select 1
              from public.giveaway_signups gs
              where (
                  nullif(regexp_replace(coalesce(wrs.whatsapp, ''), '\\D', '', 'g'), '') is not null
                  and regexp_replace(coalesce(gs.whatsapp, ''), '\\D', '', 'g') =
                      regexp_replace(coalesce(wrs.whatsapp, ''), '\\D', '', 'g')
              )
              or (
                  nullif(lower(btrim(coalesce(wrs.email, ''))), '') is not null
                  and lower(btrim(coalesce(gs.email, ''))) = lower(btrim(coalesce(wrs.email, '')))
              )
          )
    ),
    due as (
        select c.organization_id, c.bre_project_id, c.conversation_id,
               c.channel, c.url_chatwoot, c.chatwoot_api_token,
               step.followup_key, step.message, step.due_at
        from candidates c
        cross join lateral (
            values
                ('step_1', c.step_1_message,
                 c.last_human_at + make_interval(mins => c.step_1_delay_minutes),
                 c.last_human_at + make_interval(mins => c.step_1_delay_minutes + c.grace_minutes)),
                ('step_2', c.step_2_message,
                 c.last_human_at + make_interval(mins => c.step_2_delay_minutes),
                 c.last_human_at + make_interval(mins => c.step_2_delay_minutes + c.grace_minutes)),
                ('handoff', null::text,
                 c.last_human_at + make_interval(mins => c.handoff_delay_minutes),
                 c.last_human_at + interval '24 hours')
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
            select 1 from public.n8n_followups_sent f
            where f.organization_id = d.organization_id
              and f.bre_project_id = d.bre_project_id
              and f.conversation_id = d.conversation_id
              and f.followup_key = d.followup_key
        )
        order by d.bre_project_id, d.conversation_id, d.due_at desc
        limit v_limit
    ),
    claimed as (
        insert into public.n8n_followups_sent
            (organization_id, bre_project_id, conversation_id, followup_key,
             channel, status, sent_at, metadata)
        select e.organization_id, e.bre_project_id, e.conversation_id,
               e.followup_key, e.channel, 'claimed', v_now,
               jsonb_build_object('due_at', e.due_at, 'claimed_at', v_now)
        from eligible e
        on conflict (organization_id, bre_project_id, conversation_id, followup_key)
        do nothing
        returning public.n8n_followups_sent.id,
                  public.n8n_followups_sent.organization_id,
                  public.n8n_followups_sent.bre_project_id,
                  public.n8n_followups_sent.conversation_id,
                  public.n8n_followups_sent.followup_key,
                  public.n8n_followups_sent.channel
    )
    select c.id, c.organization_id, c.bre_project_id, c.conversation_id,
           c.followup_key, e.message, c.channel, e.url_chatwoot,
           e.chatwoot_api_token
    from claimed c
    join eligible e on e.organization_id = c.organization_id
                   and e.bre_project_id = c.bre_project_id
                   and e.conversation_id = c.conversation_id
                   and e.followup_key = c.followup_key;
end;
$function$;

comment on function public.claim_due_followups(integer) is
    'Reclama seguimientos vencidos excluyendo registros de waitlist/giveaway, rechazos de waitlist y conversaciones borradas en Chatwoot.';

grant execute on function public.claim_due_followups(integer) to service_role;
