-- Conserva ambos mapas de atributos de la conversación. En algunos tenants
-- Chatwoot llena `custom_attributes`; en otros el sync normaliza hacia
-- `conversation_custom_attributes`.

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
        'lastActivityAt', coalesce(cv.last_activity_at_chatwoot, cv.created_at_chatwoot),
        'additionalAttributes', coalesce(cv.additional_attributes, '{}'::jsonb),
        'customAttributes', coalesce(cv.custom_attributes, '{}'::jsonb)
            || coalesce(cv.conversation_custom_attributes, '{}'::jsonb),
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
