-- Borrado integral de un contacto desde /admin > Operación.
--
-- La identidad remota se elimina primero mediante la API de Chatwoot. Esta
-- migración resuelve la segunda mitad: memoria del bot, datos operativos y
-- archivos locales. Los IDs técnicos de la eliminación quedan en una
-- tombstone sin PII para impedir que una sincronización concurrente reviva
-- el contacto con un payload que alcanzó a leer antes del DELETE remoto.

create table if not exists cw.contact_purge_tombstones (
    organization_id uuid not null references public.organizations(id) on delete cascade,
    chatwoot_account_id bigint not null,
    chatwoot_contact_id bigint not null,
    chatwoot_conversation_ids bigint[] not null default '{}',
    requested_by uuid references auth.users(id) on delete set null,
    purged_at timestamptz not null default now(),
    primary key (organization_id, chatwoot_contact_id)
);

alter table cw.contact_purge_tombstones enable row level security;
revoke all on cw.contact_purge_tombstones from public, anon, authenticated;
grant all on cw.contact_purge_tombstones to service_role;

comment on table cw.contact_purge_tombstones is
    'Tombstone técnica sin PII para impedir que un sync concurrente reviva un contacto eliminado deliberadamente desde /admin.';

create or replace function cw.block_purged_contact_reingest()
returns trigger
language plpgsql
security definer
set search_path = cw, public, pg_catalog
as $$
begin
    if exists (
        select 1
        from cw.contact_purge_tombstones t
        where t.organization_id = new.organization_id
          and (
              t.chatwoot_contact_id = new.chatwoot_contact_id
              or (
                  tg_table_name = 'conversations_current_v2'
                  and new.chatwoot_conversation_id = any(t.chatwoot_conversation_ids)
              )
          )
    ) then
        return null;
    end if;
    return new;
end;
$$;

drop trigger if exists contacts_current_v2_block_purged on cw.contacts_current_v2;
create trigger contacts_current_v2_block_purged
before insert or update on cw.contacts_current_v2
for each row execute function cw.block_purged_contact_reingest();

drop trigger if exists conversations_current_v2_block_purged on cw.conversations_current_v2;
create trigger conversations_current_v2_block_purged
before insert or update on cw.conversations_current_v2
for each row execute function cw.block_purged_contact_reingest();

revoke all on function cw.block_purged_contact_reingest() from public, anon, authenticated;

create or replace function public.admin_search_contact_purge_candidates(
    p_query text,
    p_limit integer default 20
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
    conversation_count bigint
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
    if char_length(v_query) < 2 then
        raise exception 'Search requires at least two characters' using errcode = '22023';
    end if;
    if v_query ~ '^[0-9]+$' and char_length(v_query) <= 18 then
        v_numeric := v_query::bigint;
    end if;

    return query
    with matched_contacts as (
        select c.organization_id, c.chatwoot_contact_id
        from cw.contacts_current_v2 c
        where (v_numeric is not null and c.chatwoot_contact_id = v_numeric)
           or lower(coalesce(c.name, '')) like '%' || lower(v_query) || '%'
           or lower(coalesce(c.email, '')) like '%' || lower(v_query) || '%'
           or lower(coalesce(c.phone_number, '')) like '%' || lower(v_query) || '%'
           or lower(coalesce(c.identifier, '')) like '%' || lower(v_query) || '%'
           or (
               v_numeric is not null and exists (
                   select 1 from cw.conversations_current_v2 cv
                   where cv.organization_id = c.organization_id
                     and cv.chatwoot_contact_id = c.chatwoot_contact_id
                     and cv.chatwoot_conversation_id = v_numeric
               )
           )
        limit greatest(1, least(coalesce(p_limit, 20), 50))
    )
    select
        c.organization_id,
        o.name::text,
        coalesce(c.chatwoot_account_id, a.chatwoot_account_id)::bigint,
        c.chatwoot_contact_id::bigint,
        c.name::text,
        c.email::text,
        c.phone_number::text,
        c.identifier::text,
        c.last_activity_at_chatwoot,
        coalesce(
            array_agg(cv.chatwoot_conversation_id order by cv.chatwoot_conversation_id)
                filter (where cv.chatwoot_conversation_id is not null),
            '{}'::bigint[]
        ),
        count(cv.chatwoot_conversation_id)::bigint
    from matched_contacts m
    join cw.contacts_current_v2 c
      on c.organization_id = m.organization_id
     and c.chatwoot_contact_id = m.chatwoot_contact_id
    join public.organizations o on o.id = c.organization_id
    left join public.organization_chatwoot_accounts a on a.organization_id = c.organization_id
    left join cw.conversations_current_v2 cv
      on cv.organization_id = c.organization_id
     and cv.chatwoot_contact_id = c.chatwoot_contact_id
    group by c.organization_id, o.name, c.chatwoot_account_id,
        a.chatwoot_account_id, c.chatwoot_contact_id, c.name, c.email,
        c.phone_number, c.identifier, c.last_activity_at_chatwoot
    order by c.last_activity_at_chatwoot desc nulls last, c.chatwoot_contact_id desc;
end;
$$;

revoke all on function public.admin_search_contact_purge_candidates(text, integer) from public, anon, authenticated;
grant execute on function public.admin_search_contact_purge_candidates(text, integer) to service_role;

create or replace function public.preview_contact_purge(
    p_organization_id uuid,
    p_chatwoot_contact_id bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public, cw, pg_catalog
as $$
declare
    v_conversation_ids bigint[] := '{}';
    v_conversation_text_ids text[] := '{}';
    v_messages bigint := 0;
    v_memory bigint := 0;
    v_appointments bigint := 0;
    v_qualification bigint := 0;
    v_operational bigint := 0;
    v_files bigint := 0;
    v_payments bigint := 0;
    v_finalized_payments bigint := 0;
    v_issued_documents bigint := 0;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;

    select coalesce(array_agg(c.chatwoot_conversation_id order by c.chatwoot_conversation_id), '{}'::bigint[])
      into v_conversation_ids
      from cw.conversations_current_v2 c
     where c.organization_id = p_organization_id
       and c.chatwoot_contact_id = p_chatwoot_contact_id;

    select coalesce(array_agg(value::text), '{}'::text[])
      into v_conversation_text_ids
      from unnest(v_conversation_ids) value;

    select count(*) into v_messages
      from cw.messages_v2
     where organization_id = p_organization_id
       and chatwoot_conversation_id = any(v_conversation_ids);

    select
        (select count(*) from public.n8n_chat_histories where organization_id = p_organization_id and (conversation_id = any(v_conversation_text_ids) or session_id = any(v_conversation_text_ids) or contact_id = p_chatwoot_contact_id::text))
      + (select count(*) from cw.n8n_chat_histories where organization_id = p_organization_id and (conversation_id = any(v_conversation_text_ids) or session_id = any(v_conversation_text_ids) or contact_id = p_chatwoot_contact_id::text))
      into v_memory;

    select
        (select count(*) from public.scheduled_appointments where organization_id = p_organization_id and (conversation_id = any(v_conversation_text_ids) or contact_id = p_chatwoot_contact_id::text))
      + (select count(*) from cw.scheduled_appointments where organization_id = p_organization_id and (conversation_id = any(v_conversation_text_ids) or contact_id = p_chatwoot_contact_id::text))
      into v_appointments;

    select count(*) into v_qualification
      from public.qualification_requests
     where organization_id = p_organization_id
       and conversation_id = any(v_conversation_text_ids);

    select
        (select count(*) from public.n8n_followups_sent where organization_id = p_organization_id and (conversation_id = any(v_conversation_text_ids) or contact_id = p_chatwoot_contact_id::text))
      + (select count(*) from public.n8n_error_logs where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids))
      + (select count(*) from public.lead_assignments where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids))
      + (select count(*) from public.lead_qualifying_answers where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids))
      + (select count(*) from public.lead_sql_classifications where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids))
      + (select count(*) from public.lead_appointment_status_events where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids))
      + (select count(*) from public.qualification_runtime_alerts where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids))
      + (select count(*) from public.qualification_handoff_offers where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids))
      into v_operational;

    select count(*) into v_files
      from public.lead_request_files f
      join public.qualification_requests r on r.id = f.request_id
     where r.organization_id = p_organization_id
       and r.conversation_id = any(v_conversation_text_ids);

    select count(*),
           count(*) filter (where status in ('paid', 'partially_paid', 'refunded'))
      into v_payments, v_finalized_payments
      from public.lead_payment_intents
     where organization_id = p_organization_id
       and conversation_id = any(v_conversation_text_ids);

    select count(*) into v_issued_documents
      from public.lead_sales_documents d
      join public.lead_payment_intents p on p.id = d.lead_payment_intent_id
     where p.organization_id = p_organization_id
       and p.conversation_id = any(v_conversation_text_ids)
       and (d.issued_at is not null or nullif(trim(d.document_number), '') is not null);

    return jsonb_build_object(
        'contactExists', exists (
            select 1 from cw.contacts_current_v2
             where organization_id = p_organization_id
               and chatwoot_contact_id = p_chatwoot_contact_id
        ),
        'conversationIds', to_jsonb(v_conversation_ids),
        'conversations', cardinality(v_conversation_ids),
        'messages', v_messages,
        'memoryRows', v_memory,
        'appointments', v_appointments,
        'qualificationRequests', v_qualification,
        'operationalRows', v_operational,
        'privateFiles', v_files,
        'paymentIntents', v_payments,
        'finalizedPayments', v_finalized_payments,
        'issuedDocuments', v_issued_documents,
        'blockedByFinancialRecords', v_finalized_payments > 0 or v_issued_documents > 0
    );
end;
$$;

revoke all on function public.preview_contact_purge(uuid, bigint) from public, anon, authenticated;
grant execute on function public.preview_contact_purge(uuid, bigint) to service_role;

create or replace function public.purge_contact_data(
    p_organization_id uuid,
    p_chatwoot_contact_id bigint,
    p_requested_by uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, cw, pg_catalog
as $$
declare
    v_account_id bigint;
    v_conversation_ids bigint[] := '{}';
    v_conversation_text_ids text[] := '{}';
    v_message_ids bigint[] := '{}';
    v_preview jsonb;
    v_lead_file_paths text[] := '{}';
    v_payment_file_paths text[] := '{}';
    v_sales_document_paths text[] := '{}';
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    if p_organization_id is null or p_chatwoot_contact_id is null or p_chatwoot_contact_id <= 0 then
        raise exception 'Invalid contact purge target' using errcode = '22023';
    end if;

    perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text || ':contact:' || p_chatwoot_contact_id::text, 0));

    select chatwoot_account_id into v_account_id
      from public.organization_chatwoot_accounts
     where organization_id = p_organization_id;
    if v_account_id is null then
        raise exception 'Organization has no Chatwoot account' using errcode = '22023';
    end if;

    if not exists (
        select 1 from cw.contacts_current_v2
         where organization_id = p_organization_id
           and chatwoot_contact_id = p_chatwoot_contact_id
    ) then
        if exists (
            select 1 from cw.contact_purge_tombstones
             where organization_id = p_organization_id
               and chatwoot_contact_id = p_chatwoot_contact_id
        ) then
            return jsonb_build_object('alreadyPurged', true, 'storageTargets', '{}'::jsonb);
        end if;
        raise exception 'Contact not found in the organization' using errcode = 'P0002';
    end if;

    select coalesce(array_agg(c.chatwoot_conversation_id order by c.chatwoot_conversation_id), '{}'::bigint[])
      into v_conversation_ids
      from cw.conversations_current_v2 c
     where c.organization_id = p_organization_id
       and c.chatwoot_contact_id = p_chatwoot_contact_id;
    select coalesce(array_agg(value::text), '{}'::text[]) into v_conversation_text_ids
      from unnest(v_conversation_ids) value;
    select coalesce(array_agg(m.chatwoot_message_id), '{}'::bigint[]) into v_message_ids
      from cw.messages_v2 m
     where m.organization_id = p_organization_id
       and m.chatwoot_conversation_id = any(v_conversation_ids);

    v_preview := public.preview_contact_purge(p_organization_id, p_chatwoot_contact_id);
    if coalesce((v_preview->>'blockedByFinancialRecords')::boolean, false) then
        raise exception 'El contacto tiene pagos finalizados o documentos emitidos y no puede borrarse con el flujo operativo.' using errcode = '23514';
    end if;

    select coalesce(array_agg(f.storage_path), '{}'::text[]) into v_lead_file_paths
      from public.lead_request_files f
      join public.qualification_requests r on r.id = f.request_id
     where r.organization_id = p_organization_id
       and r.conversation_id = any(v_conversation_text_ids)
       and f.deleted_at is null;

    select coalesce(array_agg(p.storage_path), '{}'::text[]) into v_payment_file_paths
      from public.lead_payment_proofs p
      join public.lead_payment_intents i on i.id = p.lead_payment_intent_id
     where i.organization_id = p_organization_id
       and i.conversation_id = any(v_conversation_text_ids);

    select coalesce(array_agg(d.pdf_storage_path), '{}'::text[]) into v_sales_document_paths
      from public.lead_sales_documents d
      join public.lead_payment_intents i on i.id = d.lead_payment_intent_id
     where i.organization_id = p_organization_id
       and i.conversation_id = any(v_conversation_text_ids)
       and d.pdf_storage_path is not null;

    insert into cw.contact_purge_tombstones (
        organization_id, chatwoot_account_id, chatwoot_contact_id,
        chatwoot_conversation_ids, requested_by, purged_at
    ) values (
        p_organization_id, v_account_id, p_chatwoot_contact_id,
        v_conversation_ids, p_requested_by, now()
    ) on conflict (organization_id, chatwoot_contact_id) do update set
        chatwoot_conversation_ids = excluded.chatwoot_conversation_ids,
        requested_by = excluded.requested_by,
        purged_at = excluded.purged_at;

    -- Conserva la medición contable monotónica, pero suelta la FK hacia el
    -- evento de calificación que se elimina con la conversación.
    update public.billing_qualified_leads
       set qualification_event_id = null
     where organization_id = p_organization_id
       and chatwoot_conversation_id = any(v_conversation_ids);

    delete from public.qualification_handoff_offers
     where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids);
    delete from public.qualification_runtime_alerts
     where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids);
    delete from public.qualification_requests
     where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids);

    delete from public.lead_assignments
     where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids);
    delete from public.lead_qualifying_answers
     where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids);
    delete from public.lead_sql_classifications
     where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids);
    delete from public.lead_appointment_status_events
     where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids);

    delete from public.n8n_chat_histories
     where organization_id = p_organization_id
       and (conversation_id = any(v_conversation_text_ids) or session_id = any(v_conversation_text_ids) or contact_id = p_chatwoot_contact_id::text);
    delete from public.n8n_followups_sent
     where organization_id = p_organization_id
       and (conversation_id = any(v_conversation_text_ids) or contact_id = p_chatwoot_contact_id::text);
    delete from public.n8n_error_logs
     where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids);
    delete from public.scheduled_appointments
     where organization_id = p_organization_id
       and (conversation_id = any(v_conversation_text_ids) or contact_id = p_chatwoot_contact_id::text);

    delete from cw.n8n_chat_histories
     where organization_id = p_organization_id
       and (conversation_id = any(v_conversation_text_ids) or session_id = any(v_conversation_text_ids) or contact_id = p_chatwoot_contact_id::text);
    delete from cw.n8n_followups_sent
     where organization_id = p_organization_id
       and (conversation_id = any(v_conversation_text_ids) or contact_id = p_chatwoot_contact_id::text);
    delete from cw.n8n_error_logs
     where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids);
    delete from cw.scheduled_appointments
     where organization_id = p_organization_id
       and (conversation_id = any(v_conversation_text_ids) or contact_id = p_chatwoot_contact_id::text);

    delete from cw.meta_capi_events
     where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids);

    delete from public.lead_payment_webhook_events w
     using public.lead_payment_intents i
     where w.lead_payment_intent_id = i.id
       and i.organization_id = p_organization_id
       and i.conversation_id = any(v_conversation_text_ids);
    delete from public.lead_sales_documents d
     using public.lead_payment_intents i
     where d.lead_payment_intent_id = i.id
       and i.organization_id = p_organization_id
       and i.conversation_id = any(v_conversation_text_ids);
    delete from public.lead_payment_intents
     where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids);

    -- Las bitácoras siguen existiendo como prueba de que una acción ocurrió,
    -- pero dejan de conservar snapshots que pudieran contener PII del lead.
    update public.organization_action_log
       set previous_value = null, new_value = null
     where organization_id = p_organization_id
       and resource_id = any(v_conversation_text_ids)
       and resource_type in ('conversation', 'contact', 'lead');

    delete from cw.raw_ingest_v2
     where organization_id = p_organization_id
       and (
           (lower(coalesce(entity_type, '')) like '%contact%' and chatwoot_entity_id = p_chatwoot_contact_id)
           or (lower(coalesce(entity_type, '')) like '%conversation%' and chatwoot_entity_id = any(v_conversation_ids))
           or (lower(coalesce(entity_type, '')) like '%message%' and chatwoot_entity_id = any(v_message_ids))
       );
    delete from cw.reporting_events_v2
     where organization_id = p_organization_id
       and chatwoot_conversation_id = any(v_conversation_ids);
    delete from cw.conversation_inventory_state
     where organization_id = p_organization_id
       and chatwoot_conversation_id = any(v_conversation_ids);
    delete from cw.conversation_source_tombstones
     where organization_id = p_organization_id
       and chatwoot_conversation_id = any(v_conversation_ids);
    delete from cw.conversations_current_v2
     where organization_id = p_organization_id
       and chatwoot_conversation_id = any(v_conversation_ids);
    delete from cw.contacts_current_v2
     where organization_id = p_organization_id
       and chatwoot_contact_id = p_chatwoot_contact_id;

    return v_preview || jsonb_build_object(
        'alreadyPurged', false,
        'storageTargets', jsonb_build_object(
            'lead-request-private', to_jsonb(v_lead_file_paths),
            'lead-payment-proofs', to_jsonb(v_payment_file_paths),
            'lead-sales-documents', to_jsonb(v_sales_document_paths)
        )
    );
end;
$$;

revoke all on function public.purge_contact_data(uuid, bigint, uuid) from public, anon, authenticated;
grant execute on function public.purge_contact_data(uuid, bigint, uuid) to service_role;

