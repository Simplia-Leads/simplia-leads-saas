-- Incidente 2026-09-24 (docs/operacion/INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md),
-- Fase 2: todo lo que todavía resolvía un negocio por chatwoot account_id o
-- leía las tablas cw.* legacy (cuya clave es chatwoot_conversation_id a secas).
--
-- Con dos Chatwoot self-hosted en la cuenta 1, las tablas legacy mezclan las
-- conversaciones de ambos negocios (la conversación 1 de uno pisa la del otro).
-- Se vio en producción: run_qualified_leads_metering le facturó a Test 4 dos
-- SQLs "calificados" en julio de 2026, dos meses antes de que Test 4 existiera.
-- Las tablas _v2 llevan organization_id y son la fuente de verdad desde
-- 20260820130000; aquí se mueven a ellas los últimos lectores.

-- 1) Auditoría comercial por negocio ------------------------------------------
-- Misma forma que cw.commercial_audit_events + organization_id. Sin la rama de
-- contact_attribute_history: esa tabla no tiene versión _v2, tiene 0 filas y
-- ningún código escribe en ella (verificado el 2026-09-24).
create or replace view cw.commercial_audit_events_v2
with (security_invoker = on) as
with tracked_attribute_events as (
    select
        concat('conversation_attr:', h.id::text) as event_key,
        h.id,
        h.organization_id,
        h.chatwoot_conversation_id,
        case
            when h.attribute_key = 'monto_operacion' and h.old_value is not null
                 and (h.new_value is null or h.new_value::text = any (array['null', '""'])) then 'monto_eliminado'
            when h.attribute_key = 'monto_operacion' then 'monto_actualizado'
            else 'atributo_comercial_actualizado'
        end as event_type,
        h.attribute_key as field_name,
        h.attribute_key,
        h.old_value as previous_value,
        h.new_value as current_value,
        h.old_value as historical_value,
        h.changed_at,
        h.created_at as detected_at,
        h.change_source,
        case
            when h.attribute_key = 'monto_operacion' and h.old_value is not null
                 and (h.new_value is null or h.new_value::text = any (array['null', '""'])) then 'monto_eliminado'
            when h.attribute_key = 'monto_operacion' then 'monto_actualizado'
            else 'dato_comercial_actualizado'
        end as business_impact,
        jsonb_build_object('source_table', 'conversation_attribute_history_v2') as raw_payload
    from cw.conversation_attribute_history_v2 h
    where h.attribute_key = any (array[
        'monto_operacion', 'fecha_monto_operacion', 'score_interes', 'score', 'lead_score',
        'puntaje', 'responsable', 'campana', 'utm_campaign', 'business_stage'
    ])
),
tracked_label_events as (
    select
        concat('label_event:', e.id::text) as event_key,
        e.id,
        e.organization_id,
        e.chatwoot_conversation_id,
        case
            when not (coalesce(c.labels, '{}') && array['venta_exitosa', 'venta'])
                 and (coalesce(e.previous_labels, '{}') && array['venta_exitosa', 'venta']
                   or coalesce(e.next_labels, '{}') && array['venta_exitosa', 'venta']
                   or coalesce(e.added_labels, '{}') && array['venta_exitosa', 'venta']
                   or coalesce(e.removed_labels, '{}') && array['venta_exitosa', 'venta'])
            then 'venta_historica_no_vigente'
            else 'evento_etiqueta_venta'
        end as event_type,
        'labels' as field_name,
        'labels' as attribute_key,
        to_jsonb(e.previous_labels) as previous_value,
        to_jsonb(e.next_labels) as current_value,
        to_jsonb(e.previous_labels) as historical_value,
        e.occurred_at as changed_at,
        e.detected_at,
        e.event_source as change_source,
        case
            when not (coalesce(c.labels, '{}') && array['venta_exitosa', 'venta'])
                 and (coalesce(e.previous_labels, '{}') && array['venta_exitosa', 'venta']
                   or coalesce(e.next_labels, '{}') && array['venta_exitosa', 'venta']
                   or coalesce(e.added_labels, '{}') && array['venta_exitosa', 'venta']
                   or coalesce(e.removed_labels, '{}') && array['venta_exitosa', 'venta'])
            then 'venta_historica_no_vigente'
            else 'evento_etiqueta_venta'
        end as business_impact,
        coalesce(e.raw_payload, '{}'::jsonb) || jsonb_build_object('source_table', 'conversation_label_events_v2') as raw_payload
    from cw.conversation_label_events_v2 e
    left join cw.conversations_current_v2 c
        on c.organization_id = e.organization_id
       and c.chatwoot_conversation_id = e.chatwoot_conversation_id
    where coalesce(e.previous_labels, '{}') && array['venta_exitosa', 'venta']
       or coalesce(e.next_labels, '{}') && array['venta_exitosa', 'venta']
       or coalesce(e.added_labels, '{}') && array['venta_exitosa', 'venta']
       or coalesce(e.removed_labels, '{}') && array['venta_exitosa', 'venta']
)
select event_key, id, organization_id, chatwoot_conversation_id, event_type, field_name, attribute_key,
       previous_value, current_value, historical_value, changed_at, detected_at, change_source,
       business_impact, raw_payload
from tracked_attribute_events
union all
select event_key, id, organization_id, chatwoot_conversation_id, event_type, field_name, attribute_key,
       previous_value, current_value, historical_value, changed_at, detected_at, change_source,
       business_impact, raw_payload
from tracked_label_events;

revoke all on cw.commercial_audit_events_v2 from anon;
grant select on cw.commercial_audit_events_v2 to authenticated, service_role;

comment on view cw.commercial_audit_events_v2 is
    'Auditoría comercial por negocio (tablas _v2, security_invoker: la RLS tenant_isolation de las tablas base aplica). Reemplaza a cw.commercial_audit_events, que lee tablas legacy sin organization_id.';

-- 2) dashboard_tag_settings.account_id es informativo: la clave única es
--    organization_id. Se alinea con la cuenta actual de cada negocio para que
--    nadie vuelva a confundirse leyendo un número viejo (Test 3 conserva la
--    cuenta 4 de su conexión anterior).
update cw.dashboard_tag_settings d
set account_id = oca.chatwoot_account_id
from public.organization_chatwoot_accounts oca
where oca.organization_id = d.organization_id
  and d.account_id is distinct from oca.chatwoot_account_id;

-- 3) Contadores de WhatsApp facturables sobre _v2, por negocio. Las dos
--    funciones DEBEN seguir alineadas byte a byte en el join y los filtros
--    (CLAUDE.md, "Admin portal backend"): si no, Suscripciones y Facturas
--    muestran números distintos.
create or replace function public.count_whatsapp_messages(
    p_organization_id uuid,
    p_from timestamp with time zone,
    p_to timestamp with time zone
)
returns integer
language sql
stable
security definer
set search_path to 'public', 'cw'
as $$
    select case
        when auth.role() = 'service_role'
          or public.is_organization_member(p_organization_id)
          or public.check_is_platform_admin()
        then (
            select count(*)::integer
            from cw.messages_v2 m
            join cw.conversations_current_v2 c
                on c.organization_id = m.organization_id
               and c.chatwoot_conversation_id = m.chatwoot_conversation_id
            where m.organization_id = p_organization_id
              and m.message_direction = 'outgoing'
              and not coalesce(m.is_private, false)
              and coalesce(c.canal, '') ilike '%whatsapp%'
              and coalesce(m.created_at_chatwoot, m.created_at) >= p_from
              and coalesce(m.created_at_chatwoot, m.created_at) < p_to
        )
        else 0
    end;
$$;

create or replace function public.count_whatsapp_messages_for_subscriptions()
returns table(organization_id uuid, whatsapp_messages_count integer)
language sql
stable
security definer
set search_path to 'public', 'cw'
as $$
    select
        s.organization_id,
        coalesce((
            select count(*)::integer
            from cw.messages_v2 m
            join cw.conversations_current_v2 c
                on c.organization_id = m.organization_id
               and c.chatwoot_conversation_id = m.chatwoot_conversation_id
            where m.organization_id = s.organization_id
              and m.message_direction = 'outgoing'
              and not coalesce(m.is_private, false)
              and coalesce(c.canal, '') ilike '%whatsapp%'
              and coalesce(m.created_at_chatwoot, m.created_at) >= s.current_period_start
              and coalesce(m.created_at_chatwoot, m.created_at) < s.next_renewal_at
        ), 0) as whatsapp_messages_count
    from public.organization_subscriptions s;
$$;

-- 4) Medición de SQLs facturables sobre _v2, por negocio. Mismas reglas que
--    antes (primera vez que la conversación gana una etiqueta SQL, monotónica,
--    fallback a las etiquetas por defecto si la configuración guarda []).
create or replace function public.run_qualified_leads_metering()
returns integer
language plpgsql
security definer
set search_path to 'public', 'cw'
as $$
declare
    inserted_count integer := 0;
begin
    with org_tags as (
        select
            oca.organization_id,
            oca.chatwoot_account_id,
            coalesce(
                (
                    select array_agg(tag)
                    from jsonb_array_elements_text(dts.settings -> 'sqlTags') as tag
                ),
                array['interesado', 'crear_confianza', 'crear_urgencia']
            ) as sql_tags
        from public.organization_chatwoot_accounts oca
        left join cw.dashboard_tag_settings dts on dts.organization_id = oca.organization_id
    ),
    first_qualified as (
        select
            ot.organization_id,
            ot.chatwoot_account_id,
            e.chatwoot_conversation_id,
            min(e.occurred_at) as first_qualified_at
        from cw.conversation_label_events_v2 e
        join cw.conversations_current_v2 c
            on c.organization_id = e.organization_id
           and c.chatwoot_conversation_id = e.chatwoot_conversation_id
        join org_tags ot
            on ot.organization_id = e.organization_id
        where coalesce(e.added_labels, '{}'::text[]) && ot.sql_tags
           or (
                coalesce(e.next_labels, '{}'::text[]) && ot.sql_tags
                and not (coalesce(e.previous_labels, '{}'::text[]) && ot.sql_tags)
           )
        group by 1, 2, 3
    )
    insert into public.billing_qualified_leads (
        organization_id, chatwoot_account_id, chatwoot_conversation_id, first_qualified_at
    )
    select organization_id, chatwoot_account_id, chatwoot_conversation_id, first_qualified_at
    from first_qualified
    on conflict (organization_id, chatwoot_conversation_id) do nothing;

    get diagnostics inserted_count = row_count;
    return inserted_count;
end;
$$;

-- 5) SQLs espurios que la versión legacy insertó por la colisión: su "primera
--    calificación" es anterior a la creación del propio negocio y se
--    insertaron después de la reconexión del 2026-09-22. Un lead no puede
--    calificar para un negocio que todavía no existía.
delete from public.billing_qualified_leads b
using public.organizations o
where o.id = b.organization_id
  and b.first_qualified_at < o.created_at
  and b.created_at >= '2026-09-22';

-- 6) Resolver por account_id solo es válido si la cuenta pertenece a UN
--    negocio. Antes devolvía una fila arbitraria. Único llamador:
--    chatwoot-label-webhook, para webhooks antiguos sin ?integration=.
create or replace function public.organization_id_for_chatwoot_account(p_chatwoot_account_id bigint)
returns uuid
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
    owners integer;
    resolved uuid;
begin
    select count(*), min(organization_id::text)::uuid
    into owners, resolved
    from public.organization_chatwoot_accounts
    where chatwoot_account_id = p_chatwoot_account_id;

    if owners > 1 then
        raise exception 'La cuenta de Chatwoot % pertenece a % negocios; no se puede resolver solo por account_id (usa el webhook_route_token).',
            p_chatwoot_account_id, owners
            using errcode = 'P0001';
    end if;
    return resolved;
end;
$$;

-- 7) Importaciones: la RLS era por cuenta de Chatwoot (is_member_of_chatwoot_account),
--    así que con la cuenta 1 compartida un negocio podía leer y escribir los
--    lotes de importación del otro. Pasa a negocio, igual que el resto de cw.*_v2.
--    Ambas tablas estaban vacías al aplicar esto (verificado el 2026-09-24) y
--    importPersistence.ts ya escribe organization_id en cada fila.
alter table cw.import_batches alter column organization_id set not null;
alter table cw.import_batch_errors alter column organization_id set not null;

drop policy if exists tenant_isolation on cw.import_batches;
create policy tenant_isolation on cw.import_batches
    for all
    using (public.can_access_organization_data(organization_id))
    with check (public.can_access_organization_data(organization_id));

drop policy if exists tenant_isolation on cw.import_batch_errors;
create policy tenant_isolation on cw.import_batch_errors
    for all
    using (public.can_access_organization_data(organization_id))
    with check (public.can_access_organization_data(organization_id));
