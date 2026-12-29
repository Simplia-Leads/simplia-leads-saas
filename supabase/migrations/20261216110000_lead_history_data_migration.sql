-- Datos existentes para el Historial v2 y «Leads por atender» v4 (docs/operacion/BANDEJAS_Y_APROBACIONES.md §7).
--
--   1. lead_attend_outcomes → lead_history_entries (la última salida de cada conversación; la tabla vieja queda
--      como evidencia y no se toca).
--   2. Las venta_exitosa que hoy existen en Chatwoot pasan al Historial. Dueño: el miembro que coincida con el
--      `responsable` del lead (nombre o correo, y solo si es uno solo); si no, el asesor que lo tuvo asignado.
--   3. Los tiene_dudas / gestion_humana SIN asesor y de 30 días o menos se reparten con la escalera de siempre y,
--      si no hay asesores, caen en el administrador con menos leads. SIN correos: asignar nunca avisa (solo la
--      derivación del asistente manda correo, y aquí no pasa por ella).
--   4. Los de más de 30 días van al Historial con origen «migración».
--
-- Esta migración NO toca Chatwoot. Lo que falta allá (marcar `en_historial`, resolver la conversación de una venta,
-- cambiar la etiqueta de salida) lo hace la acción `sync_history_mirror` de lead-workflow-api, a lotes, sobre las
-- entradas con `chatwoot_synced_at` nulo.
--
-- Idempotente y sin efecto en una base vacía: cada paso se apoya en lo que ya existe y nunca repite una entrada.

-- 1 ---------------------------------------------------------------------------------------------------------
insert into public.lead_history_entries (
    organization_id, conversation_id, chatwoot_contact_id, owner_user_id, exit_label, origin,
    actor_user_id, on_behalf_of_user_id, closed_at, legacy_outcome_id, chatwoot_synced_at
)
select o.organization_id, o.conversation_id, cv.chatwoot_contact_id, o.credited_user_id,
    case o.outcome
        when 'appointment' then 'cita_agendada_humano'
        when 'sale' then 'venta_exitosa'
        -- «Enviar al historial» no cambiaba la etiqueta: sale con la que tenga si es de las que cierran una
        -- persona; si no, como información solicitada.
        else coalesce(
            (select l from unnest(cv.labels) as l
              where l = any (array['solicita_informacion', 'interesado', 'desinteresado']) limit 1),
            'solicita_informacion')
    end,
    case o.outcome when 'sale' then 'sale' when 'appointment' then 'resolved' else 'sent_to_history' end,
    o.actor_user_id, o.on_behalf_of_user_id, o.created_at, o.id,
    -- Sin conversación real en Chatwoot (venta manual, importación) no hay nada que reflejar allá.
    case when o.conversation_id ~ '^-' then now() end
from (
    select distinct on (x.organization_id, x.conversation_id) x.*
    from public.lead_attend_outcomes x
    order by x.organization_id, x.conversation_id, x.created_at desc
) o
left join cw.conversations_current_v2 cv
  on cv.organization_id = o.organization_id
 and cv.chatwoot_conversation_id = case when o.conversation_id ~ '^[0-9]+$' then o.conversation_id::bigint end
on conflict do nothing;

-- 2 ---------------------------------------------------------------------------------------------------------
insert into public.lead_history_entries (
    organization_id, conversation_id, chatwoot_contact_id, owner_user_id, exit_label, origin,
    amount, event_date, closed_at, chatwoot_synced_at
)
select cv.organization_id, cv.chatwoot_conversation_id::text, cv.chatwoot_contact_id,
    coalesce(
        (select case when count(*) = 1 then (array_agg(m.user_id))[1] end
           from public.organization_members m
           join public.user_profiles up on up.id = m.user_id
          where m.organization_id = cv.organization_id
            and m.status = 'active'
            and nullif(lower(btrim(coalesce(
                cv.conversation_custom_attributes->>'responsable',
                cv.contact_custom_attributes->>'responsable',
                cv.custom_attributes->>'responsable',
                cv.conversation_custom_attributes->>'agente'))), '') is not null
            and nullif(lower(btrim(coalesce(
                cv.conversation_custom_attributes->>'responsable',
                cv.contact_custom_attributes->>'responsable',
                cv.custom_attributes->>'responsable',
                cv.conversation_custom_attributes->>'agente'))), '')
                in (lower(btrim(coalesce(up.display_name, ''))), lower(btrim(coalesce(up.email, ''))))),
        (select la.assigned_user_id from public.lead_assignments la
          where la.organization_id = cv.organization_id
            and la.conversation_id = cv.chatwoot_conversation_id::text)
    ),
    'venta_exitosa', 'sale',
    case when btrim(cv.monto_operacion) ~ '^[0-9]{1,12}([.,][0-9]{1,4})?$'
         then replace(btrim(cv.monto_operacion), ',', '.')::numeric end,
    public.lead_workflow_safe_date(cv.fecha_monto_operacion::text),
    coalesce(cv.last_activity_at_chatwoot, cv.last_message_at, cv.created_at),
    case when cv.chatwoot_conversation_id < 0 then now() end
from cw.conversations_current_v2 cv
where cv.labels && array['venta_exitosa']
on conflict do nothing;

-- 3 ---------------------------------------------------------------------------------------------------------
-- Sin asesor = ninguna asignación abierta con persona. Se reparte uno a uno: cada llamada ve la carga que dejó la
-- anterior (assign_lead_to_advisor serializa por negocio).
do $$
declare
    v_lead record;
begin
    for v_lead in
        select cv.organization_id, cv.chatwoot_conversation_id::text as conv_id,
               nullif(btrim(cv.contact_custom_attributes->>'producto'), '') as product
          from cw.conversations_current_v2 cv
         where cv.labels && array['tiene_dudas', 'gestion_humana']
           and cv.chatwoot_conversation_id > 0
           and coalesce(cv.last_message_at, cv.last_activity_at_chatwoot, cv.created_at_chatwoot, cv.created_at)
               >= now() - interval '30 days'
           and not exists (
               select 1 from public.lead_history_entries e
                where e.organization_id = cv.organization_id
                  and e.conversation_id = cv.chatwoot_conversation_id::text
                  and e.returned_at is null)
           and not exists (
               select 1 from public.lead_assignments la
                where la.organization_id = cv.organization_id
                  and la.conversation_id = cv.chatwoot_conversation_id::text
                  and la.status = 'open'
                  and la.assigned_user_id is not null)
         order by cv.organization_id, coalesce(cv.last_message_at, cv.created_at) asc
    loop
        begin
            perform public.lead_workflow_assign_auto(v_lead.organization_id, v_lead.conv_id, v_lead.product);
        exception when others then
            -- Un lead que no se pudo repartir queda «Sin asignar» para el administrador: no frena a los demás.
            raise notice 'No se pudo repartir % de %: %', v_lead.conv_id, v_lead.organization_id, sqlerrm;
        end;
    end loop;
end $$;

-- 4 ---------------------------------------------------------------------------------------------------------
-- Los que llevan más de 30 días esperando sin asesor ya no son una bandeja: pasan al Historial como «migración».
-- (Los de 30 días o menos ya tienen asesor por el paso 3, así que esta condición no los alcanza.)
insert into public.lead_history_entries (
    organization_id, conversation_id, chatwoot_contact_id, owner_user_id, exit_label, origin, closed_at,
    chatwoot_synced_at
)
select cv.organization_id, cv.chatwoot_conversation_id::text, cv.chatwoot_contact_id,
    null, 'solicita_informacion', 'migration', now(),
    case when cv.chatwoot_conversation_id < 0 then now() end
from cw.conversations_current_v2 cv
where cv.labels && array['tiene_dudas', 'gestion_humana']
  and not exists (
      select 1 from public.lead_history_entries e
       where e.organization_id = cv.organization_id
         and e.conversation_id = cv.chatwoot_conversation_id::text
         and e.returned_at is null)
  and not exists (
      select 1 from public.lead_assignments la
       where la.organization_id = cv.organization_id
         and la.conversation_id = cv.chatwoot_conversation_id::text
         and la.status = 'open'
         and la.assigned_user_id is not null)
  and coalesce(cv.last_message_at, cv.last_activity_at_chatwoot, cv.created_at_chatwoot, cv.created_at)
      < now() - interval '30 days'
on conflict do nothing;

-- Y su asignación (si la tenían abierta y sin persona) se cierra, para que no cuente en el reparto.
update public.lead_assignments la
   set status = 'closed', closed_at = now()
 where la.status = 'open'
   and la.assigned_user_id is null
   and exists (
       select 1 from public.lead_history_entries e
        where e.organization_id = la.organization_id
          and e.conversation_id = la.conversation_id
          and e.returned_at is null
          and e.origin = 'migration');
