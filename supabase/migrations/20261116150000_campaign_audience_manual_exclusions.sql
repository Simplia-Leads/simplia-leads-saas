-- =============================================================================
-- Campañas: quitar leads a mano de la audiencia
-- Doc: docs/campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md §4.2
--
-- En «Leads que ya escribieron», el editor muestra la lista de candidatos y deja
-- desmarcar a quien no debe recibir la campaña. Se guarda en
-- campaigns.audience_filters.excludeConversationIds (bigint[]) y se aplica aquí,
-- en la única función de candidatos: así el contador, el lanzamiento, el costo
-- estimado y la cobertura de variables respetan la misma exclusión.
-- Igual que 20261109190000, más ese filtro.
-- =============================================================================

create or replace function public.campaign_conversation_candidates(
    p_organization_id uuid,
    p_mode text,
    p_filters jsonb default '{}'::jsonb
)
returns table (
    chatwoot_conversation_id bigint,
    chatwoot_contact_id bigint,
    channel text,
    contact_name text,
    phone_e164 text,
    labels text[],
    last_incoming_at timestamptz,
    window_expires_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, cw
as $$
#variable_conflict use_column
declare
    v_filters jsonb := coalesce(p_filters, '{}'::jsonb);
    v_channels text[];
    v_include text[];
    v_exclude text[];
    v_excluded_conversations bigint[];
    v_from timestamptz;
    v_to timestamptz;
begin
    if not (auth.role() = 'service_role' or auth.role() is null or public.can_access_organization_data(p_organization_id)) then
        raise exception 'forbidden' using errcode = '42501';
    end if;
    if p_mode not in ('open', 'closed') then
        raise exception 'invalid mode %', p_mode using errcode = '22023';
    end if;

    v_channels := coalesce(
        (select array_agg(x) from jsonb_array_elements_text(coalesce(v_filters -> 'channels', '[]'::jsonb)) as x),
        array[]::text[]
    );
    v_include := coalesce(
        (select array_agg(x) from jsonb_array_elements_text(coalesce(v_filters -> 'includeLabels', '[]'::jsonb)) as x),
        array[]::text[]
    );
    v_exclude := coalesce(
        (select array_agg(x) from jsonb_array_elements_text(coalesce(v_filters -> 'excludeLabels', '["desinteresado"]'::jsonb)) as x),
        array[]::text[]
    );
    -- Solo enteros: un valor raro en el JSON se ignora en vez de romper la consulta.
    v_excluded_conversations := coalesce(
        (select array_agg(x::bigint)
         from jsonb_array_elements_text(coalesce(v_filters -> 'excludeConversationIds', '[]'::jsonb)) as x
         where x ~ '^[0-9]{1,18}$'),
        array[]::bigint[]
    );
    v_from := nullif(v_filters ->> 'lastIncomingFrom', '')::timestamptz;
    v_to := nullif(v_filters ->> 'lastIncomingTo', '')::timestamptz;

    return query
    with base as (
        select
            c.chatwoot_conversation_id as conv_id,
            c.chatwoot_contact_id as contact_id,
            public.campaign_channel_kind(i.channel_type) as kind,
            coalesce(nullif(ct.name, ''), nullif(c.nombre_completo, ''), nullif(c.meta -> 'sender' ->> 'name', ''), '') as person,
            coalesce(nullif(ct.phone_number, ''), nullif(c.meta -> 'sender' ->> 'phone_number', ''), nullif(c.celular, '')) as raw_phone,
            coalesce(c.labels, array[]::text[]) as conv_labels,
            (
                select max(m.created_at_chatwoot)
                from cw.messages_v2 m
                where m.organization_id = c.organization_id
                  and m.chatwoot_conversation_id = c.chatwoot_conversation_id
                  and m.message_direction = 'incoming'
                  and not coalesce(m.is_private, false)
            ) as last_in
        from cw.conversations_current_v2 c
        join cw.inboxes_v2 i
          on i.organization_id = c.organization_id and i.chatwoot_inbox_id = c.chatwoot_inbox_id
        left join cw.contacts_current_v2 ct
          on ct.organization_id = c.organization_id and ct.chatwoot_contact_id = c.chatwoot_contact_id
        where c.organization_id = p_organization_id
          and c.chatwoot_conversation_id > 0
          and not (c.chatwoot_conversation_id = any(v_excluded_conversations))
    ),
    shaped as (
        select
            b.*,
            case
                when public.campaign_channel_window_hours(b.kind) is null then null::timestamptz
                else b.last_in + make_interval(hours => public.campaign_channel_window_hours(b.kind))
            end as expires,
            case
                when regexp_replace(coalesce(b.raw_phone, ''), '\D', '', 'g') ~ '^[1-9][0-9]{7,14}$'
                    then '+' || regexp_replace(b.raw_phone, '\D', '', 'g')
                else null
            end as phone
        from base b
        where b.last_in is not null
    )
    select s.conv_id, s.contact_id, s.kind, s.person, s.phone, s.conv_labels, s.last_in, s.expires
    from shaped s
    where (cardinality(v_channels) = 0 or s.kind = any(v_channels))
      and (cardinality(v_include) = 0 or s.conv_labels && v_include)
      and not (s.conv_labels && v_exclude)
      and (v_from is null or s.last_in >= v_from)
      and (v_to is null or s.last_in <= v_to)
      and (
          (p_mode = 'open'
              and public.campaign_channel_supports_window(s.kind)
              and (s.expires is null or s.expires > now()))
          or
          (p_mode = 'closed'
              and s.kind = 'whatsapp'
              and s.expires <= now()
              and s.phone is not null)
      )
    order by s.last_in desc;
end;
$$;

revoke all on function public.campaign_conversation_candidates(uuid, text, jsonb) from public, anon;
grant execute on function public.campaign_conversation_candidates(uuid, text, jsonb) to authenticated, service_role;
