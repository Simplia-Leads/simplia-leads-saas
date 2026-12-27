-- «Enviar plantilla» desde la conversación cuando la ventana de 24 h de WhatsApp ya cerró (decisión del dueño,
-- 2026-12-26; docs/campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md §«Plantilla desde la conversación»).
--
-- Un envío así es una campaña de un solo destinatario con origen «conversación»: reutiliza el envío por Graph, la
-- nota privada en Chatwoot y `release_campaign_recipient`, que congela su costo como el de cualquier campaña, y
-- aparece en Campañas → Historial.
--
-- Qué agrega:
--   1. campaigns.origin ('campaign' | 'conversation') y campaigns.conversation_request_id, con un índice único por
--      negocio: un doble clic (la misma solicitud) nunca manda dos plantillas.
--   2. public.start_conversation_template_send(...): crea la campaña ya terminada y su destinatario ya reclamado
--      (`claimed`), en una transacción, para que `campaign-dispatch-worker` nunca lo tome y `campaigns-api` lo libere
--      con `release_campaign_recipient` después de enviar. Solo service_role. Una solicitud repetida devuelve
--      `duplicate` con el estado del intento anterior (`previousStatus`: `sent`, `claimed` o `failed`), y nunca manda
--      otra. Un `failed` puede ser una entrega sin confirmar (Meta no respondió y la plantilla pudo llegar): por eso
--      solo `campaigns-api` decide si se puede reintentar (`template_not_sent`), no este estado.
--
-- Reproducible sobre una base vacía: dos columnas con default, un índice y una función.

-- 1 ---------------------------------------------------------------------------------------------------------
alter table public.campaigns
    add column if not exists origin text not null default 'campaign';

alter table public.campaigns drop constraint if exists campaigns_origin_check;
alter table public.campaigns
    add constraint campaigns_origin_check check (origin in ('campaign', 'conversation'));

alter table public.campaigns
    add column if not exists conversation_request_id uuid;

create unique index if not exists campaigns_conversation_request_key
    on public.campaigns (organization_id, conversation_request_id)
    where conversation_request_id is not null;

comment on column public.campaigns.origin is
    'campaign = creada en Campañas; conversation = una plantilla enviada desde la conversación (un destinatario).';
comment on column public.campaigns.conversation_request_id is
    'Id de la solicitud del navegador al enviar una plantilla desde la conversación: repetirla no manda otra.';

-- 2 ---------------------------------------------------------------------------------------------------------
create or replace function public.start_conversation_template_send(
    p_organization_id uuid,
    p_user_id uuid,
    p_request_id uuid,
    p_template_id uuid,
    p_conversation_id bigint,
    p_contact_id bigint,
    p_phone_e164 text,
    p_display_name text,
    p_values jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_template_name text;
    v_template_status text;
    v_campaign uuid;
    v_recipient uuid;
    v_previous text;
begin
    if coalesce(auth.role(), 'service_role') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    if p_request_id is null or p_conversation_id is null or nullif(btrim(coalesce(p_phone_e164, '')), '') is null then
        raise exception 'Faltan datos para enviar la plantilla.' using errcode = '22023';
    end if;

    select t.name, t.status into v_template_name, v_template_status
    from public.whatsapp_templates t
    where t.id = p_template_id and t.organization_id = p_organization_id and t.deleted_at is null;
    if v_template_name is null then
        raise exception 'La plantilla no existe.' using errcode = 'P0001';
    end if;
    if v_template_status <> 'APPROVED' then
        raise exception 'La plantilla todavía no está aprobada por Meta.' using errcode = 'P0001';
    end if;

    insert into public.campaigns (
        organization_id, kind, audience_source, name, status, template_id, variable_mapping, audience_filters,
        batch_size, batch_interval_minutes, started_at, completed_at, created_by, updated_by, origin,
        conversation_request_id
    )
    values (
        p_organization_id, 'template', 'conversations',
        left(format('Conversación #%s · %s', p_conversation_id, v_template_name), 120),
        'completed', p_template_id, '{}'::jsonb, jsonb_build_object('conversationId', p_conversation_id),
        1, 0, now(), now(), p_user_id, p_user_id, 'conversation', p_request_id
    )
    on conflict (organization_id, conversation_request_id) where conversation_request_id is not null do nothing
    returning id into v_campaign;

    if v_campaign is null then
        select r.status into v_previous
        from public.campaigns c
        join public.campaign_recipients r on r.campaign_id = c.id
        where c.organization_id = p_organization_id and c.conversation_request_id = p_request_id
        limit 1;
        return jsonb_build_object('duplicate', true, 'previousStatus', v_previous);
    end if;

    insert into public.campaign_recipients (
        campaign_id, organization_id, phone_e164, display_name, source_data, chatwoot_conversation_id,
        chatwoot_contact_id, channel, status, claimed_at, attempts
    )
    values (
        v_campaign, p_organization_id, p_phone_e164, coalesce(p_display_name, ''),
        jsonb_build_object('__values', coalesce(p_values, '{}'::jsonb)), p_conversation_id, p_contact_id,
        'whatsapp', 'claimed', now(), 1
    )
    returning id into v_recipient;

    return jsonb_build_object('duplicate', false, 'campaignId', v_campaign, 'recipientId', v_recipient);
end;
$$;

revoke all on function public.start_conversation_template_send(uuid, uuid, uuid, uuid, bigint, bigint, text, text, jsonb)
    from public, anon, authenticated;
grant execute on function public.start_conversation_template_send(uuid, uuid, uuid, uuid, bigint, bigint, text, text, jsonb)
    to service_role;
