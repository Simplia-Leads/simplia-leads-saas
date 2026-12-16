-- Bandejas y aprobaciones, fase 9: campaña de asesor (WhatsApp y correo)
-- (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5 «Campañas de asesor», docs/campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md).
--
-- Una campaña puede ser PARA un asesor: quien la arma (un administrador, `campaigns.created_by`) elige a quién le
-- llegan las respuestas. Los destinatarios que responden pasan a «Leads por atender» de ese asesor, con la etiqueta
-- `gestion_humana` (el servidor la escribe en Chatwoot; esta migración solo lleva la cola de lo pendiente).
--
-- Qué hace:
--   1. `campaigns.advisor_user_id`: el asesor de la campaña (nulo = campaña normal, como siempre).
--   2. `campaign_recipients.advisor_route_*`: en qué paso va la asignación de cada respuesta (`pending` → `claimed`
--      → `routed`/`skipped`) y qué se hizo. Es la cola que lee el `campaign-dispatch-worker`.
--   3. `reconcile_campaign_replies`: igual que antes, más (a) el cruce por CORREO del contacto, porque una campaña de
--      correo no guarda celular, y (b) deja la respuesta en `pending` cuando la campaña es de un asesor.
--   4. `claim_campaign_advisor_routes` / `finish_campaign_advisor_route`: reclamar de forma atómica y cerrar.
--
-- Lo que NO hace: escribir en Chatwoot ni tocar `lead_assignments`. Eso lo hace la Edge Function, con las mismas
-- reglas que «Enviar a un asesor» (`planCampaignReplyAssignment`): nunca le quita el lead a otro asesor, no toca lo
-- que ya está en el Historial ni una cita que el asistente agendó.
--
-- Reproducible sobre una base vacía: solo columnas, índices y funciones. NO se agrega ninguna tabla.

-- 1 ---------------------------------------------------------------------------------------------------------
alter table public.campaigns
    add column if not exists advisor_user_id uuid references auth.users(id) on delete set null;

comment on column public.campaigns.advisor_user_id is
    'Campaña de asesor: las respuestas de los destinatarios van a los «Leads por atender» de esta persona. Nulo = campaña normal. Lo elige quien arma la campaña (created_by) y tiene que ser miembro activo.';

create index if not exists campaigns_advisor_idx
    on public.campaigns (organization_id, advisor_user_id)
    where advisor_user_id is not null and deleted_at is null;

-- 2 ---------------------------------------------------------------------------------------------------------
alter table public.campaign_recipients
    add column if not exists advisor_route_state text,
    add column if not exists advisor_route_claimed_at timestamptz,
    add column if not exists advisor_route_attempts integer not null default 0,
    add column if not exists advisor_routed_at timestamptz,
    add column if not exists advisor_route_outcome text;

alter table public.campaign_recipients drop constraint if exists campaign_recipients_advisor_route_state_check;
alter table public.campaign_recipients
    add constraint campaign_recipients_advisor_route_state_check
    check (advisor_route_state is null or advisor_route_state in ('pending', 'claimed', 'routed', 'skipped'));

alter table public.campaign_recipients drop constraint if exists campaign_recipients_advisor_route_outcome_check;
alter table public.campaign_recipients
    add constraint campaign_recipients_advisor_route_outcome_check
    check (advisor_route_outcome is null or advisor_route_outcome in (
        'assigned', 'advisor_already_owner', 'kept_owner', 'in_history', 'booked',
        'advisor_inactive', 'conversation_missing', 'failed'
    ));

-- Solo lo pendiente: las campañas normales nunca entran (el estado nace nulo) y lo ya resuelto sale del índice.
create index if not exists campaign_recipients_advisor_route_idx
    on public.campaign_recipients (replied_at)
    where advisor_route_state in ('pending', 'claimed');

-- Cruce de respuestas por correo del contacto (la campaña de correo no guarda celular).
create index if not exists contacts_current_v2_email_lower_idx
    on cw.contacts_current_v2 (organization_id, (lower(coalesce(email, ''))));

-- 3 ---------------------------------------------------------------------------------------------------------
-- Igual que la versión de 20261109190000, con dos cambios marcados (ADVISOR_CAMPAIGN_2026_12_17).
create or replace function public.reconcile_campaign_replies(p_limit integer default 2000)
returns integer
language plpgsql
security definer
set search_path = public, cw
as $$
declare
    v_count integer;
begin
    if not (auth.role() = 'service_role' or auth.role() is null) then
        raise exception 'forbidden' using errcode = '42501';
    end if;

    with pending as (
        select r.id, r.organization_id, r.chatwoot_conversation_id, r.phone_e164, r.sent_at,
               -- ADVISOR_CAMPAIGN_2026_12_17 (a): el correo del destinatario, para cruzar por el contacto.
               nullif(lower(btrim(coalesce(r.email, ''))), '') as email_norm,
               c.advisor_user_id
        from public.campaign_recipients r
        join public.campaigns c on c.id = r.campaign_id
        where r.status = 'sent'
          and r.replied_at is null
          and r.sent_at > now() - interval '30 days'
        order by r.sent_at desc
        limit greatest(1, least(coalesce(p_limit, 2000), 10000))
    ),
    matched as (
        select p.id, p.advisor_user_id, reply.chatwoot_conversation_id, reply.created_at_chatwoot, reply.content
        from pending p
        join lateral (
            select m.chatwoot_conversation_id, m.created_at_chatwoot, m.content
            from cw.messages_v2 m
            where m.organization_id = p.organization_id
              and m.message_direction = 'incoming'
              and not coalesce(m.is_private, false)
              and m.created_at_chatwoot > p.sent_at
              and (
                  m.chatwoot_conversation_id = p.chatwoot_conversation_id
                  or (
                      p.phone_e164 is not null
                      and m.chatwoot_conversation_id in (
                          select c.chatwoot_conversation_id
                          from cw.contacts_current_v2 ct
                          join cw.conversations_current_v2 c
                            on c.organization_id = ct.organization_id and c.chatwoot_contact_id = ct.chatwoot_contact_id
                          where ct.organization_id = p.organization_id
                            and regexp_replace(coalesce(ct.phone_number, ''), '\D', '', 'g')
                                = regexp_replace(p.phone_e164, '\D', '', 'g')
                      )
                  )
                  or (
                      p.email_norm is not null
                      and m.chatwoot_conversation_id in (
                          select c.chatwoot_conversation_id
                          from cw.contacts_current_v2 ct
                          join cw.conversations_current_v2 c
                            on c.organization_id = ct.organization_id and c.chatwoot_contact_id = ct.chatwoot_contact_id
                          where ct.organization_id = p.organization_id
                            and lower(coalesce(ct.email, '')) = p.email_norm
                      )
                  )
              )
            order by m.created_at_chatwoot asc
            limit 1
        ) reply on true
    )
    update public.campaign_recipients r
    set replied_at = matched.created_at_chatwoot,
        reply_conversation_id = matched.chatwoot_conversation_id,
        first_reply_preview = left(coalesce(matched.content, ''), 280),
        -- ADVISOR_CAMPAIGN_2026_12_17 (b): una campaña de asesor deja la respuesta en la cola de asignación.
        advisor_route_state = case when matched.advisor_user_id is not null then 'pending' else r.advisor_route_state end
    from matched
    where r.id = matched.id;

    get diagnostics v_count = row_count;
    return v_count;
end;
$$;

revoke all on function public.reconcile_campaign_replies(integer) from public, anon, authenticated;
grant execute on function public.reconcile_campaign_replies(integer) to service_role;

-- 4 ---------------------------------------------------------------------------------------------------------
-- Reclama las respuestas que esperan asesor. Atómico y seguro en paralelo (`for update skip locked`); un reclamo
-- de más de 15 minutos sin cerrar (la función murió a medias) vuelve a estar disponible.
create or replace function public.claim_campaign_advisor_routes(p_limit integer default 100)
returns table (
    recipient_id uuid,
    organization_id uuid,
    campaign_id uuid,
    advisor_user_id uuid,
    conversation_id text
)
language plpgsql
volatile
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
    if not (auth.role() is null or auth.role() = 'service_role') then
        raise exception 'claim_campaign_advisor_routes is not callable by %', coalesce(auth.role(), 'unknown')
            using errcode = '42501';
    end if;

    return query
    with picked as (
        select r.id
        from public.campaign_recipients r
        where r.reply_conversation_id is not null
          and (
              r.advisor_route_state = 'pending'
              or (r.advisor_route_state = 'claimed' and r.advisor_route_claimed_at < now() - interval '15 minutes')
          )
        order by r.replied_at asc nulls last
        limit greatest(1, least(coalesce(p_limit, 100), 500))
        for update skip locked
    ),
    claimed as (
        update public.campaign_recipients r
           set advisor_route_state = 'claimed',
               advisor_route_claimed_at = now(),
               advisor_route_attempts = r.advisor_route_attempts + 1
          from picked
         where r.id = picked.id
        returning r.id, r.organization_id, r.campaign_id, r.reply_conversation_id
    )
    select cl.id, cl.organization_id, cl.campaign_id, c.advisor_user_id, cl.reply_conversation_id::text
      from claimed cl
      join public.campaigns c on c.id = cl.campaign_id
     where c.advisor_user_id is not null;
end;
$$;

revoke all on function public.claim_campaign_advisor_routes(integer) from public, anon, authenticated;
grant execute on function public.claim_campaign_advisor_routes(integer) to service_role;

-- Cierra un reclamo. `p_outcome` nulo = no se pudo (error de Chatwoot): vuelve a la cola, y tras 5 intentos queda
-- «skipped» con `failed` para no insistir para siempre.
create or replace function public.finish_campaign_advisor_route(p_recipient_id uuid, p_outcome text default null)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
    if not (auth.role() is null or auth.role() = 'service_role') then
        raise exception 'finish_campaign_advisor_route is not callable by %', coalesce(auth.role(), 'unknown')
            using errcode = '42501';
    end if;

    if p_outcome is null then
        update public.campaign_recipients r
           set advisor_route_state = case when r.advisor_route_attempts >= 5 then 'skipped' else 'pending' end,
               advisor_route_outcome = case when r.advisor_route_attempts >= 5 then 'failed' else r.advisor_route_outcome end,
               advisor_route_claimed_at = null
         where r.id = p_recipient_id and r.advisor_route_state = 'claimed';
        return;
    end if;

    update public.campaign_recipients r
       set advisor_route_state = case when p_outcome = 'assigned' then 'routed' else 'skipped' end,
           advisor_route_outcome = p_outcome,
           advisor_routed_at = now(),
           advisor_route_claimed_at = null
     where r.id = p_recipient_id and r.advisor_route_state = 'claimed';
end;
$$;

revoke all on function public.finish_campaign_advisor_route(uuid, text) from public, anon, authenticated;
grant execute on function public.finish_campaign_advisor_route(uuid, text) to service_role;
