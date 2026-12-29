-- Invitación a WhatsApp del canal «Sitio web» (2026-12-15, pedido del dueño).
--
-- Cuando un visitante escribe por el chat del sitio web, el PRIMER mensaje de la conversación recibe
-- una invitación a continuar por WhatsApp: un mensaje que el negocio edita y su enlace (wa.me). Se
-- manda UNA vez por conversación y nunca más. Lo envía `chatwoot-label-webhook` por la API de Chatwoot
-- (sin modelo, sin cobro), como el aviso de «asistente apagado».
--
-- 1. Tres columnas en `organization_channel_bot_settings` (la fila por canal): interruptor, mensaje y
--    enlace. SIN FILA o con el interruptor en false = no se manda nada: ningún canal cambia al aplicar
--    esta migración.
-- 2. `website_whatsapp_invites`: la reserva de «ya se invitó a esta conversación». La llave única
--    (negocio, conversación) es lo que garantiza una sola invitación, aunque Chatwoot reintente la
--    entrega o lleguen dos mensajes a la vez. NO se purga: borrar una fila volvería a invitar a una
--    conversación vieja.
-- 3. `claim_website_whatsapp_invite`: reclama la invitación de una conversación. Devuelve el id de la
--    reserva si toca mandarla, o NULL si ya se mandó o si este no es el primer mensaje del visitante
--    (hay un mensaje entrante anterior en `cw.messages_v2`: una conversación que ya existía antes de
--    encender la función no se invita).

alter table public.organization_channel_bot_settings
    add column if not exists website_whatsapp_invite_enabled boolean not null default false,
    add column if not exists website_whatsapp_invite_message text,
    add column if not exists website_whatsapp_invite_url text;

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'channel_bot_settings_invite_message_length'
          and conrelid = 'public.organization_channel_bot_settings'::regclass
    ) then
        alter table public.organization_channel_bot_settings
            add constraint channel_bot_settings_invite_message_length
            check (website_whatsapp_invite_message is null or char_length(website_whatsapp_invite_message) <= 300);
    end if;
    if not exists (
        select 1 from pg_constraint
        where conname = 'channel_bot_settings_invite_url_shape'
          and conrelid = 'public.organization_channel_bot_settings'::regclass
    ) then
        -- Solo wa.me o api.whatsapp.com/send?phone=, con el número en dígitos (mismo criterio que
        -- `isValidWhatsAppUrl` de src/domain/channels/websiteWhatsAppInvite.ts).
        alter table public.organization_channel_bot_settings
            add constraint channel_bot_settings_invite_url_shape
            check (
                website_whatsapp_invite_url is null
                or website_whatsapp_invite_url = ''
                or website_whatsapp_invite_url ~ '^https://wa\.me/[0-9]{7,15}$'
                or website_whatsapp_invite_url ~ '^https://api\.whatsapp\.com/send\?phone=[0-9]{7,15}$'
            );
    end if;
end
$$;

comment on column public.organization_channel_bot_settings.website_whatsapp_invite_enabled is
    'Solo para el canal Sitio web: true = el primer mensaje de cada conversación nueva recibe la invitación a WhatsApp (mensaje + enlace). Default false: ningún canal existente cambia.';
comment on column public.organization_channel_bot_settings.website_whatsapp_invite_message is
    'Texto de la invitación (máx. 300 caracteres, texto plano). El enlace NO va aquí: se concatena al enviar.';
comment on column public.organization_channel_bot_settings.website_whatsapp_invite_url is
    'Enlace de WhatsApp del negocio: https://wa.me/<dígitos> o https://api.whatsapp.com/send?phone=<dígitos>.';

create table if not exists public.website_whatsapp_invites (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    chatwoot_account_id bigint not null,
    chatwoot_conversation_id bigint not null,
    chatwoot_inbox_id bigint,
    status text not null default 'claimed' check (status in ('claimed', 'sent', 'failed', 'skipped')),
    detail text,
    created_at timestamptz not null default now(),
    constraint website_whatsapp_invites_one_per_conversation unique (organization_id, chatwoot_conversation_id)
);

alter table public.website_whatsapp_invites enable row level security;
revoke all on table public.website_whatsapp_invites from anon, authenticated;

comment on table public.website_whatsapp_invites is
    'Una fila por conversación del canal Sitio web a la que ya se le decidió la invitación a WhatsApp (sent/failed = se intentó, skipped = no era el primer mensaje). Su llave única es lo que impide invitar dos veces. Solo service_role. Nunca se purga por antigüedad.';

create or replace function public.claim_website_whatsapp_invite(
    p_organization_id uuid,
    p_chatwoot_account_id bigint,
    p_conversation_id bigint,
    p_inbox_id bigint,
    p_message_id bigint default null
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
        raise exception 'claim_website_whatsapp_invite is not callable by %', coalesce(auth.role(), 'unknown')
            using errcode = '42501';
    end if;

    perform pg_advisory_xact_lock(hashtextextended('wa-invite:' || p_organization_id::text || ':' || p_conversation_id::text, 0));

    -- Ya se decidió para esta conversación (invitada o descartada): nunca más.
    if exists (
        select 1
        from public.website_whatsapp_invites i
        where i.organization_id = p_organization_id
          and i.chatwoot_conversation_id = p_conversation_id
    ) then
        return null;
    end if;

    -- Hay un mensaje entrante anterior del visitante: la conversación ya existía, este no es el primero.
    if exists (
        select 1
        from cw.messages_v2 m
        where m.organization_id = p_organization_id
          and m.chatwoot_conversation_id = p_conversation_id
          and m.message_direction = 'incoming'
          and coalesce(m.is_private, false) = false
          and (p_message_id is null or m.chatwoot_message_id <> p_message_id)
    ) then
        insert into public.website_whatsapp_invites (organization_id, chatwoot_account_id, chatwoot_conversation_id, chatwoot_inbox_id, status, detail)
        values (p_organization_id, p_chatwoot_account_id, p_conversation_id, p_inbox_id, 'skipped', 'not_first_message');
        return null;
    end if;

    insert into public.website_whatsapp_invites (organization_id, chatwoot_account_id, chatwoot_conversation_id, chatwoot_inbox_id)
    values (p_organization_id, p_chatwoot_account_id, p_conversation_id, p_inbox_id)
    returning id into v_id;
    return v_id;
end;
$function$;

revoke all on function public.claim_website_whatsapp_invite(uuid, bigint, bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function public.claim_website_whatsapp_invite(uuid, bigint, bigint, bigint, bigint) to service_role;
