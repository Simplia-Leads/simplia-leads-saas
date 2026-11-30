-- Avisos al equipo que hoy NO llegan (2026-11-30, docs/operacion/REPARTO_DE_LEADS_POR_PRODUCTO.md).
--
-- 1. Una segunda derivación de la misma solicitud no avisaba a nadie. El disparador insertaba con
--    `on conflict (request_id) do nothing`, y el patrón existe en producción: 3 solicitudes hicieron
--    handoff → resume → handoff → resume → handoff (38 turnos de derivación, 32 avisos). Cada vez el
--    cliente volvió a pedir una persona y nadie se enteró.
-- 2. Tres situaciones prometen que una persona actuará y no generan ningún correo:
--      · handoff_no_engine: el asistente del negocio aún no tiene versión publicada (o el motor está
--        apagado) y escribió «una persona se pondrá en contacto». Hoy salía, solo si había correo
--        conectado y en modo real, por el Gmail del negocio, solo a doubts_email y sin mirar
--        notify_doubts. En prueba no salía nunca.
--      · booking_failed: «No pude confirmar la reserva… Un asesor revisará tu solicitud».
--      · model_failed: «Su mensaje quedó registrado y le responderemos por este mismo chat».
--    Decisión del dueño: avisar solo lo crítico que hay que gestionar. «Reunión sin calendario» y
--    «fuera de horario» son informativos y NO entran.

-- =============================================================================
-- 1. Volver a avisar cuando la solicitud vuelve a derivar
-- =============================================================================
alter table public.qualification_handoff_notifications
    add column if not exists notify_count integer not null default 1,
    add column if not exists first_sent_at timestamptz;

-- Las filas ya enviadas cuentan su primer envío.
update public.qualification_handoff_notifications
   set first_sent_at = sent_at
 where first_sent_at is null and sent_at is not null;

-- Tope: el primer aviso más dos reavisos. Una conversación que entra y sale de derivación cada
-- minuto (las corridas de QA del 2026-11-05) no puede llenar la bandeja de un asesor.
create or replace function public.queue_qualification_handoff_on_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
    v_reason_code text := coalesce(new.state->>'handoffReason', '');
    v_after_data boolean := coalesce(new.state->>'handoffAfterData' = 'true', false);
    v_reason text;
begin
    -- Solo la TRANSICIÓN a handoff. `commit_qualification_turn` es el único que cambia el estado y
    -- escribe el turno justo después, en la misma transacción. Seguir en handoff no es derivar otra
    -- vez: es el cliente escribiendo mientras espera.
    if new.status <> 'handoff' or old.status is not distinct from 'handoff' then
        return new;
    end if;

    v_reason := case
        when v_reason_code = 'model_promised'
            then 'El asistente le indicó que una persona del equipo lo contactará.'
        when v_after_data and v_reason_code = 'no_match'
            then 'No respondió con una opción clara del filtro y dejó sus datos.'
        when v_after_data and v_reason_code <> 'human_request'
            then 'Eligió una respuesta del filtro que pasa al equipo y dejó sus datos.'
        -- `old.state->>'nodeKey'` es lo que el turno llamaba `node_key_before`: sin pregunta en pantalla,
        -- la derivación solo pudo venir de pedir una persona.
        when v_reason_code = 'human_request' or old.state->>'nodeKey' is null
            then 'El visitante solicitó atención de una persona del equipo.'
        else 'Una respuesta del filtro requiere seguimiento del equipo.'
    end;

    insert into public.qualification_handoff_notifications (request_id, organization_id, conversation_id, reason)
    values (new.id, new.organization_id, new.conversation_id, v_reason)
    on conflict (request_id) do update
        set reason = excluded.reason,
            status = 'pending',
            attempts = 0,
            next_attempt_at = now(),
            lease_until = null,
            last_error = null,
            chatwoot_label_status = 'pending',
            chatwoot_label_attempts = 0,
            next_label_attempt_at = now(),
            chatwoot_label_error = null,
            notify_count = public.qualification_handoff_notifications.notify_count + 1
        -- Solo se rearma lo que ya terminó. Uno pendiente o en curso va a salir igual, y uno fallido
        -- se reintenta solo: rearmarlo lo duplicaría.
        where public.qualification_handoff_notifications.status in ('sent', 'no_recipient')
          and public.qualification_handoff_notifications.notify_count < 3;

    return new;
end;
$function$;

revoke all on function public.queue_qualification_handoff_on_status() from public, anon, authenticated;

drop trigger if exists queue_qualification_handoff_after_turn on public.qualification_turns;
drop function if exists public.queue_qualification_handoff();

drop trigger if exists queue_qualification_handoff_on_status on public.qualification_requests;
create trigger queue_qualification_handoff_on_status
    after update of status on public.qualification_requests
    for each row execute function public.queue_qualification_handoff_on_status();

-- =============================================================================
-- 2. Avisos al equipo que no son una derivación del motor
-- =============================================================================
-- Bandeja propia y no una columna más de qualification_handoff_notifications: esa tabla cuelga de
-- una solicitud (request_id es su PK) y estos avisos existen justamente donde no hay solicitud
-- (motor apagado) o donde no son una derivación (un fallo). Tampoco tocan etiquetas ni cobro: no hay
-- fase de Chatwoot aquí, a propósito.
create table if not exists public.lead_team_notices (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    project_id uuid references bre.projects(id) on delete set null,
    conversation_id text not null,
    kind text not null check (kind in ('handoff_no_engine', 'booking_failed', 'model_failed')),
    reason text not null,
    detail text,
    -- El producto que n8n detectó en este mismo turno (EXTRAER_DATOS_TEMPRANO), para el reparto.
    product_hint text,
    status text not null default 'pending'
        check (status in ('pending', 'processing', 'sent', 'failed', 'no_recipient')),
    attempts integer not null default 0,
    next_attempt_at timestamptz not null default now(),
    lease_until timestamptz,
    last_error text,
    provider_message_id text,
    advisor_user_id uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    sent_at timestamptz
);

create index if not exists lead_team_notices_due
    on public.lead_team_notices (next_attempt_at)
    where status in ('pending', 'failed', 'processing');
create index if not exists lead_team_notices_throttle
    on public.lead_team_notices (organization_id, conversation_id, kind, created_at desc);

comment on table public.lead_team_notices is
    'Avisos al asesor y al negocio por eventos críticos que no son una derivación del motor: handoff_no_engine, booking_failed, model_failed. Los encola enqueue_lead_team_notice (con límite) y los envía qualification-handoff-dispatcher. No toca etiquetas ni cobro.';

alter table public.lead_team_notices enable row level security;
grant all on public.lead_team_notices to service_role;

-- Límites, para que un incidente no llene la bandeja de nadie:
--   · una misma conversación, un aviso por tipo cada 12 h;
--   · los fallos (booking_failed, model_failed) de un negocio, 10 por hora como máximo. Si OpenAI cae,
--     se caen TODAS las conversaciones a la vez; pasado el tope siguen visibles en «Leads para
--     atender», que es donde se trabajan.
create or replace function public.enqueue_lead_team_notice(
    p_organization_id uuid,
    p_conversation_id text,
    p_kind text,
    p_detail text default null,
    p_product_hint text default null,
    p_project_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
    v_conversation text := nullif(btrim(coalesce(p_conversation_id, '')), '');
    v_id uuid;
begin
    if not (auth.role() is null or auth.role() = 'service_role') then
        raise exception 'enqueue_lead_team_notice is not callable by %', coalesce(auth.role(), 'unknown')
            using errcode = '42501';
    end if;
    if p_organization_id is null or v_conversation is null
        or p_kind not in ('handoff_no_engine', 'booking_failed', 'model_failed') then
        raise exception 'Faltan datos del aviso' using errcode = '22023';
    end if;

    if exists (
        select 1 from public.lead_team_notices n
         where n.organization_id = p_organization_id
           and n.conversation_id = v_conversation
           and n.kind = p_kind
           and n.created_at > now() - interval '12 hours'
    ) then
        return jsonb_build_object('queued', false, 'reason', 'already_notified');
    end if;

    if p_kind in ('booking_failed', 'model_failed') and (
        select count(*) from public.lead_team_notices n
         where n.organization_id = p_organization_id
           and n.kind in ('booking_failed', 'model_failed')
           and n.created_at > now() - interval '1 hour'
    ) >= 10 then
        return jsonb_build_object('queued', false, 'reason', 'organization_rate_limit');
    end if;

    insert into public.lead_team_notices (
        organization_id, project_id, conversation_id, kind, reason, detail, product_hint
    )
    values (
        p_organization_id, p_project_id, v_conversation, p_kind,
        case p_kind
            when 'handoff_no_engine' then 'El asistente le indicó que una persona del equipo lo contactará.'
            when 'booking_failed' then 'No se pudo guardar la reserva que el cliente pidió.'
            else 'El asistente no pudo responder y el cliente sigue esperando.'
        end,
        left(nullif(btrim(coalesce(p_detail, '')), ''), 500),
        left(nullif(btrim(coalesce(p_product_hint, '')), ''), 200)
    )
    returning id into v_id;

    return jsonb_build_object('queued', true, 'id', v_id);
end;
$function$;

revoke all on function public.enqueue_lead_team_notice(uuid, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.enqueue_lead_team_notice(uuid, text, text, text, text, uuid) to service_role;

-- Mismo patrón que claim_qualification_handoff_notifications, con tope de intentos: un aviso que
-- falla seis veces (un correo que rebota siempre) no se reintenta para siempre.
create or replace function public.claim_lead_team_notices(
    p_id uuid default null,
    p_limit integer default 10
)
returns setof public.lead_team_notices
language plpgsql
security definer
set search_path = public
as $function$
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    return query
    with due as (
        select n.id from public.lead_team_notices n
         where (p_id is null or n.id = p_id)
           and n.attempts < 6
           and (n.status in ('pending', 'failed') and n.next_attempt_at <= now()
                or n.status = 'processing' and n.lease_until < now())
         order by n.created_at
         limit greatest(1, least(p_limit, 25))
         for update skip locked
    )
    update public.lead_team_notices n
       set status = 'processing', attempts = n.attempts + 1,
           lease_until = now() + interval '2 minutes', last_error = null
      from due
     where n.id = due.id
    returning n.*;
end;
$function$;

revoke all on function public.claim_lead_team_notices(uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_lead_team_notices(uuid, integer) to service_role;
