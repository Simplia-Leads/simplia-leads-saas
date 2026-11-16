-- =============================================================================
-- Variables de plantilla con datos del lead (Campañas → Fuera de ventana)
-- Doc: docs/campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md §4.1
--
-- Una plantilla puede usar datos que el asistente guardó del lead (producto,
-- ciudad, fecha y hora de su cita, sede). Se congelan en
-- campaign_recipients.source_data.__lead al lanzar la campaña, para que lo que
-- se envía no cambie a mitad de las tandas. El editor cuenta cuántos
-- destinatarios no tienen cada dato (campaign_variable_coverage): si falta, se
-- usa el texto de respaldo o no se le envía, nunca un hueco.
-- Claves espejo de CampaignLeadField en src/domain/campaigns/campaignModel.ts.
-- =============================================================================

-- Datos del lead de una conversación: primero la columna que llena el sync,
-- después los atributos de Chatwoot (contacto o conversación). Solo los no vacíos.
create or replace function public.campaign_lead_fields(p_organization_id uuid, p_conversation_id bigint)
returns jsonb
language sql
stable
security definer
set search_path = public, cw
as $$
    select coalesce((
        select jsonb_strip_nulls(jsonb_build_object(
            'producto', nullif(btrim(coalesce(
                nullif(c.contact_custom_attributes ->> 'producto', ''),
                nullif(c.custom_attributes ->> 'producto', ''),
                nullif(c.conversation_custom_attributes ->> 'producto', ''),
                nullif(ct.custom_attributes ->> 'producto', ''),
                ''
            )), ''),
            'ciudad', nullif(btrim(coalesce(
                nullif(c.ciudad, ''),
                nullif(c.contact_custom_attributes ->> 'ciudad', ''),
                nullif(ct.custom_attributes ->> 'ciudad', ''),
                ''
            )), ''),
            'fecha_cita', nullif(btrim(coalesce(
                nullif(c.fecha_visita, ''),
                nullif(c.contact_custom_attributes ->> 'fecha_visita', ''),
                nullif(ct.custom_attributes ->> 'fecha_visita', ''),
                ''
            )), ''),
            'hora_cita', nullif(btrim(coalesce(
                nullif(c.hora_visita, ''),
                nullif(c.contact_custom_attributes ->> 'hora_visita', ''),
                nullif(ct.custom_attributes ->> 'hora_visita', ''),
                ''
            )), ''),
            'sede', nullif(btrim(coalesce(
                nullif(c.agencia, ''),
                nullif(c.contact_custom_attributes ->> 'agencia', ''),
                nullif(ct.custom_attributes ->> 'agencia', ''),
                ''
            )), '')
        ))
        from cw.conversations_current_v2 c
        left join cw.contacts_current_v2 ct
          on ct.organization_id = c.organization_id and ct.chatwoot_contact_id = c.chatwoot_contact_id
        where c.organization_id = p_organization_id
          and c.chatwoot_conversation_id = p_conversation_id
        limit 1
    ), '{}'::jsonb);
$$;

revoke all on function public.campaign_lead_fields(uuid, bigint) from public, anon, authenticated;
grant execute on function public.campaign_lead_fields(uuid, bigint) to service_role;

-- Igual que en 20261109190000, más source_data.__lead congelado al lanzar.
create or replace function public.campaign_materialize_conversation_recipients(p_campaign_id uuid, p_max integer)
returns integer
language plpgsql
security definer
set search_path = public, cw
as $$
declare
    v_campaign public.campaigns%rowtype;
    v_count integer;
begin
    if not (auth.role() = 'service_role' or auth.role() is null) then
        raise exception 'forbidden' using errcode = '42501';
    end if;
    select * into v_campaign from public.campaigns where id = p_campaign_id for update;
    if not found or v_campaign.audience_source <> 'conversations' then
        raise exception 'campaign not found or not conversation-based' using errcode = 'P0002';
    end if;

    insert into public.campaign_recipients (
        campaign_id, organization_id, phone_e164, display_name, chatwoot_conversation_id, chatwoot_contact_id, channel, source_data
    )
    select
        v_campaign.id,
        v_campaign.organization_id,
        d.phone_e164,
        d.contact_name,
        d.chatwoot_conversation_id,
        d.chatwoot_contact_id,
        d.channel,
        jsonb_build_object('__lead', public.campaign_lead_fields(v_campaign.organization_id, d.chatwoot_conversation_id))
    from (
        select distinct on (coalesce(c.phone_e164, c.chatwoot_conversation_id::text)) c.*
        from public.campaign_conversation_candidates(
            v_campaign.organization_id,
            case when v_campaign.kind = 'window' then 'open' else 'closed' end,
            v_campaign.audience_filters
        ) c
        order by coalesce(c.phone_e164, c.chatwoot_conversation_id::text), c.last_incoming_at desc
    ) d
    where d.phone_e164 is null or not exists (
        select 1 from public.campaign_suppressions s
        where s.organization_id = v_campaign.organization_id and s.phone_e164 = d.phone_e164
    )
    limit greatest(1, coalesce(p_max, 5000))
    on conflict do nothing;

    get diagnostics v_count = row_count;
    return v_count;
end;
$$;

revoke all on function public.campaign_materialize_conversation_recipients(uuid, integer) from public, anon, authenticated;
grant execute on function public.campaign_materialize_conversation_recipients(uuid, integer) to service_role;

-- ¿A cuántos destinatarios les falta cada dato? Para el editor de campañas.
-- Con una campaña lanzada o con lista importada: sus destinatarios pendientes.
-- Si no: los candidatos de conversaciones con los filtros del editor.
-- p_mapping: el variable_mapping del editor ({key: {type, field|column|value}}).
-- Devuelve {total, keys: {key: faltantes}}; «faltante» = vacío antes del respaldo.
create or replace function public.campaign_variable_coverage(
    p_organization_id uuid,
    p_kind text,
    p_campaign_id uuid default null,
    p_filters jsonb default '{}'::jsonb,
    p_mapping jsonb default '{}'::jsonb,
    p_keys text[] default array[]::text[]
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, cw
as $$
declare
    v_campaign public.campaigns%rowtype;
    v_use_recipients boolean := false;
    v_result jsonb;
begin
    if not (auth.role() = 'service_role' or public.can_access_organization_data(p_organization_id)) then
        raise exception 'forbidden' using errcode = '42501';
    end if;
    if p_kind not in ('window', 'template') then
        raise exception 'invalid kind %', p_kind using errcode = '22023';
    end if;

    if p_campaign_id is not null then
        select * into v_campaign from public.campaigns
        where id = p_campaign_id and organization_id = p_organization_id;
        if found then
            v_use_recipients := v_campaign.audience_source = 'import' or v_campaign.status <> 'draft';
        end if;
    end if;

    with targets as (
        select r.display_name as person, r.source_data as data
        from public.campaign_recipients r
        where v_use_recipients
          and r.campaign_id = p_campaign_id
          and r.status in ('pending', 'claimed')
        union all
        select d.contact_name, jsonb_build_object('__lead', public.campaign_lead_fields(p_organization_id, d.chatwoot_conversation_id))
        from (
            select distinct on (coalesce(c.phone_e164, c.chatwoot_conversation_id::text)) c.*
            from public.campaign_conversation_candidates(
                p_organization_id,
                case when p_kind = 'window' then 'open' else 'closed' end,
                coalesce(p_filters, '{}'::jsonb)
            ) c
            where not v_use_recipients
            order by coalesce(c.phone_e164, c.chatwoot_conversation_id::text), c.last_incoming_at desc
        ) d
        where d.phone_e164 is null or not exists (
            select 1 from public.campaign_suppressions s
            where s.organization_id = p_organization_id and s.phone_e164 = d.phone_e164
        )
    ),
    evaluated as (
        select
            k.key,
            case coalesce(p_mapping -> k.key ->> 'type', '')
                -- Espejo de firstName(): un nombre vacío o que es solo un número no sirve.
                when 'lead_name' then case
                    when btrim(coalesce(t.person, '')) = '' or btrim(t.person) ~ '^\+?\d[\d\s]*$' then ''
                    else 'x'
                end
                when 'lead_field' then btrim(coalesce(t.data -> '__lead' ->> (p_mapping -> k.key ->> 'field'), ''))
                when 'column' then btrim(coalesce(t.data ->> (p_mapping -> k.key ->> 'column'), ''))
                when 'fixed' then btrim(coalesce(p_mapping -> k.key ->> 'value', ''))
                else ''
            end as value
        from targets t
        cross join unnest(coalesce(p_keys, array[]::text[])) as k(key)
    )
    select jsonb_build_object(
        'total', (select count(*) from targets),
        'keys', coalesce((
            select jsonb_object_agg(x.key, x.missing)
            from (select e.key, count(*) filter (where e.value = '') as missing from evaluated e group by e.key) x
        ), '{}'::jsonb)
    ) into v_result;

    return v_result;
end;
$$;

revoke all on function public.campaign_variable_coverage(uuid, text, uuid, jsonb, jsonb, text[]) from public, anon;
grant execute on function public.campaign_variable_coverage(uuid, text, uuid, jsonb, jsonb, text[]) to authenticated, service_role;
