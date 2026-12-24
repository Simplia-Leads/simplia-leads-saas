-- Borrado integral de un contacto: cubre todo lo que nació después del 2026-10-22.
--
-- `purge_contact_data` se escribió el 2026-10-22 y nadie la actualizó cuando aparecieron tablas nuevas con
-- datos de cada conversación. Al preparar el borrado de todos los contactos de un negocio real (2026-12-23)
-- se encontró que borrar un contacto dejaba en la base:
--   - `bot_event_deliveries`: el mensaje completo del cliente (payload de Chatwoot);
--   - `lead_human_replies`, `lead_attend_outcomes`: quién le respondió y cómo salió de «Leads por atender»;
--   - `lead_team_notices`, `assistant_incidents`, `channel_off_notices`: avisos de esa conversación;
--   - los webhooks `contact_created`/`contact_updated` de `cw.raw_ingest_v2`, con nombre, teléfono y correo:
--     llegan con `entity_type = 'other'` y sin `chatwoot_entity_id`, y el id del contacto va en `payload->>'id'`.
-- Además, una venta manual (contacto con id negativo, que nunca existió en Chatwoot) no se podía borrar:
-- la función rechazaba todo id <= 0.
-- En pruebas (llegan a producción con «a producción») también existen `followup_enrollments`,
-- `lead_history_entries`, `lead_approval_requests` y `website_whatsapp_invites`: se borran solo si existen,
-- para que una sola versión sirva en los dos entornos y en una base vacía.
--
-- Estructura:
--   - `purge_lead_rows`: el único lugar con la lista de lo que se borra (interno, nadie lo llama por la API);
--   - `purge_contact_data`: el borrado de la pantalla, ahora sobre `purge_lead_rows`;
--   - `purge_orphan_lead_data`: lo que quedó de conversaciones o contactos que ya no existen en la copia
--     (borrados antes en Chatwoot). Se niega si le pasan algo que sigue vivo: eso va por `purge_contact_data`.
--     Deja tombstone por cada contacto positivo y su guarda financiera mira también `lead_payment_intents.contact_id`.
--
-- Se conservan a propósito la evidencia de cobro (`billing_*`, `qualification_sql_events`,
-- `qualified_sql_objections`) y la audiencia de campañas (`campaign_recipients`). La guarda
-- `tests/features/contactPurgeCoverage.test.mjs` exige decidir cada tabla nueva.
-- Doc: docs/operacion/BORRADO_INTEGRAL_DE_CONTACTOS.md

create or replace function public.purge_lead_rows(
    p_organization_id uuid,
    p_conversation_ids bigint[],
    p_contact_ids bigint[]
)
returns jsonb
language plpgsql
security definer
set search_path = public, cw, pg_catalog
as $$
declare
    v_conversation_ids bigint[] := coalesce(p_conversation_ids, '{}'::bigint[]);
    v_contact_ids bigint[] := coalesce(p_contact_ids, '{}'::bigint[]);
    v_conversation_text_ids text[] := '{}';
    v_contact_text_ids text[] := '{}';
    v_message_ids bigint[] := '{}';
    v_lead_file_paths text[] := '{}';
    v_payment_file_paths text[] := '{}';
    v_sales_document_paths text[] := '{}';
begin
    select coalesce(array_agg(value::text), '{}'::text[]) into v_conversation_text_ids from unnest(v_conversation_ids) value;
    select coalesce(array_agg(value::text), '{}'::text[]) into v_contact_text_ids from unnest(v_contact_ids) value;
    select coalesce(array_agg(m.chatwoot_message_id), '{}'::bigint[]) into v_message_ids
      from cw.messages_v2 m
     where m.organization_id = p_organization_id
       and m.chatwoot_conversation_id = any(v_conversation_ids);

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

    delete from public.bot_event_deliveries
     where organization_id = p_organization_id and chatwoot_conversation_id = any(v_conversation_ids);
    delete from public.lead_human_replies
     where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids);
    delete from public.lead_attend_outcomes
     where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids);
    delete from public.lead_team_notices
     where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids);
    delete from public.assistant_incidents
     where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids);
    delete from public.channel_off_notices
     where organization_id = p_organization_id and chatwoot_conversation_id = any(v_conversation_ids);

    -- Solo en pruebas por ahora: se borran si existen.
    if to_regclass('public.followup_enrollments') is not null then
        execute 'delete from public.followup_enrollments where organization_id = $1 and conversation_id = any($2)'
          using p_organization_id, v_conversation_text_ids;
    end if;
    if to_regclass('public.lead_approval_requests') is not null then
        execute 'delete from public.lead_approval_requests where organization_id = $1 and conversation_id = any($2)'
          using p_organization_id, v_conversation_text_ids;
    end if;
    if to_regclass('public.lead_history_entries') is not null then
        execute 'delete from public.lead_history_entries where organization_id = $1 and (conversation_id = any($2) or previous_conversation_id = any($2) or chatwoot_contact_id = any($3))'
          using p_organization_id, v_conversation_text_ids, v_contact_ids;
    end if;
    if to_regclass('public.website_whatsapp_invites') is not null then
        execute 'delete from public.website_whatsapp_invites where organization_id = $1 and chatwoot_conversation_id = any($2)'
          using p_organization_id, v_conversation_ids;
    end if;

    delete from public.n8n_chat_histories
     where organization_id = p_organization_id
       and (conversation_id = any(v_conversation_text_ids) or session_id = any(v_conversation_text_ids) or contact_id = any(v_contact_text_ids));
    delete from public.n8n_followups_sent
     where organization_id = p_organization_id
       and (conversation_id = any(v_conversation_text_ids) or contact_id = any(v_contact_text_ids));
    delete from public.n8n_error_logs
     where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids);
    delete from public.scheduled_appointments
     where organization_id = p_organization_id
       and (conversation_id = any(v_conversation_text_ids) or contact_id = any(v_contact_text_ids));

    delete from cw.n8n_chat_histories
     where organization_id = p_organization_id
       and (conversation_id = any(v_conversation_text_ids) or session_id = any(v_conversation_text_ids) or contact_id = any(v_contact_text_ids));
    delete from cw.n8n_followups_sent
     where organization_id = p_organization_id
       and (conversation_id = any(v_conversation_text_ids) or contact_id = any(v_contact_text_ids));
    delete from cw.n8n_error_logs
     where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids);
    delete from cw.scheduled_appointments
     where organization_id = p_organization_id
       and (conversation_id = any(v_conversation_text_ids) or contact_id = any(v_contact_text_ids));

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
           (lower(coalesce(entity_type, '')) like '%contact%' and chatwoot_entity_id = any(v_contact_ids))
           -- Los webhooks de contacto llegan como 'other', sin chatwoot_entity_id: el id va en el payload.
           or (lower(coalesce(event_name, '')) like 'contact%' and payload->>'id' = any(v_contact_text_ids))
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
       and chatwoot_contact_id = any(v_contact_ids);

    return jsonb_build_object(
        'lead-request-private', to_jsonb(v_lead_file_paths),
        'lead-payment-proofs', to_jsonb(v_payment_file_paths),
        'lead-sales-documents', to_jsonb(v_sales_document_paths)
    );
end;
$$;

-- Interno: solo lo llaman las dos funciones de abajo (corren como su dueño). Nadie lo llama por la API.
revoke all on function public.purge_lead_rows(uuid, bigint[], bigint[]) from public, anon, authenticated, service_role;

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
    v_optional bigint := 0;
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
      + (select count(*) from public.bot_event_deliveries where organization_id = p_organization_id and chatwoot_conversation_id = any(v_conversation_ids))
      + (select count(*) from public.lead_human_replies where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids))
      + (select count(*) from public.lead_attend_outcomes where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids))
      + (select count(*) from public.lead_team_notices where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids))
      + (select count(*) from public.assistant_incidents where organization_id = p_organization_id and conversation_id = any(v_conversation_text_ids))
      + (select count(*) from public.channel_off_notices where organization_id = p_organization_id and chatwoot_conversation_id = any(v_conversation_ids))
      into v_operational;

    if to_regclass('public.followup_enrollments') is not null then
        execute 'select count(*) from public.followup_enrollments where organization_id = $1 and conversation_id = any($2)'
           into v_optional using p_organization_id, v_conversation_text_ids;
        v_operational := v_operational + v_optional;
    end if;
    if to_regclass('public.lead_history_entries') is not null then
        execute 'select count(*) from public.lead_history_entries where organization_id = $1 and (conversation_id = any($2) or previous_conversation_id = any($2) or chatwoot_contact_id = $3)'
           into v_optional using p_organization_id, v_conversation_text_ids, p_chatwoot_contact_id;
        v_operational := v_operational + v_optional;
    end if;
    if to_regclass('public.lead_approval_requests') is not null then
        execute 'select count(*) from public.lead_approval_requests where organization_id = $1 and conversation_id = any($2)'
           into v_optional using p_organization_id, v_conversation_text_ids;
        v_operational := v_operational + v_optional;
    end if;
    if to_regclass('public.website_whatsapp_invites') is not null then
        execute 'select count(*) from public.website_whatsapp_invites where organization_id = $1 and chatwoot_conversation_id = any($2)'
           into v_optional using p_organization_id, v_conversation_ids;
        v_operational := v_operational + v_optional;
    end if;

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
    v_preview jsonb;
    v_storage jsonb;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    -- Un id negativo es un contacto que creó la app (venta manual) y nunca existió en Chatwoot: se borra igual.
    if p_organization_id is null or p_chatwoot_contact_id is null or p_chatwoot_contact_id = 0 then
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

    v_preview := public.preview_contact_purge(p_organization_id, p_chatwoot_contact_id);
    if coalesce((v_preview->>'blockedByFinancialRecords')::boolean, false) then
        raise exception 'El contacto tiene pagos finalizados o documentos emitidos y no puede borrarse con el flujo operativo.' using errcode = '23514';
    end if;

    -- La marca solo hace falta para lo que llega de Chatwoot: impide que una sincronización atrasada lo
    -- reviva. Una venta manual no se sincroniza, y la app vuelve a usar el mismo id si se registra la misma
    -- venta otra vez: con marca, esa venta nueva desaparecería en silencio.
    if p_chatwoot_contact_id > 0 then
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
    end if;

    v_storage := public.purge_lead_rows(p_organization_id, v_conversation_ids, array[p_chatwoot_contact_id]);

    return v_preview || jsonb_build_object('alreadyPurged', false, 'storageTargets', v_storage);
end;
$$;

revoke all on function public.purge_contact_data(uuid, bigint, uuid) from public, anon, authenticated;
grant execute on function public.purge_contact_data(uuid, bigint, uuid) to service_role;

create or replace function public.purge_orphan_lead_data(
    p_organization_id uuid,
    p_conversation_ids bigint[],
    p_contact_ids bigint[]
)
returns jsonb
language plpgsql
security definer
set search_path = public, cw, pg_catalog
as $$
declare
    v_conversation_ids bigint[] := coalesce(p_conversation_ids, '{}'::bigint[]);
    v_contact_ids bigint[] := coalesce(p_contact_ids, '{}'::bigint[]);
    v_conversation_text_ids text[] := '{}';
    v_contact_text_ids text[] := '{}';
    v_account_id bigint;
    v_storage jsonb;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    if p_organization_id is null then
        raise exception 'Invalid orphan purge target' using errcode = '22023';
    end if;
    if cardinality(v_conversation_ids) = 0 and cardinality(v_contact_ids) = 0 then
        return jsonb_build_object('conversations', 0, 'contacts', 0, 'storageTargets', '{}'::jsonb);
    end if;

    perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text || ':orphan-leads', 0));

    -- Solo restos: lo que sigue en la copia viva se borra con su contacto, que borra también en Chatwoot.
    if exists (
        select 1 from cw.conversations_current_v2
         where organization_id = p_organization_id
           and chatwoot_conversation_id = any(v_conversation_ids)
    ) then
        raise exception 'Una de esas conversaciones sigue en la copia: se borra con su contacto (purge_contact_data).' using errcode = '22023';
    end if;
    if exists (
        select 1 from cw.contacts_current_v2
         where organization_id = p_organization_id
           and chatwoot_contact_id = any(v_contact_ids)
    ) then
        raise exception 'Uno de esos contactos sigue en la copia: se borra con purge_contact_data.' using errcode = '22023';
    end if;

    select coalesce(array_agg(value::text), '{}'::text[]) into v_conversation_text_ids from unnest(v_conversation_ids) value;
    select coalesce(array_agg(value::text), '{}'::text[]) into v_contact_text_ids from unnest(v_contact_ids) value;
    -- lead_payment_intents guarda su propio contact_id, sin llave hacia la copia: se mira por los dos lados.
    if exists (
        select 1 from public.lead_payment_intents
         where organization_id = p_organization_id
           and (conversation_id = any(v_conversation_text_ids) or contact_id = any(v_contact_text_ids))
           and status in ('paid', 'partially_paid', 'refunded')
    ) or exists (
        select 1 from public.lead_sales_documents d
          join public.lead_payment_intents p on p.id = d.lead_payment_intent_id
         where p.organization_id = p_organization_id
           and (p.conversation_id = any(v_conversation_text_ids) or p.contact_id = any(v_contact_text_ids))
           and (d.issued_at is not null or nullif(trim(d.document_number), '') is not null)
    ) then
        raise exception 'Hay pagos finalizados o documentos emitidos en esas conversaciones o contactos.' using errcode = '23514';
    end if;

    -- Un contacto de Chatwoot ya borrado deja su marca, igual que purge_contact_data: sin ella, una
    -- sincronización que lo leyó antes del DELETE lo volvería a insertar. Las ventas manuales (id negativo) no.
    if exists (select 1 from unnest(v_contact_ids) value where value > 0) then
        select chatwoot_account_id into v_account_id
          from public.organization_chatwoot_accounts
         where organization_id = p_organization_id;
        if v_account_id is null then
            raise exception 'Organization has no Chatwoot account' using errcode = '22023';
        end if;
        insert into cw.contact_purge_tombstones (
            organization_id, chatwoot_account_id, chatwoot_contact_id, chatwoot_conversation_ids, requested_by, purged_at
        )
        select p_organization_id, v_account_id, value, '{}'::bigint[], null, now()
          from unnest(v_contact_ids) value
         where value > 0
        on conflict (organization_id, chatwoot_contact_id) do update set purged_at = excluded.purged_at;
    end if;

    v_storage := public.purge_lead_rows(p_organization_id, v_conversation_ids, v_contact_ids);

    return jsonb_build_object(
        'conversations', cardinality(v_conversation_ids),
        'contacts', cardinality(v_contact_ids),
        'storageTargets', v_storage
    );
end;
$$;

revoke all on function public.purge_orphan_lead_data(uuid, bigint[], bigint[]) from public, anon, authenticated;
grant execute on function public.purge_orphan_lead_data(uuid, bigint[], bigint[]) to service_role;
