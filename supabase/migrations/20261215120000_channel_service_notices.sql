-- Avisos por canal (2026-12-15, pedido del dueño). Cada canal tiene TRES interruptores:
--   1. Asistente de Ventas (ya existía: `bot_enabled`).
--   2. «Avisar cuando escriban fuera de horario» (`off_hours_notice_enabled`): con el asistente
--      encendido y el negocio fuera de su horario de atención, si está encendido el cliente recibe
--      UN aviso con la hora de apertura; apagado, el asistente no le responde nada.
--   3. «Avisar que les responderemos pronto» (`bot_off_notice_enabled`): con el asistente apagado
--      en ese canal, si está encendido el cliente recibe «Gracias por tu mensaje. Te responderemos
--      lo antes posible.»; apagado, no recibe nada.
--
-- Los dos avisos son solo información: no retienen el mensaje ni prometen una respuesta
-- automática a la hora de apertura. Salen una vez por conversación cada 12 horas.
--
-- SIN FILA = COMO ANTES (asistente encendido, aviso de horario encendido, aviso de apagado
-- apagado), así que ningún canal existente cambia de comportamiento con esta migración. Los
-- canales NUEVOS que conecta el negocio entran con los tres interruptores apagados: lo hace
-- `organization-integrations-api` al crear la fila de procedencia, no esta migración.

alter table public.organization_channel_bot_settings
    add column if not exists off_hours_notice_enabled boolean not null default true,
    add column if not exists bot_off_notice_enabled boolean not null default false;

comment on column public.organization_channel_bot_settings.off_hours_notice_enabled is
    'Con el asistente encendido y el negocio fuera de horario: true = el cliente recibe el aviso de horario (n8n OUT_OF_HOURS_NOTICE, gobernado por record_assistant_incident); false = el asistente no responde nada. Default true para no cambiar lo que ya hacían los canales existentes.';
comment on column public.organization_channel_bot_settings.bot_off_notice_enabled is
    'Con el asistente apagado en este canal: true = el cliente recibe «Gracias por tu mensaje. Te responderemos lo antes posible.» (una vez por conversación cada 12 h, lo manda chatwoot-label-webhook); false = silencio. Default false: antes un canal apagado no respondía nada.';

-- Registro de los avisos de «asistente apagado» ya mandados. Sirve para mandar uno solo por
-- conversación (y por ventana) aunque el cliente escriba varios mensajes seguidos, y para saber
-- qué se le dijo a quién. Solo inserción desde `service_role`; se conserva 30 días.
create table if not exists public.channel_off_notices (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    chatwoot_account_id bigint not null,
    chatwoot_conversation_id bigint not null,
    chatwoot_inbox_id bigint,
    status text not null default 'claimed' check (status in ('claimed', 'sent', 'failed')),
    detail text,
    created_at timestamptz not null default now()
);

create index if not exists channel_off_notices_conversation_idx
    on public.channel_off_notices (organization_id, chatwoot_conversation_id, created_at desc);

alter table public.channel_off_notices enable row level security;
revoke all on table public.channel_off_notices from anon, authenticated;

comment on table public.channel_off_notices is
    'Avisos «Gracias por tu mensaje. Te responderemos lo antes posible.» mandados a un cliente cuyo canal tiene el asistente apagado. Un aviso por conversación cada 12 h. Solo service_role. Se purgan a los 30 días.';

-- Reclama, de forma atómica, el derecho a mandar el aviso de esta conversación. Devuelve el id de
-- la fila si toca mandarlo, o NULL si ya se mandó uno dentro de la ventana. El candado asesor
-- evita que dos mensajes simultáneos del mismo cliente manden dos avisos.
create or replace function public.claim_channel_off_notice(
    p_organization_id uuid,
    p_chatwoot_account_id bigint,
    p_conversation_id bigint,
    p_inbox_id bigint,
    p_window_hours integer default 12
)
returns uuid
language plpgsql
volatile
security definer
set search_path to 'public'
as $function$
declare
    v_id uuid;
begin
    if not (auth.role() is null or auth.role() = 'service_role') then
        raise exception 'claim_channel_off_notice is not callable by %', coalesce(auth.role(), 'unknown')
            using errcode = '42501';
    end if;

    perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text || ':' || p_conversation_id::text, 0));

    delete from public.channel_off_notices
    where organization_id = p_organization_id
      and created_at < now() - interval '30 days';

    if exists (
        select 1
        from public.channel_off_notices n
        where n.organization_id = p_organization_id
          and n.chatwoot_conversation_id = p_conversation_id
          and n.status <> 'failed'
          and n.created_at > now() - make_interval(hours => greatest(coalesce(p_window_hours, 12), 1))
    ) then
        return null;
    end if;

    insert into public.channel_off_notices (organization_id, chatwoot_account_id, chatwoot_conversation_id, chatwoot_inbox_id)
    values (p_organization_id, p_chatwoot_account_id, p_conversation_id, p_inbox_id)
    returning id into v_id;
    return v_id;
end;
$function$;

revoke all on function public.claim_channel_off_notice(uuid, bigint, bigint, bigint, integer) from public, anon, authenticated;
grant execute on function public.claim_channel_off_notice(uuid, bigint, bigint, bigint, integer) to service_role;
