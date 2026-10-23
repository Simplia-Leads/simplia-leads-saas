-- El borrado de contactos pertenece al negocio abierto mediante view-as.
-- La lista es paginada y ordenada por actividad reciente; nunca devuelve
-- mensajes. La ficha detallada expone solo datos del contacto y la última
-- conversación para que Simplia verifique la identidad antes de solicitar
-- la purga integral.

drop function if exists public.admin_search_contact_purge_candidates(text, integer);

create or replace function public.admin_search_contact_purge_candidates(
    p_organization_id uuid,
    p_query text default '',
    p_limit integer default 21,
    p_offset integer default 0
)
returns table (
    organization_id uuid,
    organization_name text,
    chatwoot_account_id bigint,
    chatwoot_contact_id bigint,
    contact_name text,
    email text,
    phone_number text,
    identifier text,
    last_activity_at timestamptz,
    conversation_ids bigint[],
    conversation_count bigint,
    latest_conversation_id bigint,
    latest_conversation_status text,
    latest_channel text,
    latest_inbox_name text
)
language plpgsql
security definer
set search_path = public, cw, pg_catalog
as $$
declare
    v_query text := trim(coalesce(p_query, ''));
    v_numeric bigint;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    if p_organization_id is null then
        raise exception 'Organization required' using errcode = '22023';
    end if;
    if char_length(v_query) = 1 then
        raise exception 'Search requires zero or at least two characters' using errcode = '22023';
    end if;
    if v_query ~ '^[0-9]+$' and char_length(v_query) <= 18 then
        v_numeric := v_query::bigint;
    end if;

    return query
    select
        c.organization_id,
        o.name::text,
        coalesce(c.chatwoot_account_id, a.chatwoot_account_id)::bigint,
        c.chatwoot_contact_id::bigint,
        c.name::text,
        c.email::text,
        c.phone_number::text,
        c.identifier::text,
        coalesce(latest.last_activity_at_chatwoot, c.last_activity_at_chatwoot, c.created_at_chatwoot),
        coalesce(conv.conversation_ids, '{}'::bigint[]),
        coalesce(conv.conversation_count, 0)::bigint,
        latest.chatwoot_conversation_id::bigint,
        latest.status::text,
        coalesce(latest.canal, latest.channel_type)::text,
        latest.inbox_name::text
    from cw.contacts_current_v2 c
    join public.organizations o on o.id = c.organization_id
    left join public.organization_chatwoot_accounts a on a.organization_id = c.organization_id
    left join lateral (
        select
            coalesce(
                array_agg(cv.chatwoot_conversation_id order by
                    coalesce(cv.last_activity_at_chatwoot, cv.created_at_chatwoot) desc nulls last,
                    cv.chatwoot_conversation_id desc
                ),
                '{}'::bigint[]
            ) as conversation_ids,
            count(*)::bigint as conversation_count
        from cw.conversations_current_v2 cv
        where cv.organization_id = c.organization_id
          and cv.chatwoot_contact_id = c.chatwoot_contact_id
    ) conv on true
    left join lateral (
        select
            cv.chatwoot_conversation_id,
            cv.status,
            cv.canal,
            cv.channel_type,
            cv.inbox_name,
            cv.last_activity_at_chatwoot
        from cw.conversations_current_v2 cv
        where cv.organization_id = c.organization_id
          and cv.chatwoot_contact_id = c.chatwoot_contact_id
        order by coalesce(cv.last_activity_at_chatwoot, cv.created_at_chatwoot) desc nulls last,
                 cv.chatwoot_conversation_id desc
        limit 1
    ) latest on true
    where c.organization_id = p_organization_id
      and (
        v_query = ''
        or (v_numeric is not null and c.chatwoot_contact_id = v_numeric)
        or lower(coalesce(c.name, '')) like '%' || lower(v_query) || '%'
        or lower(coalesce(c.email, '')) like '%' || lower(v_query) || '%'
        or lower(coalesce(c.phone_number, '')) like '%' || lower(v_query) || '%'
        or lower(coalesce(c.identifier, '')) like '%' || lower(v_query) || '%'
        or (v_numeric is not null and v_numeric = any(coalesce(conv.conversation_ids, '{}'::bigint[])))
      )
    order by
        coalesce(latest.last_activity_at_chatwoot, c.last_activity_at_chatwoot, c.created_at_chatwoot) desc nulls last,
        c.chatwoot_contact_id desc
    limit greatest(1, least(coalesce(p_limit, 21), 51))
    offset greatest(0, coalesce(p_offset, 0));
end;
$$;

revoke all on function public.admin_search_contact_purge_candidates(uuid, text, integer, integer)
    from public, anon, authenticated;
grant execute on function public.admin_search_contact_purge_candidates(uuid, text, integer, integer)
    to service_role;

create index if not exists contacts_current_v2_recent_activity_idx
    on cw.contacts_current_v2 (organization_id, last_activity_at_chatwoot desc, chatwoot_contact_id desc);

create or replace function public.get_contact_purge_profile(
    p_organization_id uuid,
    p_chatwoot_contact_id bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public, cw, pg_catalog
as $$
declare
    v_contact jsonb;
    v_conversation jsonb;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;

    select jsonb_build_object(
        'contactId', c.chatwoot_contact_id,
        'name', c.name,
        'email', c.email,
        'phoneNumber', c.phone_number,
        'identifier', c.identifier,
        'availabilityStatus', c.availability_status,
        'additionalAttributes', coalesce(c.additional_attributes, '{}'::jsonb),
        'customAttributes', coalesce(c.custom_attributes, '{}'::jsonb)
    ) into v_contact
    from cw.contacts_current_v2 c
    where c.organization_id = p_organization_id
      and c.chatwoot_contact_id = p_chatwoot_contact_id;

    select jsonb_build_object(
        'conversationId', cv.chatwoot_conversation_id,
        'status', cv.status,
        'channel', coalesce(cv.canal, cv.channel_type),
        'inboxName', cv.inbox_name,
        'labels', to_jsonb(coalesce(cv.labels, '{}'::text[])),
        'businessStage', cv.business_stage_current,
        'lastActivityAt', cv.last_activity_at_chatwoot,
        'additionalAttributes', coalesce(cv.additional_attributes, '{}'::jsonb),
        'customAttributes', coalesce(cv.conversation_custom_attributes, cv.custom_attributes, '{}'::jsonb),
        'contactCustomAttributes', coalesce(cv.contact_custom_attributes, '{}'::jsonb)
    ) into v_conversation
    from cw.conversations_current_v2 cv
    where cv.organization_id = p_organization_id
      and cv.chatwoot_contact_id = p_chatwoot_contact_id
    order by coalesce(cv.last_activity_at_chatwoot, cv.created_at_chatwoot) desc nulls last,
             cv.chatwoot_conversation_id desc
    limit 1;

    return jsonb_build_object(
        'leadProfile', v_contact,
        'latestConversation', v_conversation
    );
end;
$$;

revoke all on function public.get_contact_purge_profile(uuid, bigint)
    from public, anon, authenticated;
grant execute on function public.get_contact_purge_profile(uuid, bigint)
    to service_role;

comment on function public.admin_search_contact_purge_candidates(uuid, text, integer, integer) is
    'Lista paginada de contactos recientes, aislada al negocio que el platform_admin abrió con view-as.';
comment on function public.get_contact_purge_profile(uuid, bigint) is
    'Ficha de contacto y última conversación sin historial de mensajes para verificar una purga integral.';
