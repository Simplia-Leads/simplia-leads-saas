-- Fase 2 del rediseño del 2026-12-01: toda acción importante sobre un lead queda con nombre, también cuando
-- la hace Simplia «en nombre de» un miembro, y un lead «Sin asignar» pasa a ser de quien lo toca.
--
--   1. organization_action_log.on_behalf_of_user_id: Simplia en «Entrar como administrador» registra a nombre
--      de un miembro. El actor real sigue en actor_user_id; las métricas cuentan al miembro.
--   2. recorded_by_user_id en lead_human_replies y lead_appointment_status_events: quién pulsó de verdad
--      cuando no es la persona a la que se le acredita.
--   3. lead_assignments.assigned_by admite 'claim', y claim_lead_on_action() toma un lead sin asesor para quien
--      lo toca. Nunca le quita el lead a otro asesor (decisión del dueño: «asignado, o el primero que lo toca»).
--   4. organization_member_names devuelve status, para ofrecer solo miembros activos en «a nombre de».
--   5. cw.save_manual_sale_v2 resuelve el usuario en el servidor (antes confiaba en p_user_id del navegador)
--      y deja su fila 'record_manual_sale' en organization_action_log.
--
-- Todo lo nuevo que no es de lectura del navegador revoca a anon/authenticated (los privilegios por defecto
-- de `public` dan ALL a ambos; ver CLAUDE.md).

-- 1 ---------------------------------------------------------------------------------------------------------
alter table public.organization_action_log
    add column if not exists on_behalf_of_user_id uuid references auth.users(id) on delete set null;

create index if not exists organization_action_log_on_behalf_idx
    on public.organization_action_log (organization_id, on_behalf_of_user_id, created_at desc)
    where on_behalf_of_user_id is not null;

comment on column public.organization_action_log.on_behalf_of_user_id is
    'Miembro a cuyo nombre registró Simplia la acción («Entrar como administrador»). actor_user_id es quien la hizo; las métricas acreditan a este.';

drop policy if exists organization_action_log_read on public.organization_action_log;
create policy organization_action_log_read
on public.organization_action_log
for select to authenticated
using (
    public.check_is_platform_admin()
    or (
        public.is_organization_member(organization_id)
        and (
            resource_type = 'lead'
            or actor_user_id = auth.uid()
            or on_behalf_of_user_id = auth.uid()
            or public.has_organization_role(
                organization_id,
                array['company_owner', 'company_admin', 'project_admin']::public.app_role[]
            )
        )
    )
);

-- 2 ---------------------------------------------------------------------------------------------------------
alter table public.lead_human_replies
    add column if not exists recorded_by_user_id uuid references auth.users(id) on delete set null;
comment on column public.lead_human_replies.recorded_by_user_id is
    'Quién envió de verdad cuando no es user_id (Simplia respondiendo a nombre de un miembro). Nulo = fue user_id.';

alter table public.lead_appointment_status_events
    add column if not exists recorded_by_user_id uuid references auth.users(id) on delete set null;
comment on column public.lead_appointment_status_events.recorded_by_user_id is
    'Quién marcó de verdad cuando no es created_by (Simplia a nombre de un miembro). Nulo = fue created_by.';

-- 3 ---------------------------------------------------------------------------------------------------------
alter table public.lead_assignments drop constraint if exists lead_assignments_assigned_by_check;
alter table public.lead_assignments
    add constraint lead_assignments_assigned_by_check
    check (assigned_by = any (array['auto'::text, 'admin'::text, 'transfer'::text, 'claim'::text]));

-- El lead pasa a ser de quien lo toca SOLO si nadie lo tenía:
--   * sin fila de asignación  → se crea, abierta, a su nombre;
--   * fila abierta sin asesor  → se le pone;
--   * fila con asesor, o cerrada → no se toca ('kept'). Tocar el lead de otro asesor no se lo quita; queda
--     registrado como atendio_lead_ajeno en organization_action_log.
-- Solo cuenta a miembros activos. Solo la llama el servidor (chatwoot-proxy, onboarding-bre-api).
create or replace function public.claim_lead_on_action(
    p_organization_id uuid,
    p_conversation_id text,
    p_user_id uuid
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
    v_conversation text := nullif(btrim(coalesce(p_conversation_id, '')), '');
begin
    if coalesce(auth.role(), '') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    if p_organization_id is null or p_user_id is null or v_conversation is null or v_conversation !~ '^-?[0-9]+$' then
        return 'skipped';
    end if;
    if not exists (
        select 1 from public.organization_members m
        where m.organization_id = p_organization_id and m.user_id = p_user_id and m.status = 'active'
    ) then
        return 'skipped';
    end if;

    update public.lead_assignments
       set assigned_user_id = p_user_id,
           assigned_by = 'claim',
           assigned_at = now(),
           updated_at = now()
     where organization_id = p_organization_id
       and conversation_id = v_conversation
       and status = 'open'
       and assigned_user_id is null;
    if found then
        return 'claimed';
    end if;

    insert into public.lead_assignments (organization_id, conversation_id, assigned_user_id, status, assigned_by)
    values (p_organization_id, v_conversation, p_user_id, 'open', 'claim')
    on conflict (organization_id, conversation_id) do nothing;
    if found then
        return 'claimed';
    end if;

    return 'kept';
end;
$$;

revoke all on function public.claim_lead_on_action(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.claim_lead_on_action(uuid, text, uuid) to service_role;

-- El miembro a cuyo nombre registra Simplia en una RPC llamada desde el navegador (hoy, la venta manual).
-- PostgREST deja los encabezados en request.headers. Solo vale para platform_admin, y el miembro tiene que ser
-- activo en ese negocio: un encabezado inventado no acredita a nadie.
create or replace function public.lead_acting_for_member(p_organization_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_header text;
    v_user uuid;
begin
    if not public.check_is_platform_admin() then
        return null;
    end if;
    v_header := nullif(btrim(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-acting-for-user', '')), '');
    if v_header is null or v_header !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        return null;
    end if;
    v_user := v_header::uuid;
    if not exists (
        select 1 from public.organization_members m
        where m.organization_id = p_organization_id and m.user_id = v_user and m.status = 'active'
    ) then
        raise exception using errcode = '42501', message = 'Esa persona no es miembro activo del negocio.';
    end if;
    return v_user;
end;
$$;

revoke all on function public.lead_acting_for_member(uuid) from public, anon, authenticated;
grant execute on function public.lead_acting_for_member(uuid) to service_role;

-- 4 ---------------------------------------------------------------------------------------------------------
-- Cambia la forma de la salida: hay que borrar y volver a crear.
drop function if exists public.organization_member_names(uuid);

create or replace function public.organization_member_names(p_organization_id uuid)
returns table (user_id uuid, display_name text, email text, role text, status text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.check_is_platform_admin()
        or public.is_organization_member(p_organization_id)) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    return query
    select m.user_id,
        nullif(trim(up.display_name), ''),
        up.email,
        m.role::text,
        m.status
    from public.organization_members m
    left join public.user_profiles up on up.id = m.user_id
    where m.organization_id = p_organization_id;
end;
$$;

revoke all on function public.organization_member_names(uuid) from public, anon;
grant execute on function public.organization_member_names(uuid) to authenticated, service_role;

-- 5 ---------------------------------------------------------------------------------------------------------
-- Cuerpo de 20260928130000 (idéntico al vivo salvo comentarios, comprobado el 2026-12-01) con tres cambios:
-- el usuario sale del servidor, Simplia registra a nombre de un miembro, y la venta deja su fila en Actividad.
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
    if not public.can_access_organization_data(p_organization_id) then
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
