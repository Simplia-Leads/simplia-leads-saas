-- Bandejas y aprobaciones, fase 7: «Importar leads» y «Venta manual» con responsable obligatorio
-- (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5).
--
-- Qué cambia:
--   1. public.lead_workflow_match_candidates(): con qué leads que ya existen se cruza una fila importada. PRIMERO por
--      teléfono (los últimos 8 dígitos acotan la búsqueda; la Edge Function confirma el número completo) y
--      después por correo. Solo service_role: lo llama lead-workflow-api.
--   2. cw.save_manual_sale_v2(): la misma función de 20261201120000, con UN cambio: también la puede ejecutar
--      service_role. Antes solo entraba quien tuviera sesión en el negocio; ahora la venta de un asesor, que un
--      administrador aprueba después, la ejecuta lead-workflow-api con el responsable como persona a la que se le
--      cuenta (`p_user_id`).
--   3. public.lead_history(): la misma función de 20261216100000, con UN cambio: el nombre y el contacto del lead
--      se buscan también cuando su conversación tiene id NEGATIVO (venta manual e importación no existen en
--      Chatwoot). Sin esto, el Historial del responsable mostraría la venta manual sin nombre.
--
-- Reproducible sobre una base vacía: solo funciones; nada depende de datos. No toca tablas.

-- 1 ---------------------------------------------------------------------------------------------------------
create or replace function public.lead_workflow_match_candidates(
    p_organization_id uuid,
    p_phone_tails text[] default '{}',
    p_emails text[] default '{}'
)
returns table (
    conversation_id bigint,
    contact_id bigint,
    phone text,
    email text,
    labels text[]
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if coalesce(auth.role(), 'service_role') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    return query
    select cv.chatwoot_conversation_id,
        cv.chatwoot_contact_id,
        coalesce(nullif(btrim(cv.celular), ''), nullif(btrim(ct.phone_number), '')),
        nullif(btrim(coalesce(cv.correo, ct.email)), ''),
        coalesce(cv.labels, '{}'::text[])
    from cw.conversations_current_v2 cv
    left join cw.contacts_current_v2 ct
      on ct.organization_id = cv.organization_id and ct.chatwoot_contact_id = cv.chatwoot_contact_id
    where cv.organization_id = p_organization_id
      and (
          right(regexp_replace(coalesce(nullif(btrim(cv.celular), ''), ct.phone_number, ''), '\D', '', 'g'), 8) = any (p_phone_tails)
          or lower(btrim(coalesce(cv.correo, ct.email, ''))) = any (p_emails)
      )
      and (cardinality(p_phone_tails) > 0 or cardinality(p_emails) > 0);
end;
$$;

revoke all on function public.lead_workflow_match_candidates(uuid, text[], text[]) from public, anon, authenticated;
grant execute on function public.lead_workflow_match_candidates(uuid, text[], text[]) to service_role;

-- 2 ---------------------------------------------------------------------------------------------------------
-- Cuerpo de 20261201120000 (sección 5), idéntico salvo la comprobación de acceso del inicio.
create or replace function cw.save_manual_sale_v2(
    p_organization_id uuid,
    p_conversation_id bigint,
    p_contact_id bigint,
    p_identity_key text,
    p_external_lead_id text,
    p_chatwoot_account_id bigint,
    p_nombre_completo text,
    p_cedula text,
    p_celular text,
    p_fecha_monto_operacion date,
    p_monto_operacion_raw text,
    p_monto_operacion_numero numeric,
    p_agencia text,
    p_responsable text,
    p_target_label text,
    p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = cw, public, pg_catalog
as $function$
declare
    v_now timestamptz := clock_timestamp();
    v_source_system constant text := 'dashboard_manual';
    v_contact_id bigint;
    v_conversation_id bigint;
    v_previous_labels text[] := '{}'::text[];
    v_next_labels text[] := '{}'::text[];
    v_contact_attrs jsonb;
    v_conversation_attrs jsonb;
    v_fecha_monto_tz timestamptz;
    v_actor_user_id uuid;
    v_acting_for_user_id uuid;
    v_credited_user_id uuid;
begin
    -- service_role (la Edge Function lead-workflow-api, al registrar la venta de un asesor ya aprobada, o la de un
    -- administrador) no tiene sesión: la función de arriba depende de auth.uid() y lo dejaría fuera.
    if not (coalesce(auth.role(), '') = 'service_role' or public.can_access_organization_data(p_organization_id)) then
        raise exception using
            errcode = '42501',
            message = 'No tienes acceso a este negocio.';
    end if;

    -- Quién registra la venta, del lado del servidor (2026-12-01). Antes se confiaba en el `p_user_id` que
    -- mandaba el navegador. Simplia mirando el negocio («Entrar como administrador») registra a nombre de un
    -- miembro, que llega en el encabezado x-acting-for-user y se valida contra organization_members.
    v_acting_for_user_id := public.lead_acting_for_member(p_organization_id);
    if v_acting_for_user_id is null and public.check_is_platform_admin() then
        raise exception using
            errcode = 'P0001',
            message = 'Elige a nombre de qué miembro del negocio registras esta venta.';
    end if;
    v_actor_user_id := coalesce(auth.uid(), p_user_id);
    v_credited_user_id := coalesce(v_acting_for_user_id, v_actor_user_id);

    if length(trim(coalesce(p_nombre_completo, ''))) < 3 then
        raise exception using
            errcode = '22023',
            message = 'El nombre completo debe tener al menos 3 caracteres.';
    end if;

    if p_fecha_monto_operacion is null then
        raise exception using
            errcode = '22023',
            message = 'La fecha de la venta es obligatoria.';
    end if;

    if coalesce(p_monto_operacion_numero, 0) <= 0 then
        raise exception using
            errcode = '22023',
            message = 'El monto de la operación debe ser mayor a cero.';
    end if;

    if nullif(trim(coalesce(p_identity_key, '')), '') is null
       or nullif(trim(coalesce(p_external_lead_id, '')), '') is null
       or nullif(trim(coalesce(p_target_label, '')), '') is null then
        raise exception using
            errcode = '22023',
            message = 'La identidad y la etiqueta final son obligatorias.';
    end if;

    if p_identity_key not like 'dashboard_manual:%'
       or coalesce(p_chatwoot_account_id, 0) <= 0 then
        raise exception using
            errcode = '22023',
            message = 'La operación no corresponde a una venta manual válida.';
    end if;

    if p_contact_id >= 0 or p_conversation_id >= 0 then
        raise exception using
            errcode = '22023',
            message = 'Los identificadores manuales deben ser negativos.';
    end if;

    -- Serializa reintentos del mismo prospecto DENTRO del mismo negocio (dos
    -- negocios distintos con el mismo texto de identidad no deben competir
    -- por el mismo advisory lock).
    perform pg_advisory_xact_lock(pg_catalog.hashtextextended(p_organization_id::text || ':' || p_identity_key, 0));

    v_fecha_monto_tz := (p_fecha_monto_operacion::text || ' 00:00:00-05')::timestamptz;

    v_contact_attrs := jsonb_strip_nulls(jsonb_build_object(
        'nombre_completo', trim(p_nombre_completo),
        'celular', nullif(trim(coalesce(p_celular, '')), ''),
        'cedula', nullif(trim(coalesce(p_cedula, '')), ''),
        'source_system', v_source_system,
        'external_lead_id', p_external_lead_id
    ));

    v_conversation_attrs := v_contact_attrs || jsonb_strip_nulls(jsonb_build_object(
        'canal', 'Ingreso Manual',
        'monto_operacion', p_monto_operacion_raw,
        'monto_operacion_numero', p_monto_operacion_numero,
        'fecha_monto_operacion', p_fecha_monto_operacion::text,
        'agencia', nullif(trim(coalesce(p_agencia, '')), ''),
        'responsable', nullif(trim(coalesce(p_responsable, '')), ''),
        'agente', nullif(trim(coalesce(p_responsable, '')), ''),
        'estado_importado', p_target_label,
        'import_identity', p_identity_key
    ));

    select c.chatwoot_contact_id
      into v_contact_id
      from cw.contacts_current_v2 c
     where c.organization_id = p_organization_id
       and c.lead_identity_key = p_identity_key
     order by c.last_seen_at desc, c.chatwoot_contact_id
     limit 1
     for update;

    v_contact_id := coalesce(v_contact_id, p_contact_id);

    insert into cw.contacts_current_v2 as current_contact (
        organization_id,
        chatwoot_contact_id,
        chatwoot_account_id,
        lead_identity_key,
        identifier,
        name,
        phone_number,
        email,
        additional_attributes,
        custom_attributes,
        created_at_chatwoot,
        last_activity_at_chatwoot,
        first_seen_at,
        last_seen_at,
        raw_payload,
        updated_at
    ) values (
        p_organization_id,
        v_contact_id,
        p_chatwoot_account_id,
        p_identity_key,
        p_external_lead_id,
        trim(p_nombre_completo),
        nullif(trim(coalesce(p_celular, '')), ''),
        null,
        jsonb_strip_nulls(jsonb_build_object(
            'manual_entry', true,
            'source_system', v_source_system,
            'agencia', nullif(trim(coalesce(p_agencia, '')), ''),
            'responsable', nullif(trim(coalesce(p_responsable, '')), '')
        )),
        v_contact_attrs,
        v_now,
        v_now,
        v_now,
        v_now,
        jsonb_build_object(
            'source', 'manual_sale',
            'source_system', v_source_system,
            'external_lead_id', p_external_lead_id,
            'entered_by', v_credited_user_id
        ),
        v_now
    )
    on conflict (organization_id, chatwoot_contact_id) do update set
        lead_identity_key = excluded.lead_identity_key,
        identifier = excluded.identifier,
        name = excluded.name,
        phone_number = coalesce(excluded.phone_number, current_contact.phone_number),
        additional_attributes = coalesce(current_contact.additional_attributes, '{}'::jsonb)
            || excluded.additional_attributes,
        custom_attributes = coalesce(current_contact.custom_attributes, '{}'::jsonb)
            || excluded.custom_attributes,
        last_activity_at_chatwoot = excluded.last_activity_at_chatwoot,
        last_seen_at = excluded.last_seen_at,
        raw_payload = coalesce(current_contact.raw_payload, '{}'::jsonb) || excluded.raw_payload,
        updated_at = excluded.updated_at
    returning chatwoot_contact_id into v_contact_id;

    select c.chatwoot_conversation_id, coalesce(c.labels, '{}'::text[])
      into v_conversation_id, v_previous_labels
      from cw.conversations_current_v2 c
     where c.organization_id = p_organization_id
       and (
           c.chatwoot_conversation_id = p_conversation_id
           or (c.source_system = v_source_system and c.external_lead_id = p_external_lead_id)
       )
     order by (c.chatwoot_conversation_id = p_conversation_id) desc,
              c.chatwoot_conversation_id
     limit 1
     for update;

    v_conversation_id := coalesce(v_conversation_id, p_conversation_id);
    v_previous_labels := coalesce(v_previous_labels, '{}'::text[]);

    select coalesce(array_agg(label order by label), '{}'::text[])
      into v_next_labels
      from (
          select distinct unnest(v_previous_labels || array[p_target_label]) as label
      ) labels;

    insert into cw.conversations_current_v2 as current_conversation (
        organization_id,
        chatwoot_conversation_id,
        chatwoot_contact_id,
        chatwoot_account_id,
        status,
        labels,
        business_stage_current,
        additional_attributes,
        contact_custom_attributes,
        conversation_custom_attributes,
        custom_attributes,
        meta,
        inbox_name,
        channel_type,
        created_at_chatwoot,
        updated_at_chatwoot,
        last_activity_at_chatwoot,
        first_message_at,
        last_message_at,
        total_messages,
        raw_payload,
        nombre_completo,
        agencia,
        celular,
        correo,
        campana,
        ciudad,
        canal,
        score_interes,
        monto_operacion,
        fecha_monto_operacion,
        source_system,
        external_lead_id,
        import_batch_id,
        imported_at,
        imported_by,
        updated_at
    ) values (
        p_organization_id,
        v_conversation_id,
        v_contact_id,
        p_chatwoot_account_id,
        'open',
        v_next_labels,
        p_target_label,
        jsonb_build_object('manual_entry', true, 'source_system', v_source_system),
        v_contact_attrs,
        v_conversation_attrs,
        v_conversation_attrs,
        jsonb_build_object(
            'sender', jsonb_strip_nulls(jsonb_build_object(
                'id', v_contact_id,
                'name', trim(p_nombre_completo),
                'email', '',
                'phone_number', coalesce(nullif(trim(coalesce(p_celular, '')), ''), ''),
                'identifier', p_external_lead_id,
                'custom_attributes', v_contact_attrs,
                'additional_attributes', jsonb_build_object(
                    'manual_entry', true,
                    'source_system', v_source_system
                )
            )),
            'assignee', case
                when nullif(trim(coalesce(p_responsable, '')), '') is null then '{}'::jsonb
                else jsonb_build_object('name', trim(p_responsable))
            end
        ),
        'Ingreso Manual',
        'Manual',
        v_now,
        v_now,
        v_now,
        v_now,
        v_now,
        0,
        jsonb_build_object(
            'source', 'manual_sale',
            'source_system', v_source_system,
            'external_lead_id', p_external_lead_id,
            'entered_by', v_credited_user_id
        ),
        trim(p_nombre_completo),
        nullif(trim(coalesce(p_agencia, '')), ''),
        nullif(trim(coalesce(p_celular, '')), ''),
        null,
        null,
        null,
        'Ingreso Manual',
        null,
        p_monto_operacion_raw,
        v_fecha_monto_tz,
        v_source_system,
        p_external_lead_id,
        null,
        v_now,
        v_credited_user_id,
        v_now
    )
    on conflict (organization_id, chatwoot_conversation_id) do update set
        chatwoot_contact_id = excluded.chatwoot_contact_id,
        chatwoot_account_id = excluded.chatwoot_account_id,
        status = excluded.status,
        labels = excluded.labels,
        business_stage_current = excluded.business_stage_current,
        additional_attributes = coalesce(current_conversation.additional_attributes, '{}'::jsonb)
            || excluded.additional_attributes,
        contact_custom_attributes = coalesce(current_conversation.contact_custom_attributes, '{}'::jsonb)
            || excluded.contact_custom_attributes,
        conversation_custom_attributes = coalesce(current_conversation.conversation_custom_attributes, '{}'::jsonb)
            || excluded.conversation_custom_attributes,
        custom_attributes = coalesce(current_conversation.custom_attributes, '{}'::jsonb)
            || excluded.custom_attributes,
        meta = coalesce(current_conversation.meta, '{}'::jsonb) || excluded.meta,
        inbox_name = excluded.inbox_name,
        channel_type = excluded.channel_type,
        updated_at_chatwoot = excluded.updated_at_chatwoot,
        last_activity_at_chatwoot = excluded.last_activity_at_chatwoot,
        first_message_at = coalesce(current_conversation.first_message_at, excluded.first_message_at),
        last_message_at = excluded.last_message_at,
        raw_payload = coalesce(current_conversation.raw_payload, '{}'::jsonb) || excluded.raw_payload,
        nombre_completo = excluded.nombre_completo,
        agencia = excluded.agencia,
        celular = coalesce(excluded.celular, current_conversation.celular),
        canal = excluded.canal,
        monto_operacion = excluded.monto_operacion,
        fecha_monto_operacion = excluded.fecha_monto_operacion,
        source_system = excluded.source_system,
        external_lead_id = excluded.external_lead_id,
        imported_at = coalesce(current_conversation.imported_at, excluded.imported_at),
        imported_by = coalesce(excluded.imported_by, current_conversation.imported_by),
        updated_at = excluded.updated_at
    returning chatwoot_conversation_id, labels
      into v_conversation_id, v_next_labels;

    insert into cw.conversation_label_events_v2 (
        organization_id,
        chatwoot_conversation_id,
        previous_labels,
        next_labels,
        added_labels,
        removed_labels,
        event_source,
        occurred_at,
        detected_at,
        raw_payload,
        event_key
    )
    select
        p_organization_id,
        v_conversation_id,
        v_previous_labels,
        v_next_labels,
        array[p_target_label],
        '{}'::text[],
        'dashboard',
        v_now,
        v_now,
        jsonb_build_object('source', 'manual_sale', 'entered_by', v_credited_user_id),
        'manual_sale:' || p_organization_id::text || ':' || v_conversation_id::text || ':label:' || p_target_label
    where not exists (
        select 1
          from cw.conversation_label_events_v2 e
         where e.organization_id = p_organization_id
           and e.chatwoot_conversation_id = v_conversation_id
           and (
               coalesce(e.added_labels, '{}'::text[]) @> array[p_target_label]
               or coalesce(e.next_labels, '{}'::text[]) @> array[p_target_label]
           )
           and (
               e.raw_payload ->> 'source' = 'manual_sale'
               or coalesce(e.event_key, '') like 'manual_sale:' || p_organization_id::text || ':' || v_conversation_id::text || ':%'
           )
    )
    on conflict (organization_id, event_key) do nothing;

    insert into cw.conversation_attribute_history_v2 (
        organization_id,
        chatwoot_conversation_id,
        attribute_key,
        old_value,
        new_value,
        changed_at,
        change_source,
        event_key
    )
    values (
        p_organization_id,
        v_conversation_id,
        'monto_operacion',
        null,
        to_jsonb(p_monto_operacion_raw),
        v_now,
        'manual',
        'manual_sale:' || p_organization_id::text || ':' || v_conversation_id::text || ':monto_operacion'
    )
    on conflict (organization_id, event_key) do nothing;

    -- La venta manual queda en Actividad con nombre (fase 2 del rediseño, 2026-12-01). Solo el monto y si se
    -- indicó responsable: nada del cliente, la regla de organization_action_log.
    insert into public.organization_action_log (
        organization_id, actor_user_id, actor_role, source, action, resource_type, resource_id,
        new_value, on_behalf_of_user_id
    ) values (
        p_organization_id,
        v_actor_user_id,
        case when v_acting_for_user_id is not null then 'platform_admin' end,
        'save_manual_sale_v2',
        'record_manual_sale',
        'lead',
        v_conversation_id::text,
        jsonb_build_object(
            'monto', p_monto_operacion_numero,
            'etiqueta', p_target_label,
            'responsable_indicado', nullif(trim(coalesce(p_responsable, '')), '') is not null
        ),
        v_acting_for_user_id
    );

    return jsonb_build_object(
        'conversation_id', v_conversation_id,
        'contact_id', v_contact_id,
        'identity_key', p_identity_key
    );
end;
$function$;

revoke all on function cw.save_manual_sale_v2(
    uuid, bigint, bigint, text, text, bigint, text, text, text, date,
    text, numeric, text, text, text, uuid
) from public;

grant execute on function cw.save_manual_sale_v2(
    uuid, bigint, bigint, text, text, bigint, text, text, text, date,
    text, numeric, text, text, text, uuid
) to authenticated, service_role;

-- 3 ---------------------------------------------------------------------------------------------------------
-- Cuerpo de 20261216100000 (sección 5), idéntico salvo la unión con cw.conversations_current_v2 (acepta ids negativos).
create or replace function public.lead_history(
    p_organization_id uuid,
    p_from timestamptz default null,
    p_to timestamptz default null,
    p_limit integer default 500
)
returns table (
    conversation_id text,
    outcome text,
    outcome_at timestamptz,
    credited_user_id uuid,
    credited_user_name text,
    lead_name text,
    contact text,
    product text,
    entry_id uuid,
    exit_label text,
    origin text,
    amount numeric,
    event_date date,
    event_time time
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_scope_user uuid;
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.is_organization_member(p_organization_id)
        or public.check_is_platform_admin()) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    v_scope_user := case when public.lead_attend_sees_everything(p_organization_id) then null else auth.uid() end;

    return query
    with sources as (
        select e.conversation_id as conv_id, e.id as src_id, e.exit_label as src_label, e.origin as src_origin,
            e.owner_user_id as src_owner, e.closed_at as src_at, e.amount as src_amount,
            e.event_date as src_date, e.event_time as src_time
        from public.lead_history_entries e
        where e.organization_id = p_organization_id
          and e.returned_at is null
        union all
        -- Lo que la pantalla vieja todavía escribe en lead_attend_outcomes y aún no es una entrada.
        select o.conversation_id, null::uuid,
            case o.outcome when 'appointment' then 'cita_agendada_humano' when 'sale' then 'venta_exitosa' else null end,
            case o.outcome when 'sale' then 'sale' when 'appointment' then 'resolved' else 'sent_to_history' end,
            o.credited_user_id, o.created_at, null::numeric, null::date, null::time
        from (
            select distinct on (x.conversation_id) x.*
            from public.lead_attend_outcomes x
            where x.organization_id = p_organization_id
            order by x.conversation_id, x.created_at desc
        ) o
        where not exists (
            select 1 from public.lead_history_entries e
            where e.organization_id = p_organization_id
              and (e.legacy_outcome_id = o.id
                   or (e.returned_at is null and e.conversation_id = o.conversation_id and e.closed_at >= o.created_at))
        )
    ),
    latest as (
        select distinct on (s.conv_id) s.*
        from sources s
        where (p_from is null or s.src_at >= p_from)
          and (p_to is null or s.src_at < p_to)
        order by s.conv_id, s.src_at desc
    )
    select l.conv_id,
        case
            when l.src_origin = 'sale' then 'sale'
            when l.src_origin = 'lost' then 'lost'
            when l.src_label = 'cita_agendada_humano' then 'appointment'
            when l.src_origin = 'migration' then 'migration'
            when l.src_origin = 'sent_to_history' then 'sent_to_history'
            else 'resolved'
        end,
        l.src_at,
        l.src_owner,
        coalesce(nullif(btrim(up.display_name), ''), up.email),
        coalesce(req.lead_name, nullif(btrim(cv.nombre_completo), '')),
        coalesce(req.contact, nullif(btrim(cv.celular), ''), nullif(btrim(cv.correo), '')),
        coalesce(req.product, la.product_value),
        l.src_id, l.src_label, l.src_origin, l.src_amount, l.src_date, l.src_time
    from latest l
    left join public.user_profiles up on up.id = l.src_owner
    left join public.lead_assignments la
      on la.organization_id = p_organization_id and la.conversation_id = l.conv_id
    left join cw.conversations_current_v2 cv
      on cv.organization_id = p_organization_id
     and cv.chatwoot_conversation_id = case when l.conv_id ~ '^-?[0-9]+$' then l.conv_id::bigint end
    left join lateral (
        select
            (select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = r.id and v.field_key = 'full_name') as lead_name,
            coalesce((select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = r.id and v.field_key = 'phone'),
                (select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = r.id and v.field_key = 'email')) as contact,
            r.state->'captures'->>'producto_interes' as product
        from public.qualification_requests r
        where r.organization_id = p_organization_id and r.conversation_id = l.conv_id
        order by r.opened_at desc
        limit 1
    ) req on true
    where v_scope_user is null or l.src_owner = v_scope_user
    order by l.src_at desc
    limit greatest(p_limit, 1);
end;
$$;

revoke all on function public.lead_history(uuid, timestamptz, timestamptz, integer) from public, anon;
grant execute on function public.lead_history(uuid, timestamptz, timestamptz, integer) to authenticated, service_role;
